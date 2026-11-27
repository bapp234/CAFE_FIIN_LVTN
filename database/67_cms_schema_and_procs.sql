USE [CoffeeShopDB];
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- =======================================================================================
-- SCRIPT 67: PHÂN HỆ NỘI DUNG CMS (WEBSITE / LANDING / TRANG TĨNH / QUẢN TRỊ BÀI VIẾT)
-- CHUẨN KIẾN TRÚC STORED PROCEDURES ĐÓNG GÓI TOÀN BỘ TRUY VẤN - BẢO MẬT RBAC CMS_MANAGE
-- LIÊN KẾT DỮ LIỆU CHÉO ERP (PRODUCTS), HRM (BRANCHES), CRM (VOUCHERS) KHÔNG NHÂN BẢN
-- =======================================================================================

-- =======================================================================================
-- PHẦN 1: TẠO 5 BẢNG CƠ SỞ DỮ LIỆU CHÍNH CỦA CMS
-- =======================================================================================

-- 1. Bảng Quản lý Banner & Marquee theo từng khu vực
IF OBJECT_ID('dbo.CmsBanners', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsBanners (
        BannerId         INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        BannerArea       VARCHAR(30)       NOT NULL, -- 'LANDING_HERO' | 'LANDING_MARQUEE' | 'HOME_SLIDER' | 'HOME_PAIRING_BANNER'
        BannerType       VARCHAR(20)       NOT NULL CONSTRAINT DF_CmsBanners_Type DEFAULT ('IMAGE'), -- 'IMAGE' | 'MARQUEE_TEXT' | 'VIDEO'
        Title            NVARCHAR(200)     NOT NULL,
        Subtitle         NVARCHAR(300)     NULL,
        [Description]    NVARCHAR(500)     NULL,
        ContentText      NVARCHAR(MAX)     NULL, -- Câu chữ chạy Marquee hoặc slogan hiển thị
        ImageUrl         NVARCHAR(500)     NULL, -- Đường dẫn ảnh Desktop (/assets/images/... hoặc /mon/...)
        MobileImageUrl   NVARCHAR(500)     NULL, -- Đường dẫn ảnh Mobile tối ưu responsive
        TargetUrl        NVARCHAR(500)     NULL, -- Đường dẫn điều hướng (/uu-dai, /thuc-don, link ngoài)
        RelatedProductId INT               NULL, -- Tham chiếu sang dbo.Products (ERP) cho banner Pairing/Món ăn
        DisplayOrder     INT               NOT NULL CONSTRAINT DF_CmsBanners_Order DEFAULT (0),
        StartAt          DATETIME2(0)      NULL, -- Hẹn giờ bắt đầu hiển thị
        EndAt            DATETIME2(0)      NULL, -- Hẹn giờ kết thúc hiển thị
        IsActive         BIT               NOT NULL CONSTRAINT DF_CmsBanners_IsActive DEFAULT (1),
        CreatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsBanners_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsBanners_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT CK_CmsBanners_Area CHECK (BannerArea IN ('LANDING_HERO', 'LANDING_MARQUEE', 'HOME_SLIDER', 'HOME_PAIRING_BANNER')),
        CONSTRAINT CK_CmsBanners_Type CHECK (BannerType IN ('IMAGE', 'MARQUEE_TEXT', 'VIDEO')),
        CONSTRAINT FK_CmsBanners_Products FOREIGN KEY (RelatedProductId) REFERENCES dbo.Products(ProductId) ON DELETE SET NULL
    );

    CREATE NONCLUSTERED INDEX IX_CmsBanners_Area_Active_Order 
    ON dbo.CmsBanners(BannerArea, IsActive, DisplayOrder)
    INCLUDE (Title, Subtitle, ImageUrl, TargetUrl, StartAt, EndAt);

    PRINT N'-> Đã tạo bảng dbo.CmsBanners.';
END
ELSE
BEGIN
    PRINT N'-> Bảng dbo.CmsBanners đã tồn tại.';
END
GO

-- 2. Bảng Danh mục chuyên mục bài viết
IF OBJECT_ID('dbo.CmsArticleCategories', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsArticleCategories (
        CategoryId       INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        CategoryName     NVARCHAR(100)     NOT NULL UNIQUE,
        CategorySlug     VARCHAR(100)      NOT NULL UNIQUE,
        [Description]    NVARCHAR(300)     NULL,
        DisplayOrder     INT               NOT NULL CONSTRAINT DF_CmsArticleCat_Order DEFAULT (0),
        IsActive         BIT               NOT NULL CONSTRAINT DF_CmsArticleCat_IsActive DEFAULT (1),
        CreatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsArticleCat_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsArticleCat_UpdatedAt DEFAULT (SYSDATETIME())
    );

    PRINT N'-> Đã tạo bảng dbo.CmsArticleCategories.';
END
ELSE
BEGIN
    PRINT N'-> Bảng dbo.CmsArticleCategories đã tồn tại.';
END
GO

-- 3. Bảng Nội dung bài viết (Tin tức, Văn hóa, Nghệ thuật pha chế, Sự kiện)
IF OBJECT_ID('dbo.CmsArticles', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsArticles (
        ArticleId        INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        Title            NVARCHAR(255)     NOT NULL,
        Slug             VARCHAR(255)      NOT NULL UNIQUE,
        CategoryId       INT               NOT NULL,
        Summary          NVARCHAR(500)     NOT NULL,
        PullQuote        NVARCHAR(500)     NULL, -- Đoạn trích dẫn nổi bật phong cách Editorial
        Content          NVARCHAR(MAX)     NOT NULL, -- Nội dung bài viết (Rich text / HTML)
        ThumbnailUrl     NVARCHAR(500)     NOT NULL,
        Caption          NVARCHAR(255)     NULL, -- Chú thích ảnh bài viết
        AuthorName       NVARCHAR(100)     NOT NULL CONSTRAINT DF_CmsArticles_Author DEFAULT (N'Fiin Coffee Editorial'),
        ReadTimeMinutes  INT               NOT NULL CONSTRAINT DF_CmsArticles_ReadTime DEFAULT (3),
        RelatedProductIds VARCHAR(255)     NULL, -- Danh sách ProductId tham chiếu ERP phân cách bằng dấu phẩy (vd: '1,2,5')
        IsFeatured       BIT               NOT NULL CONSTRAINT DF_CmsArticles_IsFeatured DEFAULT (0),
        [Status]         VARCHAR(20)       NOT NULL CONSTRAINT DF_CmsArticles_Status DEFAULT ('Draft'), -- 'Draft' | 'Scheduled' | 'Published' | 'Archived'
        PublishedAt      DATETIME2(0)      NULL, -- Thời gian xuất bản (hoặc hẹn giờ xuất bản)
        IsActive         BIT               NOT NULL CONSTRAINT DF_CmsArticles_IsActive DEFAULT (1),
        ViewCount        INT               NOT NULL CONSTRAINT DF_CmsArticles_ViewCount DEFAULT (0),
        CreatedBy        INT               NULL,
        CreatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsArticles_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsArticles_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT CK_CmsArticles_Status CHECK ([Status] IN ('Draft', 'Scheduled', 'Published', 'Archived')),
        CONSTRAINT FK_CmsArticles_Categories FOREIGN KEY (CategoryId) REFERENCES dbo.CmsArticleCategories(CategoryId),
        CONSTRAINT FK_CmsArticles_Users FOREIGN KEY (CreatedBy) REFERENCES dbo.Users(UserId) ON DELETE SET NULL
    );

    CREATE NONCLUSTERED INDEX IX_CmsArticles_Status_PublishedAt
    ON dbo.CmsArticles([Status], PublishedAt, IsActive)
    INCLUDE (ArticleId, Title, Slug, CategoryId, ThumbnailUrl, ViewCount);

    CREATE NONCLUSTERED INDEX IX_CmsArticles_Category
    ON dbo.CmsArticles(CategoryId, [Status]);

    PRINT N'-> Đã tạo bảng dbo.CmsArticles.';
END
ELSE
BEGIN
    PRINT N'-> Bảng dbo.CmsArticles đã tồn tại.';
END
GO

-- 4. Bảng Trang tĩnh & Cấu hình JSON đặc thù (Chính sách, Footer, Album 3D)
IF OBJECT_ID('dbo.CmsStaticPages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsStaticPages (
        PageId           INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        PageCode         VARCHAR(50)       NOT NULL UNIQUE, -- 'ORDER_POLICY' | 'PRIVACY_POLICY' | 'FOOTER_INFO' | 'LANDING_3D_ALBUM'
        Title            NVARCHAR(200)     NOT NULL,
        Summary          NVARCHAR(500)     NULL,
        ContentText      NVARCHAR(MAX)     NULL, -- Văn bản quy chế/chính sách dạng HTML/Text
        ContentJson      NVARCHAR(MAX)     NULL, -- Cấu hình dữ liệu phức tạp dạng JSON (Album 3D, Footer metadata)
        IsActive         BIT               NOT NULL CONSTRAINT DF_CmsStaticPages_IsActive DEFAULT (1),
        UpdatedBy        INT               NULL,
        CreatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsStaticPages_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsStaticPages_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT CK_CmsStaticPages_Json CHECK (ContentJson IS NULL OR ISJSON(ContentJson) = 1),
        CONSTRAINT FK_CmsStaticPages_Users FOREIGN KEY (UpdatedBy) REFERENCES dbo.Users(UserId) ON DELETE SET NULL
    );

    PRINT N'-> Đã tạo bảng dbo.CmsStaticPages.';
END
ELSE
BEGIN
    PRINT N'-> Bảng dbo.CmsStaticPages đã tồn tại.';
END
GO

-- 5. Bảng Lưu trữ Email Khách hàng Đăng ký nhận Bản tin (Newsletter)
IF OBJECT_ID('dbo.CmsNewsletterSubscribers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsNewsletterSubscribers (
        SubscriberId     INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        Email            VARCHAR(255)      NOT NULL UNIQUE,
        SourcePage       NVARCHAR(100)     NOT NULL CONSTRAINT DF_CmsNewsletter_Source DEFAULT ('LANDING'),
        IsActive         BIT               NOT NULL CONSTRAINT DF_CmsNewsletter_IsActive DEFAULT (1),
        SubscribedAt     DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsNewsletter_SubscribedAt DEFAULT (SYSDATETIME()),
        UnsubscribedAt   DATETIME2(0)      NULL
    );

    CREATE NONCLUSTERED INDEX IX_CmsNewsletter_Email_Active 
    ON dbo.CmsNewsletterSubscribers(Email, IsActive);

    PRINT N'-> Đã tạo bảng dbo.CmsNewsletterSubscribers.';
END
ELSE
BEGIN
    PRINT N'-> Bảng dbo.CmsNewsletterSubscribers đã tồn tại.';
END
GO


-- =======================================================================================
-- PHẦN 2: THỦ TỤC TRUY VẤN CÔNG KHAI CHO WEBSITE & KHÁCH HÀNG (PUBLIC APIS)
-- =======================================================================================

-- 1. Lấy danh sách Banner/Marquee đang hoạt động theo khu vực
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetBanners
    @Area VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    SELECT 
        b.BannerId,
        b.BannerArea,
        b.BannerType,
        b.Title,
        b.Subtitle,
        b.[Description],
        b.ContentText,
        b.ImageUrl,
        b.MobileImageUrl,
        b.TargetUrl,
        b.RelatedProductId,
        p.ProductName AS RelatedProductName,
        p.ProductCode AS RelatedProductCode,
        p.ImageUrl    AS RelatedProductImageUrl,
        ISNULL((
            SELECT MIN(pv.BasePrice) 
            FROM dbo.ProductVariants pv 
            WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1
        ), 0) AS RelatedProductBasePrice,
        b.DisplayOrder,
        b.StartAt,
        b.EndAt,
        b.IsActive
    FROM dbo.CmsBanners b
    LEFT JOIN dbo.Products p ON p.ProductId = b.RelatedProductId
    WHERE b.IsActive = 1
      AND (@Area IS NULL OR b.BannerArea = @Area)
      AND (b.StartAt IS NULL OR b.StartAt <= @Now)
      AND (b.EndAt IS NULL OR b.EndAt >= @Now)
    ORDER BY b.DisplayOrder ASC, b.BannerId ASC;
END;
GO

-- 2. Lấy danh sách Chuyên mục bài viết kèm thống kê số bài đã xuất bản
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetArticleCategories
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    SELECT 
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        c.[Description],
        c.DisplayOrder,
        c.IsActive,
        COUNT(a.ArticleId) AS PublishedArticleCount
    FROM dbo.CmsArticleCategories c
    LEFT JOIN dbo.CmsArticles a ON a.CategoryId = c.CategoryId 
      AND a.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      )
    WHERE c.IsActive = 1
    GROUP BY 
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        c.[Description],
        c.DisplayOrder,
        c.IsActive
    ORDER BY c.DisplayOrder ASC, c.CategoryId ASC;
END;
GO

-- 3. Lấy danh sách Bài viết công khai (Tự động nhận diện bài Scheduled đã đến giờ)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetArticles
    @CategorySlug  VARCHAR(100)  = NULL,
    @IsFeatured    BIT           = NULL,
    @SearchKeyword NVARCHAR(100) = NULL,
    @Page          INT           = 1,
    @PageSize      INT           = 10
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();
    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 50 SET @PageSize = 10;
    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    DECLARE @TotalCount INT;

    SELECT @TotalCount = COUNT(1)
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      )
      AND (@CategorySlug IS NULL OR c.CategorySlug = @CategorySlug)
      AND (@IsFeatured IS NULL OR a.IsFeatured = @IsFeatured)
      AND (
          @SearchKeyword IS NULL 
          OR a.Title LIKE N'%' + @SearchKeyword + N'%'
          OR a.Summary LIKE N'%' + @SearchKeyword + N'%'
          OR a.AuthorName LIKE N'%' + @SearchKeyword + N'%'
      );

    -- Trả về bảng thông tin phân trang
    SELECT 
        @TotalCount AS TotalCount,
        @Page AS CurrentPage,
        @PageSize AS PageSize,
        CEILING(CAST(@TotalCount AS FLOAT) / @PageSize) AS TotalPages;

    -- Trả về danh sách bài viết
    SELECT 
        a.ArticleId,
        a.Title,
        a.Slug,
        a.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        a.Summary,
        a.PullQuote,
        a.ThumbnailUrl,
        a.Caption,
        a.AuthorName,
        a.ReadTimeMinutes,
        a.IsFeatured,
        'Published' AS [Status], -- Tự động chuẩn hóa hiển thị ra ngoài là Published
        ISNULL(a.PublishedAt, a.CreatedAt) AS PublishedAt,
        a.ViewCount,
        a.CreatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      )
      AND (@CategorySlug IS NULL OR c.CategorySlug = @CategorySlug)
      AND (@IsFeatured IS NULL OR a.IsFeatured = @IsFeatured)
      AND (
          @SearchKeyword IS NULL 
          OR a.Title LIKE N'%' + @SearchKeyword + N'%'
          OR a.Summary LIKE N'%' + @SearchKeyword + N'%'
          OR a.AuthorName LIKE N'%' + @SearchKeyword + N'%'
      )
    ORDER BY a.IsFeatured DESC, ISNULL(a.PublishedAt, a.CreatedAt) DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 4. Lấy chi tiết bài viết theo Slug (Tăng ViewCount & Tham chiếu Món ăn ERP từ RelatedProductIds)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetArticleBySlug
    @Slug VARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    -- 1. Cập nhật lượt xem bài viết (chỉ tính khi cả bài viết và chuyên mục đang hiển thị)
    UPDATE a
    SET a.ViewCount = a.ViewCount + 1
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.Slug = @Slug
      AND a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      );

    -- 2. ResultSet 1: Thông tin chi tiết bài viết
    DECLARE @RelatedProductIds VARCHAR(255);

    SELECT 
        a.ArticleId,
        a.Title,
        a.Slug,
        a.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        a.Summary,
        a.PullQuote,
        a.Content,
        a.ThumbnailUrl,
        a.Caption,
        a.AuthorName,
        a.ReadTimeMinutes,
        a.RelatedProductIds,
        a.IsFeatured,
        'Published' AS [Status],
        ISNULL(a.PublishedAt, a.CreatedAt) AS PublishedAt,
        a.ViewCount,
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.Slug = @Slug
      AND a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      );

    -- Lấy RelatedProductIds của bài viết này để nạp danh sách món liên quan
    SELECT @RelatedProductIds = a.RelatedProductIds
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.Slug = @Slug
      AND a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      );

    -- 3. ResultSet 2: Dữ liệu món ăn liên quan từ ERP (không nhân bản bảng món ăn)
    IF @RelatedProductIds IS NOT NULL AND LEN(LTRIM(RTRIM(@RelatedProductIds))) > 0
    BEGIN
        SELECT 
            p.ProductId,
            p.ProductCode,
            p.ProductName,
            p.[Description],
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
        )
          AND p.IsActive = 1;
    END
    ELSE
    BEGIN
        -- Trả về kết quả rỗng nếu bài viết không gán món liên quan
        SELECT TOP 0 
            CAST(NULL AS INT) AS ProductId,
            CAST(NULL AS VARCHAR(20)) AS ProductCode,
            CAST(NULL AS NVARCHAR(150)) AS ProductName,
            CAST(NULL AS NVARCHAR(500)) AS [Description],
            CAST(NULL AS NVARCHAR(255)) AS ImageUrl,
            CAST(NULL AS DECIMAL(18,2)) AS BasePrice;
    END
END;
GO

-- 5. Lấy nội dung Trang tĩnh & Cấu hình theo PageCode
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetStaticPage
    @PageCode VARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        PageId,
        PageCode,
        Title,
        Summary,
        ContentText,
        ContentJson,
        IsActive,
        UpdatedAt
    FROM dbo.CmsStaticPages
    WHERE PageCode = @PageCode AND IsActive = 1;
END;
GO

-- 6. SP Tổng hợp dữ liệu cho Footer (Không gọi rời rạc - Gom Footer Info, Chi nhánh HRM, Món đặc trưng ERP)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetFooterData
AS
BEGIN
    SET NOCOUNT ON;

    -- ResultSet 1: Thông tin liên hệ cơ bản từ CmsStaticPages ('FOOTER_INFO')
    SELECT 
        PageCode,
        Title,
        Summary,
        ContentText,
        ContentJson
    FROM dbo.CmsStaticPages
    WHERE PageCode = 'FOOTER_INFO' AND IsActive = 1;

    -- ResultSet 2: Top chi nhánh đang hoạt động từ dbo.Branches (HRM)
    SELECT TOP 4
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address,
        b.PhoneNumber
    FROM dbo.Branches b
    WHERE b.IsActive = 1
    ORDER BY b.BranchId ASC;

    -- ResultSet 3: Top món đồ uống nổi bật từ dbo.Products (ERP)
    SELECT TOP 5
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
    WHERE p.IsActive = 1
    ORDER BY p.ProductId ASC;
END;
GO

-- 7. Đăng ký email nhận Bản tin (Newsletter Subscriber) - Xử lý chống trùng lặp & Idempotent
CREATE OR ALTER PROCEDURE dbo.sp_CMS_SubscribeNewsletter
    @Email      VARCHAR(255),
    @SourcePage NVARCHAR(100) = 'LANDING'
AS
BEGIN
    SET NOCOUNT ON;
    SET @Email = LOWER(LTRIM(RTRIM(@Email)));

    -- Kiểm tra định dạng email cơ bản
    IF @Email NOT LIKE '%_@__%.__%'
    BEGIN
        THROW 50001, N'Địa chỉ email không đúng định dạng.', 1;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM dbo.CmsNewsletterSubscribers WHERE Email = @Email)
        BEGIN
            -- Nếu đã có nhưng đang Inactive -> Kích hoạt lại
            UPDATE dbo.CmsNewsletterSubscribers
            SET IsActive = 1,
                SourcePage = @SourcePage,
                SubscribedAt = SYSDATETIME(),
                UnsubscribedAt = NULL
            WHERE Email = @Email;

            COMMIT TRANSACTION;

            SELECT 
                SubscriberId,
                Email,
                SourcePage,
                IsActive,
                SubscribedAt,
                N'Chào mừng bạn trở lại! Email của bạn đã được kích hoạt nhận bản tin.' AS Message
            FROM dbo.CmsNewsletterSubscribers
            WHERE Email = @Email;
        END
        ELSE
        BEGIN
            -- Đăng ký mới
            INSERT INTO dbo.CmsNewsletterSubscribers (Email, SourcePage, IsActive, SubscribedAt)
            VALUES (@Email, @SourcePage, 1, SYSDATETIME());

            DECLARE @NewId INT = SCOPE_IDENTITY();
            COMMIT TRANSACTION;

            SELECT 
                SubscriberId,
                Email,
                SourcePage,
                IsActive,
                SubscribedAt,
                N'Cảm ơn bạn đã đăng ký nhận bản tin từ Fiin Coffee!' AS Message
            FROM dbo.CmsNewsletterSubscribers
            WHERE SubscriberId = @NewId;
        END
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- 8. SP TỔNG HỢP TOÀN DIỆN CHO TRANG LANDING (dbo.sp_CMS_GetPublicLandingData)
-- Giúp Backend/Frontend tải trọn vẹn toàn bộ Landing Page trong duy nhất 1 Request
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetPublicLandingData
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    -- ResultSet 1: Banner chính Hero (LANDING_HERO)
    SELECT 
        BannerId,
        BannerArea,
        BannerType,
        Title,
        Subtitle,
        [Description],
        ImageUrl,
        MobileImageUrl,
        TargetUrl,
        DisplayOrder
    FROM dbo.CmsBanners
    WHERE BannerArea = 'LANDING_HERO'
      AND IsActive = 1
      AND (StartAt IS NULL OR StartAt <= @Now)
      AND (EndAt IS NULL OR EndAt >= @Now)
    ORDER BY DisplayOrder ASC, BannerId ASC;

    -- ResultSet 2: Dải câu chữ chạy Marquee (LANDING_MARQUEE)
    SELECT 
        BannerId,
        Title,
        ContentText,
        DisplayOrder
    FROM dbo.CmsBanners
    WHERE BannerArea = 'LANDING_MARQUEE'
      AND IsActive = 1
      AND (StartAt IS NULL OR StartAt <= @Now)
      AND (EndAt IS NULL OR EndAt >= @Now)
    ORDER BY DisplayOrder ASC, BannerId ASC;

    -- ResultSet 3: Cấu hình Cuốn Album 3D (LANDING_3D_ALBUM: Chapters, Photos, Notes, Facts)
    SELECT 
        PageCode,
        Title,
        Summary,
        ContentJson
    FROM dbo.CmsStaticPages
    WHERE PageCode = 'LANDING_3D_ALBUM' AND IsActive = 1;

    -- ResultSet 4: Top 4 bài viết xuất bản mới nhất / Nổi bật cho Landing News
    SELECT TOP 4
        a.ArticleId,
        a.Title,
        a.Slug,
        c.CategoryName,
        c.CategorySlug,
        a.Summary,
        a.PullQuote,
        a.ThumbnailUrl,
        a.Caption,
        a.AuthorName,
        a.ReadTimeMinutes,
        a.IsFeatured,
        ISNULL(a.PublishedAt, a.CreatedAt) AS PublishedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.IsActive = 1
      AND c.IsActive = 1
      AND (
          a.[Status] = 'Published' 
          OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now)
      )
    ORDER BY a.IsFeatured DESC, ISNULL(a.PublishedAt, a.CreatedAt) DESC;

    -- ResultSet 5: Footer & Hệ sinh thái (Footer Info + Top 4 Chi nhánh HRM + Top 5 Món đặc trưng ERP)
    SELECT 
        p.PageCode,
        p.Title,
        p.ContentJson
    FROM dbo.CmsStaticPages p
    WHERE p.PageCode = 'FOOTER_INFO' AND p.IsActive = 1;

    SELECT TOP 4
        b.BranchId,
        b.BranchName,
        b.Address,
        b.PhoneNumber
    FROM dbo.Branches b
    WHERE b.IsActive = 1
    ORDER BY b.BranchId ASC;

    SELECT TOP 5
        pr.ProductId,
        pr.ProductName,
        pr.ImageUrl,
        ISNULL((
            SELECT MIN(pv.BasePrice) 
            FROM dbo.ProductVariants pv 
            WHERE pv.ProductId = pr.ProductId AND pv.IsActive = 1
        ), 0) AS BasePrice
    FROM dbo.Products pr
    WHERE pr.IsActive = 1
    ORDER BY pr.ProductId ASC;
END;
GO


-- =======================================================================================
-- PHẦN 3: THỦ TỤC QUẢN TRỊ ADMIN BACK-OFFICE (BẢO MẬT VỚI QUYỀN CMS_MANAGE)
-- =======================================================================================

-- Helper kiểm tra quyền CMS_MANAGE nội bộ
-- Quyền CMS_MANAGE từ dbo.Permissions gán cho Admin, Marketing, StoreManager
IF OBJECT_ID('dbo.sp_CMS_Helper_CheckManagePermission', 'P') IS NULL
    EXEC('CREATE PROCEDURE dbo.sp_CMS_Helper_CheckManagePermission AS RETURN 0;');
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Helper_CheckManagePermission
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @UserId IS NULL
    BEGIN
        THROW 51000, N'Lỗi bảo mật: Vui lòng cung cấp mã người dùng (@UserId).', 1;
    END

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.UserRoles ur
        JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
        JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
        WHERE ur.UserId = @UserId 
          AND p.PermissionCode = 'CMS_MANAGE'
    )
    BEGIN
        THROW 51000, N'Lỗi bảo mật: Tài khoản của bạn không có quyền quản lý nội dung website (CMS_MANAGE).', 1;
    END
END;
GO

-- 1. SP DASHBOARD TỔNG QUAN ADMIN (dbo.sp_CMS_Admin_GetDashboardSummary)
-- Cung cấp trọn bộ số liệu KPI & danh sách gần đây trong 1 lần gọi
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetDashboardSummary
    @UserId INT,
    @Month  INT = NULL,
    @Year   INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    -- ResultSet 1: Thẻ chỉ số tổng quan (KPI Counters)
    SELECT 
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] = 'Published' OR ([Status] = 'Scheduled' AND PublishedAt <= @Now)) AS TotalPublishedArticles,
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] = 'Draft') AS TotalDraftArticles,
        (SELECT COUNT(1) FROM dbo.CmsArticles WHERE [Status] = 'Scheduled' AND PublishedAt > @Now) AS TotalScheduledArticles,
        (SELECT COUNT(1) FROM dbo.CmsArticles) AS TotalArticles,
        (SELECT ISNULL(SUM(ViewCount), 0) FROM dbo.CmsArticles) AS TotalArticleViews,
        (SELECT COUNT(1) FROM dbo.CmsBanners WHERE IsActive = 1 AND (StartAt IS NULL OR StartAt <= @Now) AND (EndAt IS NULL OR EndAt >= @Now)) AS TotalActiveBanners,
        (SELECT COUNT(1) FROM dbo.CmsNewsletterSubscribers WHERE IsActive = 1) AS TotalActiveSubscribers,
        (SELECT COUNT(1) FROM dbo.CmsArticleCategories WHERE IsActive = 1) AS TotalCategories,
        (SELECT COUNT(1) FROM dbo.CmsStaticPages WHERE IsActive = 1) AS TotalStaticPages;

    -- ResultSet 2: Top 5 bài viết cập nhật gần đây nhất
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
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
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

    -- ResultSet 4: Thống kê số lượng bài viết theo Chuyên mục
    SELECT 
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        COUNT(a.ArticleId) AS TotalArticles,
        SUM(CASE WHEN a.[Status] = 'Published' OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now) THEN 1 ELSE 0 END) AS PublishedArticles
    FROM dbo.CmsArticleCategories c
    LEFT JOIN dbo.CmsArticles a ON a.CategoryId = c.CategoryId
    GROUP BY c.CategoryId, c.CategoryName, c.CategorySlug
    ORDER BY c.CategoryId ASC;
END;
GO

-- 2. Quản lý Banner Admin: Danh sách Banner
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetBanners
    @UserId        INT,
    @Area          VARCHAR(30)   = NULL,
    @IsActive      BIT           = NULL,
    @SearchKeyword NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SELECT 
        b.BannerId,
        b.BannerArea,
        b.BannerType,
        b.Title,
        b.Subtitle,
        b.[Description],
        b.ContentText,
        b.ImageUrl,
        b.MobileImageUrl,
        b.TargetUrl,
        b.RelatedProductId,
        p.ProductName AS RelatedProductName,
        p.ProductCode AS RelatedProductCode,
        b.DisplayOrder,
        b.StartAt,
        b.EndAt,
        b.IsActive,
        b.CreatedAt,
        b.UpdatedAt
    FROM dbo.CmsBanners b
    LEFT JOIN dbo.Products p ON p.ProductId = b.RelatedProductId
    WHERE (@Area IS NULL OR b.BannerArea = @Area)
      AND (@IsActive IS NULL OR b.IsActive = @IsActive)
      AND (
          @SearchKeyword IS NULL 
          OR b.Title LIKE N'%' + @SearchKeyword + N'%'
          OR b.Subtitle LIKE N'%' + @SearchKeyword + N'%'
      )
    ORDER BY b.BannerArea ASC, b.DisplayOrder ASC, b.BannerId ASC;
END;
GO

-- 3. Quản lý Banner Admin: Thêm mới hoặc Cập nhật Banner/Marquee
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveBanner
    @UserId          INT,
    @BannerId        INT           = NULL,
    @BannerArea      VARCHAR(30),
    @BannerType      VARCHAR(20)   = 'IMAGE',
    @Title           NVARCHAR(200),
    @Subtitle        NVARCHAR(300) = NULL,
    @Description     NVARCHAR(500) = NULL,
    @ContentText     NVARCHAR(MAX) = NULL,
    @ImageUrl        NVARCHAR(500) = NULL,
    @MobileImageUrl  NVARCHAR(500) = NULL,
    @TargetUrl       NVARCHAR(500) = NULL,
    @RelatedProductId INT          = NULL,
    @DisplayOrder    INT           = 0,
    @StartAt         DATETIME2(0)  = NULL,
    @EndAt           DATETIME2(0)  = NULL,
    @IsActive        BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @RelatedProductId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductId = @RelatedProductId)
    BEGIN
        THROW 50002, N'Sản phẩm liên kết không tồn tại trong hệ thống ERP.', 1;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @BannerId IS NULL OR @BannerId = 0
        BEGIN
            INSERT INTO dbo.CmsBanners (
                BannerArea, BannerType, Title, Subtitle, [Description], ContentText,
                ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder,
                StartAt, EndAt, IsActive, CreatedAt, UpdatedAt
            )
            VALUES (
                @BannerArea, @BannerType, @Title, @Subtitle, @Description, @ContentText,
                @ImageUrl, @MobileImageUrl, @TargetUrl, @RelatedProductId, @DisplayOrder,
                @StartAt, @EndAt, @IsActive, SYSDATETIME(), SYSDATETIME()
            );

            SET @BannerId = SCOPE_IDENTITY();
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsBanners
            SET BannerArea       = @BannerArea,
                BannerType       = @BannerType,
                Title            = @Title,
                Subtitle         = @Subtitle,
                [Description]    = @Description,
                ContentText      = @ContentText,
                ImageUrl         = @ImageUrl,
                MobileImageUrl   = @MobileImageUrl,
                TargetUrl        = @TargetUrl,
                RelatedProductId = @RelatedProductId,
                DisplayOrder     = @DisplayOrder,
                StartAt          = @StartAt,
                EndAt            = @EndAt,
                IsActive         = @IsActive,
                UpdatedAt        = SYSDATETIME()
            WHERE BannerId = @BannerId;
        END

        COMMIT TRANSACTION;

        SELECT @BannerId AS SavedBannerId, N'Đã lưu banner thành công.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- 4. Quản lý Banner Admin: Xóa Banner
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeleteBanner
    @UserId   INT,
    @BannerId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DELETE FROM dbo.CmsBanners WHERE BannerId = @BannerId;
    SELECT @BannerId AS DeletedBannerId, N'Đã xóa banner thành công.' AS Message;
END;
GO

-- 5. Quản lý Chuyên mục Admin: Danh sách chuyên mục
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetCategories
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SELECT 
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        c.[Description],
        c.DisplayOrder,
        c.IsActive,
        c.CreatedAt,
        c.UpdatedAt,
        COUNT(a.ArticleId) AS TotalArticles,
        SUM(CASE WHEN a.[Status] = 'Published' OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= SYSDATETIME()) THEN 1 ELSE 0 END) AS PublishedArticleCount
    FROM dbo.CmsArticleCategories c
    LEFT JOIN dbo.CmsArticles a ON a.CategoryId = c.CategoryId
    GROUP BY 
        c.CategoryId,
        c.CategoryName,
        c.CategorySlug,
        c.[Description],
        c.DisplayOrder,
        c.IsActive,
        c.CreatedAt,
        c.UpdatedAt
    ORDER BY c.DisplayOrder ASC, c.CategoryId ASC;
END;
GO

-- 6. Quản lý Chuyên mục Admin: Thêm mới hoặc Cập nhật chuyên mục
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveCategory
    @UserId       INT,
    @CategoryId   INT           = NULL,
    @CategoryName NVARCHAR(100),
    @CategorySlug VARCHAR(100)  = NULL,
    @Description  NVARCHAR(300) = NULL,
    @DisplayOrder INT           = 0,
    @IsActive     BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SET @CategoryName = LTRIM(RTRIM(ISNULL(@CategoryName, N'')));
    SET @CategorySlug = LTRIM(RTRIM(ISNULL(@CategorySlug, '')));
    SET @Description  = NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N'');

    IF LEN(@CategoryName) = 0
    BEGIN
        THROW 50001, N'Tên chuyên mục không được để trống.', 1;
    END

    -- Tự động sinh Slug nếu không truyền
    IF LEN(@CategorySlug) = 0
    BEGIN
        SET @CategorySlug = LOWER(REPLACE(@CategoryName, ' ', '-'));
    END

    IF @CategoryId IS NULL OR @CategoryId = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryName = @CategoryName)
        BEGIN
            THROW 50001, N'Tên chuyên mục đã tồn tại. Vui lòng chọn tên khác.', 1;
        END

        IF EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategorySlug = @CategorySlug)
        BEGIN
            THROW 50001, N'Đường dẫn (Slug) chuyên mục đã tồn tại. Vui lòng đổi tên chuyên mục.', 1;
        END
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId)
        BEGIN
            THROW 50002, N'Chuyên mục không tồn tại hoặc đã bị xóa.', 1;
        END

        IF EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryName = @CategoryName AND CategoryId <> @CategoryId)
        BEGIN
            THROW 50001, N'Tên chuyên mục đã được sử dụng bởi chuyên mục khác.', 1;
        END

        IF EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategorySlug = @CategorySlug AND CategoryId <> @CategoryId)
        BEGIN
            THROW 50001, N'Đường dẫn (Slug) đã được sử dụng bởi chuyên mục khác.', 1;
        END
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @CategoryId IS NULL OR @CategoryId = 0
        BEGIN
            INSERT INTO dbo.CmsArticleCategories (
                CategoryName, CategorySlug, [Description], DisplayOrder, IsActive, CreatedAt, UpdatedAt
            )
            VALUES (
                @CategoryName, @CategorySlug, @Description, @DisplayOrder, @IsActive, SYSDATETIME(), SYSDATETIME()
            );

            SET @CategoryId = SCOPE_IDENTITY();
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsArticleCategories
            SET CategoryName = @CategoryName,
                CategorySlug = @CategorySlug,
                [Description] = @Description,
                DisplayOrder = @DisplayOrder,
                IsActive     = @IsActive,
                UpdatedAt    = SYSDATETIME()
            WHERE CategoryId = @CategoryId;
        END

        COMMIT TRANSACTION;

        SELECT @CategoryId AS SavedCategoryId, N'Đã lưu chuyên mục bài viết thành công.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- 7. Quản lý Chuyên mục Admin: Xóa chuyên mục (Bảo vệ dữ liệu nếu đang có bài viết)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeleteCategory
    @UserId     INT,
    @CategoryId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId)
    BEGIN
        THROW 50002, N'Chuyên mục không tồn tại hoặc đã bị xóa.', 1;
    END

    IF EXISTS (SELECT 1 FROM dbo.CmsArticles WHERE CategoryId = @CategoryId)
    BEGIN
        THROW 50003, N'Không thể xóa chuyên mục vì đang có bài viết thuộc chuyên mục này. Vui lòng chuyển bài viết sang chuyên mục khác trước.', 1;
    END

    DELETE FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId;
    SELECT @CategoryId AS DeletedCategoryId, N'Đã xóa chuyên mục thành công.' AS Message;
END;
GO

-- 8. Quản lý Bài viết Admin: Danh sách bài viết (Hiển thị EffectiveStatus cho bài Scheduled)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticles
    @UserId        INT,
    @CategoryId    INT           = NULL,
    @Status        VARCHAR(20)   = NULL,
    @SearchKeyword NVARCHAR(100) = NULL,
    @Page          INT           = 1,
    @PageSize      INT           = 20
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Now DATETIME2(0) = SYSDATETIME();
    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 100 SET @PageSize = 20;
    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    DECLARE @TotalCount INT;

    SELECT @TotalCount = COUNT(1)
    FROM dbo.CmsArticles a
    WHERE (@CategoryId IS NULL OR a.CategoryId = @CategoryId)
      AND (@Status IS NULL OR a.[Status] = @Status)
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

    -- Danh sách bài viết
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
        -- Tự động đánh giá trạng thái hiệu lực thực tế: Nếu Scheduled mà đã đến giờ -> Hiển thị EffectiveStatus là Published
        CASE 
            WHEN a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now THEN 'Published'
            ELSE a.[Status] 
        END AS EffectiveStatus,
        a.PublishedAt,
        a.ViewCount,
        a.CreatedBy,
        u.Username AS CreatorUsername,
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    LEFT JOIN dbo.Users u ON u.UserId = a.CreatedBy
    WHERE (@CategoryId IS NULL OR a.CategoryId = @CategoryId)
      AND (@Status IS NULL OR a.[Status] = @Status)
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

-- 9. Quản lý Bài viết Admin: Lấy chi tiết bài viết theo ID
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetArticleById
    @UserId    INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @Now DATETIME2(0) = SYSDATETIME();
    DECLARE @RelatedProductIds VARCHAR(255);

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
        a.CreatedAt,
        a.UpdatedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    LEFT JOIN dbo.Users u ON u.UserId = a.CreatedBy
    WHERE a.ArticleId = @ArticleId;

    SELECT @RelatedProductIds = RelatedProductIds FROM dbo.CmsArticles WHERE ArticleId = @ArticleId;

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

-- 10. Quản lý Bài viết Admin: Thêm mới hoặc Cập nhật bài viết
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

    IF NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCategories WHERE CategoryId = @CategoryId)
    BEGIN
        THROW 50004, N'Chuyên mục bài viết không tồn tại.', 1;
    END

    -- Tự động sinh Slug nếu không truyền
    IF @Slug IS NULL OR LEN(LTRIM(RTRIM(@Slug))) = 0
    BEGIN
        SET @Slug = LOWER(REPLACE(LTRIM(RTRIM(@Title)), ' ', '-'));
    END

    -- Tự động gán PublishedAt nếu xuất bản ngay mà chưa có thời gian
    IF @Status = 'Published' AND @PublishedAt IS NULL
    BEGIN
        SET @PublishedAt = SYSDATETIME();
    END

    IF @AuthorName IS NULL OR LEN(LTRIM(RTRIM(@AuthorName))) = 0
    BEGIN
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
                @Title, @Slug, @CategoryId, @Summary, @PullQuote, @Content, @ThumbnailUrl,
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
                ThumbnailUrl      = @ThumbnailUrl,
                Caption           = @Caption,
                AuthorName        = @AuthorName,
                ReadTimeMinutes   = @ReadTimeMinutes,
                RelatedProductIds = @RelatedProductIds,
                IsFeatured        = @IsFeatured,
                [Status]          = @Status,
                PublishedAt       = @PublishedAt,
                IsActive          = @IsActive,
                UpdatedAt         = SYSDATETIME()
            WHERE ArticleId = @ArticleId;
        END

        COMMIT TRANSACTION;

        SELECT @ArticleId AS SavedArticleId, @Slug AS SavedSlug, N'Đã lưu bài viết thành công.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- 11. Quản lý Bài viết Admin: Xóa bài viết
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeleteArticle
    @UserId    INT,
    @ArticleId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DELETE FROM dbo.CmsArticles WHERE ArticleId = @ArticleId;
    SELECT @ArticleId AS DeletedArticleId, N'Đã xóa bài viết thành công.' AS Message;
END;
GO

-- 12. Quản lý Bài viết Admin: Đổi nhanh trạng thái bài viết (Draft / Scheduled / Published / Archived)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_ChangeArticleStatus
    @UserId      INT,
    @ArticleId   INT,
    @NewStatus   VARCHAR(20),
    @PublishedAt DATETIME2(0) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @NewStatus NOT IN ('Draft', 'Scheduled', 'Published', 'Archived')
    BEGIN
        THROW 50005, N'Trạng thái bài viết không hợp lệ.', 1;
    END

    IF @NewStatus = 'Published' AND @PublishedAt IS NULL
    BEGIN
        SET @PublishedAt = SYSDATETIME();
    END

    UPDATE dbo.CmsArticles
    SET [Status]    = @NewStatus,
        PublishedAt = CASE WHEN @NewStatus IN ('Published', 'Scheduled') THEN ISNULL(@PublishedAt, PublishedAt) ELSE PublishedAt END,
        UpdatedAt   = SYSDATETIME()
    WHERE ArticleId = @ArticleId;

    SELECT @ArticleId AS ArticleId, @NewStatus AS UpdatedStatus, N'Đã cập nhật trạng thái bài viết.' AS Message;
END;
GO

-- 13. Quản lý Trang tĩnh & Cấu hình Admin: Lấy danh sách trang tĩnh
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetStaticPages
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SELECT 
        p.PageId,
        p.PageCode,
        p.Title,
        p.Summary,
        p.ContentText,
        p.ContentJson,
        p.IsActive,
        p.UpdatedBy,
        u.Username AS UpdatedByUsername,
        p.UpdatedAt
    FROM dbo.CmsStaticPages p
    LEFT JOIN dbo.Users u ON u.UserId = p.UpdatedBy
    ORDER BY p.PageId ASC;
END;
GO

-- 14. Quản lý Trang tĩnh & Cấu hình Admin: Lưu nội dung trang tĩnh / JSON cấu hình
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveStaticPage
    @UserId      INT,
    @PageCode    VARCHAR(50),
    @Title       NVARCHAR(200),
    @Summary     NVARCHAR(500) = NULL,
    @ContentText NVARCHAR(MAX) = NULL,
    @ContentJson NVARCHAR(MAX) = NULL,
    @IsActive    BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    -- Kiểm tra JSON hợp lệ nếu có truyền ContentJson
    IF @ContentJson IS NOT NULL AND ISJSON(@ContentJson) = 0
    BEGIN
        THROW 50006, N'Cấu trúc JSON không hợp lệ.', 1;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM dbo.CmsStaticPages WHERE PageCode = @PageCode)
        BEGIN
            UPDATE dbo.CmsStaticPages
            SET Title       = @Title,
                Summary     = @Summary,
                ContentText = @ContentText,
                ContentJson = @ContentJson,
                IsActive    = @IsActive,
                UpdatedBy   = @UserId,
                UpdatedAt   = SYSDATETIME()
            WHERE PageCode = @PageCode;
        END
        ELSE
        BEGIN
            INSERT INTO dbo.CmsStaticPages (
                PageCode, Title, Summary, ContentText, ContentJson, IsActive, UpdatedBy, CreatedAt, UpdatedAt
            )
            VALUES (
                @PageCode, @Title, @Summary, @ContentText, @ContentJson, @IsActive, @UserId, SYSDATETIME(), SYSDATETIME()
            );
        END

        COMMIT TRANSACTION;

        SELECT @PageCode AS SavedPageCode, N'Đã lưu trang tĩnh/cấu hình thành công.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- 15. Quản lý Đăng ký nhận bản tin Admin: Danh sách người đăng ký
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetSubscribers
    @UserId        INT,
    @IsActive      BIT           = NULL,
    @SearchKeyword VARCHAR(100)  = NULL,
    @Page          INT           = 1,
    @PageSize      INT           = 20
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @Page < 1 SET @Page = 1;
    IF @PageSize < 1 OR @PageSize > 100 SET @PageSize = 20;
    DECLARE @Offset INT = (@Page - 1) * @PageSize;

    DECLARE @TotalCount INT;

    SELECT @TotalCount = COUNT(1)
    FROM dbo.CmsNewsletterSubscribers
    WHERE (@IsActive IS NULL OR IsActive = @IsActive)
      AND (@SearchKeyword IS NULL OR Email LIKE '%' + @SearchKeyword + '%');

    SELECT 
        @TotalCount AS TotalCount,
        @Page AS CurrentPage,
        @PageSize AS PageSize,
        CEILING(CAST(@TotalCount AS FLOAT) / @PageSize) AS TotalPages;

    SELECT 
        SubscriberId,
        Email,
        SourcePage,
        IsActive,
        SubscribedAt,
        UnsubscribedAt
    FROM dbo.CmsNewsletterSubscribers
    WHERE (@IsActive IS NULL OR IsActive = @IsActive)
      AND (@SearchKeyword IS NULL OR Email LIKE '%' + @SearchKeyword + '%')
    ORDER BY SubscribedAt DESC, SubscriberId DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 16. Quản lý Đăng ký nhận bản tin Admin: Khóa / Kích hoạt lại người đăng ký
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_ToggleSubscriberStatus
    @UserId       INT,
    @SubscriberId INT,
    @IsActive     BIT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    UPDATE dbo.CmsNewsletterSubscribers
    SET IsActive       = @IsActive,
        UnsubscribedAt = CASE WHEN @IsActive = 0 THEN SYSDATETIME() ELSE NULL END
    WHERE SubscriberId = @SubscriberId;

    SELECT @SubscriberId AS SubscriberId, @IsActive AS UpdatedIsActive, N'Đã cập nhật trạng thái đăng ký nhận tin.' AS Message;
END;
GO

-- 17. Quản lý Đăng ký nhận bản tin Admin: Xóa email đăng ký
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeleteSubscriber
    @UserId       INT,
    @SubscriberId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DELETE FROM dbo.CmsNewsletterSubscribers WHERE SubscriberId = @SubscriberId;
    SELECT @SubscriberId AS DeletedSubscriberId, N'Đã xóa email khỏi danh sách nhận bản tin.' AS Message;
END;
GO


-- =======================================================================================
-- PHẦN 4: NẠP DỮ LIỆU MẪU ĐẦY ĐỦ & ĐỒNG BỘ THỰC TẾ (SEED DATA)
-- =======================================================================================

-- 1. Seed 4 Chuyên mục chuẩn theo yêu cầu
MERGE dbo.CmsArticleCategories AS target
USING (VALUES
    (N'Văn hóa cà phê',    'van-hoa-ca-phe',   N'Giai thoại, nếp sống và nét đẹp thưởng thức cà phê phin truyền thống của người Việt', 1),
    (N'Nghệ thuật pha chế', 'nghe-thuat-pha-che',N'Kỹ thuật canh nhiệt, định lượng và bí quyết chiết xuất từng giọt cà phê đậm vị', 2),
    (N'Hạt & Vùng đất',    'hat-va-vung-dat',  N'Hành trình khám phá thủ phủ Robusta Buôn Ma Thuột và Arabica Cầu Đất nguyên bản', 3),
    (N'Tin tức & Sự kiện',  'tin-tuc-va-su-kien',N'Chương trình ưu đãi thành viên, ra mắt món mới và các sự kiện kết nối cộng đồng', 4)
) AS src (CategoryName, CategorySlug, [Description], DisplayOrder)
ON target.CategorySlug = src.CategorySlug
WHEN MATCHED THEN
    UPDATE SET 
        CategoryName = src.CategoryName,
        [Description] = src.[Description],
        DisplayOrder  = src.DisplayOrder,
        IsActive      = 1,
        UpdatedAt     = SYSDATETIME()
WHEN NOT MATCHED THEN
    INSERT (CategoryName, CategorySlug, [Description], DisplayOrder, IsActive, CreatedAt, UpdatedAt)
    VALUES (src.CategoryName, src.CategorySlug, src.[Description], src.DisplayOrder, 1, SYSDATETIME(), SYSDATETIME());
PRINT N'-> Đã đồng bộ 4 chuyên mục bài viết trong dbo.CmsArticleCategories.';
GO

-- 2. Seed Banners theo 4 khu vực: LANDING_HERO, LANDING_MARQUEE, HOME_SLIDER, HOME_PAIRING_BANNER
DELETE FROM dbo.CmsBanners;

-- A. LANDING_HERO: Banner mở màn trang Landing
INSERT INTO dbo.CmsBanners (
    BannerArea, BannerType, Title, Subtitle, [Description], ContentText,
    ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder, IsActive
) VALUES (
    'LANDING_HERO', 'IMAGE',
    N'Hương Vị Cà Phê Phin Sài Gòn Đích Thực',
    N'Từng Giọt Đậm Vị - Trọn Vẹn Di Sản',
    N'Khám phá không gian văn hóa cà phê truyền thống kết hợp tinh thần hiện đại tại Fiin Coffee',
    NULL,
    N'/assets/images/hero/hero-landing-desktop.webp',
    N'/assets/images/hero/hero-landing-mobile.webp',
    N'/thuc-don',
    NULL,
    1, 1
);

-- B. LANDING_MARQUEE: 4 Dải câu chữ chạy Marquee mượt mà
INSERT INTO dbo.CmsBanners (
    BannerArea, BannerType, Title, Subtitle, [Description], ContentText,
    ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder, IsActive
) VALUES
('LANDING_MARQUEE', 'MARQUEE_TEXT', N'Slogan 1', NULL, NULL, N'Fiin Coffee - Đậm đà từng giọt phin truyền thống giữa lòng phố thị', NULL, NULL, NULL, NULL, 1, 1),
('LANDING_MARQUEE', 'MARQUEE_TEXT', N'Slogan 2', NULL, NULL, N'Hạt cà phê Robusta Buôn Ma Thuột & Arabica Cầu Đất nguyên bản 100%', NULL, NULL, NULL, NULL, 2, 1),
('LANDING_MARQUEE', 'MARQUEE_TEXT', N'Slogan 3', NULL, NULL, N'Không gian lưu giữ ký ức Sài Gòn xưa - Điểm hẹn kết nối những tâm hồn đồng điệu', NULL, NULL, NULL, NULL, 3, 1),
('LANDING_MARQUEE', 'MARQUEE_TEXT', N'Slogan 4', NULL, NULL, N'Đăng ký hội viên Fiin Club để nhận ngay ưu đãi giảm 20% cho đơn hàng đầu tiên', NULL, NULL, N'/uu-dai', NULL, 4, 1);

-- C. HOME_SLIDER: 3 Slide khuyến mãi & Sản phẩm trang Home Đặt món
INSERT INTO dbo.CmsBanners (
    BannerArea, BannerType, Title, Subtitle, [Description], ContentText,
    ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder, IsActive
) VALUES
('HOME_SLIDER', 'IMAGE', N'Combo Cà Phê Muối & Bánh Flan Phin', N'Ưu Đãi Giờ Vàng 14:00 - 17:00', N'Thưởng thức sự hòa quyện béo ngậy của kem muối biển và hương phin nồng nàn', NULL, N'/assets/images/hero/slide-01-desktop.webp', N'/assets/images/hero/slide-01-desktop.webp', N'/thuc-don', 8, 1, 1),
('HOME_SLIDER', 'IMAGE', N'Tuần Lễ Trà Hoa Quả Tươi Nhiệt Đới', N'Giảm 15% Khi Đặt Từ 2 Ly', N'Giải nhiệt sảng khoái với Trà Sen Vàng Củ Năng & Trà Mãng Cầu Xiêm', NULL, N'/assets/images/hero/slide-02-desktop.webp', N'/assets/images/hero/slide-02-desktop.webp', N'/thuc-don', 17, 2, 1),
('HOME_SLIDER', 'IMAGE', N'Tích Điểm Đổi Quà Cùng Fiin Points', N'Đặc Quyền Thành Viên Thân Thiết', N'Mỗi 10.000đ tích lũy 1 điểm, đổi ngay Voucher ưu đãi hấp dẫn', NULL, N'/assets/images/hero/slide-03-desktop.webp', N'/assets/images/hero/slide-03-desktop.webp', N'/uu-dai', NULL, 3, 1);

-- D. HOME_PAIRING_BANNER: Banner Combo Bánh mì que chấm cà phê sữa đá
-- Tham chiếu trực tiếp ProductId = 3 (Bạc Xỉu Sài Gòn Xưa) hoặc ProductId = 1 (Phin Đen Đá) từ ERP
DECLARE @PairingProductId INT = (SELECT TOP 1 ProductId FROM dbo.Products WHERE ProductCode = 'MON03');
IF @PairingProductId IS NULL SET @PairingProductId = (SELECT TOP 1 ProductId FROM dbo.Products ORDER BY ProductId ASC);

INSERT INTO dbo.CmsBanners (
    BannerArea, BannerType, Title, Subtitle, [Description], ContentText,
    ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder, IsActive
) VALUES (
    'HOME_PAIRING_BANNER', 'IMAGE',
    N'Combo Bánh Mì Que Giòn Rụm Chấm Cà Phê Sữa',
    N'Bữa Sáng Nhanh Gọn - Trọn Vị Sài Gòn',
    N'Vỏ bánh mì nướng vàng ruộm, pate béo ngậy chấm cùng ngụm cà phê sữa đá sánh mịn',
    NULL,
    N'/assets/images/hero/pairing-banner.webp',
    N'/assets/images/hero/pairing-banner.webp',
    N'/thuc-don',
    @PairingProductId,
    1, 1
);
PRINT N'-> Đã nạp dữ liệu mẫu cho dbo.CmsBanners.';
GO

-- 3. Seed Bài viết mẫu chuẩn bài bản (Gắn ProductId ERP vào RelatedProductIds)
DECLARE @CatVanHoa   INT = (SELECT TOP 1 CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'van-hoa-ca-phe');
DECLARE @CatPhaChe   INT = (SELECT TOP 1 CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'nghe-thuat-pha-che');
DECLARE @CatVungDat  INT = (SELECT TOP 1 CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'hat-va-vung-dat');
DECLARE @CatSuKien   INT = (SELECT TOP 1 CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'tin-tuc-va-su-kien');

DECLARE @AdminUserId INT = (SELECT TOP 1 UserId FROM dbo.Users ORDER BY UserId ASC);

DELETE FROM dbo.CmsArticles;

-- Bài 1: Văn hóa cà phê (Đã xuất bản)
INSERT INTO dbo.CmsArticles (
    Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption,
    AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, ViewCount, CreatedBy
) VALUES (
    N'Ký Ức Cà Phê Vợt Sài Gòn: Nhịp Thở Trăm Năm Giữa Lòng Đô Thị',
    'ky-uc-ca-phe-vot-sai-gon-nhip-tho-tram-nam',
    @CatVanHoa,
    N'Từ những chiếc siêu đất nghi ngút khói bên hẻm nhỏ đến thói quen ngồi bệt ngắm phố phường, cà phê vợt không chỉ là đồ uống mà là linh hồn của Sài Gòn.',
    N'Cà phê vợt không đơn thuần là một thức uống giải khát, đó là chứng nhân của những thăng trầm và nét dung dị không thể phai mờ của con người nơi đây.',
    N'<p>Giữa những đổi thay hối hả của đô thị hiện đại, đâu đó trong những con hẻm nhỏ của khu Chợ Lớn hay cư xá Bình Thới, mùi thơm nồng nàn của mẻ cà phê đun bằng siêu đất vẫn âm thầm len lỏi.</p><p>Người Sài Gòn xưa không vội vã. Họ ngồi cạnh chiếc bàn gỗ tróc sơn, gọi một ly "xỉu phé" hay cà phê vợt nóng, nhìn làn khói mỏng bốc lên và lắng nghe những câu chuyện đời thường.</p><p>Tại Fiin Coffee, chúng tôi tái hiện hương vị mộc mạc ấy thông qua dòng cà phê phin thủ công, nơi sự kiên nhẫn trong từng giọt chiết xuất mang lại trải nghiệm đậm đà khó quên.</p>',
    N'/assets/images/about/album-01.webp',
    N'Góc quán cà phê phin truyền thống tại Sài Gòn',
    N'Nguyễn Thành Long',
    4,
    '1,2,3',
    1,
    'Published',
    DATEADD(DAY, -5, SYSDATETIME()),
    342,
    @AdminUserId
);

-- Bài 2: Nghệ thuật pha chế (Đã xuất bản)
INSERT INTO dbo.CmsArticles (
    Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption,
    AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, ViewCount, CreatedBy
) VALUES (
    N'Nghệ Thuật Cân Bằng Nhiệt & Tỷ Lệ Nước Trong Pha Phin Đậm Vị',
    'nghe-thuat-can-bang-nhiet-ty-le-nuoc-pha-phin',
    @CatPhaChe,
    N'Bí quyết đằng sau một ly cà phê phin hoàn hảo nằm ở độ mịn của bột, nhiệt độ nước 93°C và giai đoạn ủ nở 120 giây.',
    N'Mỗi giọt cà phê nhỏ xuống là sự kết tinh của áp suất cơ học và sự tĩnh lặng trong tâm thức người pha chế.',
    N'<p>Nhiều người nghĩ pha cà phê phin là việc dễ dàng: chỉ cần cho bột vào phin và đổ nước sôi. Nhưng để đạt được hậu vị ngọt sâu và độ sánh mượt, từng chi tiết nhỏ đều mang tính quyết định.</p><p>Đầu tiên là nhiệt độ: nước quá sôi (100°C) sẽ làm cháy bột cà phê, gây vị đắng chát khó chịu. Ngược lại, nước dưới 88°C không đủ lực để hòa tan các hợp chất dầu thơm quý giá.</p><p>Bí quyết của Barista tại Fiin là ủ 20ml nước nóng trong vòng 2 phút để bột ngậm nước căng tràn trước khi châm lượt nước thứ hai.</p>',
    N'/assets/images/about/album-02.webp',
    N'Quy trình châm nước tỉ mỉ trên phin nhôm truyền thống',
    N'Trần Minh Tuấn - Master Barista',
    5,
    '1,4,5',
    1,
    'Published',
    DATEADD(DAY, -2, SYSDATETIME()),
    186,
    @AdminUserId
);

-- Bài 3: Hạt & Vùng đất (Bài viết SCHEDULED tự động hiển thị do PublishedAt <= NOW)
INSERT INTO dbo.CmsArticles (
    Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption,
    AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, ViewCount, CreatedBy
) VALUES (
    N'Hành Trình Đến Vùng Trồng Arabica Cầu Đất Đón Sương Sớm',
    'hanh-trinh-den-vung-trong-arabica-cau-dat-don-suong-som',
    @CatVungDat,
    N'Nằm ở độ cao trên 1.500m so với mực nước biển, đồi chè và cà phê Cầu Đất (Đà Lạt) là cái nôi sản sinh ra những hạt Arabica thanh thoát với hương thơm quả mọng.',
    N'Thổ nhưỡng đất đỏ bazan cùng khí hậu sương mù quanh năm tạo nên chất chua thanh tự nhiên mà hiếm nơi nào có được.',
    N'<p>Vượt qua những cung đường đèo quanh co trong sớm tinh mơ, Cầu Đất hiện ra dưới biển mây bồng bềnh. Đây là vùng đất được người Pháp chọn lọc để gieo những mầm Arabica đầu tiên tại Việt Nam từ thế kỷ trước.</p><p>Những trái cà phê chín mọng được người nông dân hái tỉ mỉ bằng tay, trải qua quy trình sơ chế ướt khắt khe để giữ lại trọn vẹn hương hoa cỏ tự nhiên.</p>',
    N'/assets/images/about/album-03.webp',
    N'Vườn cà phê chín đỏ trên cao nguyên Cầu Đất',
    N'Lê Hoàng Yến',
    6,
    '6,7',
    0,
    'Scheduled',
    DATEADD(HOUR, -2, SYSDATETIME()), -- Đã qua thời điểm hẹn giờ -> Hệ thống tự động xem là Published
    89,
    @AdminUserId
);

-- Bài 4: Tin tức & Sự kiện (Bài viết SCHEDULED tương lai -> Chưa hiển thị ở Public, chỉ thấy trong Admin)
INSERT INTO dbo.CmsArticles (
    Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption,
    AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, ViewCount, CreatedBy
) VALUES (
    N'Khai Trương Không Gian Mới Fiin Flagship Tại Trung Tâm Quận 1',
    'khai-truong-khong-gian-moi-fiin-flagship-quan-1',
    @CatSuKien,
    N'Đánh dấu cột mốc phát triển mới, Fiin Coffee chính thức mở cửa chi nhánh Flagship với quầy Bar mở và trải nghiệm thử nếm cà phê Specialty miễn phí.',
    N'Không gian kết hợp giữa phong cách Retro Sài Gòn và kiến trúc mở hiện đại.',
    N'<p>Chào đón tất cả các tín đồ cà phê ghé thăm không gian mới với hàng loạt chương trình ưu đãi đặc biệt: Mua 1 Tặng 1 toàn menu và cơ hội nhận thẻ thành viên Gold Member.</p>',
    N'/assets/images/about/album-04.webp',
    N'Phối cảnh không gian mở tại Fiin Flagship',
    N'Ban Truyền Thông Fiin',
    3,
    '1,2,8',
    0,
    'Scheduled',
    DATEADD(DAY, 3, SYSDATETIME()), -- Hẹn giờ 3 ngày sau mới xuất bản
    12,
    @AdminUserId
);

-- Bài 5: Bản nháp biên tập (Draft)
INSERT INTO dbo.CmsArticles (
    Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption,
    AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, ViewCount, CreatedBy
) VALUES (
    N'Bộ Sưu Tập Bánh Ngọt Truyền Thống Kết Hợp Trà Sữa Đậm Vị',
    'bo-suu-tap-banh-ngot-truyen-thong-ket-hop-tra-sua',
    @CatSuKien,
    N'Khám phá sự kết hợp độc đáo giữa Bánh Bò Thốt Nốt Nướng và Trà Sữa Oolong Rang trứ danh.',
    N'Sự hòa quyện giữa vị ngọt thanh dân dã và vị chát nhẹ của lá trà ủ men.',
    N'<p>Nội dung đang được ban biên tập tổng hợp và chụp hình sản phẩm thực tế...</p>',
    N'/assets/images/about/album-01.webp',
    N'Bánh bò nướng thốt nốt',
    N'Fiin Editorial Team',
    2,
    '36,37,28',
    0,
    'Draft',
    NULL,
    0,
    @AdminUserId
);
PRINT N'-> Đã nạp dữ liệu mẫu cho dbo.CmsArticles.';
GO

-- 4. Seed Trang tĩnh & Cấu hình JSON đặc thù (dbo.CmsStaticPages)
DELETE FROM dbo.CmsStaticPages;

-- A. ORDER_POLICY: Quy chế giao hàng, thanh toán, đổi trả hoàn tiền (Đồng bộ với page_policy frontend)
INSERT INTO dbo.CmsStaticPages (
    PageCode, Title, Summary, ContentText, ContentJson, IsActive
) VALUES (
    'ORDER_POLICY',
    N'Chính Sách Bán Hàng, Giao Nhận & Đổi Trả Đồ Uống',
    N'Quy định chi tiết về phạm vi giao hàng, thời gian chuẩn bị món, phương thức thanh toán và chính sách bảo vệ quyền lợi người tiêu dùng tại Fiin Coffee.',
    N'<h3>1. Phạm vi giao hàng & Vận chuyển</h3>
<p>Fiin Coffee phục vụ giao hàng trong bán kính 10km từ chi nhánh gần nhất. Thời gian chuẩn bị và giao món dao động từ 20 đến 45 phút tùy thuộc vào mật độ giao thông và điều kiện thời tiết.</p>
<h3>2. Chính sách đổi trả & Hoàn tiền</h3>
<p>Nếu đồ uống bị đổ vỡ, sai món so với đơn đặt hàng hoặc không đảm bảo chất lượng vệ sinh an toàn thực phẩm, quý khách vui lòng chụp ảnh và thông báo cho hotline 1900 1755 trong vòng 30 phút kể từ khi nhận hàng để được đổi món mới ngay lập tức hoặc hoàn tiền 100%.</p>
<h3>3. Phương thức thanh toán</h3>
<p>Chúng tôi chấp nhận thanh toán tiền mặt khi nhận hàng (COD), thẻ ngân hàng nội địa/quốc tế qua cổng thanh toán bảo mật, ví điện tử MoMo, ZaloPay và chuyển khoản mã QR VietQR tự động.</p>
<h3>4. Hỗ trợ khách hàng</h3>
<p>Mọi thắc mắc và khiếu nại xin gửi về email: contact@fiincoffee.vn hoặc gọi điện trực tiếp đến Tổng đài Chăm sóc Khách hàng 1900 1755 (07:00 - 22:30 hàng ngày).</p>',
    NULL,
    1
);

-- B. PRIVACY_POLICY: Chính sách bảo mật thông tin cá nhân
INSERT INTO dbo.CmsStaticPages (
    PageCode, Title, Summary, ContentText, ContentJson, IsActive
) VALUES (
    'PRIVACY_POLICY',
    N'Chính Sách Bảo Mật Thông Tin Khách Hàng',
    N'Cam kết bảo vệ dữ liệu cá nhân, thông tin đơn hàng và quyền riêng tư của khách hàng theo tiêu chuẩn an toàn thông tin.',
    N'<h3>1. Mục đích thu thập thông tin</h3>
<p>Fiin Coffee chỉ thu thập các thông tin cần thiết như Họ tên, Số điện thoại, Địa chỉ giao hàng và Email nhằm phục vụ cho việc xử lý đơn hàng, tích lũy điểm thành viên và gửi thông báo khuyến mãi khi có sự đồng ý của quý khách.</p>
<h3>2. Cam kết không chia sẻ dữ liệu</h3>
<p>Chúng tôi cam kết tuyệt đối không bán, chia sẻ hoặc trao đổi thông tin khách hàng cho bất kỳ bên thứ ba nào vì mục đích thương mại, ngoại trừ đơn vị vận chuyển được ủy quyền để giao hàng.</p>
<h3>3. Quyền của khách hàng</h3>
<p>Quý khách có toàn quyền kiểm tra, cập nhật, điều chỉnh hoặc yêu cầu hủy bỏ thông tin cá nhân của mình bất kỳ lúc nào bằng cách đăng nhập vào tài khoản trên website hoặc liên hệ bộ phận hỗ trợ.</p>',
    NULL,
    1
);

-- C. FOOTER_INFO: Cấu hình thông tin liên hệ chân trang dạng JSON
INSERT INTO dbo.CmsStaticPages (
    PageCode, Title, Summary, ContentText, ContentJson, IsActive
) VALUES (
    'FOOTER_INFO',
    N'Cấu Hình Thông Tin Footer & Liên Hệ Chung',
    N'Dữ liệu JSON lưu trữ hotline, email, giờ mở cửa, địa chỉ trụ sở và mạng xã hội phục vụ hiển thị toàn trang.',
    NULL,
    N'{
  "brandName": "Fiin Coffee",
  "slogan": "Đượm Vị Phin Truyền Thống - Nối Dài Bản Sắc Sài Gòn",
  "hotline": "1900 1755",
  "email": "contact@fiincoffee.vn",
  "openingHours": "07:00 - 22:30 (Thứ 2 - Chủ Nhật)",
  "headquarters": "Tầng 5, Tòa nhà Fiin Tower, 128 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh",
  "socialLinks": {
    "facebook": "https://facebook.com/fiincoffee.vn",
    "instagram": "https://instagram.com/fiincoffee.vn",
    "tiktok": "https://tiktok.com/@fiincoffee"
  },
  "copyright": "© 2026 Fiin Coffee Corporation. Tất cả quyền được bảo lưu."
}',
    1
);

-- D. LANDING_3D_ALBUM: Cấu hình cuốn Album 3D (Đồng bộ nguyên bản từ widget_landingAbout)
INSERT INTO dbo.CmsStaticPages (
    PageCode, Title, Summary, ContentText, ContentJson, IsActive
) VALUES (
    'LANDING_3D_ALBUM',
    N'Cấu Hình Cuốn Album 3D - Hành Trình Di Sản Cà Phê',
    N'Cấu trúc JSON chi tiết bao gồm các Chương (Chapters), Bức ảnh 3D (Photos), Ghi chú (Notes) và Sự thật thú vị (Facts) cho hiệu ứng lật trang 3D GSAP.',
    NULL,
    N'{
  "title": "Mười năm cho một mẻ phin tròn vị",
  "chapters": [
    {
      "year": "1986",
      "phase": "Khởi Nguồn",
      "tagName": "Phin Xưa",
      "titleWords": ["Ký", "ức", "cà", "phê", "vỉa", "hè", "Sài", "Gòn"],
      "textWords": ["Chiếc", "ấm", "nhôm", "nhỏ", "giọt", "bên", "hiên", "nhà,", "lắng", "đọng", "bao", "câu", "chuyện", "thăng", "trầm", "của", "phố", "thị."],
      "facts": [
        { "k": "Thời gian ủ", "v": "120 giây" },
        { "k": "Nhiệt độ nước", "v": "92°C - 95°C" }
      ],
      "photos": [
        {
          "src": "/assets/images/about/album-01.webp",
          "alt": "Cà phê phin xưa",
          "caption": "Phin nhôm truyền thống trên bàn gỗ mộc",
          "x": 12, "y": 14, "w": 280, "r": -3, "ratio": "4/3",
          "depth": 1.2, "z": 2, "arch": false, "c1": "#2c1810", "c2": "#c68b59"
        }
      ],
      "note": {
        "main": "Hương vị nguyên bản",
        "sub": "Đậm đà không pha tạp chất",
        "x": 22, "y": 68, "w": 180, "r": 2, "depth": 1.5
      }
    },
    {
      "year": "2005",
      "phase": "Gìn Giữ",
      "tagName": "Bản Lĩnh",
      "titleWords": ["Khát", "vọng", "nâng", "tầm", "hạt", "Việt"],
      "textWords": ["Tìm", "về", "thủ", "phủ", "đất", "đỏ", "Buôn", "Ma", "Thuột,", "chắt", "chiu", "từng", "hạt", "Robusta", "hái", "chín", "tự", "nhiên."],
      "facts": [
        { "k": "Độ cao vùng trồng", "v": "800m - 1.200m" },
        { "k": "Tỷ lệ chín", "v": "Trên 98%" }
      ],
      "photos": [
        {
          "src": "/assets/images/about/album-02.webp",
          "alt": "Hạt cà phê Robusta tuyển chọn",
          "caption": "Sàng lọc thủ công từng mẻ hạt",
          "x": 10, "y": 18, "w": 290, "r": 2, "ratio": "4/3",
          "depth": 1.1, "z": 3, "arch": true, "c1": "#1a0f0a", "c2": "#b07d50"
        }
      ],
      "note": {
        "main": "Đất mẹ Tây Nguyên",
        "sub": "Màu mỡ đất đỏ bazan",
        "x": 25, "y": 72, "w": 190, "r": -1, "depth": 1.4
      }
    },
    {
      "year": "2026",
      "phase": "Đương Đại",
      "tagName": "Lan Tỏa",
      "titleWords": ["Giao", "thoa", "di", "sản", "và", "nhịp", "sống", "mới"],
      "textWords": ["Fiin", "Coffee", "viết", "tiếp", "câu", "chuyện", "thưởng", "thức", "tinh", "tế", "trong", "không", "gian", "hiện", "đại", "và", "gần", "gũi."],
      "facts": [
        { "k": "Không gian mở", "v": "Kết nối cộng đồng" },
        { "k": "Trải nghiệm số", "v": "Đặt món mượt mà" }
      ],
      "photos": [
        {
          "src": "/assets/images/about/album-03.webp",
          "alt": "Không gian quán hiện đại",
          "caption": "Điểm hẹn của thế hệ người yêu cà phê mới",
          "x": 14, "y": 15, "w": 300, "r": -2, "ratio": "4/3",
          "depth": 1.3, "z": 2, "arch": false, "c1": "#341c11", "c2": "#d59b67"
        }
      ],
      "note": {
        "main": "Một tách cà phê, vạn kết nối",
        "sub": "Lan tỏa giá trị truyền thống",
        "x": 20, "y": 70, "w": 200, "r": 3, "depth": 1.6
      }
    }
  ]
}',
    1
);
PRINT N'-> Đã nạp dữ liệu mẫu cho dbo.CmsStaticPages.';
GO

-- 5. Seed Email Khách hàng Đăng ký nhận Bản tin (dbo.CmsNewsletterSubscribers)
DELETE FROM dbo.CmsNewsletterSubscribers;

INSERT INTO dbo.CmsNewsletterSubscribers (Email, SourcePage, IsActive, SubscribedAt)
VALUES 
('nguyenvanan.saigon@gmail.com', 'LANDING', 1, DATEADD(DAY, -10, SYSDATETIME())),
('tranlethuynhung.92@yahoo.com', 'LANDING', 1, DATEADD(DAY, -4, SYSDATETIME())),
('leminhtri.coffee@outlook.com',  'NEWS',    1, DATEADD(DAY, -1, SYSDATETIME())),
('danghoangphuc.tech@gmail.com', 'FOOTER',  0, DATEADD(DAY, -15, SYSDATETIME()));
PRINT N'-> Đã nạp dữ liệu mẫu cho dbo.CmsNewsletterSubscribers.';
GO

PRINT N'=======================================================================================';
PRINT N'HOÀN TẤT THỰC THI SCRIPT 67: PHÂN HỆ CMS SCHEMA & STORED PROCEDURES ĐÃ ĐƯỢC THIẾT LẬP THÀNH CÔNG!';
PRINT N'=======================================================================================';
GO
