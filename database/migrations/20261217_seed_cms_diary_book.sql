-- =============================================================================
-- Migration: 20261217_seed_cms_diary_book.sql
-- Purpose  : Seed cấu hình JSON mặc định cho Cuốn Sổ Nhật Ký 3D (Three.js)
--            vào bảng dbo.CmsStaticPages (PageCode = 'CMS_DIARY_BOOK').
--            Admin có thể thêm/xóa/sắp xếp trang, đổi bố cục, chữ và ảnh qua CMS.
-- Idempotent: YES (MERGE theo PageCode, chỉ cập nhật nếu chưa tồn tại hoặc giữ cấu trúc chuẩn)
-- =============================================================================
SET NOCOUNT ON;

DECLARE @UAdmin INT = (
    SELECT TOP 1 UserId
    FROM dbo.Users
    WHERE Username = 'admin'
    ORDER BY UserId
);

DECLARE @DiaryJson NVARCHAR(MAX) = N'{
  "heading": "Hành trình mười năm · 2016 – 2026",
  "cueText": "",
  "coverColor": "#2F5D58",
  "paperColor": "#FAF4E4",
  "ribbonColor": "#9B2D20",
  "colophonLeft": "Cà Phê Fiin · Sài Gòn",
  "pages": [
    {
      "id": "diary-2016",
      "pageNo": "Trang 01",
      "year": "2016",
      "stampText": "KHỞI ĐẦU",
      "title": "Bắt đầu từ mười hai chiếc phin",
      "detail": "Quầy nhỏ đầu tiên ở góc phố Quận 1 chỉ có chiếc bàn gỗ dài và mẻ rang đầu tay. Không biển hiệu cầu kỳ, chỉ giữ một lời hứa: cà phê mộc, không hương liệu, chờ đủ sáu phút để giọt cốt rơi hết.",
      "highlight": "Góc phố Quận 1 · 12 chiếc phin nhôm",
      "imageUrl": "/assets/images/products/cf-den.png",
      "handwrittenNote": "Mẻ rang đầu tiên buổi sớm tháng 10/2016",
      "layout": "classic-split"
    },
    {
      "id": "diary-2018",
      "pageNo": "Trang 02",
      "year": "2018",
      "stampText": "MỞ RỘNG",
      "title": "Thêm một góc phố quen",
      "detail": "Mở chi nhánh thứ hai trên đường Võ Văn Tần. Dù thêm quầy pha mới và đông khách hơn, hạt vẫn rang cùng một công thức để người khách quen ghé góc phố nào cũng nhận ra đúng vị Fiin.",
      "highlight": "Chi nhánh thứ 2 · Đường Võ Văn Tần, Quận 3",
      "imageUrl": "/assets/images/products/cf-sua.png",
      "handwrittenNote": "Buổi sáng khai trương góc phố Quận 3",
      "layout": "photo-right"
    },
    {
      "id": "diary-2022",
      "pageNo": "Trang 03",
      "year": "2022",
      "stampText": "VỮNG VÀNG",
      "title": "Giữ lửa qua những ngày phố vắng",
      "detail": "Những tháng ngày Sài Gòn im ắng sau dịch bệnh cũng là lúc tình cảm khách quen rõ nhất. Quán xoay sang đóng chai cốt phin và rang gói gửi tận cửa để giữ trọn đội ngũ và không tắt lửa xưởng rang.",
      "highlight": "Vượt qua dịch bệnh · Giữ trọn đội ngũ",
      "imageUrl": "/assets/images/products/cf-bacxiu.png",
      "handwrittenNote": "Từng chai cốt phin gửi qua khe cửa mùa vắng",
      "layout": "classic-split"
    },
    {
      "id": "diary-2024",
      "pageNo": "Trang 04",
      "year": "2024",
      "stampText": "PHỤC HỒI",
      "title": "Tìm lại vị đậm nguyên bản",
      "detail": "Khi nhịp phố nhộn nhịp trở lại, Fiin quay về vùng hạt Buôn Ma Thuột và Cầu Đất, chuẩn hóa mẻ rang mộc 208°C để phục hồi trọn vẹn độ dày và hậu ngọt sâu của ly phin truyền thống.",
      "highlight": "Phục hồi hương vị · Chuẩn rang mộc 208°C",
      "imageUrl": "/assets/images/products/cf-kemuoi.png",
      "handwrittenNote": "Mẻ rang 208°C và dòng kem muối ra đời",
      "layout": "full-bleed-photo"
    },
    {
      "id": "diary-2026",
      "pageNo": "Trang 05",
      "year": "2026",
      "stampText": "HIỆN TẠI",
      "title": "Mười năm vẫn chậm một nhịp phin",
      "detail": "Hôm nay Fiin có hệ thống chi nhánh khắp Sài Gòn cùng đặt món trực tuyến giao nóng trong 20 phút — chỉ có sáu phút nhỏ giọt qua đáy phin nhôm là vẫn giữ nguyên vẹn như buổi sáng đầu tiên năm 2016.",
      "highlight": "Tròn 10 năm · 2016 đến 2026",
      "imageUrl": "/assets/images/products/cf-trung.png",
      "handwrittenNote": "Cảm ơn bạn đã ngồi cùng Fiin suốt 10 năm",
      "layout": "classic-split"
    }
  ]
}';

IF ISJSON(@DiaryJson) <> 1
BEGIN
    RAISERROR(N'Nội dung JSON của CMS_DIARY_BOOK không hợp lệ.', 16, 1);
    RETURN;
END;

MERGE dbo.CmsStaticPages AS tgt
USING (
    SELECT
        N'CMS_DIARY_BOOK' AS PageCode,
        N'Sổ Nhật Ký 10 Năm (3D Flipbook)' AS Title,
        N'Cấu hình nội dung, bố cục và hình ảnh từng trang của cuốn sổ Nhật ký 3D trên trang Giới thiệu.' AS Summary,
        N'Cấu hình dữ liệu động cho cuốn sổ Nhật ký 3D Three.js, chỉnh sửa trực tiếp từ CMS Admin.' AS ContentText,
        @DiaryJson AS ContentJson,
        CAST(1 AS BIT) AS IsActive
) AS src
ON tgt.PageCode = src.PageCode
WHEN MATCHED THEN
    UPDATE SET
        tgt.Title       = src.Title,
        tgt.Summary     = src.Summary,
        tgt.ContentText = src.ContentText,
        tgt.ContentJson = src.ContentJson,
        tgt.IsActive    = src.IsActive,
        tgt.UpdatedBy   = @UAdmin,
        tgt.UpdatedAt   = GETDATE()
WHEN NOT MATCHED THEN
    INSERT (PageCode, Title, Summary, ContentText, ContentJson, IsActive, UpdatedBy, CreatedAt, UpdatedAt)
    VALUES (src.PageCode, src.Title, src.Summary, src.ContentText, src.ContentJson, src.IsActive, @UAdmin, GETDATE(), GETDATE());

-- Verify
SELECT
    PageId,
    PageCode,
    Title,
    IsActive,
    ISJSON(ContentJson) AS IsValidJson,
    LEN(ContentJson) AS JsonLength
FROM dbo.CmsStaticPages
WHERE PageCode = N'CMS_DIARY_BOOK';
GO
