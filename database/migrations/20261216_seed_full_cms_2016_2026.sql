-- =============================================================================
-- Migration/Seed: 20261216_seed_full_cms_2016_2026.sql
-- Mục tiêu:
--   Lấp đầy dữ liệu CMS chuẩn 10 năm (08/2016 -> 12/2026) cho toàn bộ 7 bảng CMS:
--     1. CmsArticleCategories (6 chuyên mục: 5 Active + 1 Inactive)
--     2. CmsArticles (36 bài viết trải đều 2016..2026, đủ 6 Status:
--        Published, Scheduled tương lai & quá giờ, PendingReview, InVault, Archived,
--        Draft riêng tư & Draft cộng tác; 100% ảnh thật đang tồn tại & ProductId thật)
--     3. CmsArticleCollaborators (chia sẻ quyền cộng tác nháp giữa admin/content1/ql_q3)
--     4. CmsBanners (12 banner: đủ 3 BannerType IMAGE/MARQUEE_TEXT/VIDEO, đủ vùng
--        LANDING_HERO/LANDING_MARQUEE/HOME_SLIDER/HOME_PAIRING_BANNER, gồm cả hết hạn & sắp chạy)
--     5. CmsStaticPages (FOOTER_INFO, LANDING_3D_ALBUM, CMS_PRODUCT_SHOWCASES, ABOUT_US,
--        RETURN_POLICY — 100% hợp lệ ISJSON(ContentJson)=1, giữ nguyên CMS_BLUEPRINT_LANDING)
--     6. CmsPlacements (làm giàu đầy đủ cột cho 7 system placements + 1 custom placement)
--     7. CmsNewsletterSubscribers (180 email trải đều 08/2016 -> 12/2026, cả Active & Unsubscribed)
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

BEGIN TRAN;

-- =============================================================================
-- 1. CHUYÊN MỤC BÀI VIẾT (dbo.CmsArticleCategories) — 6 chuyên mục (5 Active, 1 Inactive)
-- =============================================================================
DECLARE @CatSeed TABLE (
    CategorySlug VARCHAR(100)  NOT NULL,
    CategoryName NVARCHAR(100) NOT NULL,
    [Description] NVARCHAR(300) NOT NULL,
    DisplayOrder INT           NOT NULL,
    IsActive     BIT           NOT NULL,
    CreatedAt    DATETIME2(0)  NOT NULL
);

INSERT INTO @CatSeed VALUES
('di-san-sai-gon',        N'Di Sản & Văn Hóa Sài Gòn',       N'Ký ức cà phê vợt, phin nhôm và nhịp sống Sài Gòn xưa & nay.',                      1, 1, '2016-08-01 08:00:00'),
('nghe-thuat-pha-che',    N'Nghệ Thuật Rang Xay & Pha Chế',  N'Kiến thức chọn hạt Robusta – Arabica Tây Nguyên, công thức pha phin và ủ trà.',    2, 1, '2016-08-01 08:05:00'),
('hanh-trinh-10-nam',     N'Hành Trình 10 Năm Fiin',         N'Các cột mốc phát triển chuỗi 5 cửa hàng Cà Phê Fiin từ 2016 đến 2026.',            3, 1, '2016-08-01 08:10:00'),
('uu-dai-su-kien',        N'Ưu Đãi & Sự Kiện Mùa Vụ',        N'Chương trình combo sáng, ưu đãi thành viên và các bộ sưu tập theo mùa.',            4, 1, '2016-08-01 08:15:00'),
('chuyen-quan-khach',     N'Chuyện Quán & Khách Quen',       N'Những câu chuyện nhỏ nơi góc bàn gỗ, người pha chế và khách hàng thân thiết.',      5, 1, '2016-08-01 08:20:00'),
('nhat-ky-thu-nghiem-cu', N'Nhật Ký Thử Nghiệm (Lưu trữ)',   N'Chuyên mục nội bộ giai đoạn đầu 2016–2018 (đã ngưng hiển thị ngoài Web).',          6, 0, '2016-08-01 08:25:00');

MERGE dbo.CmsArticleCategories AS tgt
USING @CatSeed AS src ON tgt.CategorySlug = src.CategorySlug
WHEN MATCHED THEN
    UPDATE SET
        tgt.CategoryName  = src.CategoryName,
        tgt.[Description] = src.[Description],
        tgt.DisplayOrder  = src.DisplayOrder,
        tgt.IsActive      = src.IsActive,
        tgt.UpdatedAt     = '2026-12-15 10:00:00'
WHEN NOT MATCHED THEN
    INSERT (CategoryName, CategorySlug, [Description], DisplayOrder, IsActive, CreatedAt, UpdatedAt)
    VALUES (src.CategoryName, src.CategorySlug, src.[Description], src.DisplayOrder, src.IsActive, src.CreatedAt, src.CreatedAt);

DECLARE @CatDiSan   INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'di-san-sai-gon');
DECLARE @CatPhaChe  INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'nghe-thuat-pha-che');
DECLARE @Cat10Nam   INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'hanh-trinh-10-nam');
DECLARE @CatUuDai   INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'uu-dai-su-kien');
DECLARE @CatChuyen  INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'chuyen-quan-khach');
DECLARE @CatArchive INT = (SELECT CategoryId FROM dbo.CmsArticleCategories WHERE CategorySlug = 'nhat-ky-thu-nghiem-cu');

-- =============================================================================
-- 2. BÀI VIẾT CMS (dbo.CmsArticles) — 36 bài viết 08/2016 -> 12/2026, đủ 6 Status
-- =============================================================================
-- Ảnh thật đã xác minh tồn tại trên đĩa:
DECLARE @ImgA1 NVARCHAR(500) = '/assets/images/articles/20261127003752_1e6b01cc041943d1a70542486377a28c.png';
DECLARE @ImgA2 NVARCHAR(500) = '/assets/images/articles/20261127003912_41958bbc5bc041f581e6ee19b0c97e12.png';
DECLARE @ImgA3 NVARCHAR(500) = '/assets/images/articles/20261127004411_193630b61dc047a1a14d2b45e9d37371.png';
DECLARE @ImgA4 NVARCHAR(500) = '/assets/images/articles/20261127004512_4115ac3d5123465abccff03a1c15ff2b.png';
DECLARE @ImgA5 NVARCHAR(500) = '/assets/images/articles/20261127004813_d748c78416404aae924bb08ad436d777.png';
DECLARE @ImgA6 NVARCHAR(500) = '/assets/images/articles/20261127004923_74f5c633fa5f4bb7916133faa52e722d.png';
DECLARE @ImgA7 NVARCHAR(500) = '/assets/images/articles/20261127005353_96384e78472b4ff0b60e1fea6a4572b0.png';
DECLARE @ImgC1 NVARCHAR(500) = '/assets/images/cms/20261127105857_666dca988d6b4057adf315484ec10099.png';

-- Kiểm tra các UserId hợp lệ (admin=1, fallback nếu 115/116 chưa có)
DECLARE @UAdmin   INT = 1;
DECLARE @UContent INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'content1'), 1);
DECLARE @UManager INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'ql_q3_minh'), 1);

-- Lấy ProductId thực tế của 4 Combo Bữa Sáng mới
DECLARE @PidCbSg  INT = ISNULL((SELECT TOP 1 ProductId FROM dbo.Products WHERE ProductCode = 'CB-SANG-SG'), 81);
DECLARE @PidCbDen INT = ISNULL((SELECT TOP 1 ProductId FROM dbo.Products WHERE ProductCode = 'CB-SANG-DEN'), 80);

DECLARE @ArtSeed TABLE (
    Slug            VARCHAR(255)   NOT NULL,
    Title           NVARCHAR(255)  NOT NULL,
    CategoryId      INT            NOT NULL,
    Summary         NVARCHAR(500)  NOT NULL,
    PullQuote       NVARCHAR(500)  NOT NULL,
    Content         NVARCHAR(MAX)  NOT NULL,
    ThumbnailUrl    NVARCHAR(500)  NOT NULL,
    Caption         NVARCHAR(255)  NOT NULL,
    AuthorName      NVARCHAR(100)  NOT NULL,
    ReadTimeMinutes INT            NOT NULL,
    RelatedProdIds  VARCHAR(255)   NULL,
    IsFeatured      BIT            NOT NULL,
    [Status]        VARCHAR(20)    NOT NULL,
    PublishedAt     DATETIME2(0)   NULL,
    IsActive        BIT            NOT NULL,
    ViewCount       INT            NOT NULL,
    CreatedBy       INT            NOT NULL,
    CreatedAt       DATETIME2(0)   NOT NULL,
    UpdatedAt       DATETIME2(0)   NOT NULL
);

INSERT INTO @ArtSeed VALUES
-- === 2016 (Khai trương Q1) ===
('khai-truong-goc-nho-nguyen-du-2016',
 N'Tháng 8/2016: Góc Nhỏ Nguyễn Du & Giọt Cà Phê Phin Đầu Tiên',
 @Cat10Nam,
 N'Câu chuyện những ngày đầu mở cửa hàng chính Cà Phê Fiin tại 128 Nguyễn Du, Quận 1 với 12 bộ bàn gỗ cũ và chiếc máy rang nhỏ.',
 N'Một ly cà phê ngon không cần ồn ào — chỉ cần đủ chậm để giọt đầu tiên chạm đáy ly thủy tinh.',
 N'<h2>Khởi đầu từ một căn gác nhỏ Quận 1</h2><p>Sáng ngày 15/08/2016, cánh cửa gỗ màu xanh rêu tại 128 Nguyễn Du lần đầu mở đón những vị khách sớm nhất của Sài Gòn. Thực đơn ngày ấy vỏn vẹn 6 món cà phê phin truyền thống và bánh mì que pate nóng.</p><blockquote><p>Chúng tôi giữ nguyên tỷ lệ rang mộc 70% Robusta Buôn Ma Thuột – 30% Arabica Cầu Đất suốt một thập kỷ qua.</p></blockquote><p>Chính sự kiên định với chất lượng hạt và cung cách phục vụ thân tình đã giữ chân những vị khách đầu tiên trở thành người quen suốt 10 năm.</p>',
 @ImgA1, N'Góc quầy pha chế đầu tiên tại 128 Nguyễn Du, Quận 1 (08/2016).', N'Nguyễn Ngọc Linh', 5, '80,81,83', 1, 'Published', '2016-08-18 08:30:00', 1, 4820, @UAdmin, '2016-08-16 14:00:00', '2016-08-18 08:30:00'),

('vi-sao-ca-phe-phin-nhom-van-la-linh-hon-sai-gon',
 N'Vì Sao Chiếc Phin Nhôm Xưa Vẫn Là Linh Hồn Cà Phê Sài Gòn',
 @CatDiSan,
 N'Giữa thời đại máy pha espresso tốc độ cao, chiếc phin nhôm nhỏ giọt chậm rãi vẫn giữ vị trí không thể thay thế trong văn hóa thưởng thức của người Sài Gòn.',
 N'Phin nhôm dẫn nhiệt đều, giữ trọn lớp dầu cà phê sánh mịn mà giấy lọc không bao giờ tái hiện hết.',
 N'<h2>Chất liệu nhôm mỏng & nhịp nhỏ giọt chuẩn 55 giây</h2><p>Không phải ngẫu nhiên các tiệm cà phê lâu đời ở Sài Gòn đều chuộng phin nhôm truyền thống thay vì inox dày. Nhôm truyền nhiệt nhanh, giúp bột cà phê nở đều ngay ở bước ủ 20ml nước sôi đầu tiên.</p><p>Tại Cà Phê Fiin, mỗi phin đều được tráng nước nóng trước khi nén nhẹ, đảm bảo hương thơm bung tỏa mà không bị khét đắng.</p>',
 @ImgA2, N'Chiếc phin nhôm truyền thống pha trực tiếp tại quầy Fiin.', N'Lê Quốc Bảo', 4, '83,80', 0, 'Published', '2016-11-12 09:00:00', 1, 3190, @UAdmin, '2016-11-10 10:00:00', '2016-11-12 09:00:00'),

-- === 2017 ===
('hanh-trinh-chon-hat-robusta-buon-ma-thuot',
 N'Chuyến Đi Buôn Ma Thuột Mùa Thu Hoạch Hạt Chín Đỏ 2017',
 @CatPhaChe,
 N'Ghi chép chuyến khảo sát nông trại đối tác tại Đắk Lắk — nơi Fiin cam kết thu mua 100% trái chín hái chọn cho mẻ rang mộc.',
 N'Muốn ly cà phê sữa đá ngọt hậu không gắt cổ, hạt phải chín đỏ ngay từ trên cành.',
 N'<h2>Hái chọn trái chín 95% thay vì tuốt cành</h2><p>Tháng 01/2017, đội ngũ rang xay của Fiin dành trọn hai tuần tại huyện Cư M''gar để chuẩn hóa quy trình sơ chế Honey cho dòng Robusta chủ lực.</p><p>Vị đắng thanh, hậu socola đậm và độ sánh cao giúp ly Cà Phê Đen Đá của Fiin giữ trọn hương vị ngay cả khi đá tan.</p>',
 @ImgA3, N'Nông trại cà phê Robusta chín đỏ đối tác của Fiin tại Đắk Lắk.', N'Lê Quốc Bảo', 6, '80,81,82', 0, 'Published', '2017-02-20 08:00:00', 1, 2940, @UAdmin, '2017-02-18 15:00:00', '2017-02-20 08:00:00'),

('chuyen-ly-bac-xiu-ba-tang-cua-nguoi-hoa-cho-lon',
 N'Nguồn Gốc Ly Bạc Xỉu Ba Tầng Giữa Lòng Sài Gòn – Chợ Lớn',
 @CatDiSan,
 N'Từ chữ "Bạc Tẩy Xỉu Phé" của các tiệm nước người Hoa xưa đến công thức Bạc Xỉu ba tầng béo thơm hiện đại tại Fiin.',
 N'Bạc Xỉu không chỉ dành cho người ngại đắng — đó là thức uống cân bằng hoàn hảo giữa sữa đặc, sữa tươi và lớp cà phê đánh bọt.',
 N'<h2>"Bạc Tẩy Xỉu Phé" — Ly trắng thêm chút cà phê</h2><p>Vào thập niên 1950 tại khu Chợ Lớn, những người lao động sớm và trẻ nhỏ thường gọi một ly sữa nóng pha thêm vài muỗng cà phê để thơm mùi nhưng không say caffein.</p><p>Ngày nay, Fiin pha chế Bạc Xỉu 3 lớp rõ rệt: sữa đặc nguyên kem dưới đáy, sữa tươi thanh trùng ở giữa và lớp cà phê phin lắc bọt mịn phía trên.</p>',
 @ImgA4, N'Ly Bạc Xỉu 3 tầng đặc trưng của Cà Phê Fiin.', N'Nguyễn Ngọc Linh', 5, '82,81', 0, 'Published', '2017-08-15 09:30:00', 1, 4120, @UContent, '2017-08-13 11:00:00', '2017-08-15 09:30:00'),

-- === 2018 ===
('banh-bo-nuong-la-dua-va-ky-uc-xe-banh-sai-gon',
 N'Bánh Bò Nướng Lá Dứa Rễ Tre & Ký Ức Những Buổi Chiều Mưa',
 @CatChuyen,
 N'Tại sao một chiếc bánh bò nướng rễ tre thơm mùi cốt dừa lại trở thành "bạn đồng hành" ăn ý nhất bên cạnh ly cà phê đen đá?',
 N'Vị béo nhẹ của nước cốt dừa và hương lá dứa tươi làm dịu đi cái đắng đậm của Robusta rang vừa.',
 N'<h2>Mẻ bánh nướng mới mỗi 6 giờ sáng</h2><p>Thay vì nhập bánh công nghiệp để sẵn nhiều ngày, bếp bánh của Fiin nướng từng khuôn gang nhỏ mỗi sáng sớm để giữ trọn cấu trúc rễ tre mềm dẻo và lớp vỏ cháy cạnh thơm lừng.</p>',
 @ImgA5, N'Bánh bò nướng lá dứa rễ tre phục vụ cùng cà phê phin.', N'Nguyễn Ngọc Linh', 4, '74,80,82', 0, 'Published', '2018-04-10 08:15:00', 1, 2680, @UContent, '2018-04-08 16:00:00', '2018-04-10 08:15:00'),

('bi-quyet-u-tra-trai-cay-tuoi-khong-chat-dang',
 N'Bí Quyết Ủ Trà Ô Long & Trà Hoa Lài Cho Dòng Trà Trái Cây 2018',
 @CatPhaChe,
 N'Nhiệt độ nước 85°C và thời gian ủ đúng 7 phút là ranh giới giữa một nền trà thanh ngọt hậu và ly trà bị chát gắt.',
 N'Trà trái cây ngon bắt đầu từ nền trà thanh trong, không bị siro lấn át hương tự nhiên.',
 N'<h2>Đánh thức hương trà bằng kỹ thuật sốc nhiệt đá</h2><p>Sau khi ủ trà hoa lài và trà ô long rang ở đúng ngưỡng nhiệt độ, toàn bộ nước cốt được làm lạnh nhanh bằng đá tinh khiết để khóa hương thơm và giữ màu nước vàng hổ phách trong vắt.</p>',
 @ImgA6, N'Nền trà hoa lài và trà ô long tươi pha chế mỗi 4 giờ tại quầy.', N'Lê Quốc Bảo', 5, '95,96,97', 0, 'Published', '2018-10-22 10:00:00', 1, 3050, @UContent, '2018-10-20 14:30:00', '2018-10-22 10:00:00'),

-- === 2019 (Mở Chi nhánh Quận 3) ===
('khai-truong-chi-nhanh-thu-2-quan-3-vo-van-tan',
 N'Chào Quận 3: Cửa Hàng Thứ 2 Của Cà Phê Fiin Trên Phố Võ Văn Tần',
 @Cat10Nam,
 N'Tháng 07/2019 đánh dấu cột mốc mở rộng đầu tiên của Fiin với không gian biệt thự cổ thoáng rộng tại Quận 3, phục vụ dân văn phòng & sinh viên.',
 N'Thêm một khoảng sân ngập nắng dưới tán me già Quận 3 cho những buổi sáng cà phê chậm rãi.',
 N'<h2>Không gian gạch bông cổ & quầy pha chế mở</h2><p>Sau 3 năm gắn bó với góc phố Nguyễn Du, Cà Phê Fiin chính thức khai trương chi nhánh thứ 2 tại Quận 3 vào ngày 05/07/2019. Không gian vẫn giữ tinh thần Sài Gòn hoài cổ nhưng mở rộng khu vực bàn làm việc dài cho khách văn phòng.</p>',
 @ImgA7, N'Không gian chi nhánh Cà Phê Fiin Quận 3 ngày khai trương 07/2019.', N'Nguyễn Ngọc Linh', 4, '81,95,77', 0, 'Published', '2019-07-06 08:00:00', 1, 3890, @UAdmin, '2019-07-04 17:00:00', '2019-07-06 08:00:00'),

('ra-mat-dong-tra-sua-nang-cap-tran-chau-duong-den',
 N'Ra Mắt Bộ Sưu Tập Trà Sữa Thủ Công & Trân Châu Đường Đen Nấu Tươi',
 @CatUuDai,
 N'Trân châu được đảo tay cùng đường đen Okinawa trong 45 phút mỗi sáng để hạt dẻo mềm, không bị sượng khi gặp đá lạnh.',
 N'Nói không với bột béo công nghiệp — chỉ dùng trà lá nguyên chất và sữa tươi thanh trùng.',
 N'<h2>7 hương vị trà sữa cân bằng độ ngọt</h2><p>Từ Trà Sữa Truyền Thống, Ô Long Rang đến Matcha Latte và Khoai Môn Tươi nghiền tay, mỗi ly đều cho phép tùy chỉnh mức đường 0–100% và mức đá theo đúng khẩu vị khách hàng.</p>',
 @ImgC1, N'Bộ sưu tập 7 món Trà Sữa thủ công tại Cà Phê Fiin.', N'Nguyễn Ngọc Linh', 5, '88,89,91,93', 0, 'Published', '2019-11-18 09:00:00', 1, 3420, @UContent, '2019-11-16 11:00:00', '2019-11-18 09:00:00'),

-- === 2020 (Giao hàng & vượt dịch đợt 1) ===
('fiin-giao-tan-nha-giu-tron-vi-da-rieng',
 N'Cà Phê Fiin Giao Tận Cửa: Đóng Gói Tách Đá & Đường Que Riêng Biệt',
 @CatChuyen,
 N'Giai đoạn giãn cách 2020 giúp Fiin hoàn thiện quy chuẩn đóng gói giao hàng: tách riêng cà phê, đá viên và túi đường que vệ sinh.',
 N'Dù uống tại nhà hay văn phòng, ly cà phê mở nắp vẫn giữ trọn lớp bọt và độ đậm như ngồi tại quầy.',
 N'<h2>Quy chuẩn giao hàng 3 lớp bảo toàn hương vị</h2><p>Mỗi đơn đặt giao hàng trực tuyến được đóng trong ly nắp ép màng chắc chắn, kèm đá đóng túi riêng và 1–2 gói đường que cho khách tự điều chỉnh vị ngọt.</p>',
 @ImgA2, N'Bộ đóng gói giao hàng tách đá của Cà Phê Fiin.', N'Trần Thảo Vy', 4, '80,81,82', 0, 'Published', '2020-04-12 08:30:00', 1, 2750, @UContent, '2020-04-10 15:00:00', '2020-04-12 08:30:00'),

('ca-phe-kem-muoi-su-ket-hop-tu-co-do-hue-den-sai-gon',
 N'Cà Phê Kem Muối: Hành Trình Từ Cố Đô Huế Đến Góc Quán Sài Gòn',
 @CatPhaChe,
 N'Lớp kem đánh bông có vị mặn dịu nhẹ giúp giảm vị gắt tự nhiên của cà phê và bật lên hậu ngọt sâu khó quên.',
 N'Một chút muối tinh đánh cùng kem sữa béo đủ biến ly cà phê quen thuộc thành trải nghiệm hoàn toàn mới.',
 N'<h2>Công thức lớp kem muối đánh bông chuẩn 4°C</h2><p>Lớp kem muối tại Fiin được đánh theo mẻ nhỏ mỗi 3 tiếng từ whipping cream và muối biển tinh luyện, rắc thêm chút bột cacao nguyên chất phía trên.</p>',
 @ImgA3, N'Ly Cà Phê Kem Muối best-seller tại hệ thống Fiin.', N'Lê Quốc Bảo', 5, '84,92', 1, 'Published', '2020-10-08 09:00:00', 1, 5610, @UContent, '2020-10-06 10:00:00', '2020-10-08 09:00:00'),

-- === 2021 (Vượt đại dịch & Mở Chi nhánh Bình Thạnh) ===
('nhung-ngay-sai-gon-lang-im-va-ly-ca-phe-gui-tuyen-dau',
 N'Mùa Hè 2021: Những Ly Cà Phê Tiếp Sức Gửi Tới Tuyến Đầu Sài Gòn',
 @CatChuyen,
 N'Nhìn lại những tháng ngày khó quên năm 2021 khi đội ngũ Fiin cùng khách quen đóng góp hàng trăm phần nước ép & cà phê mỗi tuần.',
 N'Trong những ngày thành phố vắng bóng xe cộ, tình người Sài Gòn lại ấm áp hơn bao giờ hết.',
 N'<h2>Đi qua mùa dịch bằng sự sẻ chia</h2><p>Từ tháng 6 đến tháng 9/2021, dù toàn bộ cửa hàng tạm đóng phục vụ tại chỗ, gian bếp trung tâm của Fiin vẫn đều đặn đỏ lửa chuẩn bị những phần nước ép cam, cà rốt và cà phê sữa gửi tặng các chốt trực y tế.</p>',
 @ImgA1, N'Kỷ niệm chương trình tiếp sức tuyến đầu Sài Gòn mùa hè 2021.', N'Nguyễn Ngọc Linh', 6, '105,110,81', 0, 'Published', '2021-09-25 10:00:00', 1, 4390, @UAdmin, '2021-09-23 14:00:00', '2021-09-25 10:00:00'),

('khai-truong-chi-nhanh-binh-thanh-thang-10-2021',
 N'Tái Khởi Động Sau Giãn Cách: Mở Cửa Chi Nhánh Thứ 3 Tại Bình Thạnh',
 @Cat10Nam,
 N'Tháng 10/2021, ngay khi Sài Gòn mở cửa trở lại, Cà Phê Fiin khai trương chi nhánh thứ 3 tại khu vực Phan Xích Long – Bình Thạnh.',
 N'Mỗi cửa hàng mới mở ra là một lời cảm ơn gửi đến những vị khách đã kiên nhẫn chờ ngày quán sáng đèn.',
 N'<h2>Góc quán mới cho cư dân Bình Thạnh</h2><p>Với thiết kế ban công thoáng gió và khu vực lấy mang đi siêu tốc, chi nhánh Bình Thạnh nhanh chóng trở thành điểm hẹn quen thuộc của giới trẻ và nhân viên văn phòng khu Đông.</p>',
 @ImgA4, N'Chi nhánh Cà Phê Fiin Bình Thạnh khai trương tháng 10/2021.', N'Nguyễn Minh Tuấn', 4, '81,95,101', 0, 'Published', '2021-10-18 08:00:00', 1, 3120, @UAdmin, '2021-10-16 11:00:00', '2021-10-18 08:00:00'),

-- === 2022 ===
('nuoc-ep-tuoi-ep-cham-khong-duong-cho-nguoi-ban-ron',
 N'Bộ Sưu Tập 8 Món Nước Ép Tươi Ép Chậm: Thanh Mát & Giữ Trọn Vitamin',
 @CatPhaChe,
 N'Không dùng nước cốt đóng chai, toàn bộ 8 dòng nước ép từ Cam, Ổi Hồng, Cà Rốt đến Detox Xanh đều ép tươi trực tiếp khi khách gọi.',
 N'Ép chậm ở tốc độ 45 vòng/phút giúp nước ép không bị tách tầng và giữ nguyên enzyme tự nhiên.',
 N'<h2>Đường que riêng cho khách theo chế độ Eat Clean</h2><p>Tất cả món nước ép tại Fiin mặc định 100% nguyên chất không pha thêm đường nước, luôn phục vụ kèm gói đường que riêng để khách chủ động điều chỉnh theo sở thích.</p>',
 @ImgA5, N'Dòng nước ép tươi nguyên chất ép mới tại quầy Fiin.', N'Lê Quốc Bảo', 5, '105,106,110,112', 0, 'Published', '2022-05-14 09:00:00', 1, 3580, @UContent, '2022-05-12 10:00:00', '2022-05-14 09:00:00'),

('ca-phe-trung-va-ca-phe-cot-dua-hai-cuc-pham-mua-mua',
 N'Cà Phê Trứng & Cà Phê Cốt Dừa: Hai Vị Béo Thơm Cho Chiều Mưa Sài Gòn',
 @CatDiSan,
 N'So sánh thú vị giữa lớp kem trứng đánh nóng bồng bềnh kiểu Hà Nội và cốt dừa đá xay béo mát mang hơi thở miền Nam.',
 N'Một ly nóng ấm áp lòng bàn tay, một ly đá xay mát lạnh — cả hai đều tôn trọn hương cà phê phin.',
 N'<h2>Trứng gà ta tươi & cốt dừa Bến Tre ép lần đầu</h2><p>Fiin sử dụng trứng gà ta chuẩn kiểm định đánh cùng mật ong và sữa đặc để khử hoàn toàn mùi tanh, mang lại lớp kem mịn như bánh tiramisu tan ngay đầu lưỡi.</p>',
 @ImgA6, N'Cà Phê Trứng nóng và Cà Phê Cốt Dừa Đá Xay tại Fiin.', N'Nguyễn Ngọc Linh', 5, '86,87,78', 0, 'Published', '2022-11-05 08:45:00', 1, 4010, @UContent, '2022-11-03 16:00:00', '2022-11-05 08:45:00'),

-- === 2023 (Mở Chi nhánh Phú Nhuận) ===
('khai-truong-chi-nhanh-phu-nhuan-thang-6-2023',
 N'Chào Phú Nhuận: Chi Nhánh Thứ 4 Của Hệ Thống Cà Phê Fiin Chính Thức Hoạt Động',
 @Cat10Nam,
 N'Tháng 06/2023, Fiin đưa vào vận hành chi nhánh Phú Nhuận với phòng họp nhỏ và quầy bánh ngọt nướng tại chỗ.',
 N'Nơi những cuộc trò chuyện công việc trở nên nhẹ nhàng hơn bên hương cà phê rang mới.',
 N'<h2>Nâng cấp trải nghiệm không gian làm việc</h2><p>Chi nhánh Phú Nhuận được bố trí thêm hệ thống ổ cắm tại mọi bàn, ánh sáng vàng dịu mắt và tốc độ Wi-Fi doanh nghiệp phục vụ cộng đồng freelancer & startup.</p>',
 @ImgA7, N'Không gian chi nhánh Cà Phê Fiin Phú Nhuận (06/2023).', N'Nguyễn Ngọc Linh', 4, '81,77,78', 0, 'Published', '2023-06-12 08:00:00', 1, 3340, @UAdmin, '2023-06-10 14:00:00', '2023-06-12 08:00:00'),

('tra-sen-vang-kem-muoi-va-tra-mang-cau-xiem-sot-mua-he',
 N'Trà Sen Vàng Kem Muối & Trà Mãng Cầu Xiêm: Bộ Đôi Giải Nhiệt Mùa Hè',
 @CatUuDai,
 N'Hạt sen bùi ngậy ninh đường phèn hòa quyện cùng lớp kem muối mặn ngọt, bên cạnh vị chua thanh đặc trưng của mãng cầu xiêm miền Tây.',
 N'Trái cây theo mùa Việt Nam luôn mang lại những tầng hương vị tươi mới bất ngờ nhất.',
 N'<h2>Tuyển chọn nguyên liệu trực tiếp từ nhà vườn</h2><p>Mãng cầu xiêm tách hạt thủ công mỗi sáng giữ nguyên múi giòn, kết hợp nền trà ô long thanh mát giúp đánh tan cái nắng gắt buổi trưa Sài Gòn.</p>',
 @ImgC1, N'Trà Sen Vàng Kem Muối và Trà Mãng Cầu Xiêm giải nhiệt.', N'Lê Quốc Bảo', 4, '99,101,100', 0, 'Published', '2023-08-20 09:30:00', 1, 3760, @UContent, '2023-08-18 11:00:00', '2023-08-20 09:30:00'),

-- === 2024 ===
('chuyen-doi-so-quy-trinh-pha-che-va-tich-diem-fiin',
 N'Cà Phê Fiin 2024: Đồng Bộ Thực Đơn Điện Tử & Chương Trình Tích Điểm Thành Viên',
 @Cat10Nam,
 N'Từ năm 2024, mọi đơn hàng tại quầy và đặt online đều tự động tích Điểm Fiin để đổi voucher ưu đãi xuyên suốt toàn hệ thống.',
 N'Công nghệ đứng phía sau vận hành mượt mà, để nhân viên dành trọn nụ cười và sự chăm chút cho từng ly nước.',
 N'<h2>Bốn hạng thành viên: Standard – Silver – Gold – VIP</h2><p>Mỗi 10.000đ chi tiêu được quy đổi thành 1 Điểm Fiin. Khách hàng có thể theo dõi lịch sử tích điểm, đổi mã giảm giá và đặt lại món quen chỉ trong 2 chạm.</p>',
 @ImgA1, N'Chương trình khách hàng thân thiết Fiin Loyalty ra mắt 2024.', N'Nguyễn Ngọc Linh', 5, '81,84,95', 0, 'Published', '2024-03-15 09:00:00', 1, 4150, @UAdmin, '2024-03-13 15:00:00', '2024-03-15 09:00:00'),

('ca-phe-sua-chuoi-huong-vi-moi-gay-thuong-nho',
 N'Cà Phê Sữa Chuối: Khi Vị Ngọt Dịu Chuối Chín Gặp Đắng Đậm Phin Việt',
 @CatPhaChe,
 N'Lấy cảm hứng từ món bánh chuối nướng quen thuộc, đội ngũ R&D của Fiin tạo nên ly Cà Phê Sữa Chuối thơm bùi gây sốt năm 2024.',
 N'Một món uống nghe tưởng lạ nhưng nhấp ngụm đầu tiên lại thấy thân quen lạ thường.',
 N'<h2>Chiết xuất chuối chín tự nhiên không hương liệu gắt</h2><p>Sữa chuối được xay mịn từ chuối sứ chín cây Đà Lạt cùng sữa tươi không đường, tạo nền vàng ươm bắt mắt nâng đỡ lớp cà phê phin đậm đà phía trên.</p>',
 @ImgA2, N'Ly Cà Phê Sữa Chuối — sáng tạo độc quyền của Fiin R&D.', N'Lê Quốc Bảo', 4, '85,75', 0, 'Published', '2024-09-10 08:30:00', 1, 4480, @UContent, '2024-09-08 14:00:00', '2024-09-10 08:30:00'),

-- === 2025 (Mở Chi nhánh Thủ Đức — Đủ 5 chi nhánh) ===
('khai-truong-chi-nhanh-thu-5-thanh-pho-thu-duc',
 N'Chạm Mốc 5 Cửa Hàng: Chào Đón Cà Phê Fiin Thành Phố Thủ Đức',
 @Cat10Nam,
 N'Tháng 03/2025, Cà Phê Fiin chính thức hiện diện tại TP. Thủ Đức, hoàn thiện mạng lưới 5 cửa hàng phủ khắp khu trung tâm và khu Đông TP.HCM.',
 N'5 cửa hàng — 1 tiêu chuẩn định mức BOM và 1 hương vị đồng nhất từ giọt đầu tiên.',
 N'<h2>Hạ tầng kho trung tâm & điều chuyển hàng ngày</h2><p>Cùng với việc khai trương chi nhánh thứ 5 tại Thủ Đức, hệ thống kho tổng Fiin vận hành quy trình cung ứng định kỳ mỗi sáng sớm giúp toàn bộ 5 cửa hàng luôn có nguyên liệu tươi mới nhất.</p>',
 @ImgA3, N'Khai trương chi nhánh thứ 5 Cà Phê Fiin TP. Thủ Đức (03/2025).', N'Nguyễn Ngọc Linh', 5, '81,88,95', 1, 'Published', '2025-03-08 08:00:00', 1, 5230, @UAdmin, '2025-03-06 10:00:00', '2025-03-08 08:00:00'),

('tra-buoi-hong-mat-ong-va-tra-dua-luoi-mua-thu-2025',
 N'Bộ Đôi Thu 2025: Trà Bưởi Hồng Mật Ong & Trà Dưa Lưới Hoa Lài',
 @CatUuDai,
 N'Hai sắc màu tươi sáng mới trong thực đơn Trà Trái Cây: bưởi hồng tép giòn giàu vitamin C và dưa lưới viên mọng nước.',
 N'Ngọt thanh từ mật ong hoa cà phê, hoàn toàn không ngấy dù uống vào chiều nắng.',
 N'<h2>Thức uống thanh nhẹ cho giới văn phòng</h2><p>Cả hai món đều có tùy chọn Size M (500ml) và Size L (700ml), đáp ứng nhu cầu thưởng thức cả buổi chiều làm việc.</p>',
 @ImgA4, N'Trà Bưởi Hồng Mật Ong & Trà Dưa Lưới Hoa Lài.', N'Nguyễn Ngọc Linh', 4, '103,104,102', 0, 'Published', '2025-09-18 09:15:00', 1, 3690, @UContent, '2025-09-16 14:00:00', '2025-09-18 09:15:00'),

-- === 2026 (Kỷ niệm 10 năm — Nổi bật nhất trên Landing & Tin tức) ===
('muoi-nam-mot-giot-phin-sai-gon-2016-2026',
 N'Mười Năm Một Giọt Phin Sài Gòn (2016 – 2026): Tri Ân Hàng Chục Nghìn Khách Quen',
 @Cat10Nam,
 N'Kỷ niệm tròn 10 năm thành lập Cà Phê Fiin (08/2016 – 08/2026) với mã tri ân FIIN10NAM giảm 15% và hành trình gìn giữ hương vị nguyên bản.',
 N'Mười năm Sài Gòn đổi thay từng con phố, chỉ có mùi cà phê rang sớm và tiếng muỗng chạm ly ở Fiin vẫn vẹn nguyên.',
 N'<h2>10 năm — 5 cửa hàng — Một niềm tin nguyên bản</h2><p>Tháng 08/2026 đánh dấu cột mốc một thập kỷ kể từ ngày chiếc phin đầu tiên nhỏ giọt tại 128 Nguyễn Du. Từ một tiệm nhỏ 30m², Fiin nay đã trở thành điểm hẹn quen thuộc tại Quận 1, Quận 3, Bình Thạnh, Phú Nhuận và TP. Thủ Đức.</p><blockquote><p>Nhập mã <strong>FIIN10NAM</strong> giảm ngay 15% (tối đa 30.000đ) cho mọi đơn hàng từ 80.000đ như lời cảm ơn chân thành nhất.</p></blockquote>',
 '/assets/images/hero/fiin-10nam-cover.jpg', N'Ấn phẩm đặc biệt kỷ niệm 10 năm Cà Phê Fiin Sài Gòn (2016–2026).', N'Nguyễn Ngọc Linh', 6, '80,81,82,83', 1, 'Published', '2026-08-15 08:00:00', 1, 8940, @UAdmin, '2026-08-10 09:00:00', '2026-08-15 08:00:00'),

('ra-mat-combo-bua-sang-sai-gon-tiet-kiem-den-12k',
 N'Ra Mắt 4 Combo Bữa Sáng Sài Gòn & Ưu Đãi Tự Chọn Ghép Cặp Giảm 10.000đ',
 @CatUuDai,
 N'Bắt đầu ngày mới tròn vị với 4 Combo Sáng cố định chỉ từ 52.000đ hoặc tự chọn bất kỳ 1 Đồ uống + 1 Bánh ngọt để tự động giảm ngay 10.000đ trong giỏ hàng.',
 N'Năng lượng buổi sáng trọn vẹn trong 3 phút: Cà phê đậm đà đi cùng bánh nướng nóng hổi.',
 N'<h2>4 Combo cố định + Cơ chế tự chọn ghép cặp thông minh</h2><p>Dù bạn thích Combo Sáng Sài Gòn (Cà Phê Sữa + Bánh Mì Que Pate chỉ 52.000đ) hay muốn tự phối Trà Đào Cam Sả cùng Croissant Bơ Pháp, hệ thống giỏ hàng Fiin đều tự động áp dụng ưu đãi giảm 10.000đ cho mỗi cặp Nước + Bánh.</p>',
 @ImgA5, N'Combo Bữa Sáng Sài Gòn mới ra mắt trên toàn hệ thống.', N'Nguyễn Ngọc Linh', 4, CAST(@PidCbSg AS VARCHAR(20)) + ',' + CAST(@PidCbDen AS VARCHAR(20)) + ',81,73', 1, 'Published', '2026-11-20 07:30:00', 1, 6420, @UAdmin, '2026-11-18 16:00:00', '2026-11-20 07:30:00'),

('tiramisu-ca-phe-va-croissant-bo-phap-banh-ngot-thu-cong',
 N'Khám Phá Gian Bếp Bánh Thủ Công: Từ Tiramisu Cà Phê Đến Croissant Bơ Pháp',
 @CatPhaChe,
 N'Hậu trường những mẻ bánh sáng tại bếp trung tâm Fiin — nơi hương cà phê espresso hòa quyện cùng mascarpone béo mịn và bơ lạt Pháp ngàn lớp.',
 N'Chiếc bánh ngon nhất là chiếc bánh vừa ra lò khi khách bước qua bậc cửa quán.',
 N'<h2>6 dòng bánh thiết kế riêng để kết hợp cùng cà phê & trà</h2><p>Mỗi chiếc bánh đều được cân đo độ ngọt vừa phải để khi dùng kèm Cà Phê Đen, Bạc Xỉu hay Trà Hoa Lài không bị ngấy mà ngược lại làm nổi bật hậu vị của đồ uống.</p>',
 @ImgA6, N'Bộ sưu tập 6 món bánh thủ công phục vụ hàng ngày tại Fiin.', N'Lê Quốc Bảo', 5, '73,74,75,76,77,78', 0, 'Published', '2026-12-02 08:30:00', 1, 4180, @UContent, '2026-11-30 14:00:00', '2026-12-02 08:30:00'),

('van-hanh-pos-offline-first-va-vietqr-dong-tai-5-chi-nhanh',
 N'Nâng Cấp Trải Nghiệm Quầy Thu Ngân: Thanh Toán VietQR Động & Hóa Đơn Nhanh Trong 5 Giây',
 @CatChuyen,
 N'Quy trình gọi món và thanh toán mới giúp giảm 60% thời gian chờ giờ cao điểm sáng tại cả 5 chi nhánh Cà Phê Fiin.',
 N'Khách chỉ cần quét mã VietQR tự động điền sẵn số tiền — không còn lo nhập nhầm số lẻ giờ cao điểm.',
 N'<h2>Thanh toán nhanh, chính xác tuyệt đối</h2><p>Hệ thống quầy POS thế hệ mới hỗ trợ in tem dán ly tự động theo mức đường/đá từng khách, tích hợp VietQR động và vẫn vận hành ổn định ngay cả khi mạng Internet chập chờn.</p>',
 @ImgA7, N'Quầy thu ngân tích hợp VietQR động tại chi nhánh Quận 1.', N'Trần Thảo Vy', 4, '81,84,95', 0, 'Published', '2026-12-12 09:00:00', 1, 2890, @UAdmin, '2026-12-11 11:00:00', '2026-12-12 09:00:00'),

-- === SCHEDULED ĐÃ QUÁ GIỜ (1 bài — test EffectiveStatus = 'Published' tự động!) ===
('goi-y-5-mon-tra-trai-cay-giai-nhiet-cuoi-nam-2026',
 N'Top 5 Món Trà Trái Cây Được Khách Văn Phòng Đặt Nhiều Nhất Tháng 12/2026',
 @CatUuDai,
 N'Điểm danh 5 ly trà trái cây tươi bán chạy nhất cuối năm: Trà Đào Cam Sả, Trà Vải Hoa Lài, Trà Ô Long Ổi Hồng, Trà Dâu Tây và Trà Xoài Chanh Dây.',
 N'Chua ngọt tự nhiên từ trái cây tươi cắt lát mỗi ngày giúp tỉnh táo suốt ca chiều.',
 N'<h2>Bảng xếp hạng yêu thích tại 5 chi nhánh</h2><p>Bài viết được hẹn giờ xuất bản tự động vào sáng 10/12/2026, tổng hợp từ hơn 6.000 đơn hàng thực tế trên toàn hệ thống Fiin trong năm 2026.</p>',
 @ImgC1, N'Top 5 món trà trái cây bán chạy nhất tại Cà Phê Fiin.', N'Nguyễn Ngọc Linh', 4, '95,96,97,98,102', 0, 'Scheduled', '2026-12-10 08:00:00', 1, 1950, @UContent, '2026-12-08 15:00:00', '2026-12-10 08:00:00'),

-- === SCHEDULED TƯƠNG LAI (2 bài — hiển thị cột Đã lên lịch trên Kanban & KPI Scheduled) ===
('uu-dai-giang-sinh-2026-tang-banh-flan-khi-dat-2-ly',
 N'Ưu Đãi Giáng Sinh 2026: Tặng Bánh Flan Caramen Khi Đặt Từ 2 Ly Size L',
 @CatUuDai,
 N'Chương trình tri ân mùa lễ hội cuối năm áp dụng từ 20/12 đến 26/12/2026 tại cả 5 chi nhánh và đặt hàng trực tuyến.',
 N'Mùa lễ hội thêm ngọt ngào với món quà nhỏ nướng mới mỗi ngày từ bếp bánh Fiin.',
 N'<h2>Thể lệ chương trình Giáng Sinh An Lành</h2><p>Khách hàng đặt bất kỳ 2 ly đồ uống Size L trở lên sẽ được tặng kèm 1 phần Bánh Flan Caramen mềm mịn phủ sốt cà phê phin.</p>',
 @ImgA5, N'Chương trình Giáng Sinh 2026 lên lịch xuất bản ngày 20/12.', N'Nguyễn Ngọc Linh', 3, '76,81,84', 0, 'Scheduled', '2026-12-20 08:00:00', 1, 0, @UContent, '2026-12-15 10:00:00', '2026-12-16 09:00:00'),

('lich-phuc-vu-tet-duong-lich-2027-toan-he-thong',
 N'Thông Báo Lịch Phục Vụ Tết Dương Lịch 2027 Tại 5 Chi Nhánh Cà Phê Fiin',
 @Cat10Nam,
 N'Cả 5 chi nhánh Cà Phê Fiin mở cửa xuyên lễ Tết Dương Lịch 2027 từ 07:00 đến 22:00 và không phụ thu phí lễ.',
 N'Ngày đầu năm mới, mời bạn ghé góc quen khai xuân bằng ly cà phê phin đậm đà không phụ thu.',
 N'<h2>Mở cửa xuyên lễ — Không phụ thu</h2><p>Hệ thống giữ nguyên bảng giá niêm yết và áp dụng đầy đủ các combo bữa sáng cũng như voucher thành viên trong suốt kỳ nghỉ lễ 01/01/2027.</p>',
 @ImgA1, N'Lịch mở cửa xuyên Tết Dương Lịch 2027 tại 5 cửa hàng.', N'Quản trị viên Hệ thống', 3, '80,81,82', 0, 'Scheduled', '2026-12-28 08:00:00', 1, 0, @UAdmin, '2026-12-16 11:00:00', '2026-12-16 11:30:00'),

-- === PENDING REVIEW (3 bài — hiển thị cột Chờ duyệt trên Kanban) ===
('bo-suu-tap-tet-nguyen-dan-2027-tra-o-long-mut-tet',
 N'[Chờ duyệt] Bộ Sưu Tập Tết 2027: Trà Ô Long Hạt Sen & Hộp Quà Phin Cà Phê',
 @CatUuDai,
 N'Đề xuất bài truyền thông cho bộ quà Tết Đinh Mùi 2027 gồm hộp thiếc cà phê rang mộc 250g, phin nhôm khắc tên Fiin và voucher mừng tuổi.',
 N'Gửi trao hương vị Sài Gòn nguyên bản trong hộp quà Tết chỉn chu.',
 N'<h2>Điểm nhấn bộ quà Tết 2027</h2><p>Bài viết đang chờ quản lý CMS rà soát giá bán chính thức của hộp quà Tết từ bộ phận ERP trước khi ấn định ngày lên lịch.</p>',
 @ImgA3, N'Bản thảo bài ra mắt Hộp Quà Tết 2027 đang chờ duyệt.', N'Nguyễn Ngọc Linh', 5, '83,101', 0, 'PendingReview', NULL, 1, 0, @UContent, '2026-12-14 14:20:00', '2026-12-16 14:00:00'),

('cau-chuyen-nguoi-pha-che-5-nam-gan-bo-tai-quan-1',
 N'[Chờ duyệt] Chân Dung Barista Trưởng Lê Quốc Bảo: 5 Năm Giữ Lửa Cho Từng Mẻ Rang',
 @CatChuyen,
 N'Bài phỏng vấn nhanh anh Lê Quốc Bảo về tiêu chuẩn kiểm soát chất lượng nguyên liệu đầu ca và bí quyết giữ hương vị đồng đều giữa 5 cửa hàng.',
 N'Một giây lệch nhiệt độ nước có thể làm thay đổi hoàn toàn hậu vị của cả mẻ cà phê.',
 N'<h2>Kỷ luật trong từng gam cà phê & mililit sữa</h2><p>Đang chờ bộ phận HRM xác nhận lại mốc thâm niên và hình ảnh chân dung trước khi xuất bản.</p>',
 @ImgA2, N'Bài phỏng vấn nhân sự pha chế đang ở trạng thái Chờ duyệt.', N'Nguyễn Ngọc Linh', 4, '80,83', 0, 'PendingReview', NULL, 1, 0, @UContent, '2026-12-15 09:40:00', '2026-12-16 15:10:00'),

('huong-dan-bao-quan-ca-phe-rang-moc-tai-nha',
 N'[Chờ duyệt] 5 Mẹo Bảo Quản Cà Phê Rang Mộc Tại Nhà Giữ Trọn Hương Thơm 30 Ngày',
 @CatPhaChe,
 N'Hướng dẫn khách hàng cách chọn hũ kín khí, tránh ánh nắng trực tiếp và tuyệt đối không cất hạt cà phê trong ngăn mát tủ lạnh.',
 N'Cà phê hút ẩm và hút mùi rất nhanh — hãy giữ hạt ở nơi khô mát, tránh xa tủ lạnh.',
 N'<h2>Vì sao không nên bỏ cà phê vào tủ lạnh?</h2><p>Sự chênh lệch nhiệt độ mỗi lần mở hũ tạo hơi ẩm ngưng tụ làm tinh dầu cà phê bị oxy hóa nhanh chóng.</p>',
 @ImgA6, N'Cẩm nang bảo quản cà phê rang mộc đang chờ duyệt.', N'Lê Quốc Bảo', 4, '80,83', 0, 'PendingReview', NULL, 1, 0, @UContent, '2026-12-15 16:00:00', '2026-12-16 16:00:00'),

-- === IN VAULT (2 bài — hiển thị trong Kho bài viết CMS Vault) ===
('tu-lieu-bo-nhan-dien-thuong-hieu-fiin-2016-2026',
 N'Tư Liệu Nội Bộ: Quy Chuẩn Kể Chuyện Thương Hiệu & Bảng Màu Sài Gòn Vintage',
 @CatDiSan,
 N'Tài liệu tham chiếu cho đội ngũ biên tập CMS về giọng văn thương hiệu, từ vựng Sài Gòn xưa và bộ ảnh sản phẩm chuẩn 800×800.',
 N'Mỗi bài viết của Fiin đều giữ sự gần gũi, chân thành, không phô trương sáo rỗng.',
 N'<h2>Nguyên tắc biên tập nội dung Fiin</h2><p>Sử dụng tiếng Việt rõ ràng, ưu tiên câu chuyện thật về nguyên liệu và con người vận hành thay vì ngôn từ quảng cáo quá đà.</p>',
 @ImgA7, N'Tài liệu biên tập lưu trong Kho bài viết CMS.', N'Quản trị viên Hệ thống', 6, NULL, 0, 'InVault', NULL, 1, 140, @UAdmin, '2025-06-01 10:00:00', '2026-12-01 10:00:00'),

('de-cuong-chuoi-bai-am-thuc-via-he-sai-gon',
 N'Đề Cương Chuỗi Bài 2027: Bản Đồ Cà Phê & Điểm Tâm Sáng Sài Gòn',
 @CatDiSan,
 N'Ý tưởng chuyên đề dài kỳ kết nối 5 khu vực đặt cửa hàng Fiin với những nét văn hóa ẩm thực sáng đặc trưng từng quận.',
 N'Mỗi quận ở Sài Gòn mang một nhịp thở buổi sáng rất riêng.',
 N'<h2>5 kỳ dự kiến cho Quý I/2027</h2><p>Kỳ 1: Quận 1 – Phố Nguyễn Du; Kỳ 2: Quận 3 – Tán me Võ Văn Tần; Kỳ 3: Bình Thạnh; Kỳ 4: Phú Nhuận; Kỳ 5: TP. Thủ Đức.</p>',
 @ImgA4, N'Đề cương lưu sẵn trong Kho bài viết CMS.', N'Nguyễn Ngọc Linh', 5, '73,81', 0, 'InVault', NULL, 1, 85, @UContent, '2026-11-10 11:00:00', '2026-12-05 11:00:00'),

-- === ARCHIVED (2 bài — test trạng thái Lưu trữ & chuyên mục Inactive) ===
('khuyen-mai-khai-truong-quan-3-2019-da-ket-thuc',
 N'[Lưu trữ] Chương Trình Mua 1 Tặng 1 Tuần Lễ Khai Trương Chi Nhánh Quận 3 (2019)',
 @CatUuDai,
 N'Chương trình ưu đãi khai trương chi nhánh Quận 3 tháng 07/2019 (đã kết thúc và chuyển vào trạng thái lưu trữ).',
 N'Cảm ơn hơn 1.500 lượt khách đã ghé chung vui tuần lễ khai trương Quận 3.',
 N'<h2>Chương trình đã khép lại</h2><p>Bài viết được giữ trong kho lưu trữ CMS để đối chiếu lịch sử chiến dịch truyền thông 10 năm.</p>',
 @ImgA7, N'Bài chiến dịch cũ 2019 đã chuyển sang Archived.', N'Quản trị viên Hệ thống', 3, '81', 0, 'Archived', '2019-07-05 08:00:00', 0, 2410, @UAdmin, '2019-07-01 09:00:00', '2020-01-05 09:00:00'),

('nhat-ky-thu-nghiem-cong-thuc-rang-2017-luu-tru',
 N'[Lưu trữ] Nhật Ký Thử Nghiệm Tỷ Lệ Rang Robusta – Culi Năm 2017',
 @CatArchive,
 N'Ghi chú thử nghiệm rang mẫu giai đoạn 2017 thuộc chuyên mục lưu trữ (không hiển thị công khai).',
 N'Thử nghiệm 14 mẻ rang để tìm ra ngưỡng cân bằng hoàn hảo nhất.',
 N'<h2>Bản lưu lịch sử R&D 2017</h2><p>Tư liệu thử nghiệm nội bộ trước khi chuẩn hóa công thức rang hiện hành.</p>',
 @ImgA3, N'Nhật ký thử nghiệm năm 2017 (thuộc chuyên mục Inactive).', N'Lê Quốc Bảo', 4, '80', 0, 'Archived', '2017-06-15 08:00:00', 0, 520, @UAdmin, '2017-06-12 09:00:00', '2018-12-31 09:00:00'),

-- === DRAFT (3 bài — test phân quyền Kho lưu nháp & Collaborators!) ===
('nhap-tong-ket-nam-2026-chuoi-5-chi-nhanh',
 N'[Bản nháp] Tổng Kết Hoạt Động 2026 & Kế Hoạch Mở Rộng Khu Nam 2027',
 @Cat10Nam,
 N'Bản nháp của Admin chia sẻ cộng tác với biên tập viên content1 để cùng hoàn thiện số liệu tổng kết cuối năm 2026.',
 N'Một năm bứt phá với hơn 6.300 đơn hàng hoàn tất và trải nghiệm đồng bộ 5 chi nhánh.',
 N'<h2>Đang biên tập số liệu cuối năm</h2><p>Bản nháp thuộc quyền sở hữu của Admin và đã cấp quyền cộng tác chỉnh sửa cho Nguyễn Ngọc Linh (content1).</p>',
 @ImgA1, N'Bản nháp của Admin (đã chia sẻ cho content1).', N'Quản trị viên Hệ thống', 5, '81,84', 0, 'Draft', NULL, 1, 0, @UAdmin, '2026-12-15 17:00:00', '2026-12-16 17:00:00'),

('nhap-cong-tac-menu-tet-2027-cua-content1',
 N'[Bản nháp cộng tác] Gợi Ý Thực Đơn Tiệc Trà & Bánh Cho Văn Phòng Dịp Tất Niên',
 @CatUuDai,
 N'Bản nháp do content1 khởi tạo và chia sẻ cho Admin cùng góp ý chính sách chiết khấu đơn nhóm.',
 N'Đặt tiệc trà chiều văn phòng trọn gói — giao nhanh trong 30 phút.',
 N'<h2>Gói tiệc trà chiều 10–30 phần</h2><p>Bản nháp do content1 tạo và đã cấp quyền cộng tác cho Admin (kiểm chứng tính năng Collaborator trên Kho lưu nháp).</p>',
 @ImgA5, N'Bản nháp của content1 có chia sẻ cho Admin.', N'Nguyễn Ngọc Linh', 4, '77,78,95', 0, 'Draft', NULL, 1, 0, @UContent, '2026-12-16 10:00:00', '2026-12-16 16:30:00'),

('nhap-rieng-tu-cua-content1-khong-chia-se',
 N'[Nháp riêng tư] Ý Tưởng Podcast "Tiếng Phin Sáng" Mùa 1',
 @CatChuyen,
 N'Bản nháp riêng tư của content1 chưa chia sẻ cho ai — dùng để kiểm chứng cơ chế ẩn nháp cá nhân khỏi người dùng khác.',
 N'Lắng nghe những âm thanh bình dị của Sài Gòn 6 giờ sáng.',
 N'<h2>Ý tưởng cá nhân chưa công bố</h2><p>Chỉ tài khoản content1 mới nhìn thấy bản nháp này trong Kho lưu nháp của mình.</p>',
 @ImgA4, N'Bản nháp riêng tư chưa chia sẻ.', N'Nguyễn Ngọc Linh', 3, NULL, 0, 'Draft', NULL, 1, 0, @UContent, '2026-12-16 15:00:00', '2026-12-16 15:00:00');

MERGE dbo.CmsArticles AS tgt
USING @ArtSeed AS src ON tgt.Slug = src.Slug
WHEN MATCHED THEN
    UPDATE SET
        tgt.Title             = src.Title,
        tgt.CategoryId        = src.CategoryId,
        tgt.Summary           = src.Summary,
        tgt.PullQuote         = src.PullQuote,
        tgt.Content           = src.Content,
        tgt.ThumbnailUrl      = src.ThumbnailUrl,
        tgt.Caption           = src.Caption,
        tgt.AuthorName        = src.AuthorName,
        tgt.ReadTimeMinutes   = src.ReadTimeMinutes,
        tgt.RelatedProductIds = src.RelatedProdIds,
        tgt.IsFeatured        = src.IsFeatured,
        tgt.[Status]          = src.[Status],
        tgt.PublishedAt       = src.PublishedAt,
        tgt.IsActive          = src.IsActive,
        tgt.ViewCount         = src.ViewCount,
        tgt.CreatedBy         = src.CreatedBy,
        tgt.UpdatedAt         = src.UpdatedAt
WHEN NOT MATCHED THEN
    INSERT (Title, Slug, CategoryId, Summary, PullQuote, Content, ThumbnailUrl, Caption, AuthorName, ReadTimeMinutes, RelatedProductIds, IsFeatured, [Status], PublishedAt, IsActive, ViewCount, CreatedBy, CreatedAt, UpdatedAt)
    VALUES (src.Title, src.Slug, src.CategoryId, src.Summary, src.PullQuote, src.Content, src.ThumbnailUrl, src.Caption, src.AuthorName, src.ReadTimeMinutes, src.RelatedProdIds, src.IsFeatured, src.[Status], src.PublishedAt, src.IsActive, src.ViewCount, src.CreatedBy, src.CreatedAt, src.UpdatedAt);

-- =============================================================================
-- 3. CỘNG TÁC VIÊN BÀI NHÁP (dbo.CmsArticleCollaborators)
-- =============================================================================
DECLARE @ArtDraftAdmin   INT = (SELECT ArticleId FROM dbo.CmsArticles WHERE Slug = 'nhap-tong-ket-nam-2026-chuoi-5-chi-nhanh');
DECLARE @ArtDraftContent INT = (SELECT ArticleId FROM dbo.CmsArticles WHERE Slug = 'nhap-cong-tac-menu-tet-2027-cua-content1');

IF @ArtDraftAdmin IS NOT NULL AND @UContent <> @UAdmin
    AND NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArtDraftAdmin AND UserId = @UContent)
    INSERT INTO dbo.CmsArticleCollaborators (ArticleId, UserId, GrantedBy, GrantedAt)
    VALUES (@ArtDraftAdmin, @UContent, @UAdmin, '2026-12-16 09:00:00');

IF @ArtDraftAdmin IS NOT NULL AND @UManager <> @UAdmin
    AND NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArtDraftAdmin AND UserId = @UManager)
    INSERT INTO dbo.CmsArticleCollaborators (ArticleId, UserId, GrantedBy, GrantedAt)
    VALUES (@ArtDraftAdmin, @UManager, @UAdmin, '2026-12-16 09:15:00');

IF @ArtDraftContent IS NOT NULL AND @UContent <> @UAdmin
    AND NOT EXISTS (SELECT 1 FROM dbo.CmsArticleCollaborators WHERE ArticleId = @ArtDraftContent AND UserId = @UAdmin)
    INSERT INTO dbo.CmsArticleCollaborators (ArticleId, UserId, GrantedBy, GrantedAt)
    VALUES (@ArtDraftContent, @UAdmin, @UContent, '2026-12-16 10:30:00');

-- =============================================================================
-- 4. BANNER & DẢI CHỮ CHẠY (dbo.CmsBanners) — 12 bản ghi đủ 3 BannerType & mọi vùng
-- =============================================================================
DECLARE @BannerSeed TABLE (
    BannerArea       VARCHAR(50)   NOT NULL,
    BannerType       VARCHAR(20)   NOT NULL,
    Title            NVARCHAR(200) NOT NULL,
    Subtitle         NVARCHAR(300) NULL,
    [Description]    NVARCHAR(500) NULL,
    ContentText      NVARCHAR(MAX) NULL,
    ImageUrl         NVARCHAR(500) NULL,
    MobileImageUrl   NVARCHAR(500) NULL,
    TargetUrl        NVARCHAR(500) NULL,
    RelatedProductId INT           NULL,
    DisplayOrder     INT           NOT NULL,
    StartAt          DATETIME2(0)  NULL,
    EndAt            DATETIME2(0)  NULL,
    IsActive         BIT           NOT NULL,
    CreatedAt        DATETIME2(0)  NOT NULL
);

INSERT INTO @BannerSeed VALUES
-- LANDING_HERO (2 active IMAGE)
('LANDING_HERO', 'IMAGE',
 N'Cà Phê Fiin — Mười Năm Một Giọt Phin Sài Gòn (2016 – 2026)',
 N'Tri ân một thập kỷ đồng hành cùng 5 cửa hàng giữa lòng TP.HCM',
 N'Rang mộc nguyên chất từ hạt chín Đắk Lắk – Cầu Đất, pha phin chuẩn vị xưa.',
 NULL, '/assets/images/hero/fiin-10nam-cover.jpg', '/assets/images/hero/fiin-10nam-cover.jpg', '/san-pham', 81, 1, '2026-08-01 00:00:00', '2027-08-01 23:59:59', 1, '2026-08-01 08:00:00'),

('LANDING_HERO', 'IMAGE',
 N'Combo Bữa Sáng Sài Gòn — Trọn Vị Chỉ Từ 52.000đ',
 N'Cà phê phin đậm đà kết hợp bánh nướng thủ công mỗi sáng',
 N'Tiết kiệm ngay 8.000đ – 12.000đ hoặc tự chọn ghép cặp giảm 10.000đ trong giỏ hàng.',
 NULL, '/assets/images/hero/slide-01-desktop.webp', '/assets/images/hero/slide-01-desktop.webp', '/san-pham', @PidCbSg, 2, '2026-11-15 00:00:00', '2027-03-31 23:59:59', 1, '2026-11-15 08:00:00'),

-- LANDING_MARQUEE (3 active MARQUEE_TEXT)
('LANDING_MARQUEE', 'MARQUEE_TEXT',
 N'Thông điệp di sản 10 năm',
 NULL, NULL,
 N'CÀ PHÊ FIIN SÀI GÒN · EST. 2016 · 10 NĂM RANG MỘC NGUYÊN BẢN · 5 CHI NHÁNH TP.HCM',
 NULL, NULL, '/tin-tuc/muoi-nam-mot-giot-phin-sai-gon-2016-2026', NULL, 1, NULL, NULL, 1, '2026-08-01 08:00:00'),

('LANDING_MARQUEE', 'MARQUEE_TEXT',
 N'Ưu đãi mã FIIN10NAM',
 NULL, NULL,
 N'NHẬP MÃ FIIN10NAM GIẢM 15% ĐƠN TỪ 80K · TỰ CHỌN 1 NƯỚC + 1 BÁNH GIẢM TỰ ĐỘNG 10.000Đ',
 NULL, NULL, '/uu-dai', NULL, 2, '2026-08-01 00:00:00', '2027-02-28 23:59:59', 1, '2026-08-01 08:05:00'),

('LANDING_MARQUEE', 'MARQUEE_TEXT',
 N'Cam kết nguyên liệu tươi',
 NULL, NULL,
 N'100% TRÁI CÂY ÉP TƯƠI KHÔNG ĐƯỜNG NƯỚC · PHỤC VỤ KÈM ĐƯỜNG QUE RIÊNG · GIAO NHANH 30 PHÚT',
 NULL, NULL, '/san-pham', NULL, 3, NULL, NULL, 1, '2026-08-01 08:10:00'),

-- HOME_SLIDER (3 active IMAGE)
('HOME_SLIDER', 'IMAGE',
 N'Cà Phê Kem Muối — Best Seller Toàn Hệ Thống',
 N'Lớp kem muối biển đánh bông mát lạnh hòa quyện cà phê phin đậm đà',
 N'Thức uống được hơn 4.000 lượt khách gọi lại mỗi quý tại 5 chi nhánh Fiin.',
 NULL, '/assets/images/hero/slide-01-desktop.webp', '/assets/images/hero/slide-01-desktop.webp', '/san-pham', 84, 1, '2026-01-01 00:00:00', '2027-12-31 23:59:59', 1, '2026-01-05 08:00:00'),

('HOME_SLIDER', 'IMAGE',
 N'Bộ Sưu Tập 10 Món Trà Trái Cây Tươi Mát',
 N'Trà Đào Cam Sả · Trà Vải Hoa Lài · Trà Sen Vàng Kem Muối',
 N'Ủ trà lá mới mỗi 4 giờ kết hợp trái cây tươi cắt lát mỗi sáng.',
 NULL, '/assets/images/hero/slide-02-desktop.webp', '/assets/images/hero/slide-02-desktop.webp', '/san-pham', 95, 2, '2026-01-01 00:00:00', '2027-12-31 23:59:59', 1, '2026-01-05 08:05:00'),

('HOME_SLIDER', 'IMAGE',
 N'Tươi Xanh Mỗi Ngày Với 8 Món Nước Ép Chậm',
 N'Cam Tươi · Ổi Hồng · Cà Rốt · Detox Táo Thơm Cần Tây',
 N'100% nguyên chất, giữ trọn vitamin, phục vụ kèm túi đường que tiện lợi.',
 NULL, '/assets/images/hero/slide-03-desktop.webp', '/assets/images/hero/slide-03-desktop.webp', '/san-pham', 110, 3, '2026-01-01 00:00:00', '2027-12-31 23:59:59', 1, '2026-01-05 08:10:00'),

-- HOME_PAIRING_BANNER (1 active IMAGE)
('HOME_PAIRING_BANNER', 'IMAGE',
 N'Ghép Cặp Sáng Tự Chọn — Tự Động Giảm 10.000đ',
 N'Chọn bất kỳ 1 Đồ uống + 1 Bánh ngọt bỏ vào giỏ, ưu đãi áp dụng tự động',
 N'Hoặc chọn ngay 4 Combo Bữa Sáng cố định tại danh mục Combo Ưu Đãi.',
 NULL, '/assets/images/products/cb-sang-sg.png', '/assets/images/products/cb-sang-sg.png', '/san-pham', @PidCbSg, 1, NULL, NULL, 1, '2026-11-20 08:00:00'),

-- EDGE CASE 1: BannerType = 'VIDEO' (tạm ẩn IsActive = 0, phủ đủ CHECK constraint VIDEO)
('LANDING_HERO', 'VIDEO',
 N'Phim Ngắn Tư Liệu 10 Năm Rang Xay Cà Phê Fiin (Bản Dựng)',
 N'Hậu trường rang mộc & câu chuyện 5 cửa hàng Sài Gòn',
 N'Banner video đang chờ hoàn thiện hậu kỳ âm thanh trước khi bật hiển thị.',
 NULL, '/assets/images/hero/fiin-10nam-cover.jpg', '/assets/images/hero/fiin-10nam-cover.jpg', '/tin-tuc/muoi-nam-mot-giot-phin-sai-gon-2016-2026', NULL, 9, NULL, NULL, 0, '2026-12-01 09:00:00'),

-- EDGE CASE 2: Banner đã hết hạn (EndAt trong quá khứ 2025 -> SP phải tự lọc bỏ ngoài Web)
('HOME_SLIDER', 'IMAGE',
 N'[Đã hết hạn] Ưu Đãi Khai Trương Chi Nhánh Thủ Đức 2025',
 N'Giảm 20% tuần lễ khai trương tháng 03/2025',
 N'Chiến dịch đã kết thúc — giữ lại để kiểm thử lọc theo EndAt >= @Now.',
 NULL, '/assets/images/hero/slide-02-desktop.webp', '/assets/images/hero/slide-02-desktop.webp', '/san-pham', 81, 10, '2025-03-01 00:00:00', '2025-03-31 23:59:59', 1, '2025-02-25 08:00:00'),

-- EDGE CASE 3: Banner hẹn giờ tương lai (StartAt = 2027-01-01 -> SP chưa hiển thị hôm nay)
('HOME_SLIDER', 'IMAGE',
 N'[Sắp diễn ra] Đón Xuân 2027 — Lì Xì Voucher 25.000đ Đầu Năm',
 N'Áp dụng từ 01/01/2027 đến 15/02/2027 trên toàn hệ thống',
 N'Chiến dịch hẹn giờ tự động kích hoạt sang năm 2027.',
 NULL, '/assets/images/hero/slide-03-desktop.webp', '/assets/images/hero/slide-03-desktop.webp', '/uu-dai', 101, 11, '2027-01-01 00:00:00', '2027-02-15 23:59:59', 1, '2026-12-15 10:00:00');

MERGE dbo.CmsBanners AS tgt
USING @BannerSeed AS src ON tgt.BannerArea = src.BannerArea AND tgt.Title = src.Title
WHEN MATCHED THEN
    UPDATE SET
        tgt.BannerType       = src.BannerType,
        tgt.Subtitle         = src.Subtitle,
        tgt.[Description]    = src.[Description],
        tgt.ContentText      = src.ContentText,
        tgt.ImageUrl         = src.ImageUrl,
        tgt.MobileImageUrl   = src.MobileImageUrl,
        tgt.TargetUrl        = src.TargetUrl,
        tgt.RelatedProductId = src.RelatedProductId,
        tgt.DisplayOrder     = src.DisplayOrder,
        tgt.StartAt          = src.StartAt,
        tgt.EndAt            = src.EndAt,
        tgt.IsActive         = src.IsActive,
        tgt.UpdatedAt        = '2026-12-16 10:00:00'
WHEN NOT MATCHED THEN
    INSERT (BannerArea, BannerType, Title, Subtitle, [Description], ContentText, ImageUrl, MobileImageUrl, TargetUrl, RelatedProductId, DisplayOrder, StartAt, EndAt, IsActive, CreatedAt, UpdatedAt)
    VALUES (src.BannerArea, src.BannerType, src.Title, src.Subtitle, src.[Description], src.ContentText, src.ImageUrl, src.MobileImageUrl, src.TargetUrl, src.RelatedProductId, src.DisplayOrder, src.StartAt, src.EndAt, src.IsActive, src.CreatedAt, src.CreatedAt);

-- =============================================================================
-- 5. TRANG TĨNH & CẤU HÌNH JSON (dbo.CmsStaticPages) — Bảo toàn CMS_BLUEPRINT_LANDING
-- =============================================================================
DECLARE @ShowcaseJson NVARCHAR(MAX) = N'{
  "80": {"productId":80,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Đậm đà Robusta rang mộc Buôn Ma Thuột","marketingStory":"Chiết xuất chậm từ phin nhôm truyền thống, hậu ngọt sâu không gắt cổ.","tastingNotes":"Socola đen · Hạt dẻ rang · Đắng thanh","badgeText":"Phin Truyền Thống","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "81": {"productId":81,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Hương vị làm nên thương hiệu Fiin từ 2016","marketingStory":"Tỷ lệ vàng giữa cốt cà phê phin đậm và sữa đặc nguyên kem sánh mịn.","tastingNotes":"Caramel · Sữa đặc béo · Đậm vị","badgeText":"Best Seller","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "82": {"productId":82,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"3 tầng sữa – cà phê béo dịu dễ uống","marketingStory":"Cảm hứng Bạc Tẩy Xỉu Phé Chợ Lớn xưa, cân bằng hoàn hảo cho buổi sáng nhẹ nhàng.","tastingNotes":"Sữa tươi · Béo nhẹ · Hương phin thoảng","badgeText":"Signature","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "84": {"productId":84,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Lớp kem muối biển đánh bông mỗi 3 giờ","marketingStory":"Vị mặn dịu giúp đánh thức hậu ngọt của cà phê rang mộc, phủ cacao nguyên chất.","tastingNotes":"Kem béo · Muối biển dịu · Cacao","badgeText":"Best Seller","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "87": {"productId":87,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Kem trứng đánh nóng bồng bềnh không tanh","marketingStory":"Trứng gà ta tươi đánh cùng mật ong và sữa đặc trên nền cà phê phin nóng hổi.","tastingNotes":"Kem trứng béo · Mật ong · Đắng nhẹ","badgeText":"Signature","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "88": {"productId":88,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Trà đen ủ lá thật kết hợp trân châu dẻo","marketingStory":"Trà lá nguyên chất pha cùng sữa tươi và trân châu đen nấu đường nâu mỗi sáng.","tastingNotes":"Hồng trà · Béo thanh · Trân châu dẻo","badgeText":"Best Seller","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "91": {"productId":91,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Đường đen Okinawa nấu tay 45 phút","marketingStory":"Sữa tươi thanh trùng không đường ôm trọn hạt trân châu đường đen ấm mềm.","tastingNotes":"Đường đen nướng · Sữa tươi mát","badgeText":"Best Seller","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "95": {"productId":95,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Đào miếng giòn, cam vàng và sả đập dập","marketingStory":"Nền hồng trà ủ tươi thanh mát hòa quyện hương sả thơm nồng đặc trưng Sài Gòn.","tastingNotes":"Đào chín · Cam tươi · Hương sả thanh","badgeText":"Best Seller","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "101": {"productId":101,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Hạt sen ninh đường phèn & kem muối","marketingStory":"Trà ô long vàng kết hợp hạt sen bùi bùi dưới đáy và lớp kem cheese mặn ngọt.","tastingNotes":"Trà ô long · Hạt sen bùi · Kem cheese","badgeText":"Signature","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "110": {"productId":110,"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Cà rốt Đà Lạt ép chậm 100% nguyên chất","marketingStory":"Ép tươi khi khách gọi, không pha nước, phục vụ kèm túi đường que tùy chọn.","tastingNotes":"Ngọt tự nhiên · Thanh mát · Lá bạc hà","badgeText":"Ưu Đãi Mùa","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "' + CAST(@PidCbSg AS NVARCHAR(10)) + N'": {"productId":' + CAST(@PidCbSg AS NVARCHAR(10)) + N',"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Cà Phê Sữa M + Bánh Mì Que Pate — Tiết kiệm 8K","marketingStory":"Combo bữa sáng bán chạy nhất cho dân văn phòng Sài Gòn, chuẩn vị chỉ trong 3 phút.","tastingNotes":"Cà phê đậm · Bánh mì pate nóng giòn","badgeText":"Ưu Đãi Mùa","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"},
  "' + CAST(@PidCbDen AS NVARCHAR(10)) + N'": {"productId":' + CAST(@PidCbDen AS NVARCHAR(10)) + N',"cmsDisplayTitle":"","cmsDisplayImageUrl":"","galleryImages":[],"marketingSubtitle":"Cà Phê Đen M + Croissant Bơ Pháp — Tiết kiệm 10K","marketingStory":"Đánh thức buổi sáng tỉnh táo với vị cà phê đen rang mộc và bánh sừng bò ngàn lớp.","tastingNotes":"Đắng thanh · Bơ Pháp thơm lừng","badgeText":"Món Mới","isFeaturedOnWeb":true,"isHiddenOnWeb":false,"updatedAt":"2026-12-16T09:00:00Z"}
}';

DECLARE @PageSeed TABLE (
    PageCode    VARCHAR(50)    NOT NULL,
    Title       NVARCHAR(200)  NOT NULL,
    Summary     NVARCHAR(500)  NOT NULL,
    ContentText NVARCHAR(MAX)  NULL,
    ContentJson NVARCHAR(MAX)  NULL,
    IsActive    BIT            NOT NULL
);

INSERT INTO @PageSeed VALUES
('FOOTER_INFO',
 N'Thông Tin Chân Trang & Liên Hệ Cà Phê Fiin',
 N'Thông tin thương hiệu, hotline, giờ mở cửa và kênh liên hệ chính thức hiển thị ở chân trang toàn website.',
 N'Cà Phê Fiin Sài Gòn — Hành trình 10 năm gìn giữ giọt phin nguyên bản (2016 – 2026).',
 N'{"brandName":"Cà Phê Fiin Sài Gòn","establishedYear":2016,"slogan":"Mười năm một giọt phin Sài Gòn — Rang mộc nguyên bản, phục vụ tận tâm.","hotline":"1900 2016","email":"chamsoc@caphefiin.vn","openingHours":"07:00 – 22:00 (Thứ 2 – Chủ Nhật)","headquarters":"128 Nguyễn Du, P. Bến Thành, Quận 1, TP.HCM","socials":{"facebook":"https://facebook.com/caphefiin.saigon","instagram":"https://instagram.com/caphefiin.saigon","tiktok":"https://tiktok.com/@caphefiin"}}',
 1),

('LANDING_3D_ALBUM',
 N'Cuốn Album 3D Di Sản 10 Năm Cà Phê Fiin (2016 – 2026)',
 N'Dữ liệu các trang nhật ký ảnh 3D kể lại hành trình 10 năm phát triển từ góc nhỏ Nguyễn Du đến chuỗi 5 cửa hàng.',
 N'Hành trình 10 năm 2016 – 2026 của Cà Phê Fiin.',
 N'{"title":"Nhật Ký 10 Năm Fiin","subtitle":"2016 – 2026","chapters":[{"year":"2016","title":"Góc Nhỏ Nguyễn Du","caption":"Khai trương cửa hàng đầu tiên tại Quận 1 với 12 bộ bàn gỗ và phin nhôm truyền thống.","image":"/assets/images/hero/fiin-10nam-cover.jpg"},{"year":"2019","title":"Mở Rộng Quận 3","caption":"Chi nhánh thứ 2 dưới tán me Võ Văn Tần cùng bộ sưu tập trà sữa thủ công.","image":"/assets/images/hero/slide-01-desktop.webp"},{"year":"2021–2023","title":"Vượt Dịch & Phủ Khu Đông","caption":"Khánh thành chi nhánh Bình Thạnh và Phú Nhuận, chuẩn hóa đóng gói giao hàng tách đá.","image":"/assets/images/hero/slide-02-desktop.webp"},{"year":"2025–2026","title":"5 Cửa Hàng · Một Thập Kỷ","caption":"Đón chi nhánh Thủ Đức, ra mắt hệ thống đặt món & tích điểm thành viên đồng bộ.","image":"/assets/images/hero/slide-03-desktop.webp"}]}',
 1),

('CMS_PRODUCT_SHOWCASES',
 N'Cấu Hình Hình Ảnh & Mô Tả Trưng Bày Sản Phẩm CMS',
 N'Quyết định sản phẩm ERP nào được bán trên Website, ảnh bìa bắt buộc, thư viện ảnh mô tả và mô tả chi tiết.',
 NULL,
 @ShowcaseJson,
 1),

('ABOUT_US',
 N'Câu Chuyện Thương Hiệu Cà Phê Fiin (2016 – 2026)',
 N'Giới thiệu lịch sử hình thành, triết lý chọn hạt rang mộc và mạng lưới 5 cửa hàng tại TP.HCM.',
 N'Ra đời từ tháng 08/2016 tại 128 Nguyễn Du, Quận 1, Cà Phê Fiin theo đuổi triết lý cà phê rang mộc nguyên chất kết hợp tinh thần phục vụ ấm áp của Sài Gòn. Sau 10 năm phát triển, hệ thống hiện vận hành 5 cửa hàng tại Quận 1, Quận 3, Bình Thạnh, Phú Nhuận và TP. Thủ Đức.',
 N'{"founded":"2016-08-15","branchesCount":5,"menuCount":43,"coreValues":["Rang mộc 100% hạt chín","Pha chế chuẩn định mức BOM","Không gian Sài Gòn hoài cổ"]}',
 1),

('RETURN_POLICY',
 N'Chính Sách Đặt Hàng, Giao Hàng & Đổi Trả',
 N'Quy định thời gian giao hàng 30 phút, chính sách miễn phí giao hàng và cam kết pha lại miễn phí khi có sai sót.',
 N'1. Thời gian giao hàng tiêu chuẩn 20–35 phút trong bán kính 10km từ chi nhánh gần nhất. 2. Miễn phí giao hàng cho đơn từ 150.000đ. 3. Nếu đồ uống bị đổ vỡ khi vận chuyển hoặc sai mức đường/đá, Fiin cam kết pha lại và giao bù hoàn toàn miễn phí trong vòng 20 phút.',
 N'{"freeShipMinOrder":150000,"baseShippingFee":15000,"maxRadiusKm":10,"refundWindowMinutes":30}',
 1);

MERGE dbo.CmsStaticPages AS tgt
USING @PageSeed AS src ON tgt.PageCode = src.PageCode
WHEN MATCHED THEN
    UPDATE SET
        tgt.Title       = src.Title,
        tgt.Summary     = src.Summary,
        tgt.ContentText = src.ContentText,
        tgt.ContentJson = src.ContentJson,
        tgt.IsActive    = src.IsActive,
        tgt.UpdatedBy   = @UAdmin,
        tgt.UpdatedAt   = '2026-12-16 10:00:00'
WHEN NOT MATCHED THEN
    INSERT (PageCode, Title, Summary, ContentText, ContentJson, IsActive, UpdatedBy, CreatedAt, UpdatedAt)
    VALUES (src.PageCode, src.Title, src.Summary, src.ContentText, src.ContentJson, src.IsActive, @UAdmin, '2016-08-15 08:00:00', '2026-12-16 10:00:00');

-- =============================================================================
-- 6. LÀM GIÀU 7 PLACEMENT HỆ THỐNG + 1 CUSTOM PLACEMENT (dbo.CmsPlacements)
-- =============================================================================
UPDATE dbo.CmsPlacements
SET Subtitle       = N'Kỷ niệm 10 năm Cà Phê Fiin Sài Gòn (2016 – 2026)',
    [Description]  = N'Khối Hero trung tâm đầu trang Landing hiển thị ấn phẩm kỷ niệm 10 năm và nút khám phá thực đơn.',
    ImageUrl       = '/assets/images/hero/fiin-10nam-cover.jpg',
    CtaLabel       = N'Khám Phá Thực Đơn',
    CtaLink        = '/san-pham',
    LinkedPageCode = 'CMS_BLUEPRINT_LANDING',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'LANDING_HERO';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Dải thông điệp vintage chạy ngang liên tục',
    [Description]  = N'Hiển thị các thông điệp ngắn từ bảng CmsBanners (BannerArea = LANDING_MARQUEE).',
    ImageUrl       = '/assets/images/hero/fiin-10nam-sticker.png',
    CtaLabel       = N'Xem Ưu Đãi',
    CtaLink        = '/uu-dai',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'LANDING_MARQUEE';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Nhật ký ảnh lật trang 3D từ 2016 đến 2026',
    [Description]  = N'Liên kết trực tiếp với trang tĩnh LANDING_3D_ALBUM.',
    ImageUrl       = '/assets/images/hero/slide-01-desktop.webp',
    CtaLabel       = N'Đọc Hành Trình 10 Năm',
    CtaLink        = '/tin-tuc/muoi-nam-mot-giot-phin-sai-gon-2016-2026',
    LinkedPageCode = 'LANDING_3D_ALBUM',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'LANDING_3D_ALBUM';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Top 4 bài viết nổi bật mới xuất bản',
    [Description]  = N'Tự động lấy 4 bài viết Published có cờ IsFeatured cao nhất từ bảng CmsArticles.',
    ImageUrl       = @ImgA1,
    CtaLabel       = N'Xem Tất Cả Bài Viết',
    CtaLink        = '/tin-tuc',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'LANDING_FEATURED_NEWS';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Slider ảnh chiến dịch đầu trang Đặt món (/home)',
    [Description]  = N'Tự động đọc các banner đang hoạt động trong vùng HOME_SLIDER.',
    ImageUrl       = '/assets/images/hero/slide-02-desktop.webp',
    CtaLabel       = N'Đặt Món Ngay',
    CtaLink        = '/san-pham',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'HOME_SLIDER';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Ghép cặp 1 Nước + 1 Bánh tự động giảm 10.000đ',
    [Description]  = N'Khối gợi ý phối cặp bữa sáng & trà chiều liên kết với danh mục Combo Ưu Đãi.',
    ImageUrl       = '/assets/images/products/cb-sang-sg.png',
    CtaLabel       = N'Xem Combo Bữa Sáng',
    CtaLink        = '/san-pham',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'HOME_PAIRING_BANNER';

UPDATE dbo.CmsPlacements
SET Subtitle       = N'Thông tin 5 chi nhánh, liên hệ & form đăng ký bản tin',
    [Description]  = N'Liên kết với trang tĩnh FOOTER_INFO và lưu email về CmsNewsletterSubscribers.',
    ImageUrl       = '/assets/images/newsletter/fiin-newsletter.png',
    CtaLabel       = N'Đăng Ký Bản Tin',
    CtaLink        = '#newsletter',
    LinkedPageCode = 'FOOTER_INFO',
    UpdatedAt      = '2026-12-16 10:00:00'
WHERE PlacementCode = 'GLOBAL_FOOTER';

IF NOT EXISTS (SELECT 1 FROM dbo.CmsPlacements WHERE PlacementCode = 'SAN_PHAM_COMBO_SPOTLIGHT')
BEGIN
    INSERT INTO dbo.CmsPlacements (
        PlacementCode, PageGroup, PageRoute, SectionType, Title, Subtitle, [Description],
        ContentHtml, ImageUrl, CtaLabel, CtaLink, LinkedPageCode, DisplayOrder, IsVisible, IsSystem, CreatedAt, UpdatedAt
    )
    VALUES (
        'SAN_PHAM_COMBO_SPOTLIGHT', 'SAN_PHAM', '/san-pham', 'BANNER',
        N'Khối Giới Thiệu Combo Sáng & Ghép Cặp Tự Chọn',
        N'Tiết kiệm ngay 10.000đ khi chọn bất kỳ 1 Đồ uống + 1 Bánh ngọt',
        N'Section tùy chỉnh (không khóa hệ thống) đặt trên trang Thực đơn.',
        N'<p>Áp dụng tự động trên giỏ hàng trực tuyến và tại 5 cửa hàng Cà Phê Fiin.</p>',
        '/assets/images/products/cb-sang-den.png',
        N'Chọn Combo Ngay', '/san-pham', 'CMS_PRODUCT_SHOWCASES', 8, 1, 0,
        '2026-11-20 08:00:00', '2026-12-16 10:00:00'
    );
END;

-- =============================================================================
-- 7. NGƯỜI ĐĂNG KÝ BẢN TIN (dbo.CmsNewsletterSubscribers) — 180 email từ 08/2016 -> 12/2026
--    Gồm 162 Active (IsActive=1, UnsubscribedAt IS NULL) + 18 Unsubscribed (IsActive=0)
-- =============================================================================
IF OBJECT_ID('tempdb..#SubNums') IS NOT NULL DROP TABLE #SubNums;
CREATE TABLE #SubNums (n INT NOT NULL PRIMARY KEY);
DECLARE @k INT = 1;
WHILE @k <= 180
BEGIN
    INSERT INTO #SubNums (n) VALUES (@k);
    SET @k = @k + 1;
END;

;WITH SubGen AS (
    SELECT
        n,
        Email = 'ban.tin.' + RIGHT('000' + CAST(n AS VARCHAR(4)), 3) + '.' +
                CAST(YEAR(DATEADD(DAY, (n - 1) * 21, CAST('2016-08-18' AS DATE))) AS VARCHAR(4)) +
                CASE n % 4
                    WHEN 0 THEN '@gmail.com'
                    WHEN 1 THEN '@saigonmail.vn'
                    WHEN 2 THEN '@outlook.com'
                    ELSE '@caphefiin.vn'
                END,
        SourcePage = CASE n % 5
            WHEN 0 THEN N'Trang Chủ / Landing 10 Năm'
            WHEN 1 THEN N'Chân Trang Website'
            WHEN 2 THEN N'Trang Tin Tức & Tạp Chí'
            WHEN 3 THEN N'Trang Ưu Đãi Thành Viên'
            ELSE N'Trang Thực Đơn Sản Phẩm'
        END,
        IsActive = CAST(CASE WHEN n % 10 = 0 THEN 0 ELSE 1 END AS BIT),
        SubscribedAt = CASE
            WHEN DATEADD(DAY, (n - 1) * 21, CAST('2016-08-18 08:30:00' AS DATETIME2(0))) > '2026-12-15 20:00:00'
                THEN DATEADD(HOUR, -(n % 72), CAST('2026-12-15 20:00:00' AS DATETIME2(0)))
            ELSE DATEADD(MINUTE, (n * 19) % 480, DATEADD(DAY, (n - 1) * 21, CAST('2016-08-18 08:30:00' AS DATETIME2(0))))
        END
    FROM #SubNums
)
INSERT INTO dbo.CmsNewsletterSubscribers (Email, SourcePage, IsActive, SubscribedAt, UnsubscribedAt)
SELECT
    s.Email,
    s.SourcePage,
    s.IsActive,
    s.SubscribedAt,
    CASE
        WHEN s.IsActive = 0 THEN
            CASE
                WHEN DATEADD(DAY, 45, s.SubscribedAt) > '2026-12-15 21:00:00' THEN '2026-12-15 21:00:00'
                ELSE DATEADD(DAY, 45, s.SubscribedAt)
            END
        ELSE NULL
    END
FROM SubGen s
WHERE NOT EXISTS (SELECT 1 FROM dbo.CmsNewsletterSubscribers x WHERE x.Email = s.Email);

DROP TABLE #SubNums;

COMMIT TRAN;
GO

-- =============================================================================
-- 8. SỬA LỖI NGẦM: sp_CMS_GetFooterData & sp_CMS_GetPublicLandingData trước đó
--    chỉ lọc Products.IsActive = 1 nên lọt vật tư kho (Bột vệ sinh Cafiza, Phin nhôm 0đ)
--    ra Footer & Landing! Sửa lọc chuẩn CanBeSold = 1 AND ShowOnWeb = 1.
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetFooterData
AS
BEGIN
    SET NOCOUNT ON;

    SELECT PageCode, Title, Summary, ContentText, ContentJson
    FROM dbo.CmsStaticPages
    WHERE PageCode = 'FOOTER_INFO' AND IsActive = 1;

    SELECT TOP 5
        b.BranchId, b.BranchCode, b.BranchName, b.Address, b.PhoneNumber
    FROM dbo.Branches b
    WHERE b.IsActive = 1
    ORDER BY b.IsMainBranch DESC, b.BranchId ASC;

    SELECT TOP 5
        p.ProductId, p.ProductCode, p.ProductName, p.ImageUrl,
        ISNULL((
            SELECT MIN(pv.BasePrice)
            FROM dbo.ProductVariants pv
            WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1
        ), 0) AS BasePrice
    FROM dbo.Products p
    WHERE p.IsActive = 1
      AND p.CanBeSold = 1
      AND p.ShowOnWeb = 1
    ORDER BY CASE WHEN p.CategoryId = 1 THEN 0 ELSE 1 END, p.ProductId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CMS_GetPublicLandingData
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Now DATETIME2(0) = SYSDATETIME();

    SELECT BannerId, BannerArea, BannerType, Title, Subtitle, [Description], ImageUrl, MobileImageUrl, TargetUrl, DisplayOrder
    FROM dbo.CmsBanners
    WHERE BannerArea = 'LANDING_HERO'
      AND IsActive = 1
      AND (StartAt IS NULL OR StartAt <= @Now)
      AND (EndAt IS NULL OR EndAt >= @Now)
    ORDER BY DisplayOrder ASC, BannerId ASC;

    SELECT BannerId, Title, ContentText, DisplayOrder
    FROM dbo.CmsBanners
    WHERE BannerArea = 'LANDING_MARQUEE'
      AND IsActive = 1
      AND (StartAt IS NULL OR StartAt <= @Now)
      AND (EndAt IS NULL OR EndAt >= @Now)
    ORDER BY DisplayOrder ASC, BannerId ASC;

    SELECT PageCode, Title, Summary, ContentJson
    FROM dbo.CmsStaticPages
    WHERE PageCode = 'LANDING_3D_ALBUM' AND IsActive = 1;

    SELECT TOP 4
        a.ArticleId, a.Title, a.Slug, c.CategoryName, c.CategorySlug,
        a.Summary, a.PullQuote, a.ThumbnailUrl, a.Caption, a.AuthorName,
        a.ReadTimeMinutes, a.IsFeatured,
        ISNULL(a.PublishedAt, a.CreatedAt) AS PublishedAt
    FROM dbo.CmsArticles a
    JOIN dbo.CmsArticleCategories c ON c.CategoryId = a.CategoryId
    WHERE a.IsActive = 1
      AND c.IsActive = 1
      AND (a.[Status] = 'Published' OR (a.[Status] = 'Scheduled' AND a.PublishedAt <= @Now))
    ORDER BY a.IsFeatured DESC, ISNULL(a.PublishedAt, a.CreatedAt) DESC;

    SELECT p.PageCode, p.Title, p.ContentJson
    FROM dbo.CmsStaticPages p
    WHERE p.PageCode = 'FOOTER_INFO' AND p.IsActive = 1;

    SELECT TOP 5 b.BranchId, b.BranchName, b.Address, b.PhoneNumber
    FROM dbo.Branches b
    WHERE b.IsActive = 1
    ORDER BY b.IsMainBranch DESC, b.BranchId ASC;

    SELECT TOP 5
        pr.ProductId, pr.ProductName, pr.ImageUrl,
        ISNULL((
            SELECT MIN(pv.BasePrice)
            FROM dbo.ProductVariants pv
            WHERE pv.ProductId = pr.ProductId AND pv.IsActive = 1
        ), 0) AS BasePrice
    FROM dbo.Products pr
    WHERE pr.IsActive = 1
      AND pr.CanBeSold = 1
      AND pr.ShowOnWeb = 1
    ORDER BY CASE WHEN pr.CategoryId = 1 THEN 0 ELSE 1 END, pr.ProductId ASC;
END;
GO

PRINT N'=== ĐÃ LẤP ĐẦY DỮ LIỆU CMS 10 NĂM + SỬA LỖI LỌC SẢN PHẨM FOOTER/LANDING THÀNH CÔNG ===';
GO
