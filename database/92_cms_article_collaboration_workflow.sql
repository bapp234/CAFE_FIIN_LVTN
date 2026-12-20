-- CMS article collaboration workflow and optimistic content versioning.
-- Apply only to the local/test CoffeeShopDB. Do not execute against Azure production.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

IF OBJECT_ID(N'dbo.fn_RBAC_GetEffectivePermissions', N'IF') IS NULL
    THROW 51000, N'CMS RBAC effective-permissions function is required before this migration.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.CmsArticles', N'ContentVersion') IS NULL
    BEGIN
        ALTER TABLE dbo.CmsArticles
            ADD ContentVersion INT NOT NULL
                CONSTRAINT DF_CmsArticles_ContentVersion DEFAULT (1) WITH VALUES;
    END
    ELSE
    BEGIN
        EXEC sys.sp_executesql
            N'UPDATE dbo.CmsArticles SET ContentVersion = 1 WHERE ContentVersion IS NULL;';

        IF EXISTS (
            SELECT 1
            FROM sys.columns
            WHERE object_id = OBJECT_ID(N'dbo.CmsArticles')
              AND name = N'ContentVersion'
              AND is_nullable = 1
        )
        BEGIN
            EXEC sys.sp_executesql
                N'ALTER TABLE dbo.CmsArticles ALTER COLUMN ContentVersion INT NOT NULL;';
        END

        IF NOT EXISTS (
            SELECT 1
            FROM sys.default_constraints dc
            INNER JOIN sys.columns c
                ON c.object_id = dc.parent_object_id
               AND c.column_id = dc.parent_column_id
            WHERE dc.parent_object_id = OBJECT_ID(N'dbo.CmsArticles')
              AND c.name = N'ContentVersion'
        )
        BEGIN
            EXEC sys.sp_executesql
                N'ALTER TABLE dbo.CmsArticles ADD CONSTRAINT DF_CmsArticles_ContentVersion DEFAULT (1) FOR ContentVersion;';
        END
    END

    IF OBJECT_ID(N'dbo.CmsArticleCollaborationRequests', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.CmsArticleCollaborationRequests (
            RequestId BIGINT IDENTITY(1,1) NOT NULL,
            ArticleId INT NOT NULL,
            RequesterUserId INT NOT NULL,
            [Status] VARCHAR(12) NOT NULL,
            IsCurrent BIT NOT NULL,
            RequestedAt DATETIME2(0) NOT NULL
                CONSTRAINT DF_CmsArticleCollaborationRequests_RequestedAt DEFAULT (SYSDATETIME()),
            ProcessedByUserId INT NULL,
            ProcessedAt DATETIME2(0) NULL,
            CONSTRAINT PK_CmsArticleCollaborationRequests
                PRIMARY KEY CLUSTERED (RequestId),
            CONSTRAINT FK_CmsArticleCollaborationRequests_Article
                FOREIGN KEY (ArticleId) REFERENCES dbo.CmsArticles(ArticleId) ON DELETE CASCADE,
            CONSTRAINT FK_CmsArticleCollaborationRequests_Requester
                FOREIGN KEY (RequesterUserId) REFERENCES dbo.Users(UserId),
            CONSTRAINT FK_CmsArticleCollaborationRequests_Processor
                FOREIGN KEY (ProcessedByUserId) REFERENCES dbo.Users(UserId),
            CONSTRAINT CK_CmsArticleCollaborationRequests_Status
                CHECK ([Status] IN ('Pending', 'Approved', 'Rejected', 'Revoked')),
            CONSTRAINT CK_CmsArticleCollaborationRequests_Current
                CHECK (
                    ([Status] IN ('Pending', 'Approved') AND IsCurrent = 1)
                    OR ([Status] IN ('Rejected', 'Revoked') AND IsCurrent = 0)
                ),
            CONSTRAINT CK_CmsArticleCollaborationRequests_Processed
                CHECK (
                    ([Status] = 'Pending' AND ProcessedByUserId IS NULL AND ProcessedAt IS NULL)
                    OR ([Status] <> 'Pending' AND ProcessedByUserId IS NOT NULL AND ProcessedAt IS NOT NULL)
                )
        );
    END

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.CmsArticleCollaborationRequests')
          AND name = N'UX_CmsArticleCollaborationRequests_Current'
    )
    BEGIN
        CREATE UNIQUE NONCLUSTERED INDEX UX_CmsArticleCollaborationRequests_Current
            ON dbo.CmsArticleCollaborationRequests (ArticleId, RequesterUserId)
            WHERE IsCurrent = 1;
    END

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.CmsArticleCollaborationRequests')
          AND name = N'IX_CmsArticleCollaborationRequests_Requester'
    )
    BEGIN
        CREATE NONCLUSTERED INDEX IX_CmsArticleCollaborationRequests_Requester
            ON dbo.CmsArticleCollaborationRequests (RequesterUserId, [Status], ArticleId)
            INCLUDE (RequestId, RequestedAt, ProcessedAt);
    END

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.CmsArticleCollaborationRequests')
          AND name = N'IX_CmsArticleCollaborationRequests_Article'
    )
    BEGIN
        CREATE NONCLUSTERED INDEX IX_CmsArticleCollaborationRequests_Article
            ON dbo.CmsArticleCollaborationRequests (ArticleId, RequestedAt DESC, RequestId DESC)
            INCLUDE (RequesterUserId, [Status], IsCurrent, ProcessedByUserId, ProcessedAt);
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    ;THROW;
END CATCH;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Helper_CheckArticlesKanbanPermission
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @UserId IS NULL
       OR NOT EXISTS (
           SELECT 1
           FROM dbo.fn_RBAC_GetEffectivePermissions(@UserId)
           WHERE PermissionCode = N'CMS_ARTICLES_KANBAN'
       )
    BEGIN
        THROW 51000, N'Tài khoản không có quyền truy cập quy trình bài viết CMS.', 1;
    END
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_RequestArticle
    @UserId INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Users u
        INNER JOIN dbo.Employees e ON e.UserId = u.UserId
        WHERE u.UserId = @UserId
          AND u.IsActive = 1
          AND LOWER(e.Status) = 'active'
    )
    BEGIN
        SELECT
            CAST('IneligibleEmployee' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS BIGINT) AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Chỉ nhân viên đang hoạt động mới có thể xin cộng tác.' AS Message;
        RETURN;
    END

    DECLARE @OwnerId INT;
    DECLARE @ArticleStatus VARCHAR(20);

    SELECT @OwnerId = CreatedBy, @ArticleStatus = [Status]
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @ArticleStatus IS NULL
    BEGIN
        SELECT
            CAST('NotFound' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS BIGINT) AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Không tìm thấy bài viết.' AS Message;
        RETURN;
    END

    IF @OwnerId IS NULL
    BEGIN
        SELECT
            CAST('NoResponsibleUser' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS BIGINT) AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Bài viết chưa có người phụ trách để duyệt yêu cầu.' AS Message;
        RETURN;
    END

    IF @OwnerId = @UserId
    BEGIN
        SELECT
            CAST('CannotRequestOwnArticle' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS BIGINT) AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Bạn không thể xin cộng tác với bài viết của mình.' AS Message;
        RETURN;
    END

    IF @ArticleStatus NOT IN ('PendingReview', 'Scheduled', 'Published', 'Archived')
    BEGIN
        SELECT
            CAST('ArticleNotOnKanban' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS BIGINT) AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Chỉ có thể xin cộng tác với bài viết đang hiển thị trên Kanban.' AS Message;
        RETURN;
    END

    DECLARE @NewRequest TABLE (RequestId BIGINT);

    BEGIN TRY
        INSERT INTO dbo.CmsArticleCollaborationRequests (
            ArticleId, RequesterUserId, [Status], IsCurrent
        )
        OUTPUT inserted.RequestId INTO @NewRequest (RequestId)
        VALUES (@ArticleId, @UserId, 'Pending', 1);

        SELECT
            CAST('Created' AS VARCHAR(30)) AS Outcome,
            RequestId,
            CAST('Pending' AS VARCHAR(12)) AS [Status],
            N'Đã gửi yêu cầu cộng tác.' AS Message
        FROM @NewRequest;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() IN (2601, 2627)
        BEGIN
            SELECT
                CAST('Duplicate' AS VARCHAR(30)) AS Outcome,
                CAST(NULL AS BIGINT) AS RequestId,
                CAST(NULL AS VARCHAR(12)) AS [Status],
                N'Yêu cầu đang chờ duyệt hoặc bạn đã được duyệt cộng tác.' AS Message;
            RETURN;
        END

        ;THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_GetRequests
    @UserId INT,
    @ArticleId INT,
    @Page INT = 1,
    @PageSize INT = 20,
    @Status VARCHAR(12) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 100 SET @PageSize = 20;
    IF @Status IS NOT NULL AND @Status NOT IN ('Pending', 'Approved', 'Rejected', 'Revoked')
        THROW 50005, N'Trạng thái yêu cầu không hợp lệ.', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId AND CreatedBy = @UserId
    )
        THROW 51000, N'Chỉ người phụ trách bài viết mới được xem yêu cầu cộng tác.', 1;

    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    SELECT COUNT(1) AS TotalCount, @Page AS CurrentPage, @PageSize AS PageSize
    FROM dbo.CmsArticleCollaborationRequests
    WHERE ArticleId = @ArticleId
      AND (@Status IS NULL OR [Status] = @Status);

    SELECT
        r.RequestId,
        r.ArticleId,
        r.RequesterUserId,
        requester.Username AS RequesterUsername,
        requester.FullName AS RequesterFullName,
        r.[Status],
        r.RequestedAt,
        r.ProcessedByUserId,
        processor.FullName AS ProcessorFullName,
        r.ProcessedAt
    FROM dbo.CmsArticleCollaborationRequests r
    INNER JOIN dbo.Users requester ON requester.UserId = r.RequesterUserId
    LEFT JOIN dbo.Users processor ON processor.UserId = r.ProcessedByUserId
    WHERE r.ArticleId = @ArticleId
      AND (@Status IS NULL OR r.[Status] = @Status)
    ORDER BY r.RequestedAt DESC, r.RequestId DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_TransitionRequest
    @UserId INT,
    @ArticleId INT,
    @RequestId BIGINT,
    @NewStatus VARCHAR(12)
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF @NewStatus IS NULL OR @NewStatus NOT IN ('Approved', 'Rejected', 'Revoked')
    BEGIN
        SELECT
            CAST('InvalidTransition' AS VARCHAR(30)) AS Outcome,
            @RequestId AS RequestId,
            CAST(NULL AS VARCHAR(12)) AS [Status],
            N'Trạng thái xử lý không hợp lệ.' AS Message;
        RETURN;
    END

    DECLARE @OwnerId INT;
    DECLARE @CurrentStatus VARCHAR(12);
    DECLARE @RequesterUserId INT;

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT @OwnerId = CreatedBy
        FROM dbo.CmsArticles WITH (UPDLOCK, HOLDLOCK)
        WHERE ArticleId = @ArticleId;

        IF @OwnerId IS NULL OR @OwnerId <> @UserId
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('Forbidden' AS VARCHAR(30)) AS Outcome,
                @RequestId AS RequestId,
                CAST(NULL AS VARCHAR(12)) AS [Status],
                N'Chỉ người phụ trách bài viết mới được xử lý yêu cầu.' AS Message;
            RETURN;
        END

        SELECT
            @CurrentStatus = [Status],
            @RequesterUserId = RequesterUserId
        FROM dbo.CmsArticleCollaborationRequests WITH (UPDLOCK, HOLDLOCK)
        WHERE RequestId = @RequestId
          AND ArticleId = @ArticleId;

        IF @CurrentStatus IS NULL
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('NotFound' AS VARCHAR(30)) AS Outcome,
                @RequestId AS RequestId,
                CAST(NULL AS VARCHAR(12)) AS [Status],
                N'Không tìm thấy yêu cầu cộng tác.' AS Message;
            RETURN;
        END

        IF NOT (
            (@CurrentStatus = 'Pending' AND @NewStatus IN ('Approved', 'Rejected'))
            OR (@CurrentStatus = 'Approved' AND @NewStatus = 'Revoked')
        )
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('InvalidTransition' AS VARCHAR(30)) AS Outcome,
                @RequestId AS RequestId,
                @CurrentStatus AS [Status],
                N'Không thể chuyển yêu cầu từ trạng thái hiện tại sang trạng thái mới.' AS Message;
            RETURN;
        END

        IF @NewStatus = 'Approved'
           AND (
               NOT EXISTS (
                   SELECT 1
                   FROM dbo.Users u
                   INNER JOIN dbo.Employees e ON e.UserId = u.UserId
                   WHERE u.UserId = @RequesterUserId
                     AND u.IsActive = 1
                     AND LOWER(e.Status) = 'active'
               )
               OR NOT EXISTS (
                   SELECT 1
                   FROM dbo.fn_RBAC_GetEffectivePermissions(@RequesterUserId)
                   WHERE PermissionCode = N'CMS_ARTICLES_KANBAN'
               )
           )
        BEGIN
               COMMIT TRANSACTION;
            SELECT
                CAST('RequesterIneligible' AS VARCHAR(30)) AS Outcome,
                @RequestId AS RequestId,
                @CurrentStatus AS [Status],
                N'Người gửi không còn nhân viên hoạt động hoặc không còn quyền CMS Bài viết.' AS Message;
            RETURN;
        END

        UPDATE dbo.CmsArticleCollaborationRequests
        SET [Status] = @NewStatus,
            IsCurrent = CASE WHEN @NewStatus = 'Approved' THEN 1 ELSE 0 END,
            ProcessedByUserId = @UserId,
            ProcessedAt = SYSDATETIME()
        WHERE RequestId = @RequestId
          AND ArticleId = @ArticleId;

        COMMIT TRANSACTION;

        SELECT
            CAST('Updated' AS VARCHAR(30)) AS Outcome,
            @RequestId AS RequestId,
            @NewStatus AS [Status],
            CASE @NewStatus
                WHEN 'Approved' THEN N'Đã duyệt cộng tác viên.'
                WHEN 'Rejected' THEN N'Đã từ chối yêu cầu cộng tác.'
                ELSE N'Đã thu hồi quyền cộng tác.'
            END AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;
        ;THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_GetMyArticles
    @UserId INT,
    @Page INT = 1,
    @PageSize INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 100 SET @PageSize = 20;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Users u
        INNER JOIN dbo.Employees e ON e.UserId = u.UserId
        WHERE u.UserId = @UserId
          AND u.IsActive = 1
          AND LOWER(e.Status) = 'active'
    )
    BEGIN
        SELECT CAST(0 AS INT) AS TotalCount, @Page AS CurrentPage, @PageSize AS PageSize;

        SELECT TOP (0)
            CAST(NULL AS INT) AS ArticleId,
            CAST(NULL AS NVARCHAR(255)) AS Title,
            CAST(NULL AS VARCHAR(255)) AS Slug,
            CAST(NULL AS VARCHAR(20)) AS [Status],
            CAST(NULL AS NVARCHAR(500)) AS ThumbnailUrl,
            CAST(NULL AS INT) AS ContentVersion,
            CAST(NULL AS BIT) AS CanEditContent,
            CAST(NULL AS DATETIME2(0)) AS ApprovedAt;
        RETURN;
    END

    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    SELECT COUNT(1) AS TotalCount, @Page AS CurrentPage, @PageSize AS PageSize
    FROM dbo.CmsArticleCollaborationRequests r
    WHERE r.RequesterUserId = @UserId
      AND r.[Status] = 'Approved'
      AND r.IsCurrent = 1;

    SELECT
        a.ArticleId,
        a.Title,
        a.Slug,
        a.[Status],
        a.ThumbnailUrl,
        a.ContentVersion,
        CAST(CASE WHEN a.[Status] IN ('Draft', 'PendingReview') THEN 1 ELSE 0 END AS BIT) AS CanEditContent,
        r.ProcessedAt AS ApprovedAt
    FROM dbo.CmsArticleCollaborationRequests r
    INNER JOIN dbo.CmsArticles a ON a.ArticleId = r.ArticleId
    WHERE r.RequesterUserId = @UserId
      AND r.[Status] = 'Approved'
      AND r.IsCurrent = 1
    ORDER BY r.ProcessedAt DESC, r.RequestId DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_GetKanbanSummaries
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    SELECT
        a.ArticleId,
        a.ContentVersion,
        currentRequest.[Status] AS MyCollaborationStatus,
        CAST(CASE WHEN a.CreatedBy = @UserId THEN 1 ELSE 0 END AS BIT) AS CanManageCollaborators,
        CASE
            WHEN a.CreatedBy = @UserId THEN (
                SELECT COUNT(1)
                FROM dbo.CmsArticleCollaborationRequests pending
                WHERE pending.ArticleId = a.ArticleId
                  AND pending.[Status] = 'Pending'
                  AND pending.IsCurrent = 1
            )
            ELSE 0
        END AS PendingRequestCount,
        (
            SELECT COUNT(1)
            FROM (
                SELECT legacy.UserId
                FROM dbo.CmsArticleCollaborators legacy
                WHERE legacy.ArticleId = a.ArticleId
                UNION
                SELECT approved.RequesterUserId AS UserId
                FROM dbo.CmsArticleCollaborationRequests approved
                WHERE approved.ArticleId = a.ArticleId
                  AND approved.[Status] = 'Approved'
                  AND approved.IsCurrent = 1
            ) activeCollaborators
        ) AS CollaboratorCount,
        COALESCE((
            SELECT preview.UserId, preview.FullName
            FROM (
                SELECT TOP (4) candidates.UserId, candidates.FullName
                FROM (
                    SELECT legacy.UserId, u.FullName
                    FROM dbo.CmsArticleCollaborators legacy
                    INNER JOIN dbo.Users u ON u.UserId = legacy.UserId
                    WHERE legacy.ArticleId = a.ArticleId
                    UNION
                    SELECT approved.RequesterUserId AS UserId, u.FullName
                    FROM dbo.CmsArticleCollaborationRequests approved
                    INNER JOIN dbo.Users u ON u.UserId = approved.RequesterUserId
                    WHERE approved.ArticleId = a.ArticleId
                      AND approved.[Status] = 'Approved'
                      AND approved.IsCurrent = 1
                ) candidates
                ORDER BY candidates.FullName, candidates.UserId
            ) preview
            FOR JSON PATH
        ), N'[]') AS CollaboratorsJson
    FROM dbo.CmsArticles a
    OUTER APPLY (
        SELECT TOP (1) r.[Status]
        FROM dbo.CmsArticleCollaborationRequests r
        WHERE r.ArticleId = a.ArticleId
          AND r.RequesterUserId = @UserId
        ORDER BY r.RequestedAt DESC, r.RequestId DESC
    ) currentRequest
    WHERE a.[Status] IN ('PendingReview', 'Scheduled', 'Published', 'Archived')
    ORDER BY a.UpdatedAt DESC, a.ArticleId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_GetCollaborators
    @UserId INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId AND CreatedBy = @UserId
    )
        THROW 51000, N'Chỉ người phụ trách bài viết mới được xem cộng tác viên.', 1;

    SELECT
        active.ArticleId,
        active.UserId,
        active.Username,
        active.FullName,
        active.Email,
        active.GrantedAt
    FROM (
        SELECT
            legacy.ArticleId,
            legacy.UserId,
            u.Username,
            u.FullName,
            u.Email,
            legacy.GrantedAt
        FROM dbo.CmsArticleCollaborators legacy
        INNER JOIN dbo.Users u ON u.UserId = legacy.UserId
        WHERE legacy.ArticleId = @ArticleId

        UNION

        SELECT
            approved.ArticleId,
            approved.RequesterUserId AS UserId,
            u.Username,
            u.FullName,
            u.Email,
            approved.ProcessedAt AS GrantedAt
        FROM dbo.CmsArticleCollaborationRequests approved
        INNER JOIN dbo.Users u ON u.UserId = approved.RequesterUserId
        WHERE approved.ArticleId = @ArticleId
          AND approved.[Status] = 'Approved'
          AND approved.IsCurrent = 1
    ) active
    ORDER BY active.GrantedAt DESC, active.UserId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Collab_SaveContent
    @UserId INT,
    @ArticleId INT,
    @Content NVARCHAR(MAX),
    @ThumbnailUrl NVARCHAR(500),
    @ExpectedContentVersion INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckArticlesKanbanPermission @UserId = @UserId;

    IF @Content IS NULL
       OR @ThumbnailUrl IS NULL
       OR @ExpectedContentVersion IS NULL
       OR @ExpectedContentVersion < 1
    BEGIN
        SELECT
            CAST('InvalidInput' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS INT) AS ContentVersion,
            N'Dữ liệu lưu bài viết không hợp lệ.' AS Message;
        RETURN;
    END

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Users u
        INNER JOIN dbo.Employees e ON e.UserId = u.UserId
        WHERE u.UserId = @UserId
          AND u.IsActive = 1
          AND LOWER(e.Status) = 'active'
    )
    BEGIN
        SELECT
            CAST('IneligibleEmployee' AS VARCHAR(30)) AS Outcome,
            CAST(NULL AS INT) AS ContentVersion,
            N'Chỉ nhân viên đang hoạt động mới có thể sửa bài cộng tác.' AS Message;
        RETURN;
    END

    DECLARE @ArticleStatus VARCHAR(20);
    DECLARE @OwnerId INT;
    DECLARE @CurrentVersion INT;
    DECLARE @RequestStatus VARCHAR(12);

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT
            @ArticleStatus = [Status],
            @OwnerId = CreatedBy,
            @CurrentVersion = ContentVersion
        FROM dbo.CmsArticles WITH (UPDLOCK, HOLDLOCK)
        WHERE ArticleId = @ArticleId;

        IF @ArticleStatus IS NULL
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('NotFound' AS VARCHAR(30)) AS Outcome,
                CAST(NULL AS INT) AS ContentVersion,
                N'Không tìm thấy bài viết.' AS Message;
            RETURN;
        END

        SELECT @RequestStatus = [Status]
        FROM dbo.CmsArticleCollaborationRequests WITH (UPDLOCK, HOLDLOCK)
        WHERE ArticleId = @ArticleId
          AND RequesterUserId = @UserId
          AND IsCurrent = 1;

        IF @OwnerId = @UserId OR @RequestStatus IS NULL OR @RequestStatus <> 'Approved'
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('NotApproved' AS VARCHAR(30)) AS Outcome,
                @CurrentVersion AS ContentVersion,
                N'Bạn không còn quyền cộng tác đã được duyệt trên bài viết này.' AS Message;
            RETURN;
        END

        IF @ArticleStatus NOT IN ('Draft', 'PendingReview')
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('StatusBlocked' AS VARCHAR(30)) AS Outcome,
                @CurrentVersion AS ContentVersion,
                N'Chỉ được sửa bài khi trạng thái là Draft hoặc PendingReview.' AS Message;
            RETURN;
        END

        IF @CurrentVersion <> @ExpectedContentVersion
        BEGIN
            COMMIT TRANSACTION;
            SELECT
                CAST('Conflict' AS VARCHAR(30)) AS Outcome,
                @CurrentVersion AS ContentVersion,
                N'Bài viết đã được cập nhật bởi người khác. Hãy tải bản mới trước khi lưu.' AS Message;
            RETURN;
        END

        UPDATE dbo.CmsArticles
        SET Content = @Content,
            ThumbnailUrl = @ThumbnailUrl,
            ContentVersion = ContentVersion + 1,
            UpdatedAt = SYSDATETIME()
        WHERE ArticleId = @ArticleId
          AND ContentVersion = @ExpectedContentVersion;

        IF @@ROWCOUNT = 0
        BEGIN
            SELECT @CurrentVersion = ContentVersion
            FROM dbo.CmsArticles
            WHERE ArticleId = @ArticleId;

            COMMIT TRANSACTION;
            SELECT
                CAST('Conflict' AS VARCHAR(30)) AS Outcome,
                @CurrentVersion AS ContentVersion,
                N'Bài viết đã được cập nhật bởi người khác. Hãy tải bản mới trước khi lưu.' AS Message;
            RETURN;
        END

        SELECT @CurrentVersion = ContentVersion
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId;

        COMMIT TRANSACTION;

        SELECT
            CAST('Saved' AS VARCHAR(30)) AS Outcome,
            @CurrentVersion AS ContentVersion,
            N'Đã lưu nội dung và ảnh bìa bài viết.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;
        ;THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticleById
    @UserId INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Status VARCHAR(20);
    DECLARE @OwnerId INT;
    DECLARE @RelatedProductIds VARCHAR(255);
    DECLARE @ContentVersion INT;
    DECLARE @IsWorkflowCollaborator BIT = 0;

    SELECT
        @Status = [Status],
        @OwnerId = CreatedBy,
        @RelatedProductIds = RelatedProductIds,
        @ContentVersion = ContentVersion
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @Status IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS INT) AS ArticleId;
        RETURN;
    END

    IF EXISTS (
        SELECT 1
        FROM dbo.CmsArticleCollaborationRequests r
        INNER JOIN dbo.Users requester ON requester.UserId = r.RequesterUserId
        INNER JOIN dbo.Employees e ON e.UserId = requester.UserId
        WHERE r.ArticleId = @ArticleId
          AND r.RequesterUserId = @UserId
          AND r.[Status] = 'Approved'
          AND r.IsCurrent = 1
          AND requester.IsActive = 1
          AND LOWER(e.Status) = 'active'
          AND EXISTS (
              SELECT 1
              FROM dbo.fn_RBAC_GetEffectivePermissions(@UserId) p
              WHERE p.PermissionCode = N'CMS_ARTICLES_KANBAN'
          )
    )
        SET @IsWorkflowCollaborator = 1;

    IF @Status = 'Draft'
       AND (@OwnerId IS NULL OR @OwnerId <> @UserId)
       AND NOT EXISTS (
           SELECT 1
           FROM dbo.CmsArticleCollaborators
           WHERE ArticleId = @ArticleId AND UserId = @UserId
       )
       AND @IsWorkflowCollaborator = 0
    BEGIN
        THROW 51001, N'Bạn không có quyền xem bản nháp riêng tư của tác giả khác.', 1;
    END

    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    SELECT
        a.ArticleId,
        a.Title,
        a.Slug,
        a.CategoryId,
        c.CategoryName,
        a.Summary,
        a.PullQuote,
        a.Content,
        a.ThumbnailUrl,
        a.Caption,
        a.AuthorName,
        a.ReadTimeMinutes,
        a.RelatedProductIds,
        a.IsFeatured,
        a.[Status] AS [Status],
        a.[Status] AS StoredStatus,
        CASE
            WHEN a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now THEN 'Published'
            ELSE a.[Status]
        END AS EffectiveStatus,
        a.PublishedAt,
        a.ViewCount,
        a.CreatedBy,
        u.Username AS CreatorUsername,
        u.FullName AS CreatorFullName,
        CAST(CASE WHEN a.CreatedBy = @UserId THEN 1 ELSE 0 END AS BIT) AS IsOwner,
        @IsWorkflowCollaborator AS IsWorkflowCollaborator,
        a.ContentVersion,
        CAST(CASE
            WHEN a.CreatedBy = @UserId THEN 1
            WHEN a.[Status] = 'Draft' AND EXISTS (
                SELECT 1 FROM dbo.CmsArticleCollaborators col
                WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId
            ) THEN 1
            WHEN @IsWorkflowCollaborator = 1 AND a.[Status] IN ('Draft', 'PendingReview') THEN 1
            ELSE 0
        END AS BIT) AS CanEdit,
        CAST(CASE WHEN a.[Status] = 'Draft' AND a.CreatedBy = @UserId THEN 1 ELSE 0 END AS BIT) AS CanGrantAccess,
        (
            SELECT COUNT(1)
            FROM (
                SELECT legacy.UserId
                FROM dbo.CmsArticleCollaborators legacy
                WHERE legacy.ArticleId = a.ArticleId
                UNION
                SELECT approved.RequesterUserId AS UserId
                FROM dbo.CmsArticleCollaborationRequests approved
                WHERE approved.ArticleId = a.ArticleId
                  AND approved.[Status] = 'Approved'
                  AND approved.IsCurrent = 1
            ) activeCollaborators
        ) AS CollaboratorCount,
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    INNER JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    LEFT JOIN dbo.Users u ON u.UserId = a.CreatedBy
    WHERE a.ArticleId = @ArticleId;

    IF @RelatedProductIds IS NOT NULL AND LEN(LTRIM(RTRIM(@RelatedProductIds))) > 0
    BEGIN
        SELECT
            p.ProductId,
            p.ProductCode,
            p.ProductName,
            p.ImageUrl,
            ISNULL((
                SELECT MIN(pv.BasePrice)
                FROM dbo.ProductVariants pv
                WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1
            ), 0) AS BasePrice
        FROM dbo.Products p
        WHERE p.ProductId IN (
            SELECT CAST(LTRIM(RTRIM(value)) AS INT)
            FROM STRING_SPLIT(@RelatedProductIds, ',')
            WHERE ISNUMERIC(LTRIM(RTRIM(value))) = 1
        );
    END
    ELSE
    BEGIN
        SELECT TOP 0
            CAST(NULL AS INT) AS ProductId,
            CAST(NULL AS VARCHAR(20)) AS ProductCode,
            CAST(NULL AS NVARCHAR(150)) AS ProductName,
            CAST(NULL AS NVARCHAR(255)) AS ImageUrl,
            CAST(NULL AS DECIMAL(18,2)) AS BasePrice;
    END
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveArticle
    @UserId INT,
    @ArticleId INT = NULL,
    @Title NVARCHAR(255),
    @Slug VARCHAR(255) = NULL,
    @CategoryId INT,
    @Summary NVARCHAR(500),
    @PullQuote NVARCHAR(500) = NULL,
    @Content NVARCHAR(MAX),
    @ThumbnailUrl NVARCHAR(500),
    @Caption NVARCHAR(255) = NULL,
    @AuthorName NVARCHAR(100) = NULL,
    @ReadTimeMinutes INT = 3,
    @RelatedProductIds VARCHAR(255) = NULL,
    @IsFeatured BIT = 0,
    @Status VARCHAR(20) = 'Draft',
    @PublishedAt DATETIME2(0) = NULL,
    @IsActive BIT = 1,
    @ExpectedContentVersion INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @Status IS NULL OR @Status NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId)
        THROW 50004, N'Chuyên mục bài viết không tồn tại.', 1;

    IF @ArticleId IS NOT NULL AND @ArticleId > 0
    BEGIN
        DECLARE @OldStatus VARCHAR(20);
        DECLARE @OwnerId INT;

        SELECT @OldStatus = [Status], @OwnerId = CreatedBy
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId;

        IF @OldStatus IS NULL
            THROW 50006, N'Bài viết không tồn tại.', 1;

        IF @OldStatus = 'Draft'
        BEGIN
            DECLARE @IsLegacyCollaborator BIT = 0;
            IF EXISTS (
                SELECT 1
                FROM dbo.CmsArticleCollaborators
                WHERE ArticleId = @ArticleId AND UserId = @UserId
            )
                SET @IsLegacyCollaborator = 1;

            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId AND @IsLegacyCollaborator = 0)
                THROW 51002, N'Bạn không có quyền chỉnh sửa bản nháp này vì chưa được tác giả cấp quyền.', 1;

            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId AND @Status <> 'Draft')
                THROW 51003, N'Chỉ chủ bài viết nháp mới có quyền lưu chốt bài viết vào Kho.', 1;
        END
        ELSE IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId)
        BEGIN
            THROW 51002, N'Bạn không có quyền chỉnh sửa bài viết của tác giả khác.', 1;
        END
    END

    IF @Slug IS NULL OR LEN(LTRIM(RTRIM(@Slug))) = 0
        SET @Slug = LOWER(REPLACE(LTRIM(RTRIM(@Title)), ' ', '-'));

    IF EXISTS (
        SELECT 1 FROM dbo.CmsArticles
        WHERE Slug = @Slug AND (@ArticleId IS NULL OR ArticleId <> @ArticleId)
    )
        SET @Slug = LEFT(@Slug, 235) + '-' + FORMAT(SYSDATETIME(), 'HHmmss');

    IF @Status = 'Published' AND @PublishedAt IS NULL
        SET @PublishedAt = SYSDATETIME();

    IF @AuthorName IS NULL OR LEN(LTRIM(RTRIM(@AuthorName))) = 0
    BEGIN
        SELECT @AuthorName = FullName FROM dbo.Users WHERE UserId = @UserId;
        IF @AuthorName IS NULL OR LEN(LTRIM(RTRIM(@AuthorName))) = 0
            SET @AuthorName = N'Fiin Coffee Editorial';
    END

    DECLARE @RowsAffected INT;
    DECLARE @CurrentContentVersion INT;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @ArticleId IS NULL OR @ArticleId = 0
        BEGIN
            INSERT INTO dbo.CmsArticles (
                Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl,
                Caption, AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured,
                [Status], PublishedAt, IsActive, ViewCount, CreatedBy, CreatedAt, UpdatedAt
            )
            VALUES (
                @Title, @Slug, @CategoryId, @Summary, @PullQuote, @Content, ISNULL(@ThumbnailUrl, N''),
                @Caption, @AuthorName, @ReadTimeMinutes, @RelatedProductIds, @IsFeatured,
                @Status, @PublishedAt, @IsActive, 0, @UserId, SYSDATETIME(), SYSDATETIME()
            );

            SET @ArticleId = CONVERT(INT, SCOPE_IDENTITY());
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsArticles
            SET Title = @Title,
                Slug = @Slug,
                CategoryId = @CategoryId,
                Summary = @Summary,
                PullQuote = @PullQuote,
                Content = @Content,
                ThumbnailUrl = ISNULL(@ThumbnailUrl, N''),
                Caption = @Caption,
                AuthorName = @AuthorName,
                ReadTimeMinutes = @ReadTimeMinutes,
                RelatedProductIds = @RelatedProductIds,
                IsFeatured = @IsFeatured,
                [Status] = @Status,
                PublishedAt = @PublishedAt,
                IsActive = @IsActive,
                CreatedBy = ISNULL(CreatedBy, @UserId),
                ContentVersion = ContentVersion + 1,
                UpdatedAt = SYSDATETIME()
            WHERE ArticleId = @ArticleId
              AND (@ExpectedContentVersion IS NULL OR ContentVersion = @ExpectedContentVersion);

            SET @RowsAffected = @@ROWCOUNT;

            IF @RowsAffected = 0 AND @ExpectedContentVersion IS NOT NULL
            BEGIN
                SELECT @CurrentContentVersion = ContentVersion
                FROM dbo.CmsArticles
                WHERE ArticleId = @ArticleId;
                COMMIT TRANSACTION;

                SELECT
                    @ArticleId AS SavedArticleId,
                    @Slug AS SavedSlug,
                    N'Bài viết đã được cập nhật bởi người khác. Hãy tải bản mới trước khi lưu.' AS Message,
                    @CurrentContentVersion AS ContentVersion,
                    CAST(1 AS BIT) AS IsConflict;
                RETURN;
            END

            IF @Status <> 'Draft'
                DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;
        END

        SELECT @CurrentContentVersion = ContentVersion
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId;

        COMMIT TRANSACTION;

        DECLARE @DoneMessage NVARCHAR(200) = CASE
            WHEN @Status = 'Draft' THEN N'Đã lưu vào Kho lưu nháp cá nhân.'
            WHEN @Status = 'InVault' THEN N'Đã lưu bài viết vào Kho bài viết.'
            ELSE N'Đã cập nhật bài viết thành công.'
        END;

        SELECT
            @ArticleId AS SavedArticleId,
            @Slug AS SavedSlug,
            @DoneMessage AS Message,
            @CurrentContentVersion AS ContentVersion,
            CAST(0 AS BIT) AS IsConflict;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;
        ;THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_ChangeArticleStatus
    @UserId INT,
    @ArticleId INT,
    @NewStatus VARCHAR(20),
    @PublishedAt DATETIME2(0) = NULL,
    @ExpectedContentVersion INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @NewStatus IS NULL OR @NewStatus NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;

    DECLARE @CurrentStatus VARCHAR(20);
    DECLARE @OwnerId INT;

    SELECT @CurrentStatus = [Status], @OwnerId = CreatedBy
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @CurrentStatus IS NULL
        THROW 50006, N'Không tìm thấy bài viết.', 1;

    IF (@OwnerId IS NULL OR @OwnerId <> @UserId)
       AND EXISTS (
           SELECT 1
           FROM dbo.CmsArticleCollaborationRequests r
           WHERE r.ArticleId = @ArticleId
             AND r.RequesterUserId = @UserId
             AND r.[Status] = 'Approved'
             AND r.IsCurrent = 1
       )
       AND NOT EXISTS (
           SELECT 1
           FROM dbo.UserRoles ur
           INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
           WHERE ur.UserId = @UserId
             AND r.RoleName = N'Admin'
       )
        THROW 51000, N'Cộng tác viên không được thay đổi trạng thái hoặc xuất bản bài viết.', 1;

    IF @CurrentStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
        THROW 51003, N'Chỉ chủ bài viết nháp mới được đẩy bài sang Kho.', 1;

    IF @NewStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
        THROW 51003, N'Chỉ tác giả gốc mới có thể chuyển bài về Kho lưu nháp cá nhân.', 1;

    IF @NewStatus = 'Published' AND @PublishedAt IS NULL
        SET @PublishedAt = SYSDATETIME();

    DECLARE @RowsAffected INT;
    DECLARE @CurrentContentVersion INT;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.CmsArticles
        SET [Status] = @NewStatus,
            PublishedAt = CASE
                WHEN @NewStatus IN ('Published', 'Scheduled') THEN ISNULL(@PublishedAt, PublishedAt)
                ELSE PublishedAt
            END,
            ContentVersion = ContentVersion + 1,
            UpdatedAt = SYSDATETIME()
        WHERE ArticleId = @ArticleId
          AND (@ExpectedContentVersion IS NULL OR ContentVersion = @ExpectedContentVersion);

        SET @RowsAffected = @@ROWCOUNT;

        IF @RowsAffected = 0 AND @ExpectedContentVersion IS NOT NULL
        BEGIN
            SELECT @CurrentContentVersion = ContentVersion
            FROM dbo.CmsArticles
            WHERE ArticleId = @ArticleId;
            COMMIT TRANSACTION;

            SELECT
                @ArticleId AS ArticleId,
                @NewStatus AS UpdatedStatus,
                N'Bài viết đã được cập nhật bởi người khác. Hãy tải bản mới trước khi tiếp tục.' AS Message,
                @CurrentContentVersion AS ContentVersion,
                CAST(1 AS BIT) AS IsConflict;
            RETURN;
        END

        IF @NewStatus <> 'Draft'
            DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;

        SELECT @CurrentContentVersion = ContentVersion
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId;

        COMMIT TRANSACTION;

        SELECT
            @ArticleId AS ArticleId,
            @NewStatus AS UpdatedStatus,
            N'Đã cập nhật trạng thái bài viết.' AS Message,
            @CurrentContentVersion AS ContentVersion,
            CAST(0 AS BIT) AS IsConflict;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;
        ;THROW;
    END CATCH
END;
GO
