-- =============================================================================
-- Migration: 20261216_update_39_product_images.sql
-- Mục tiêu:
--   Gắn ảnh mặt trước (truoc.png đã copy vào wwwroot/assets/images/products/<code-lower>.png)
--   vào cột dbo.Products.ImageUrl cho trọn bộ 39 sản phẩm bán hàng (5 nhóm menu).
-- Idempotent: UPDATE trực tiếp theo danh sách ProductCode, chạy lại an toàn 100%.
-- =============================================================================

SET NOCOUNT ON;

UPDATE dbo.Products
SET ImageUrl = N'/assets/images/products/' + LOWER(ProductCode) + N'.png'
WHERE ProductCode IN (
    -- Nhóm 1: Bánh Ngọt & Điểm Tâm (6 món)
    'SP-BM-QUE', 'SP-B-BOLAD', 'SP-B-FLAN', 'SP-B-CHUOI', 'SP-B-CROIS', 'SP-B-TIRA',
    -- Nhóm 2: Cà Phê (8 món)
    'CF-DEN', 'CF-SUA', 'CF-BACXIU', 'CF-PHIN', 'CF-KEMUOI', 'CF-CHUOI', 'CF-COTDUA', 'CF-TRUNG',
    -- Nhóm 3: Nước Ép Tươi (8 món)
    'NE-CAM', 'NE-OIHONG', 'NE-THOM', 'NE-DUAHAU', 'NE-TAO', 'NE-CAROT', 'NE-CAMCR', 'NE-DETOX',
    -- Nhóm 4: Trà Sữa (7 món)
    'TS-TRUYEN', 'TS-OLONG', 'TS-HOALAI', 'TS-STTC', 'TS-KEMUOI', 'TS-MATCHA', 'TS-KHOAIM',
    -- Nhóm 5: Trà Trái Cây (10 món)
    'TT-DAO', 'TT-VAI', 'TT-OIHONG', 'TT-DAUTAY', 'TT-MANGCAU',
    'TT-TACMO', 'TT-SENVANG', 'TT-XOAICD', 'TT-BUOI', 'TT-DUALUOI'
);

-- TODO [Middle Drill]:
-- Bước 1: Kiểm tra 39/39 sản phẩm bán hàng đã có ImageUrl:
--   SELECT ProductCode, ProductName, ImageUrl FROM dbo.Products WHERE CanBeSold = 1 ORDER BY CategoryId, ProductId;
-- Bước 2: Nếu muốn gắn thêm 2 góc nghieng.png & sau.png làm thư viện ảnh (Gallery) cho 1 món trên Web,
--   bạn vào Admin -> CMS -> Trưng bày Sản phẩm (cms_products) và thêm đường dẫn vào danh sách Gallery!

PRINT N'=== ĐÃ CẬP NHẬT IMAGEURL CHO 39 SẢN PHẨM BÁN HÀNG ===';
