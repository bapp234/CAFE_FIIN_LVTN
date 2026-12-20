-- Non-destructive rollback for 92_cms_article_collaboration_workflow.sql.
-- Apply only to the same local/test database. This restores the pre-workflow
-- CMS procedures and removes the new entry points, while preserving request
-- history and ContentVersion data. Do not drop those additive objects without
-- a separate backup and explicit approval.
SET NOCOUNT ON;
GO

IF OBJECT_ID(N'dbo.sp_CMS_Collab_SaveContent', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_SaveContent;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_GetCollaborators', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_GetCollaborators;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_GetKanbanSummaries', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_GetKanbanSummaries;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_GetMyArticles', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_GetMyArticles;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_TransitionRequest', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_TransitionRequest;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_GetRequests', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_GetRequests;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Collab_RequestArticle', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Collab_RequestArticle;
GO
IF OBJECT_ID(N'dbo.sp_CMS_Helper_CheckArticlesKanbanPermission', N'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CMS_Helper_CheckArticlesKanbanPermission;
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

    SELECT
        @Status = [Status],
        @OwnerId = CreatedBy,
        @RelatedProductIds = RelatedProductIds
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @Status IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS INT) AS ArticleId;
        RETURN;
    END

    IF @Status = 'Draft'
       AND (@OwnerId IS NULL OR @OwnerId <> @UserId)
       AND NOT EXISTS (
           SELECT 1 FROM dbo.CmsArticleCollaborators
           WHERE ArticleId = @ArticleId AND UserId = @UserId
       )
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
        CAST(CASE
            WHEN a.CreatedBy = @UserId THEN 1
            WHEN a.[Status] = 'Draft' AND EXISTS (
                SELECT 1 FROM dbo.CmsArticleCollaborators col
                WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId
            ) THEN 1
            ELSE 0
        END AS BIT) AS CanEdit,
        CAST(CASE WHEN a.[Status] = 'Draft' AND a.CreatedBy = @UserId THEN 1 ELSE 0 END AS BIT) AS CanGrantAccess,
        (SELECT COUNT(1) FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId) AS CollaboratorCount,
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
    @IsActive BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @Status NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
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
            DECLARE @IsCollab BIT = 0;
            IF EXISTS (
                SELECT 1 FROM dbo.CmsArticleCollaborators
                WHERE ArticleId = @ArticleId AND UserId = @UserId
            )
                SET @IsCollab = 1;

            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId AND @IsCollab = 0)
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
                ThumbnailUrl = @ThumbnailUrl,
                Caption = @Caption,
                AuthorName = @AuthorName,
                ReadTimeMinutes = @ReadTimeMinutes,
                RelatedProductIds = @RelatedProductIds,
                IsFeatured = @IsFeatured,
                [Status] = @Status,
                PublishedAt = @PublishedAt,
                IsActive = @IsActive,
                CreatedBy = ISNULL(CreatedBy, @UserId),
                UpdatedAt = SYSDATETIME()
            WHERE ArticleId = @ArticleId;

            IF @Status <> 'Draft'
                DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;
        END

        COMMIT TRANSACTION;

        DECLARE @DoneMsg NVARCHAR(200) = CASE
            WHEN @Status = 'Draft' THEN N'Đã lưu vào Kho lưu nháp cá nhân.'
            WHEN @Status = 'InVault' THEN N'Đã lưu bài viết vào Kho bài viết.'
            ELSE N'Đã cập nhật bài viết thành công.'
        END;

        SELECT @ArticleId AS SavedArticleId, @Slug AS SavedSlug, @DoneMsg AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_ChangeArticleStatus
    @UserId INT,
    @ArticleId INT,
    @NewStatus VARCHAR(20),
    @PublishedAt DATETIME2(0) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @NewStatus NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;

    DECLARE @CurrentStatus VARCHAR(20);
    DECLARE @OwnerId INT;
    SELECT @CurrentStatus = [Status], @OwnerId = CreatedBy
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @CurrentStatus IS NULL
        THROW 50006, N'Không tìm thấy bài viết.', 1;

    IF @CurrentStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
        THROW 51003, N'Chỉ chủ bài viết nháp mới được đẩy bài sang Kho.', 1;

    IF @NewStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
        THROW 51003, N'Chỉ tác giả gốc mới có thể chuyển bài về Kho lưu nháp cá nhân.', 1;

    IF @NewStatus = 'Published' AND @PublishedAt IS NULL
        SET @PublishedAt = SYSDATETIME();

    BEGIN TRANSACTION;

    UPDATE dbo.CmsArticles
    SET [Status] = @NewStatus,
        PublishedAt = CASE
            WHEN @NewStatus IN ('Published', 'Scheduled') THEN ISNULL(@PublishedAt, PublishedAt)
            ELSE PublishedAt
        END,
        UpdatedAt = SYSDATETIME()
    WHERE ArticleId = @ArticleId;

    IF @NewStatus <> 'Draft'
        DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;

    COMMIT TRANSACTION;

    SELECT @ArticleId AS ArticleId, @NewStatus AS UpdatedStatus, N'Đã cập nhật trạng thái bài viết.' AS Message;
END;
GO

PRINT N'Rollback completed: workflow SPs removed; request history and ContentVersion retained.';
GO
