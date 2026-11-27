-- ============================================================================
-- 69_cms_placements_and_banner_refactor.sql
-- Bước 1: Tạo bảng dbo.CmsPlacements (quản lý Trang & Section động),
--         gỡ bỏ CK_CmsBanners_Area trên dbo.CmsBanners để hỗ trợ CRUD vị trí mới,
--         và bổ sung Stored Procedures cho Admin & Storefront.
-- ============================================================================

SET NOCOUNT ON;
GO

-- 1. Tạo bảng dbo.CmsPlacements
IF OBJECT_ID('dbo.CmsPlacements', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CmsPlacements (
        PlacementId    INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        PlacementCode  VARCHAR(50)       NOT NULL UNIQUE,
        PageGroup      VARCHAR(30)       NOT NULL, -- 'LANDING' | 'HOME' | 'GLOBAL' | mã trang mới
        PageRoute      VARCHAR(100)      NOT NULL, -- '/' | '/trang-chu' | 'GLOBAL' | '/uu-dai'...
        SectionType    VARCHAR(30)       NOT NULL, -- 'HERO' | 'MARQUEE' | 'SLIDER' | 'BANNER' | 'ALBUM_3D' | 'ARTICLE_LIST' | 'RICH_TEXT' | 'FOOTER'
        Title          NVARCHAR(200)     NOT NULL,
        Subtitle       NVARCHAR(300)     NULL,
        [Description]  NVARCHAR(500)     NULL,
        ContentHtml    NVARCHAR(MAX)     NULL,
        ImageUrl       NVARCHAR(500)     NULL,
        CtaLabel       NVARCHAR(100)     NULL,
        CtaLink        NVARCHAR(300)     NULL,
        LinkedPageCode VARCHAR(50)       NULL,
        DisplayOrder   INT               NOT NULL CONSTRAINT DF_CmsPlacements_Order DEFAULT (1),
        IsVisible      BIT               NOT NULL CONSTRAINT DF_CmsPlacements_Visible DEFAULT (1),
        IsSystem       BIT               NOT NULL CONSTRAINT DF_CmsPlacements_IsSystem DEFAULT (0),
        CreatedAt      DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsPlacements_CreatedAt DEFAULT (SYSDATETIME()),
        UpdatedAt      DATETIME2(0)      NOT NULL CONSTRAINT DF_CmsPlacements_UpdatedAt DEFAULT (SYSDATETIME()),
        CONSTRAINT CK_CmsPlacements_Type CHECK (
            SectionType IN ('HERO', 'MARQUEE', 'SLIDER', 'BANNER', 'ALBUM_3D', 'ARTICLE_LIST', 'RICH_TEXT', 'FOOTER')
        )
    );

    CREATE NONCLUSTERED INDEX IX_CmsPlacements_PageGroup_Order
    ON dbo.CmsPlacements(PageGroup, IsVisible, DisplayOrder);

    PRINT N'-> Đã tạo bảng dbo.CmsPlacements.';
END
GO

-- 2. Nạp 7 Section mặc định (Idempotent MERGE)
MERGE dbo.CmsPlacements AS target
USING (VALUES
    ('LANDING_HERO',          'LANDING', '/',          'HERO',         N'Hero Đầu Trang Landing',
     N'Hương Vị Cà Phê Phin Sài Gòn Đích Thực',
     N'Khối mở đầu toàn màn hình với ảnh nền nghệ thuật, khẩu hiệu thương hiệu và nút khám phá thực đơn.',
     '/assets/images/hero/hero-landing-desktop.webp', N'Khám phá thực đơn', '/thuc-don', NULL, 1, 1, 1),
    ('LANDING_MARQUEE',       'LANDING', '/',          'MARQUEE',      N'Dải Chữ Chạy Marquee',
     N'Bản sắc phin truyền thống · Hạt Robusta & Arabica nguyên bản',
     N'Thanh slogan chạy ngang phong cách báo cũ Sài Gòn nằm ngay dưới khối Hero.',
     NULL, NULL, NULL, NULL, 2, 1, 1),
    ('LANDING_3D_ALBUM',      'LANDING', '/',          'ALBUM_3D',     N'Cuốn Album 3D Di Sản Cà Phê',
     N'Mười năm cho một mẻ phin tròn vị (1986 - 2026)',
     N'Khối câu chuyện thương hiệu tương tác lật trang 3D GSAP với các chương lịch sử và hình ảnh tư liệu.',
     '/assets/images/about/album-01.webp', NULL, NULL, 'LANDING_3D_ALBUM', 3, 1, 1),
    ('LANDING_FEATURED_NEWS', 'LANDING', '/',          'ARTICLE_LIST', N'Tạp Chí & Câu Chuyện Nổi Bật',
     N'Góc nhìn văn hóa thưởng thức cà phê Sài Gòn',
     N'Hiển thị các bài viết nổi bật nhất từ phân hệ Bài viết CMS ngoài trang chủ.',
     NULL, N'Đọc tất cả bài viết', '/tin-tuc', NULL, 4, 1, 1),
    ('HOME_SLIDER',           'HOME',    '/trang-chu', 'SLIDER',       N'Slider Chiến Dịch Trang Đặt Món',
     N'Ưu đãi theo mùa & Bộ sưu tập thức uống mới',
     N'Khối trình chiếu banner quảng bá chính trên trang đặt hàng trực tuyến của khách.',
     NULL, N'Đặt món ngay', '/thuc-don', NULL, 1, 1, 1),
    ('HOME_PAIRING_BANNER',   'HOME',    '/trang-chu', 'BANNER',       N'Khối Gợi Ý Kết Hợp Món & Bánh',
     N'Cà phê đậm đà đi cùng bánh ngọt truyền thống',
     N'Banner giới thiệu combo kết hợp thức uống và bánh ngọt.',
     NULL, N'Xem combo gợi ý', '/thuc-don', NULL, 2, 1, 1),
    ('GLOBAL_FOOTER',         'GLOBAL',  'GLOBAL',     'FOOTER',       N'Chân Trang & Đăng Ký Bản Tin',
     N'Hệ thống chi nhánh, Hotline & Form Newsletter',
     N'Hiển thị thông tin trụ sở, danh sách chi nhánh đang hoạt động và biểu mẫu nhận bản tin.',
     NULL, NULL, NULL, 'FOOTER_INFO', 99, 1, 1)
) AS src (PlacementCode, PageGroup, PageRoute, SectionType, Title, Subtitle, [Description], ImageUrl, CtaLabel, CtaLink, LinkedPageCode, DisplayOrder, IsVisible, IsSystem)
ON target.PlacementCode = src.PlacementCode
WHEN NOT MATCHED THEN
    INSERT (PlacementCode, PageGroup, PageRoute, SectionType, Title, Subtitle, [Description], ImageUrl, CtaLabel, CtaLink, LinkedPageCode, DisplayOrder, IsVisible, IsSystem)
    VALUES (src.PlacementCode, src.PageGroup, src.PageRoute, src.SectionType, src.Title, src.Subtitle, src.[Description], src.ImageUrl, src.CtaLabel, src.CtaLink, src.LinkedPageCode, src.DisplayOrder, src.IsVisible, src.IsSystem);
GO

-- 3. Gỡ bỏ CK_CmsBanners_Area và mở rộng BannerArea -> VARCHAR(50)
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_CmsBanners_Area' AND parent_object_id = OBJECT_ID('dbo.CmsBanners')
)
BEGIN
    ALTER TABLE dbo.CmsBanners DROP CONSTRAINT CK_CmsBanners_Area;
    PRINT N'-> Đã gỡ bỏ ràng buộc cứng CK_CmsBanners_Area trên dbo.CmsBanners.';
END
GO

-- Drop index phụ thuộc BannerArea trước khi ALTER COLUMN, rồi tạo lại
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_CmsBanners_Area_Active_Order' AND object_id = OBJECT_ID('dbo.CmsBanners'))
BEGIN
    DROP INDEX IX_CmsBanners_Area_Active_Order ON dbo.CmsBanners;
END
GO

ALTER TABLE dbo.CmsBanners ALTER COLUMN BannerArea VARCHAR(50) NOT NULL;
GO

CREATE NONCLUSTERED INDEX IX_CmsBanners_Area_Active_Order
ON dbo.CmsBanners(BannerArea, IsActive, DisplayOrder)
INCLUDE (Title, Subtitle, ImageUrl, TargetUrl, StartAt, EndAt);
GO

-- Cập nhật sp_CMS_Admin_SaveBanner nhận @BannerArea VARCHAR(50)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SaveBanner
    @UserId           INT,
    @BannerId         INT           = NULL,
    @BannerArea       VARCHAR(50),
    @BannerType       VARCHAR(20)   = 'IMAGE',
    @Title            NVARCHAR(200),
    @Subtitle         NVARCHAR(300) = NULL,
    @Description      NVARCHAR(500) = NULL,
    @ContentText      NVARCHAR(MAX) = NULL,
    @ImageUrl         NVARCHAR(500) = NULL,
    @MobileImageUrl   NVARCHAR(500) = NULL,
    @TargetUrl        NVARCHAR(500) = NULL,
    @RelatedProductId INT           = NULL,
    @DisplayOrder     INT           = 0,
    @StartAt          DATETIME2(0)  = NULL,
    @EndAt            DATETIME2(0)  = NULL,
    @IsActive         BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    IF @BannerArea IS NULL OR LEN(LTRIM(RTRIM(@BannerArea))) = 0
    BEGIN
        THROW 50001, N'Vui lòng chọn khu vực hiển thị banner.', 1;
    END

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
                UPPER(LTRIM(RTRIM(@BannerArea))), @BannerType, @Title, @Subtitle, @Description, @ContentText,
                @ImageUrl, @MobileImageUrl, @TargetUrl, @RelatedProductId, @DisplayOrder,
                @StartAt, @EndAt, @IsActive, SYSDATETIME(), SYSDATETIME()
            );

            SET @BannerId = SCOPE_IDENTITY();
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsBanners
            SET BannerArea       = UPPER(LTRIM(RTRIM(@BannerArea))),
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

-- 4. Stored Procedures quản trị CmsPlacements (CRUD đầy đủ)
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_GetPlacements
    @UserId        INT,
    @PageGroup     VARCHAR(30)   = NULL,
    @SearchKeyword NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SELECT
        p.PlacementId,
        p.PlacementCode,
        p.PageGroup,
        p.PageRoute,
        p.SectionType,
        p.Title,
        p.Subtitle,
        p.[Description],
        p.ContentHtml,
        p.ImageUrl,
        p.CtaLabel,
        p.CtaLink,
        p.LinkedPageCode,
        p.DisplayOrder,
        p.IsVisible,
        p.IsSystem,
        (SELECT COUNT(1) FROM dbo.CmsBanners b WHERE b.BannerArea = p.PlacementCode AND b.IsActive = 1) AS ActiveBannerCount,
        p.CreatedAt,
        p.UpdatedAt
    FROM dbo.CmsPlacements p
    WHERE (@PageGroup IS NULL OR p.PageGroup = @PageGroup)
      AND (
          @SearchKeyword IS NULL
          OR p.Title LIKE N'%' + @SearchKeyword + N'%'
          OR p.Subtitle LIKE N'%' + @SearchKeyword + N'%'
          OR p.PlacementCode LIKE '%' + @SearchKeyword + '%'
          OR p.PageRoute LIKE '%' + @SearchKeyword + '%'
      )
    ORDER BY p.PageGroup ASC, p.DisplayOrder ASC, p.PlacementId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_SavePlacement
    @UserId         INT,
    @PlacementId    INT           = NULL,
    @PlacementCode  VARCHAR(50),
    @PageGroup      VARCHAR(30),
    @PageRoute      VARCHAR(100),
    @SectionType    VARCHAR(30)   = 'BANNER',
    @Title          NVARCHAR(200),
    @Subtitle       NVARCHAR(300) = NULL,
    @Description    NVARCHAR(500) = NULL,
    @ContentHtml    NVARCHAR(MAX) = NULL,
    @ImageUrl       NVARCHAR(500) = NULL,
    @CtaLabel       NVARCHAR(100) = NULL,
    @CtaLink        NVARCHAR(300) = NULL,
    @LinkedPageCode VARCHAR(50)   = NULL,
    @DisplayOrder   INT           = 1,
    @IsVisible      BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    SET @PlacementCode = UPPER(REPLACE(LTRIM(RTRIM(@PlacementCode)), ' ', '_'));
    SET @PageGroup = UPPER(LTRIM(RTRIM(@PageGroup)));

    IF LEN(@PlacementCode) = 0
    BEGIN
        THROW 50010, N'Mã vị trí Section (PlacementCode) không được để trống.', 1;
    END

    IF EXISTS (
        SELECT 1 FROM dbo.CmsPlacements
        WHERE PlacementCode = @PlacementCode
          AND (@PlacementId IS NULL OR PlacementId <> @PlacementId)
    )
    BEGIN
        THROW 50011, N'Mã vị trí Section đã tồn tại. Vui lòng chọn mã khác.', 1;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @PlacementId IS NULL OR @PlacementId = 0
        BEGIN
            INSERT INTO dbo.CmsPlacements (
                PlacementCode, PageGroup, PageRoute, SectionType, Title, Subtitle,
                [Description], ContentHtml, ImageUrl, CtaLabel, CtaLink, LinkedPageCode,
                DisplayOrder, IsVisible, IsSystem, CreatedAt, UpdatedAt
            )
            VALUES (
                @PlacementCode, @PageGroup, @PageRoute, @SectionType, @Title, @Subtitle,
                @Description, @ContentHtml, @ImageUrl, @CtaLabel, @CtaLink, @LinkedPageCode,
                @DisplayOrder, @IsVisible, 0, SYSDATETIME(), SYSDATETIME()
            );

            SET @PlacementId = SCOPE_IDENTITY();
        END
        ELSE
        BEGIN
            UPDATE dbo.CmsPlacements
            SET PageGroup      = @PageGroup,
                PageRoute      = @PageRoute,
                SectionType    = @SectionType,
                Title          = @Title,
                Subtitle       = @Subtitle,
                [Description]  = @Description,
                ContentHtml    = @ContentHtml,
                ImageUrl       = @ImageUrl,
                CtaLabel       = @CtaLabel,
                CtaLink        = @CtaLink,
                LinkedPageCode = @LinkedPageCode,
                DisplayOrder   = @DisplayOrder,
                IsVisible      = @IsVisible,
                UpdatedAt      = SYSDATETIME()
            WHERE PlacementId = @PlacementId;
        END

        COMMIT TRANSACTION;

        SELECT @PlacementId AS SavedPlacementId, @PlacementCode AS SavedPlacementCode, N'Đã lưu cấu hình Section thành công.' AS Message;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_TogglePlacementVisibility
    @UserId      INT,
    @PlacementId INT,
    @IsVisible   BIT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    UPDATE dbo.CmsPlacements
    SET IsVisible = @IsVisible,
        UpdatedAt = SYSDATETIME()
    WHERE PlacementId = @PlacementId;

    SELECT @PlacementId AS PlacementId,
           CASE WHEN @IsVisible = 1 THEN N'Đã bật hiển thị Section.' ELSE N'Đã tạm ẩn Section.' END AS Message;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_Admin_DeletePlacement
    @UserId      INT,
    @PlacementId INT
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.sp_CMS_Helper_CheckManagePermission @UserId = @UserId;

    DECLARE @IsSystem BIT;
    SELECT @IsSystem = IsSystem FROM dbo.CmsPlacements WHERE PlacementId = @PlacementId;

    IF @IsSystem IS NULL
    BEGIN
        THROW 50012, N'Không tìm thấy Section cần xóa.', 1;
    END

    IF @IsSystem = 1
    BEGIN
        THROW 50013, N'Không thể xóa Section mặc định của hệ thống. Bạn có thể tắt hiển thị thay thế.', 1;
    END

    DELETE FROM dbo.CmsPlacements WHERE PlacementId = @PlacementId;
    SELECT @PlacementId AS DeletedPlacementId, N'Đã xóa Section thành công.' AS Message;
END;
GO

-- 5. SP công khai cho Storefront lấy danh sách Section & Banner theo PageGroup
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetPublicPageSections
    @PageGroup VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    -- ResultSet 1: Các Section đang bật theo thứ tự
    SELECT
        p.PlacementId,
        p.PlacementCode,
        p.PageGroup,
        p.PageRoute,
        p.SectionType,
        p.Title,
        p.Subtitle,
        p.[Description],
        p.ContentHtml,
        p.ImageUrl,
        p.CtaLabel,
        p.CtaLink,
        p.LinkedPageCode,
        p.DisplayOrder,
        p.IsVisible
    FROM dbo.CmsPlacements p
    WHERE p.IsVisible = 1
      AND (@PageGroup IS NULL OR p.PageGroup = @PageGroup)
    ORDER BY p.DisplayOrder ASC, p.PlacementId ASC;

    -- ResultSet 2: Banner đang hoạt động gắn với các Section trên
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
        b.DisplayOrder,
        b.StartAt,
        b.EndAt,
        b.IsActive
    FROM dbo.CmsBanners b
    WHERE b.IsActive = 1
      AND (b.StartAt IS NULL OR b.StartAt <= @Now)
      AND (b.EndAt IS NULL OR b.EndAt >= @Now)
      AND EXISTS (
          SELECT 1 FROM dbo.CmsPlacements p
          WHERE p.PlacementCode = b.BannerArea
            AND p.IsVisible = 1
            AND (@PageGroup IS NULL OR p.PageGroup = @PageGroup)
      )
    ORDER BY b.DisplayOrder ASC, b.BannerId ASC;
END;
GO

-- 6. Ẩn bản ghi kỹ thuật CMS_PAGE_SECTIONS khỏi tab Trang tĩnh & Chính sách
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
    WHERE p.PageCode <> 'CMS_PAGE_SECTIONS'
    ORDER BY p.PageId ASC;
END;
GO

PRINT N'=== HOÀN TẤT BƯỚC 1: BẢNG CmsPlacements & GỠ CK_CmsBanners_Area (SCRIPT 69) ===';
GO
