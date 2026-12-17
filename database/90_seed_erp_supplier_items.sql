-- =============================================================================
-- Migration 90: Seed Danh mục mặt hàng chào bán (dbo.ErpSupplierItems) cho 18 NCC
-- Idempotent: map theo SupplierCode, chỉ INSERT những dòng chưa tồn tại.
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

DECLARE @Seed TABLE (
    SupplierCode VARCHAR(30)   NOT NULL,
    ItemName     NVARCHAR(200) NOT NULL,
    Unit         NVARCHAR(50)  NOT NULL,
    Notes        NVARCHAR(500) NULL,
    IsActive     BIT           NOT NULL
);

INSERT INTO @Seed (SupplierCode, ItemName, Unit, Notes, IsActive) VALUES
-- 1. VTBBMD01: Bao Bì Minh Đức
('VTBBMD01', N'Ly nhựa PP 500ml (cây 50 cái)',            N'Cây',   N'Dùng cho trà trái cây / cà phê size M', 1),
('VTBBMD01', N'Ly nhựa PET 700ml nắp cầu (cây 50 cái)',   N'Cây',   N'Dùng cho đá xay / size L', 1),
('VTBBMD01', N'Nắp cầu phi 95mm (cây 50 cái)',            N'Cây',   N'Khớp ly 500ml & 700ml', 1),
('VTBBMD01', N'Ống hút nhựa phi 6 đen (bịch 500 cái)',    N'Bịch',  N'Ống hút cà phê / trà', 1),
('VTBBMD01', N'Túi chữ T đựng 1 ly mang về (bịch 1kg)',   N'Kg',    N'Bao bì giao hàng & take-away', 1),

-- 2. VTBBCT01: Bao Bì Chí Thái
('VTBBCT01', N'Ly giấy 2 lớp 12oz (cây 50 cái)',          N'Cây',   N'Dùng cho cà phê nóng / trà nóng', 1),
('VTBBCT01', N'Khay giấy định hình 2 ly (bịch 50 cái)',   N'Bịch',  N'Chống đổ khi giao hàng', 1),
('VTBBCT01', N'Cuộn màng ép ly 2000 ly',                  N'Cuộn',  N'Màng ép nhiệt trong suốt', 1),
('VTBBCT01', N'Khăn giấy vuông quầy bar (bịch 1kg)',      N'Kg',    N'Giấy ăn cao cấp không bụi', 1),

-- 3. SPTMB01: Tấn Minh Bakery
('SPTMB01',  N'Bánh Croissant bơ Pháp (cái 70g)',         N'Cái',   N'Giao tươi sáng sớm mỗi ngày', 1),
('SPTMB01',  N'Bánh Tiramisu hộp lạnh',                   N'Hộp',   N'Bảo quản mát 2-5°C, HSD 3 ngày', 1),
('SPTMB01',  N'Bánh Bông Lan Trứng Muối chà bông',        N'Hộp',   N'Bán kèm tại quầy & online', 1),
('SPTMB01',  N'Bánh Phô Mai Tan Chảy (hộp 4 cái)',        N'Hộp',   N'Hàng bán thẳng 1-1', 1),

-- 4. SPTPBH01: Thực Phẩm Bờ Hồ
('SPTPBH01', N'Khô gà lá chanh hũ PET 100g',              N'Hũ',    N'Đồ ăn vặt quầy, HSD 6 tháng', 1),
('SPTPBH01', N'Hạt hướng dương rang vị dừa gói 100g',     N'Gói',   N'Hàng ăn vặt bán chạy buổi tối', 1),
('SPTPBH01', N'Khô bò miếng vị cay nhẹ hũ 100g',          N'Hũ',    N'Hàng bán thẳng 1-1', 1),
('SPTPBH01', N'Bắp rang bơ caramel lon 150g',             N'Lon',   N'Hàng bán thẳng 1-1', 1),

-- 5. SPAAB01: An An Bakery
('SPAAB01',  N'Bánh Mousse Chanh Dây lạnh',               N'Cái',   N'Giao thùng đá giữ lạnh', 1),
('SPAAB01',  N'Bánh Panna Cotta sốt dâu tươi',            N'Hũ',    N'Bảo quản tủ mát bánh', 1),
('SPAAB01',  N'Bánh Brownie Socola đắng',                 N'Cái',   N'Dùng kèm Espresso / Latte', 1),
('SPAAB01',  N'Bánh Su Kem vỏ giòn (hộp 3 cái)',          N'Hộp',   N'Giao mới trong ngày', 1),

-- 6. SPBMVP01: Bánh Mì Vạn Phước Gia
('SPBMVP01', N'Bánh mì que Hải Phòng pate gan',           N'Cây',   N'Nướng lại 2 phút trước khi phục vụ', 1),
('SPBMVP01', N'Ổ bánh mì đặc ruột nguyên bản',            N'Ổ',     N'Dùng cho combo sáng cà phê', 1),
('SPBMVP01', N'Chả lụa gói lá chuối (cây 500g)',          N'Cây',   N'Bảo quản mát', 1),

-- 7. NLBMC01: Buôn Mê Coffee
('NLBMC01',  N'Cà phê Robusta Honey rang vừa (túi 1kg)',  N'Kg',    N'Pha phin & nền sữa đá Sài Gòn', 1),
('NLBMC01',  N'Cà phê bột pha phin truyền thống (1kg)',   N'Kg',    N'Xay mức trung bình chuẩn phin nhôm', 1),
('NLBMC01',  N'Cà phê Blend Sài Gòn 70R-30A (túi 1kg)',   N'Kg',    N'Hương thơm đậm, hậu ngọt', 1),
('NLBMC01',  N'Cà phê Robusta Fine hạt rang mộc',         N'Kg',    N'Rang mới trong vòng 7 ngày', 1),

-- 8. NLFCDC01: From Cầu Đất Coffee
('NLFCDC01', N'Hạt Arabica Cầu Đất rang vừa (túi 1kg)',   N'Kg',    N'Chuyên pha máy Espresso / Cold Brew', 1),
('NLFCDC01', N'Hạt Arabica Bourbon chế biến ướt (500g)',  N'Gói',   N'Dùng cho Pour Over / V60', 1),
('NLFCDC01', N'Blend Espresso Specialty 60A-40R (1kg)',   N'Kg',    N'Cân bằng vị cho Latte & Cappuccino', 1),

-- 9. NLSV01: Sữa Vinamilk
('NLSV01',   N'Sữa đặc Ông Thọ đỏ lon 380g',              N'Lon',   N'Quy cách thùng 48 lon', 1),
('NLSV01',   N'Sữa đặc Ngôi Sao Phương Nam hộp 1.284kg',  N'Hộp',   N'Pha cà phê sữa đá & bạc xỉu', 1),
('NLSV01',   N'Sữa tươi tiệt trùng không đường 1L',       N'Hộp',   N'Thùng 12 hộp, đánh foam Latte', 1),
('NLSV01',   N'Sữa tươi tiệt trùng ít đường 1L',          N'Hộp',   N'Dùng cho bạc xỉu & matcha latte', 1),

-- 10. NLTNH01: Tân Nhất Hương
('NLTNH01',  N'Kem béo thực vật Nhất Hương hộp 1kg',      N'Hộp',   N'Bảo quản ngăn đông -18°C', 1),
('NLTNH01',  N'Kem sữa tạo màng muối biển hộp 1L',        N'Hộp',   N'Dùng cho Cà Phê Muối & Trà Kem Muối', 1),
('NLTNH01',  N'Kem Whipping Topping 1L',                  N'Hộp',   N'Xịt kem đá xay', 1),
('NLTNH01',  N'Sốt Caramel mặn chai 1kg',                 N'Chai',  N'Trang trí ly Macchiato', 1),

-- 11. NLDBHT01: Đường Biên Hòa TTC AgriS
('NLDBHT01', N'Đường cát trắng tinh luyện gói 1kg',       N'Kg',    N'Nấu đường nước & pha chế', 1),
('NLDBHT01', N'Đường vàng tự nhiên gói 1kg',              N'Kg',    N'Ủ trân châu đường đen', 1),
('NLDBHT01', N'Đường phèn hạt nhỏ gói 500g',              N'Gói',   N'Pha trà trái cây thanh ngọt', 1),
('NLDBHT01', N'Đường nước Siro can 5L',                   N'Can',   N'Dùng trực tiếp tại quầy bar', 1),

-- 12. NLTGBH01: Trứng Gà Ba Huân
('NLTGBH01', N'Trứng gà tươi vỉ 30 quả (loại 1)',         N'Vỉ',    N'Đánh kem cà phê trứng', 1),
('NLTGBH01', N'Trứng gà tươi hộp 10 quả',                 N'Hộp',   N'HSD 14 ngày', 1),
('NLTGBH01', N'Lòng đỏ trứng thanh trùng chai 500ml',     N'Chai',  N'Tiện lợi, an toàn VSATTP', 1),

-- 13. NLDLQ01: Dừa Lương Quới Vietcoco
('NLDLQ01',  N'Nước cốt dừa Vietcoco lon 400ml',          N'Lon',   N'Pha cà phê cốt dừa đá xay', 1),
('NLDLQ01',  N'Nước cốt dừa đóng hộp 1L',                 N'Hộp',   N'Tiết kiệm cho quầy pha chế', 1),
('NLDLQ01',  N'Cơm dừa sấy giòn topping gói 500g',        N'Gói',   N'Rắc mặt cà phê cốt dừa', 1),

-- 14. NLKNLP01: Kho Nguyên Liệu Pha Chế Thanh Bình
('NLKNLP01', N'Bột Matcha Uji Nhật Bản gói 500g',         N'Gói',   N'Pha Matcha Latte & đá xay', 1),
('NLKNLP01', N'Bột Cacao nguyên chất gói 500g',           N'Gói',   N'Pha Cacao nóng/đá & phủ Tiramisu', 1),
('NLKNLP01', N'Trà đen lá lớn pha trà sữa gói 1kg',       N'Kg',    N'Ủ nền hồng trà & trà sữa', 1),
('NLKNLP01', N'Trà Ô Long rang nguyên lá gói 500g',       N'Gói',   N'Ủ nền Ô Long kem cheese / trái cây', 1),
('NLKNLP01', N'Siro Đào Torani chai 750ml',               N'Chai',  N'Pha trà đào cam sả', 1),
('NLKNLP01', N'Đào ngâm Rhodes lon 820g',                 N'Lon',   N'Topping trà đào cam sả', 1),

-- 15. NLNTX01: Nông Trại Xanh (Cam Sành & Trái Cây Tươi)
('NLNTX01',  N'Cam sành Vĩnh Long loại 1',                N'Kg',    N'Vỏ mỏng, mọng nước, pha nước cam & trà đào cam sả', 1),
('NLNTX01',  N'Chanh dây tươi Đà Lạt',                    N'Kg',    N'Nấu mứt chanh dây & đá xay', 1),
('NLNTX01',  N'Dâu tây Đà Lạt loại 1',                    N'Kg',    N'Dùng làm mứt dâu tươi & trang trí', 1),
('NLNTX01',  N'Tắc tươi (hạnh) xanh',                     N'Kg',    N'Pha trà tắc mật ong', 1),
('NLNTX01',  N'Sả cây tươi buộc bó',                      N'Bó',    N'Nấu trà đào cam sả', 1),
('NLNTX01',  N'Vải thiều tươi Bắc Giang (theo mùa)',      N'Kg',    N'Tạm hết vụ mùa', 0),

-- 16. NLNDTK01: Nước Đá Tinh Khiết 168
('NLNDTK01', N'Đá bi tinh khiết bao 20kg',                N'Bao',   N'Giao sáng 6h30 & chiều 14h00', 1),
('NLNDTK01', N'Đá mi (đá xay mịn) bao 20kg',              N'Bao',   N'Dùng cho cà phê sữa đá Sài Gòn & đá xay', 1),
('NLNDTK01', N'Đá viên vuông cao cấp bao 20kg',           N'Bao',   N'Lâu tan, dùng cho Cold Brew / Espresso đá', 1),

-- 17. VTTGMP01: Thế Giới Máy Pha
('VTTGMP01', N'Bột vệ sinh máy pha Cafiza hũ 900g',       N'Hũ',    N'Vệ sinh họng group mỗi cuối ca', 1),
('VTTGMP01', N'Ca đánh sữa inox 600ml',                   N'Cái',   N'Dụng cụ quầy Barista', 1),
('VTTGMP01', N'Giấy lọc cà phê V60 cỡ 02 (hộp 100 tờ)',   N'Hộp',   N'Dùng cho Pour Over', 1),

-- 18. VTVTCS01: Vật Tư Cafe Sài Gòn
('VTVTCS01', N'Phin nhôm pha cà phê truyền thống cỡ nhỏ', N'Cái',   N'Pha phục vụ từng ly tại bàn', 1),
('VTVTCS01', N'Phin nhôm lớn pha cốt (200g)',             N'Cái',   N'Ủ cà phê cốt buổi sáng', 1),
('VTVTCS01', N'Ly thủy tinh có quai kiểu Sài Gòn',        N'Cái',   N'Phục vụ tại quán', 1);

INSERT INTO dbo.ErpSupplierItems (SupplierId, VariantId, ItemName, Unit, Notes, IsActive)
SELECT
    s.SupplierId,
    NULL,
    seed.ItemName,
    seed.Unit,
    seed.Notes,
    seed.IsActive
FROM @Seed seed
JOIN dbo.Suppliers s ON s.SupplierCode = seed.SupplierCode
WHERE NOT EXISTS (
    SELECT 1
    FROM dbo.ErpSupplierItems existing
    WHERE existing.SupplierId = s.SupplierId
      AND existing.ItemName = seed.ItemName
      AND existing.Unit = seed.Unit
);

SELECT
    COUNT(*) AS TotalSeededItems,
    SUM(CASE WHEN IsActive = 1 THEN 1 ELSE 0 END) AS ActiveItems,
    SUM(CASE WHEN IsActive = 0 THEN 1 ELSE 0 END) AS HiddenItems
FROM dbo.ErpSupplierItems;
GO
