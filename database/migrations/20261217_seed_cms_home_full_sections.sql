-- =============================================================================
-- Migration: 20261217_seed_cms_home_full_sections.sql
-- Purpose  : Hoàn thiện đầy đủ dữ liệu luồng CMS cho Trang Đặt Món (/home):
--            1. Thay ảnh slide-01-desktop.webp bị lỗi chấm chữ "à" bằng ảnh bìa sạch
--               /assets/images/hero/fiin-10nam-cover.jpg
--            2. Bổ sung các Placement chuẩn cho PageGroup = 'HOME':
--               HOME_VOUCHERS, HOME_SHELF_COFFEE, HOME_SHELF_TEA, HOME_SHELF_COMBO
--            3. Seed 4 thẻ Voucher công khai khớp mã thật dbo.Vouchers trong CmsBanners
--               (BannerArea = 'HOME_VOUCHERS') để khách vãng lai & Admin quản trị trực tiếp qua CMS.
-- Idempotent: YES
-- =============================================================================
SET NOCOUNT ON;

DECLARE @UAdmin INT = (
    SELECT TOP 1 UserId
    FROM dbo.Users
    WHERE Username = 'admin'
    ORDER BY UserId
);

-- 1. Thay ảnh lỗi ở slide đầu HOME_SLIDER (cả Desktop & Mobile) bằng ảnh bìa kỷ niệm 10 năm sắc nét
UPDATE dbo.CmsBanners
SET Title          = N'Mười Năm Một Chất Phin Sài Gòn — Nhập Mã FIIN10NAM Giảm 15%',
    Subtitle       = N'Kỷ niệm 10 năm rang mộc 2016 – 2026 · Giao nóng trong 20 phút',
    ImageUrl       = '/assets/images/hero/fiin-10nam-cover.jpg',
    MobileImageUrl = '/assets/images/hero/fiin-10nam-cover.jpg',
    TargetUrl      = '/uu-dai',
    UpdatedAt      = GETDATE()
WHERE BannerArea = 'HOME_SLIDER'
  AND (
      ImageUrl = '/assets/images/hero/slide-01-desktop.webp'
      OR MobileImageUrl = '/assets/images/hero/slide-01-desktop.webp'
  );

-- 2. Đồng bộ đầy đủ 6 Placement của trang Đặt Món (/home) trong dbo.CmsPlacements
DECLARE @HomePlacements TABLE (
    PlacementCode NVARCHAR(80),
    SectionType   NVARCHAR(30),
    Title         NVARCHAR(200),
    Subtitle      NVARCHAR(300),
    [Description] NVARCHAR(500),
    ImageUrl      NVARCHAR(500),
    CtaLabel      NVARCHAR(100),
    CtaLink       NVARCHAR(300),
    DisplayOrder  INT,
    IsVisible     BIT
);

INSERT INTO @HomePlacements
(PlacementCode, SectionType, Title, Subtitle, [Description], ImageUrl, CtaLabel, CtaLink, DisplayOrder, IsVisible)
VALUES
(N'HOME_SLIDER', N'SLIDER',
 N'Slider Chiến Dịch Trang Đặt Món',
 N'Các chương trình nổi bật đầu trang Đặt món (/home)',
 N'Bộ banner quảng bá món mới và ưu đãi theo mùa quản lý trực tiếp từ CMS.',
 N'/assets/images/hero/fiin-10nam-cover.jpg', N'Xem thực đơn', N'/san-pham', 1, 1),

(N'HOME_VOUCHERS', N'BANNER',
 N'Ưu Đãi & Mã Giảm Giá Hôm Nay',
 N'Sao chép mã giảm giá thật áp dụng ngay khi đặt món',
 N'Dải thẻ mã khuyến mãi hiển thị công khai trên trang Đặt món và đồng bộ với ví voucher thành viên.',
 NULL, N'Xem tất cả ưu đãi', N'/uu-dai', 2, 1),

(N'HOME_SHELF_COFFEE', N'RICH_TEXT',
 N'MỘT CHẤT PHIN TỪ 2016',
 N'Cà phê phin rang mộc chuẩn vị Sài Gòn — chờ đủ sáu phút cho giọt cốt đậm sâu',
 N'Kệ trưng bày dòng Cà Phê Phin truyền thống và đặc sản rang mộc của Cà Phê Fiin.',
 NULL, N'Xem tất cả Cà phê', N'/san-pham?cat=ca-phe', 3, 1),

(N'HOME_PAIRING_BANNER', N'BANNER',
 N'GÓC ĐIỂM TÂM SÀI GÒN',
 N'Ghép bất kỳ 1 ly nước lẻ + 1 bánh ngọt — Tự động giảm ngay 10.000đ trong giỏ hàng',
 N'Khối gợi ý kết hợp đồ uống và bánh ngọt thủ công cho bữa sáng tròn vị.',
 N'/assets/images/products/cb-sang-sg.png', N'Khám phá Combo', N'/san-pham?cat=combo-uu-dai', 4, 1),

(N'HOME_SHELF_TEA', N'RICH_TEXT',
 N'TRÀ SỮA & TRÀ TRÁI CÂY TƯƠI MÁT',
 N'Ủ trà nguyên lá kết hợp trái cây tươi tuyển chọn mỗi sáng',
 N'Kệ trưng bày các dòng Trà sữa béo mịn và Trà trái cây thanh mát giải nhiệt Sài Gòn.',
 NULL, N'Xem nhóm Trà', N'/san-pham?cat=tra-trai-cay', 5, 1),

(N'HOME_SHELF_COMBO', N'RICH_TEXT',
 N'COMBO BỮA SÁNG & TIẾT KIỆM',
 N'Bộ điểm tâm chuẩn gu từ 52.000đ — Đặt nhanh giao nóng trong 20 phút',
 N'Kệ trưng bày 4 Combo bữa sáng cố định tiết kiệm và tiện lợi.',
 N'/assets/images/products/cb-sang-sg.png', N'Đặt Combo ngay', N'/san-pham?cat=combo-uu-dai', 6, 1);

MERGE dbo.CmsPlacements AS tgt
USING @HomePlacements AS src
ON tgt.PlacementCode = src.PlacementCode
WHEN MATCHED THEN
    UPDATE SET
        tgt.PageGroup     = N'HOME',
        tgt.PageRoute     = N'/home',
        tgt.SectionType   = src.SectionType,
        tgt.Title         = src.Title,
        tgt.Subtitle      = src.Subtitle,
        tgt.[Description] = src.[Description],
        tgt.ImageUrl      = COALESCE(src.ImageUrl, tgt.ImageUrl),
        tgt.CtaLabel      = src.CtaLabel,
        tgt.CtaLink       = src.CtaLink,
        tgt.DisplayOrder  = src.DisplayOrder,
        tgt.IsVisible     = src.IsVisible,
        tgt.UpdatedAt     = GETDATE()
WHEN NOT MATCHED THEN
    INSERT (PlacementCode, PageGroup, PageRoute, SectionType, Title, Subtitle, [Description], ImageUrl, CtaLabel, CtaLink, DisplayOrder, IsVisible, IsSystem, CreatedAt, UpdatedAt)
    VALUES (src.PlacementCode, N'HOME', N'/home', src.SectionType, src.Title, src.Subtitle, src.[Description], src.ImageUrl, src.CtaLabel, src.CtaLink, src.DisplayOrder, src.IsVisible, 1, GETDATE(), GETDATE());

-- 3. Seed 4 thẻ Voucher công khai khớp 100% mã thật trong dbo.Vouchers dưới BannerArea = 'HOME_VOUCHERS'
DECLARE @VoucherBanners TABLE (
    Title        NVARCHAR(200),
    Subtitle     NVARCHAR(300),
    [Description] NVARCHAR(500),
    ContentText  NVARCHAR(200),
    TargetUrl    NVARCHAR(300),
    DisplayOrder INT
);

INSERT INTO @VoucherBanners (Title, Subtitle, [Description], ContentText, TargetUrl, DisplayOrder)
VALUES
(N'FIIN10NAM',  N'GIẢM 15%',      N'Tri ân 10 năm Cà Phê Fiin · Đơn tối thiểu 80.000đ',  N'FIIN10NAM',  N'/uu-dai', 1),
(N'CHAOBANMOI', N'GIẢM 15.000đ',  N'Quà chào bạn mới đặt món · Đơn tối thiểu 50.000đ',  N'CHAOBANMOI', N'/uu-dai', 2),
(N'COMBOSANG',  N'GIẢM 10.000đ',  N'Ưu đãi bữa sáng Sài Gòn · Đơn tối thiểu 65.000đ',   N'COMBOSANG',  N'/san-pham', 3),
(N'FREESHIP25', N'GIẢM 20.000đ',  N'Hỗ trợ giao nóng tận nơi · Đơn tối thiểu 120.000đ', N'FREESHIP25', N'/san-pham', 4);

MERGE dbo.CmsBanners AS tgt
USING @VoucherBanners AS src
ON tgt.BannerArea = N'HOME_VOUCHERS' AND tgt.Title = src.Title
WHEN MATCHED THEN
    UPDATE SET
        tgt.BannerType    = N'MARQUEE_TEXT',
        tgt.Subtitle      = src.Subtitle,
        tgt.[Description] = src.[Description],
        tgt.ContentText   = src.ContentText,
        tgt.TargetUrl     = src.TargetUrl,
        tgt.DisplayOrder  = src.DisplayOrder,
        tgt.IsActive      = 1,
        tgt.StartAt       = '2026-01-01',
        tgt.EndAt         = '2027-12-31',
        tgt.UpdatedAt     = GETDATE()
WHEN NOT MATCHED THEN
    INSERT (BannerArea, BannerType, Title, Subtitle, [Description], ContentText, TargetUrl, DisplayOrder, StartAt, EndAt, IsActive, CreatedAt, UpdatedAt)
    VALUES (N'HOME_VOUCHERS', N'MARQUEE_TEXT', src.Title, src.Subtitle, src.[Description], src.ContentText, src.TargetUrl, src.DisplayOrder, '2026-01-01', '2027-12-31', 1, GETDATE(), GETDATE());

-- Verify kết quả
SELECT PlacementCode, SectionType, Title, DisplayOrder, IsVisible
FROM dbo.CmsPlacements
WHERE PageGroup = N'HOME'
ORDER BY DisplayOrder;

SELECT BannerId, BannerArea, Title, Subtitle, ImageUrl, DisplayOrder, IsActive
FROM dbo.CmsBanners
WHERE BannerArea IN (N'HOME_SLIDER', N'HOME_VOUCHERS', N'HOME_PAIRING_BANNER')
  AND IsActive = 1
ORDER BY BannerArea, DisplayOrder;
GO
