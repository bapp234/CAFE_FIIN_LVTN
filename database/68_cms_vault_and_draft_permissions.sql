-- ============================================================================
-- 68_cms_vault_and_draft_permissions.sql
-- Nâng cấp Quy trình Kho lưu trữ (Vault) & Phân quyền Bản nháp cá nhân CMS
-- 1. Mở rộng CK_CmsArticles_Status: Draft, InVault, PendingReview, Scheduled, Published, Archived
-- 2. Bảng dbo.CmsArticleCollaborators: Cấp quyền đồng chỉnh sửa trong giai đoạn bản nháp (Draft)
-- 3. Bảo vệ quyền riêng tư bản nháp theo @UserId & quyền tác giả (CreatedBy)
-- ============================================================================

SET NOCOUNT ON;
GO

-- 1. Mở rộng ràng buộc trạng thái bài viết CK_CmsArticles_Status
IF EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = 'CK_CmsArticles_Status'
      AND parent_object_id = OBJECT_ID('dbo.CmsArticles')
)
BEGIN
    ALTER TABLE dbo.CmsArticles DROP CONSTRAINT CK_CmsArticles_Status;
END
GO

ALTER TABLE dbo.CmsArticles
ADD CONSTRAINT CK_CmsArticles_Status
CHECK ([Status] IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived'));
GO

-- Chuyển các bài viết mẫu (seed) không gắn CreatedBy từ 'Draft' sang 'InVault' (Kho bài viết)
UPDATE dbo.CmsArticles
SET [Status] = 'InVault'
WHERE [Status] = 'Draft' AND CreatedBy IS NULL;
GO

-- 2. Tạo bảng phân quyền đồng chỉnh sửa bản nháp (chỉ áp dụng khi bài đang ở trạng thái Draft)
IF OBJECT_ID('dbo.CmsArticleCollaborators', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsArticleCollaborators (
        ArticleId   INT          NOT NULL,
        UserId      INT          NOT NULL,
        GrantedBy   INT          NOT NULL,
        GrantedAt   DATETIME2(0) NOT NULL CONSTRAINT DF_CmsArticleCollaborators_GrantedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT PK_CmsArticleCollaborators PRIMARY KEY CLUSTERED (ArticleId, UserId),
        CONSTRAINT FK_CmsArticleCollaborators_Article FOREIGN KEY (ArticleId) REFERENCES dbo.CmsArticles(ArticleId) ON DELETE CASCADE,
        CONSTRAINT FK_CmsArticleCollaborators_User FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId),
        CONSTRAINT FK_CmsArticleCollaborators_GrantedBy FOREIGN KEY (GrantedBy) REFERENCES dbo.Users(UserId)
    );

    CREATE NONCLUSTERED INDEX IX_CmsArticleCollaborators_UserId
    ON dbo.CmsArticleCollaborators(UserId, ArticleId);

    PRINT N'-> Đã tạo bảng dbo.CmsArticleCollaborators.';
END
GO

-- 3. Cập nhật Dashboard: Không làm lộ bản nháp riêng tư của người viết khác
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetDashboardSummary
    @UserId INT,
    @Month  INT = NULL,
    @Year   INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    -- ResultSet 1: KPI Counters (TotalDraftArticles chỉ đếm nháp của chính @UserId hoặc được chia sẻ)
    SELECT
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] = 'Published' OR ([Status] = 'Scheduled' AND PublishedAt <= @Now)) AS TotalPublishedArticles,
        (SELECT COUNT(1)
         FROM dbo.CmsArticles a
         WHERE a.[Status] = 'Draft'
           AND (a.CreatedBy = @UserId OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId))
        ) AS TotalDraftArticles,
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] = 'Scheduled' AND PublishedAt > @Now) AS TotalScheduledArticles,
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] <> 'Draft' OR CreatedBy = @UserId) AS TotalArticles,
        (SELECT ISNULL(SUM(ViewCount), 0) FROM dbo.CmsArticles) AS TotalArticleViews,
        (SELECT COUNT(1) FROM dbo.CmsBanners WHERE IsActive = 1 AND (StartAt IS NULL OR StartAt <= @Now) AND (EndAt IS NULL OR EndAt >= @Now)) AS TotalActiveBanners,
        (SELECT COUNT(1) FROM dbo.CmsNewsletterSubscribers WHERE IsActive = 1) AS TotalActiveSubscribers,
        (SELECT COUNT(1) FROM dbo.CmsArticleCategories WHERE IsActive = 1) AS TotalCategories,
        (SELECT COUNT(1) FROM dbo.CmsStaticPages WHERE IsActive = 1) AS TotalStaticPages;

    -- ResultSet 2: Top 5 bài viết cập nhật gần đây (ẩn Draft của người khác)
    SELECT TOP 5
        a.ArticleId,
        a.Title,
        a.Slug,
        c.CategoryName,
        a.ThumbnailUrl,
        a.AuthorName,
        CASE
            WHEN a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now THEN 'Published'
            ELSE a.[Status]
        END AS [Status],
        a.[Status] AS StoredStatus,
        CASE
            WHEN a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now THEN 'Published'
            ELSE a.[Status]
        END AS EffectiveStatus,
        a.PublishedAt,
        a.ViewCount,
        a.CreatedBy,
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.[Status] <> 'Draft'
       OR a.CreatedBy = @UserId
       OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId)
    ORDER BY a.UpdatedAt DESC, a.ArticleId DESC;

    -- ResultSet 3: Top 5 email đăng ký nhận bản tin mới nhất
    SELECT TOP 5
        s.SubscriberId,
        s.Email,
        s.SourcePage,
        s.IsActive,
        s.SubscribedAt
    FROM dbo.CmsNewsletterSubscribers s
    ORDER BY s.SubscribedAt DESC, s.SubscriberId DESC;

    -- ResultSet 4: Thống kê số lượng bài viết theo Chuyên mục (không đếm nháp riêng tư của người khác)
    SELECT
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        COUNT(CASE WHEN a.[Status] <> 'Draft' OR a.CreatedBy = @UserId THEN a.ArticleId END) AS TotalArticles,
        SUM(CASE WHEN a.[Status] = 'Published' OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now) THEN 1 ELSE 0 END) AS PublishedArticles
    FROM dbo.CmsArticleCategories c
    LEFT JOIN dbo.CmsArticles a ON a.CategoryId = c.CategoryId
    GROUP BY c.CategoryId, c.CategoryName, c.CategorySlug
    ORDER BY c.CategoryId ASC;
END;
GO

-- 4. Cập nhật danh sách bài viết theo phân vùng (@Scope: MY_DRAFTS | VAULT | KANBAN)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticles
    @UserId        INT,
    @CategoryId    INT           = NULL,
    @Status        VARCHAR(20)   = NULL,
    @SearchKeyword NVARCHAR(100) = NULL,
    @Page          INT           = 1,
    @PageSize      INT           = 20,
    @Scope         VARCHAR(20)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Now DATETIME2(0) = SYSDATETIME();
    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 200 SET @PageSize = 20;
    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    DECLARE @TotalCount INT;

    SELECT @TotalCount = COUNT(1)
    FROM dbo.CmsArticles a
    WHERE (@CategoryId IS NULL OR a.CategoryId = @CategoryId)
      AND (@Status IS NULL OR a.[Status] = @Status)
      AND (
          (@Scope = 'MY_DRAFTS' AND a.[Status] = 'Draft' AND (
              a.CreatedBy = @UserId
              OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId)
          ))
          OR (@Scope = 'VAULT' AND a.[Status] <> 'Draft')
          OR (@Scope = 'KANBAN' AND a.[Status] IN ('PendingReview', 'Scheduled', 'Published', 'Archived'))
          OR (@Scope IS NULL AND (
              a.[Status] <> 'Draft'
              OR a.CreatedBy = @UserId
              OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId)
          ))
      )
      AND (
          @SearchKeyword IS NULL
          OR a.Title LIKE N'%' + @SearchKeyword + N'%'
          OR a.Slug LIKE '%' + @SearchKeyword + '%'
          OR a.AuthorName LIKE N'%' + @SearchKeyword + N'%'
      );

    -- Metadata phân trang
    SELECT
        @TotalCount AS TotalCount,
        @Page AS CurrentPage,
        @PageSize AS PageSize,
        CEILING(CAST(@TotalCount AS FLOAT) / @PageSize) AS TotalPages;

    -- Danh sách bài viết kèm cờ quyền sở hữu & chỉnh sửa
    SELECT
        a.ArticleId,
        a.Title,
        a.Slug,
        a.CategoryId,
        c.CategoryName,
        a.Summary,
        a.ThumbnailUrl,
        a.AuthorName,
        a.ReadTimeMinutes,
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
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    LEFT JOIN dbo.Users u ON u.UserId = a.CreatedBy
    WHERE (@CategoryId IS NULL OR a.CategoryId = @CategoryId)
      AND (@Status IS NULL OR a.[Status] = @Status)
      AND (
          (@Scope = 'MY_DRAFTS' AND a.[Status] = 'Draft' AND (
              a.CreatedBy = @UserId
              OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId)
          ))
          OR (@Scope = 'VAULT' AND a.[Status] <> 'Draft')
          OR (@Scope = 'KANBAN' AND a.[Status] IN ('PendingReview', 'Scheduled', 'Published', 'Archived'))
          OR (@Scope IS NULL AND (
              a.[Status] <> 'Draft'
              OR a.CreatedBy = @UserId
              OR EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators col WHERE col.ArticleId = a.ArticleId AND col.UserId = @UserId)
          ))
      )
      AND (
          @SearchKeyword IS NULL
          OR a.Title LIKE N'%' + @SearchKeyword + N'%'
          OR a.Slug LIKE '%' + @SearchKeyword + '%'
          OR a.AuthorName LIKE N'%' + @SearchKeyword + N'%'
      )
    ORDER BY a.UpdatedAt DESC, a.ArticleId DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 5. Chi tiết bài viết theo ID (Chặn xem bản nháp riêng tư của người khác)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticleById
    @UserId    INT,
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

    -- ResultSet 1: Chi tiết bài viết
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
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    LEFT JOIN dbo.Users u ON u.UserId = a.CreatedBy
    WHERE a.ArticleId = @ArticleId;

    -- ResultSet 2: Danh sách món ăn ERP được liên kết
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

-- 6. Lưu bài viết (Kiểm tra chặt quyền tác giả & đồng chỉnh sửa; tự hủy quyền sửa phụ khi đẩy vào Kho)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveArticle
    @UserId            INT,
    @ArticleId         INT           = NULL,
    @Title             NVARCHAR(255),
    @Slug              VARCHAR(255)  = NULL,
    @CategoryId        INT,
    @Summary           NVARCHAR(500),
    @PullQuote         NVARCHAR(500) = NULL,
    @Content           NVARCHAR(MAX),
    @ThumbnailUrl      NVARCHAR(500),
    @Caption           NVARCHAR(255) = NULL,
    @AuthorName        NVARCHAR(100) = NULL,
    @ReadTimeMinutes   INT           = 3,
    @RelatedProductIds VARCHAR(255)  = NULL,
    @IsFeatured        BIT           = 0,
    @Status            VARCHAR(20)   = 'Draft',
    @PublishedAt       DATETIME2(0)  = NULL,
    @IsActive          BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @Status NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
    BEGIN
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId)
    BEGIN
        THROW 50004, N'Chuyên mục bài viết không tồn tại.', 1;
    END

    -- Kiểm tra quyền chỉnh sửa khi cập nhật bài viết đã tồn tại
    IF @ArticleId IS NOT NULL AND @ArticleId > 0
    BEGIN
        DECLARE @OldStatus VARCHAR(20);
        DECLARE @OwnerId INT;

        SELECT @OldStatus = [Status], @OwnerId = CreatedBy
        FROM dbo.CmsArticles
        WHERE ArticleId = @ArticleId;

        IF @OldStatus IS NULL
        BEGIN
            THROW 50006, N'Bài viết không tồn tại.', 1;
        END

        IF @OldStatus = 'Draft'
        BEGIN
            DECLARE @IsCollab BIT = 0;
            IF EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId AND UserId = @UserId)
                SET @IsCollab = 1;

            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId AND @IsCollab = 0)
            BEGIN
                THROW 51002, N'Bạn không có quyền chỉnh sửa bản nháp này vì chưa được tác giả cấp quyền.', 1;
            END

            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId AND @Status <> 'Draft')
            BEGIN
                THROW 51003, N'Chỉ chủ bài viết nháp mới có quyền lưu chốt bài viết vào Kho.', 1;
            END
        END
        ELSE
        BEGIN
            -- Khi bài đã rời giai đoạn nháp (đã vào Kho hoặc lên Kanban): chỉ chính tác giả được sửa nội dung
            IF (@OwnerId IS NOT NULL AND @OwnerId <> @UserId)
            BEGIN
                THROW 51002, N'Bạn không có quyền chỉnh sửa bài viết của tác giả khác.', 1;
            END
        END
    END

    -- Tự động sinh Slug không trùng nếu chưa truyền hoặc bị trùng với bài khác
    IF @Slug IS NULL OR LEN(LTRIM(RTRIM(@Slug))) = 0
    BEGIN
        SET @Slug = LOWER(REPLACE(LTRIM(RTRIM(@Title)), ' ', '-'));
    END

    IF EXISTS (
        SELECT 1 FROM dbo.CmsArticles
        WHERE Slug = @Slug AND (@ArticleId IS NULL OR ArticleId <> @ArticleId)
    )
    BEGIN
        SET @Slug = LEFT(@Slug, 235) + '-' + FORMAT(SYSDATETIME(), 'HHmmss');
    END

    IF @Status = 'Published' AND @PublishedAt IS NULL
    BEGIN
        SET @PublishedAt = SYSDATETIME();
    END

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

            SET @ArticleId = SCOPE_IDENTITY();
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsArticles
            SET Title             = @Title,
                Slug              = @Slug,
                CategoryId        = @CategoryId,
                Summary           = @Summary,
                PullQuote         = @PullQuote,
                Content           = @Content,
                ThumbnailUrl      = ISNULL(@ThumbnailUrl, N''),
                Caption           = @Caption,
                AuthorName        = @AuthorName,
                ReadTimeMinutes   = @ReadTimeMinutes,
                RelatedProductIds = @RelatedProductIds,
                IsFeatured        = @IsFeatured,
                [Status]          = @Status,
                PublishedAt       = @PublishedAt,
                IsActive          = @IsActive,
                CreatedBy         = ISNULL(CreatedBy, @UserId),
                UpdatedAt         = SYSDATETIME()
            WHERE ArticleId = @ArticleId;

            -- Khi bài viết được chuyển khỏi trạng thái Draft sang Kho (InVault), xóa toàn bộ quyền sửa nháp tạm thời
            IF @Status <> 'Draft'
            BEGIN
                DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;
            END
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

-- 7. Xóa bài viết (Chỉ chủ bài viết mới xóa được bản nháp hoặc bài viết của mình)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeleteArticle
    @UserId    INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @OwnerId INT;
    SELECT @OwnerId = CreatedBy FROM dbo.CmsArticles WHERE ArticleId = @ArticleId;

    IF @OwnerId IS NOT NULL AND @OwnerId <> @UserId
    BEGIN
        THROW 51004, N'Chỉ tác giả sở hữu bài viết mới có quyền xóa bài viết này.', 1;
    END

    DELETE FROM dbo.CmsArticles WHERE ArticleId = @ArticleId;
    SELECT @ArticleId AS DeletedArticleId, N'Đã xóa bài viết thành công.' AS Message;
END;
GO

-- 8. Đổi trạng thái bài viết (Hỗ trợ rút bài từ Kho InVault lên Kanban PendingReview & điều phối Kanban)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_ChangeArticleStatus
    @UserId      INT,
    @ArticleId   INT,
    @NewStatus   VARCHAR(20),
    @PublishedAt DATETIME2(0) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @NewStatus NOT IN ('Draft', 'InVault', 'PendingReview', 'Scheduled', 'Published', 'Archived')
    BEGIN
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;
    END

    DECLARE @CurrentStatus VARCHAR(20);
    DECLARE @OwnerId INT;
    SELECT @CurrentStatus = [Status], @OwnerId = CreatedBy
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @CurrentStatus IS NULL
    BEGIN
        THROW 50006, N'Không tìm thấy bài viết.', 1;
    END

    -- Bản nháp cá nhân chỉ chủ bài viết mới được đẩy sang Kho (InVault)
    IF @CurrentStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
    BEGIN
        THROW 51003, N'Chỉ chủ bài viết nháp mới được chuyển bài nháp vào Kho.', 1;
    END

    -- Chỉ chủ bài viết mới được rút bài về lại Kho lưu nháp cá nhân (Draft)
    IF @NewStatus = 'Draft' AND @OwnerId IS NOT NULL AND @OwnerId <> @UserId
    BEGIN
        THROW 51003, N'Chỉ tác giả gốc mới có thể chuyển bài về Kho lưu nháp cá nhân.', 1;
    END

    IF @NewStatus = 'Published' AND @PublishedAt IS NULL
    BEGIN
        SET @PublishedAt = SYSDATETIME();
    END

    BEGIN TRANSACTION;

    UPDATE dbo.CmsArticles
    SET [Status]    = @NewStatus,
        PublishedAt = CASE WHEN @NewStatus IN ('Published', 'Scheduled') THEN ISNULL(@PublishedAt, PublishedAt) ELSE PublishedAt END,
        UpdatedAt   = SYSDATETIME()
    WHERE ArticleId = @ArticleId;

    -- Khi rời khỏi giai đoạn Draft (ví dụ đẩy vào Kho), thu hồi quyền đồng chỉnh sửa nháp
    IF @NewStatus <> 'Draft'
    BEGIN
        DELETE FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArticleId;
    END

    COMMIT TRANSACTION;

    SELECT @ArticleId AS ArticleId, @NewStatus AS UpdatedStatus, N'Đã cập nhật trạng thái bài viết.' AS Message;
END;
GO

-- 9. Lấy danh sách đồng chỉnh sửa của 1 bài nháp + Danh sách nhân sự đủ điều kiện cấp quyền
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticleCollaborators
    @UserId    INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @OwnerId INT;
    DECLARE @Status VARCHAR(20);

    SELECT @OwnerId = CreatedBy, @Status = [Status]
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @Status IS NULL
    BEGIN
        THROW 50006, N'Không tìm thấy bài viết.', 1;
    END

    IF @OwnerId IS NULL OR @OwnerId <> @UserId
    BEGIN
        THROW 51005, N'Chỉ tác giả gốc của bài nháp mới có quyền quản lý cấp quyền chỉnh sửa.', 1;
    END

    -- ResultSet 1: Danh sách người dùng đang được cấp quyền sửa bài nháp này
    SELECT
        col.ArticleId,
        col.UserId,
        u.Username,
        u.FullName,
        u.Email,
        col.GrantedAt
    FROM dbo.CmsArticleCollaborators col
    JOIN dbo.Users u ON u.UserId = col.UserId
    WHERE col.ArticleId = @ArticleId
    ORDER BY col.GrantedAt DESC;

    -- ResultSet 2: Danh sách nhân sự có quyền CMS_MANAGE (trừ chủ bài viết và người đã được cấp)
    SELECT DISTINCT
        u.UserId,
        u.Username,
        u.FullName,
        u.Email
    FROM dbo.Users u
    JOIN dbo.UserRoles ur ON ur.UserId = u.UserId
    JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
    JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
    WHERE u.IsActive = 1
      AND p.PermissionCode = 'CMS_MANAGE'
      AND u.UserId <> @UserId
      AND NOT EXISTS (
          SELECT 1 FROM dbo.CmsArticleCollaborators col
          WHERE col.ArticleId = @ArticleId AND col.UserId = u.UserId
      )
    ORDER BY u.FullName ASC;
END;
GO

-- 10. Cấp quyền đồng chỉnh sửa bản nháp (Chỉ tác giả & chỉ khi bài đang ở trạng thái Draft)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GrantArticleCollaborator
    @UserId       INT,
    @ArticleId    INT,
    @TargetUserId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @OwnerId INT;
    DECLARE @Status VARCHAR(20);

    SELECT @OwnerId = CreatedBy, @Status = [Status]
    FROM dbo.CmsArticles
    WHERE ArticleId = @ArticleId;

    IF @Status IS NULL
    BEGIN
        THROW 50006, N'Không tìm thấy bài viết.', 1;
    END

    IF @OwnerId IS NULL OR @OwnerId <> @UserId
    BEGIN
        THROW 51005, N'Chỉ tác giả của bài viết mới có quyền cấp quyền chỉnh sửa.', 1;
    END

    IF @Status <> 'Draft'
    BEGIN
        THROW 51006, N'Chỉ được cấp quyền chỉnh sửa khi bài viết đang ở giai đoạn bản nháp. Bài viết đã lưu vào Kho không cần cấp quyền nữa.', 1;
    END

    IF @TargetUserId = @UserId
    BEGIN
        THROW 51007, N'Bạn đã là tác giả sở hữu bài nháp này.', 1;
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE UserId = @TargetUserId AND IsActive = 1)
    BEGIN
        THROW 51008, N'Tài khoản người nhận quyền không tồn tại hoặc đã ngưng hoạt động.', 1;
    END

    IF NOT EXISTS (
        SELECT 1 FROM dbo.CmsArticleCollaborators
        WHERE ArticleId = @ArticleId AND UserId = @TargetUserId
    )
    BEGIN
        INSERT INTO dbo.CmsArticleCollaborators (ArticleId, UserId, GrantedBy, GrantedAt)
        VALUES (@ArticleId, @TargetUserId, @UserId, SYSDATETIME());
    END

    SELECT @ArticleId AS ArticleId, @TargetUserId AS TargetUserId, N'Đã cấp quyền đồng chỉnh sửa bản nháp.' AS Message;
END;
GO

-- 11. Thu hồi quyền đồng chỉnh sửa bản nháp
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_RevokeArticleCollaborator
    @UserId       INT,
    @ArticleId    INT,
    @TargetUserId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @OwnerId INT;
    SELECT @OwnerId = CreatedBy FROM dbo.CmsArticles WHERE ArticleId = @ArticleId;

    IF @OwnerId IS NULL OR @OwnerId <> @UserId
    BEGIN
        THROW 51005, N'Chỉ tác giả của bài viết mới có quyền thu hồi quyền chỉnh sửa.', 1;
    END

    DELETE FROM dbo.CmsArticleCollaborators
    WHERE ArticleId = @ArticleId AND UserId = @TargetUserId;

    SELECT @ArticleId AS ArticleId, @TargetUserId AS TargetUserId, N'Đã thu hồi quyền chỉnh sửa bản nháp.' AS Message;
END;
GO

PRINT N'=== HOÀN TẤT NÂNG CẤP KHO CMS & PHÂN QUYỀN BẢN NHÁP (SCRIPT 68) ===';
GO
