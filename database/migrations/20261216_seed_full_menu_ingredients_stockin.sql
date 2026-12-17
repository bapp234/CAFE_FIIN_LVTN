-- =============================================================================
-- Migration: 20261216_seed_full_menu_ingredients_stockin.sql
-- Mục tiêu:
--   1. Xử lý 3 dòng hàng đang chờ phân loại (IncomingStockQueue) của PO #4 và PO #5.
--   2. Khởi tạo 5 danh mục bán hàng chuẩn (Cà Phê, Trà Sữa, Trà Trái Cây, Nước Ép Tươi, Bánh Ngọt & Điểm Tâm).
--   3. Nhập kho toàn bộ nguyên liệu (TK 152), bao bì mang đi (TK 153) và 6 món bánh thành phẩm (TK 156)
--      cho trọn bộ 39 món qua đúng luồng ERP thật:
--      sp_ERP_SavePurchaseOrder -> sp_ERP_ApprovePurchaseOrder -> sp_ERP_ReceivePurchaseOrder (01-VT)
--      -> sp_ERP_RecordSupplierPayment (UNC) -> sp_ERP_ClassifyAndStockIncomingItem (quy đổi g/ml/quả/gói/cái).
--   4. Đồng bộ ErpSupplierItems để các phiếu mua hàng sau tự gợi ý mặt hàng & khớp VariantId.
-- Idempotent: Kiểm tra theo PoCode cố định (PO-INIT-202612-xx) nên chạy lại an toàn 100%.
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @AdminUserId INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin'), 1);
DECLARE @BranchId    INT = ISNULL((SELECT TOP 1 BranchId FROM dbo.Branches ORDER BY BranchId), 1);
DECLARE @Today       DATE = CAST(GETDATE() AS DATE);

-- -----------------------------------------------------------------------------
-- 1. KHỞI TẠO 5 DANH MỤC MENU CHÍNH (nếu chưa có)
-- -----------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Cà Phê')
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive) VALUES (NULL, N'Cà Phê', 1, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Trà Sữa')
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive) VALUES (NULL, N'Trà Sữa', 2, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Trà Trái Cây')
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive) VALUES (NULL, N'Trà Trái Cây', 3, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Nước Ép Tươi')
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive) VALUES (NULL, N'Nước Ép Tươi', 4, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Bánh Ngọt & Điểm Tâm')
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive) VALUES (NULL, N'Bánh Ngọt & Điểm Tâm', 5, 1);

DECLARE @BakeryCategoryId INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Bánh Ngọt & Điểm Tâm');

-- -----------------------------------------------------------------------------
-- 2. PHÂN LOẠI 3 DÒNG ĐANG TREO TRONG IncomingStockQueue (PO #4 & PO #5)
-- -----------------------------------------------------------------------------
-- QueueId 13: Cà phê bột Robusta Buôn Ma Thuột rang mộc (10 Kg -> 10.000 g)
IF EXISTS (SELECT 1 FROM dbo.IncomingStockQueue WHERE QueueId = 13 AND Status = 'PendingClassification')
BEGIN
    EXEC dbo.sp_ERP_ClassifyAndStockIncomingItem
        @QueueId          = 13,
        @AssignedKind     = 'MATERIAL',
        @TargetVariantId  = NULL,
        @NewProductCode   = 'NL-CF-ROB',
        @CategoryId       = NULL,
        @SellPrice        = NULL,
        @ReorderLevel     = 2000,
        @ClassifiedBy     = @AdminUserId,
        @StockUnit        = N'g',
        @ConversionFactor = 1000;
END;

-- QueueId 14: Cà phê hạt Robusta rang mộc (5 Kg -> 5.000 g)
IF EXISTS (SELECT 1 FROM dbo.IncomingStockQueue WHERE QueueId = 14 AND Status = 'PendingClassification')
BEGIN
    EXEC dbo.sp_ERP_ClassifyAndStockIncomingItem
        @QueueId          = 14,
        @AssignedKind     = 'MATERIAL',
        @TargetVariantId  = NULL,
        @NewProductCode   = 'NL-CF-HAT',
        @CategoryId       = NULL,
        @SellPrice        = NULL,
        @ReorderLevel     = 1000,
        @ClassifiedBy     = @AdminUserId,
        @StockUnit        = N'g',
        @ConversionFactor = 1000;
END;

-- QueueId 15: Bột vệ sinh máy pha Cafiza hũ 900g (gộp vào VariantId = 5 đã có)
IF EXISTS (SELECT 1 FROM dbo.IncomingStockQueue WHERE QueueId = 15 AND Status = 'PendingClassification')
BEGIN
    DECLARE @CafizaVariantId INT = (SELECT TOP 1 VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'VT-0005');
    EXEC dbo.sp_ERP_ClassifyAndStockIncomingItem
        @QueueId          = 15,
        @AssignedKind     = 'SUPPLY',
        @TargetVariantId  = @CafizaVariantId,
        @NewProductCode   = NULL,
        @CategoryId       = NULL,
        @SellPrice        = NULL,
        @ReorderLevel     = 5,
        @ClassifiedBy     = @AdminUserId,
        @StockUnit        = N'Hũ',
        @ConversionFactor = 1;
END;

-- -----------------------------------------------------------------------------
-- 3. KHAI BÁO DANH MỤC NHẬP KHO ĐẦY ĐỦ CHO 5 NHÓM MÓN (39 MÓN)
-- -----------------------------------------------------------------------------
IF OBJECT_ID('tempdb..#SeedPoHeader') IS NOT NULL DROP TABLE #SeedPoHeader;
CREATE TABLE #SeedPoHeader (
    BatchOrder       INT IDENTITY(1,1) PRIMARY KEY,
    PoCode           VARCHAR(30)   NOT NULL,
    SupplierId       INT           NOT NULL,
    DebitAccount     VARCHAR(10)   NOT NULL,
    DeliveryPerson   NVARCHAR(120) NOT NULL,
    InvoiceNumber    VARCHAR(20)   NOT NULL,
    Notes            NVARCHAR(500) NOT NULL
);

IF OBJECT_ID('tempdb..#SeedPoLines') IS NOT NULL DROP TABLE #SeedPoLines;
CREATE TABLE #SeedPoLines (
    LineId           INT IDENTITY(1,1) PRIMARY KEY,
    PoCode           VARCHAR(30)   NOT NULL,
    ProductCode      VARCHAR(20)   NOT NULL,
    ItemName         NVARCHAR(150) NOT NULL,
    BuyUnit          NVARCHAR(40)  NOT NULL,
    OrderedQty       DECIMAL(18,3) NOT NULL,
    UnitPrice        DECIMAL(18,2) NOT NULL,
    TaxRateId        INT           NOT NULL, -- 1=KCT, 3=VAT5, 4=VAT8
    AssignedKind     VARCHAR(20)   NOT NULL, -- MATERIAL | SUPPLY | RETAIL_1_1
    StockUnit        NVARCHAR(40)  NOT NULL,
    ConversionFactor DECIMAL(18,4) NOT NULL,
    SellPrice        DECIMAL(18,2) NULL,
    ReorderLevel     DECIMAL(18,3) NOT NULL
);

-- === HEADERS (15 PO theo đúng 15 NCC thực tế trong dbo.Suppliers) ===
INSERT INTO #SeedPoHeader (PoCode, SupplierId, DebitAccount, DeliveryPerson, InvoiceNumber, Notes) VALUES
('PO-INIT-202612-01',  8, '152', N'Nguyễn Văn Hùng (Cầu Đất)',      '00002101', N'Nhập đợt 1 - Cà phê Arabica Cầu Đất rang mộc'),
('PO-INIT-202612-02',  9, '152', N'Trần Minh Quân (Vinamilk)',      '00002102', N'Nhập đợt 1 - Sữa đặc Ông Thọ & Sữa tươi không đường'),
('PO-INIT-202612-03', 10, '152', N'Lê Thị Bích (Tân Nhất Hương)',   '00002103', N'Nhập đợt 1 - Kem béo Rich''s & Bột kem muối'),
('PO-INIT-202612-04', 11, '152', N'Phạm Quốc Tuấn (Biên Hòa)',      '00002104', N'Nhập đợt 1 - Đường cát, Đường que 6g & Đường đen'),
('PO-INIT-202612-05', 12, '152', N'Võ Thanh Tùng (Ba Huân)',        '00002105', N'Nhập đợt 1 - Trứng gà ta tươi pha Cà Phê Trứng'),
('PO-INIT-202612-06', 13, '152', N'Đỗ Hoàng Nam (Vietcoco)',        '00002106', N'Nhập đợt 1 - Nước cốt dừa đặc & Dừa khô sấy'),
('PO-INIT-202612-07', 16, '152', N'Huỳnh Văn Lộc (Đá 168)',         '00002107', N'Nhập đợt 1 - Đá viên tinh khiết quy đổi gam cho BOM'),
('PO-INIT-202612-08', 14, '152', N'Ngô Thị Thanh (Thanh Bình)',     '00002108', N'Nhập đợt 1 - Trà khô, Bột pha chế, Topping, Syrup, Mứt & Đồ lon'),
('PO-INIT-202612-09', 15, '152', N'Bùi Quang Khải (Nông Trại Xanh)','00002109', N'Nhập đợt 1 - Trái cây & rau củ tươi (Trà trái cây + Nước ép)'),
('PO-INIT-202612-10',  1, '153', N'Trịnh Văn Đức (Bao Bì Minh Đức)','00002110', N'Nhập đợt 1 - Ly nhựa PET 360/500ml, Ly giấy 8oz & Nắp'),
('PO-INIT-202612-11',  2, '153', N'Lý Chí Thái (Bao Bì Chí Thái)',  '00002111', N'Nhập đợt 1 - Ống hút thường/trân châu, Túi chữ T & Túi bánh mì que'),
('PO-INIT-202612-12',  6, '156', N'Phan Gia Phúc (Vạn Phước Gia)',  '00002112', N'Nhập đợt 1 - Bánh Mì Que Pate thành phẩm (TK 156)'),
('PO-INIT-202612-13',  4, '156', N'Cao Minh Triết (TP Bờ Hồ)',      '00002113', N'Nhập đợt 1 - Bánh Bò Nướng Lá Dứa & Bánh Chuối Nướng (TK 156)'),
('PO-INIT-202612-14',  5, '156', N'Đặng Thị An (An An Bakery)',     '00002114', N'Nhập đợt 1 - Bánh Flan Caramen thành phẩm (TK 156)'),
('PO-INIT-202612-15',  3, '156', N'Vũ Tấn Minh (Tấn Minh Bakery)',  '00002115', N'Nhập đợt 1 - Bánh Croissant Bơ & Tiramisu Cà Phê (TK 156)');

-- === LINES ===
-- 1. Cà phê Cầu Đất (NCC 8)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-01', 'NL-CF-ARA',  N'Cà phê bột Arabica Cầu Đất rang mộc',                     N'Kg',    10, 260000, 4, 'MATERIAL', N'g',   1000,  NULL, 2000);

-- 2. Sữa Vinamilk (NCC 9)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-02', 'NL-SUA-DAC', N'Sữa đặc có đường Ông Thọ (Hộp 1kg)',                      N'Hộp',   20,  46000, 4, 'MATERIAL', N'g',   1000,  NULL, 4000),
('PO-INIT-202612-02', 'NL-SUA-TUOI',N'Sữa tươi tiệt trùng không đường Vinamilk (Hộp 1L)',       N'Hộp',   30,  32000, 4, 'MATERIAL', N'ml',  1000,  NULL, 6000);

-- 3. Tân Nhất Hương (NCC 10)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-03', 'NL-KEM-BEO', N'Kem béo thực vật Rich''s (Hộp 454ml)',                    N'Hộp',   24,  36000, 4, 'MATERIAL', N'ml',   454,  NULL, 2000),
('PO-INIT-202612-03', 'NL-BOT-KM',  N'Bột kem béo tạo màng kem muối Nhất Hương (Gói 1kg)',      N'Gói',    8, 135000, 4, 'MATERIAL', N'g',   1000,  NULL, 1500);

-- 4. Đường Biên Hòa (NCC 11 - VAT 5% theo quy định đường)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-04', 'NL-D-CAT',   N'Đường cát trắng tinh luyện Biên Hòa (Gói 1kg)',           N'Gói',   25,  26000, 3, 'MATERIAL', N'g',   1000,  NULL, 5000),
('PO-INIT-202612-04', 'NL-D-QUE',   N'Đường que tinh luyện Biên Hòa 6g (Thùng 500 gói)',        N'Thùng',  4, 135000, 3, 'MATERIAL', N'gói',  500,  NULL,  400),
('PO-INIT-202612-04', 'NL-D-DEN',   N'Đường đen Hàn Quốc nấu trân châu (Gói 1kg)',              N'Gói',   10,  48000, 3, 'MATERIAL', N'g',   1000,  NULL, 2000);

-- 5. Trứng Gà Ba Huân (NCC 12 - KCT)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-05', 'NL-TRUNG',   N'Trứng gà ta tươi Ba Huân (Vỉ 30 quả)',                    N'Vỉ',     6, 105000, 1, 'MATERIAL', N'quả',   30,  NULL,   30);

-- 6. Dừa Lương Quới Vietcoco (NCC 13)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-06', 'NL-COT-DUA', N'Nước cốt dừa đặc Vietcoco (Lon 400ml)',                   N'Lon',   36,  28000, 4, 'MATERIAL', N'ml',   400,  NULL, 2400),
('PO-INIT-202612-06', 'NL-DUA-KHO', N'Dừa khô sấy giòn Vietcoco (Gói 500g)',                    N'Gói',    4,  75000, 4, 'MATERIAL', N'g',    500,  NULL,  400);

-- 7. Nước Đá Tinh Khiết 168 (NCC 16 - quy đổi g cho BOM)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-07', 'NL-DA-VIEN', N'Đá viên tinh khiết pha chế (Bao 20kg)',                   N'Bao',   20,  20000, 4, 'MATERIAL', N'g',  20000,  NULL, 60000);

-- 8. Kho Nguyên Liệu Pha Chế Thanh Bình (NCC 14 - Trà khô, Bột, Topping, Syrup, Mứt, Đồ lon, Gia vị)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-08', 'NL-T-HONG',  N'Hồng trà đặc biệt pha trà sữa (Gói 500g)',                N'Gói',   10,  95000, 4, 'MATERIAL', N'g',    500,  NULL, 1000),
('PO-INIT-202612-08', 'NL-T-OLONG', N'Trà Ô Long rang mộc Bảo Lộc (Gói 500g)',                  N'Gói',   10, 135000, 4, 'MATERIAL', N'g',    500,  NULL, 1000),
('PO-INIT-202612-08', 'NL-T-LAI',   N'Trà xanh ướp hoa lài cao cấp (Gói 500g)',                 N'Gói',   12, 110000, 4, 'MATERIAL', N'g',    500,  NULL, 1200),
('PO-INIT-202612-08', 'NL-BOT-SUA', N'Bột sữa béo thực vật Indo (Gói 1kg)',                     N'Gói',   15,  82000, 4, 'MATERIAL', N'g',   1000,  NULL, 3000),
('PO-INIT-202612-08', 'NL-MATCHA',  N'Bột Matcha Nhật Bản nguyên chất (Gói 500g)',              N'Gói',    4, 450000, 4, 'MATERIAL', N'g',    500,  NULL,  400),
('PO-INIT-202612-08', 'NL-KHOAIMON',N'Bột khoai môn sữa thực vật (Gói 1kg)',                    N'Gói',    6, 145000, 4, 'MATERIAL', N'g',   1000,  NULL, 1200),
('PO-INIT-202612-08', 'NL-TC-DEN',  N'Trân châu đen đường đen khô (Gói 1kg)',                   N'Gói',   12,  42000, 4, 'MATERIAL', N'g',   1000,  NULL, 2000),
('PO-INIT-202612-08', 'NL-TC-3Q',   N'Trân châu trắng giòn 3Q (Gói 2kg)',                       N'Gói',    6, 115000, 4, 'MATERIAL', N'g',   2000,  NULL, 2000),
('PO-INIT-202612-08', 'NL-FRAPPE',  N'Bột Frappe chống tách lớp đá xay (Gói 1kg)',              N'Gói',    4, 165000, 4, 'MATERIAL', N'g',   1000,  NULL,  800),
('PO-INIT-202612-08', 'NL-CACAO',   N'Bột cacao nguyên chất Đắk Lắk (Hộp 500g)',                N'Hộp',    4, 145000, 4, 'MATERIAL', N'g',    500,  NULL,  400),
('PO-INIT-202612-08', 'NL-MUOI',    N'Muối tinh khiết pha chế (Gói 500g)',                      N'Gói',    4,  12000, 4, 'MATERIAL', N'g',    500,  NULL,  400),
('PO-INIT-202612-08', 'NL-MAT-ONG', N'Mật ong hoa cà phê nguyên chất (Chai 1L)',                N'Chai',   6, 160000, 4, 'MATERIAL', N'ml',  1000,  NULL, 1000),
('PO-INIT-202612-08', 'NL-VANI',    N'Tinh chất Vani tự nhiên (Chai 100ml)',                    N'Chai',   4,  45000, 4, 'MATERIAL', N'ml',   100,  NULL,   80),
('PO-INIT-202612-08', 'NL-SY-CHUOI',N'Sốt Syrup chuối vàng pha chế (Chai 1L)',                  N'Chai',   6, 135000, 4, 'MATERIAL', N'ml',  1000,  NULL, 1000),
('PO-INIT-202612-08', 'NL-CHUOI-SY',N'Chuối lát sấy giòn trang trí (Gói 500g)',                 N'Gói',    3,  85000, 4, 'MATERIAL', N'g',    500,  NULL,  300),
('PO-INIT-202612-08', 'NL-SY-DNAU', N'Syrup đường nâu Caramel (Chai 750ml)',                    N'Chai',   6, 145000, 4, 'MATERIAL', N'ml',   750,  NULL,  900),
('PO-INIT-202612-08', 'NL-SY-DAO',  N'Syrup đào Golden Farm (Chai 750ml)',                      N'Chai',   8, 125000, 4, 'MATERIAL', N'ml',   750,  NULL, 1200),
('PO-INIT-202612-08', 'NL-DAO-LON', N'Đào ngâm nửa miếng Kronos (Lon 820g - 480g cái)',         N'Lon',   12,  58000, 4, 'MATERIAL', N'g',    480,  NULL, 1000),
('PO-INIT-202612-08', 'NL-SY-VAI',  N'Syrup vải Golden Farm (Chai 750ml)',                      N'Chai',   6, 125000, 4, 'MATERIAL', N'ml',   750,  NULL,  900),
('PO-INIT-202612-08', 'NL-VAI-LON', N'Vải ngâm đóng lon Thái Lan (Lon 565g - 250g cái)',        N'Lon',   12,  48000, 4, 'MATERIAL', N'g',    250,  NULL,  600),
('PO-INIT-202612-08', 'NL-SEN-LON', N'Hạt sen ngâm đường đóng lon (Lon 560g - 300g cái)',       N'Lon',   10,  62000, 4, 'MATERIAL', N'g',    300,  NULL,  600),
('PO-INIT-202612-08', 'NL-SY-OI',   N'Mứt Syrup ổi hồng Boduo (Chai 1L)',                       N'Chai',   8, 140000, 4, 'MATERIAL', N'ml',  1000,  NULL, 1500),
('PO-INIT-202612-08', 'NL-MUT-DAU', N'Mứt dâu tây nguyên xác Berrino (Chai 1kg)',               N'Chai',   8, 128000, 4, 'MATERIAL', N'g',   1000,  NULL, 1500),
('PO-INIT-202612-08', 'NL-MUT-XOAI',N'Mứt xoài chín Berrino (Chai 1kg)',                        N'Chai',   6, 120000, 4, 'MATERIAL', N'g',   1000,  NULL, 1200),
('PO-INIT-202612-08', 'NL-SY-BUOI', N'Mứt Syrup bưởi hồng mật ong (Chai 1L)',                   N'Chai',   6, 145000, 4, 'MATERIAL', N'ml',  1000,  NULL, 1200),
('PO-INIT-202612-08', 'NL-SY-DLUOI',N'Mứt Syrup dưa lưới thanh mát (Chai 1L)',                  N'Chai',   6, 140000, 4, 'MATERIAL', N'ml',  1000,  NULL, 1200);

-- 9. Nông Trại Xanh (NCC 15 - Nông sản tươi KCT)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-09', 'NL-TC-CAM',  N'Cam tươi (Cam vàng / Cam sành)',                          N'Kg',    30,  32000, 1, 'MATERIAL', N'g',   1000,  NULL, 6000),
('PO-INIT-202612-09', 'NL-TC-OI',   N'Ổi hồng tươi loại 1',                                     N'Kg',    20,  28000, 1, 'MATERIAL', N'g',   1000,  NULL, 4000),
('PO-INIT-202612-09', 'NL-TC-THOM', N'Thơm (Dứa) chín gọt sẵn',                                 N'Kg',    20,  35000, 1, 'MATERIAL', N'g',   1000,  NULL, 4000),
('PO-INIT-202612-09', 'NL-TC-DUAH', N'Dưa hấu đỏ không hạt',                                    N'Kg',    25,  22000, 1, 'MATERIAL', N'g',   1000,  NULL, 5000),
('PO-INIT-202612-09', 'NL-TC-TAO',  N'Táo tươi nhập khẩu (Ép nước)',                            N'Kg',    20,  65000, 1, 'MATERIAL', N'g',   1000,  NULL, 4000),
('PO-INIT-202612-09', 'NL-TC-CAROT',N'Cà rốt Đà Lạt tươi',                                      N'Kg',    20,  24000, 1, 'MATERIAL', N'g',   1000,  NULL, 4000),
('PO-INIT-202612-09', 'NL-TC-CTAY', N'Cần tây tươi Đà Lạt',                                     N'Kg',     8,  45000, 1, 'MATERIAL', N'g',   1000,  NULL, 1500),
('PO-INIT-202612-09', 'NL-TC-TAC',  N'Tắc (Quất) xanh tươi',                                    N'Kg',    10,  25000, 1, 'MATERIAL', N'g',   1000,  NULL, 2000),
('PO-INIT-202612-09', 'NL-TC-SA',   N'Sả cây tươi',                                             N'Kg',     5,  22000, 1, 'MATERIAL', N'g',   1000,  NULL, 1000),
('PO-INIT-202612-09', 'NL-TC-DAU',  N'Dâu tây Đà Lạt tươi',                                     N'Kg',     6, 180000, 1, 'MATERIAL', N'g',   1000,  NULL, 1200),
('PO-INIT-202612-09', 'NL-TC-MCAU', N'Thịt mãng cầu xiêm tươi tách hạt',                        N'Kg',    10, 110000, 1, 'MATERIAL', N'g',   1000,  NULL, 2000),
('PO-INIT-202612-09', 'NL-TC-CDAY', N'Chanh dây tươi Đà Lạt',                                   N'Kg',     8,  38000, 1, 'MATERIAL', N'g',   1000,  NULL, 1500),
('PO-INIT-202612-09', 'NL-TC-XOAI', N'Xoài cát chín tươi',                                      N'Kg',     8,  55000, 1, 'MATERIAL', N'g',   1000,  NULL, 1500),
('PO-INIT-202612-09', 'NL-TC-BUOI', N'Bưởi hồng da xanh tách múi',                              N'Kg',     8,  75000, 1, 'MATERIAL', N'g',   1000,  NULL, 1500),
('PO-INIT-202612-09', 'NL-TC-DLUOI',N'Dưa lưới ruột xanh tươi',                                 N'Kg',    10,  62000, 1, 'MATERIAL', N'g',   1000,  NULL, 2000);

-- 10. Bao Bì Minh Đức (NCC 1 - Vật tư bao bì TK 153)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-10', 'VT-LY-360',  N'Ly nhựa PET 360ml in logo FIIN (Cây 50 cái)',             N'Cây',   20,  52000, 4, 'SUPPLY',   N'cái',   50,  NULL,  200),
('PO-INIT-202612-10', 'VT-LY-500',  N'Ly nhựa PET 500ml in logo FIIN (Cây 50 cái)',             N'Cây',   30,  62000, 4, 'SUPPLY',   N'cái',   50,  NULL,  300),
('PO-INIT-202612-10', 'VT-LY-8OZ',  N'Ly giấy nóng 8oz in logo FIIN (Cây 50 cái)',              N'Cây',   10,  55000, 4, 'SUPPLY',   N'cái',   50,  NULL,  100),
('PO-INIT-202612-10', 'VT-NAP-93',  N'Nắp nhựa uống trực tiếp phi 93 (Cây 100 cái)',            N'Cây',   25,  38000, 4, 'SUPPLY',   N'cái',  100,  NULL,  500);

-- 11. Bao Bì Chí Thái (NCC 2 - Vật tư bao bì TK 153)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-11', 'VT-OH-06',   N'Ống hút thường phi 6 bọc màng (Bịch 500 cái)',            N'Bịch',   4,  55000, 4, 'SUPPLY',   N'cái',  500,  NULL,  400),
('PO-INIT-202612-11', 'VT-OH-12',   N'Ống hút trân châu phi 12 bọc màng (Bịch 200 cái)',        N'Bịch',   6,  48000, 4, 'SUPPLY',   N'cái',  200,  NULL,  250),
('PO-INIT-202612-11', 'VT-TUI-T',   N'Túi chữ T mang đi đựng ly (Kg ~ 350 cái)',                N'Kg',     4,  56000, 4, 'SUPPLY',   N'cái',  350,  NULL,  300),
('PO-INIT-202612-11', 'VT-TUI-BMQ', N'Túi giấy kraft bọc bánh mì que in logo FIIN (Xấp 100)',   N'Xấp',    5,  42000, 4, 'SUPPLY',   N'cái',  100,  NULL,  100);

-- 12..15. 6 Món Bánh Thành Phẩm (4 NCC Bánh - RETAIL_1_1 - TK 156 - Bán thẳng POS/Web)
INSERT INTO #SeedPoLines (PoCode, ProductCode, ItemName, BuyUnit, OrderedQty, UnitPrice, TaxRateId, AssignedKind, StockUnit, ConversionFactor, SellPrice, ReorderLevel) VALUES
('PO-INIT-202612-12', 'SP-BM-QUE',  N'Bánh Mì Que Pate',                                        N'Phần',  60,  12500, 4, 'RETAIL_1_1', N'Phần',  1, 25000,  15),
('PO-INIT-202612-13', 'SP-B-BOLAD', N'Bánh Bò Nướng Lá Dứa',                                    N'Miếng', 40,  14000, 4, 'RETAIL_1_1', N'Miếng', 1, 28000,  10),
('PO-INIT-202612-13', 'SP-B-CHUOI', N'Bánh Chuối Nướng',                                        N'Miếng', 35,  15500, 4, 'RETAIL_1_1', N'Miếng', 1, 32000,  10),
('PO-INIT-202612-14', 'SP-B-FLAN',  N'Bánh Flan Caramen',                                       N'Cái',   50,  12000, 4, 'RETAIL_1_1', N'Cái',   1, 28000,  12),
('PO-INIT-202612-15', 'SP-B-CROIS', N'Bánh Croissant Bơ',                                       N'Cái',   40,  18000, 4, 'RETAIL_1_1', N'Cái',   1, 35000,  10),
('PO-INIT-202612-15', 'SP-B-TIRA',  N'Bánh Tiramisu Cà Phê',                                    N'Hũ',    30,  24000, 4, 'RETAIL_1_1', N'Hũ',    1, 45000,   8);

-- -----------------------------------------------------------------------------
-- 4. CHẠY QUY TRÌNH MUA HÀNG & NHẬP KHO CHUẨN ERP CHO TỪNG PO
-- -----------------------------------------------------------------------------
DECLARE
    @CurPoCode       VARCHAR(30),
    @CurSupplierId   INT,
    @CurDebitAcc     VARCHAR(10),
    @CurDelivery     NVARCHAR(120),
    @CurInvNo        VARCHAR(20),
    @CurNotes        NVARCHAR(500),
    @ItemsJson       NVARCHAR(MAX),
    @NewPoId         INT,
    @PoTotalAmount   DECIMAL(18,2);

DECLARE @SaveResult TABLE (PoId INT);

DECLARE po_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT PoCode, SupplierId, DebitAccount, DeliveryPerson, InvoiceNumber, Notes
    FROM #SeedPoHeader
    ORDER BY BatchOrder;

OPEN po_cursor;
FETCH NEXT FROM po_cursor INTO @CurPoCode, @CurSupplierId, @CurDebitAcc, @CurDelivery, @CurInvNo, @CurNotes;

WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @CurPoCode)
    BEGIN
        -- Đồng bộ danh mục NCC (ErpSupplierItems) trước khi tạo PO
        INSERT INTO dbo.ErpSupplierItems (SupplierId, VariantId, ItemName, Unit, Notes, IsActive)
        SELECT @CurSupplierId, NULL, l.ItemName, l.BuyUnit, N'Khởi tạo danh mục chuẩn menu 39 món', 1
        FROM #SeedPoLines l
        WHERE l.PoCode = @CurPoCode
          AND NOT EXISTS (
              SELECT 1 FROM dbo.ErpSupplierItems si
              WHERE si.SupplierId = @CurSupplierId AND si.ItemName = l.ItemName AND si.Unit = l.BuyUnit
          );

        -- Tạo JSON danh sách dòng hàng cho sp_ERP_SavePurchaseOrder
        SELECT @ItemsJson = (
            SELECT
                CAST(0 AS INT) AS variantId,
                l.ItemName     AS itemName,
                l.BuyUnit      AS unit,
                l.OrderedQty   AS orderedQty,
                l.UnitPrice    AS unitPrice,
                l.TaxRateId    AS taxRateId,
                N'Nhập kho đầu kỳ chuẩn BOM 39 món' AS notes
            FROM #SeedPoLines l
            WHERE l.PoCode = @CurPoCode
            ORDER BY l.LineId
            FOR JSON PATH
        );

        -- Bước A: Lưu PO (Quoted)
        DELETE FROM @SaveResult;
        INSERT INTO @SaveResult (PoId)
        EXEC dbo.sp_ERP_SavePurchaseOrder
            @PoId                 = NULL,
            @PoCode               = @CurPoCode,
            @SupplierId           = @CurSupplierId,
            @BranchId             = @BranchId,
            @Status               = 'Quoted',
            @PaymentStatus        = 'Unpaid',
            @TotalAmount          = 0,
            @PaidAmount           = 0,
            @Notes                = @CurNotes,
            @ExpectedDeliveryDate = @Today,
            @DebitAccount         = @CurDebitAcc,
            @CreditAccount        = '331',
            @ItemsJson            = @ItemsJson,
            @CreatedBy            = @AdminUserId;

        SELECT TOP 1 @NewPoId = PoId FROM @SaveResult;

        -- Bước B: Duyệt đặt hàng (Ordered)
        EXEC dbo.sp_ERP_ApprovePurchaseOrder
            @PoId   = @NewPoId,
            @Action = 'Approve',
            @Notes  = N'Duyệt nhập kho đợt đầu toàn bộ 5 nhóm menu';

        -- Bước C: Kiểm nhận & lập Phiếu Nhập Kho 01-VT (Received + IncomingStockQueue)
        DECLARE @LookupCode VARCHAR(80) = 'MTC202612' + @CurInvNo;
        EXEC dbo.sp_ERP_ReceivePurchaseOrder
            @PoId               = @NewPoId,
            @DeliveryPersonName = @CurDelivery,
            @InvoiceSerial      = '1C26TAA',
            @InvoiceNumber      = @CurInvNo,
            @InvoiceDate        = @Today,
            @InvoiceLookupCode  = @LookupCode,
            @DebitAccount       = @CurDebitAcc,
            @CreditAccount      = '331',
            @ItemsJson          = NULL,
            @ReceivedByUserId   = @AdminUserId;

        -- Bước D: Thanh toán chuyển khoản (UNC) & tất toán công nợ NCC
        SELECT @PoTotalAmount = TotalAmount FROM dbo.PurchaseOrders WHERE PoId = @NewPoId;
        DECLARE @PayRef VARCHAR(80) = 'FT2612' + @CurInvNo;
        EXEC dbo.sp_ERP_RecordSupplierPayment
            @PoId           = @NewPoId,
            @Amount         = @PoTotalAmount,
            @PaymentMethod  = 'BankTransfer',
            @PaymentRefCode = @PayRef,
            @ProofUrl       = NULL,
            @Notes          = N'Thanh toán đủ 100% theo hóa đơn nhập kho đầu kỳ',
            @CreatedBy      = @AdminUserId;

        -- Bước E: Phân loại & quy đổi đơn vị chuẩn (g / ml / quả / gói / cái) vào Kho tổng
        DECLARE
            @QId      INT,
            @PCode    VARCHAR(20),
            @AKind    VARCHAR(20),
            @SUnit    NVARCHAR(40),
            @CFactor  DECIMAL(18,4),
            @SPrice   DECIMAL(18,2),
            @RLevel   DECIMAL(18,3),
            @CatId    INT;

        DECLARE q_cursor CURSOR LOCAL FAST_FORWARD FOR
            SELECT
                q.QueueId,
                l.ProductCode,
                l.AssignedKind,
                l.StockUnit,
                l.ConversionFactor,
                l.SellPrice,
                l.ReorderLevel,
                CASE WHEN l.AssignedKind = 'RETAIL_1_1' THEN @BakeryCategoryId ELSE NULL END
            FROM dbo.IncomingStockQueue q
            JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
            JOIN #SeedPoLines l ON l.PoCode = @CurPoCode AND l.ItemName = poi.ItemName
            WHERE poi.PoId = @NewPoId
              AND q.Status = 'PendingClassification'
            ORDER BY q.QueueId;

        OPEN q_cursor;
        FETCH NEXT FROM q_cursor INTO @QId, @PCode, @AKind, @SUnit, @CFactor, @SPrice, @RLevel, @CatId;

        WHILE @@FETCH_STATUS = 0
        BEGIN
            EXEC dbo.sp_ERP_ClassifyAndStockIncomingItem
                @QueueId          = @QId,
                @AssignedKind     = @AKind,
                @TargetVariantId  = NULL,
                @NewProductCode   = @PCode,
                @CategoryId       = @CatId,
                @SellPrice        = @SPrice,
                @ReorderLevel     = @RLevel,
                @ClassifiedBy     = @AdminUserId,
                @StockUnit        = @SUnit,
                @ConversionFactor = @CFactor;

            FETCH NEXT FROM q_cursor INTO @QId, @PCode, @AKind, @SUnit, @CFactor, @SPrice, @RLevel, @CatId;
        END;

        CLOSE q_cursor;
        DEALLOCATE q_cursor;
    END;

    FETCH NEXT FROM po_cursor INTO @CurPoCode, @CurSupplierId, @CurDebitAcc, @CurDelivery, @CurInvNo, @CurNotes;
END;

CLOSE po_cursor;
DEALLOCATE po_cursor;

-- -----------------------------------------------------------------------------
-- 5. ĐỒNG BỘ LẠI ErpSupplierItems CHO PO #4 (Buôn Mê Coffee) NẾU CHƯA CÓ
-- -----------------------------------------------------------------------------
INSERT INTO dbo.ErpSupplierItems (SupplierId, VariantId, ItemName, Unit, Notes, IsActive)
SELECT po.SupplierId, poi.VariantId, poi.ItemName, poi.Unit, N'Đồng bộ từ PO #4', 1
FROM dbo.PurchaseOrders po
JOIN dbo.PurchaseOrderItems poi ON poi.PoId = po.PoId
WHERE po.PoId = 4
  AND poi.VariantId IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM dbo.ErpSupplierItems si
      WHERE si.SupplierId = po.SupplierId AND si.ItemName = poi.ItemName AND si.Unit = poi.Unit
  );

-- TODO [Middle Drill]:
-- Bước 1: Mở SSMS hoặc chạy sqlcmd trên [CoffeeShopDB] để kiểm tra định giá vốn chuẩn sau quy đổi đơn vị:
--   SELECT p.ProductCode, p.ProductName, p.Unit, pv.CurrentStock, pv.AverageCost, pv.ReorderLevel
--   FROM dbo.Products p JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
--   WHERE p.ProductCode IN ('NL-CF-ROB', 'NL-D-QUE', 'NL-TRUNG', 'NL-DAO-LON', 'SP-BM-QUE');
-- Bước 2: Thử tính nhẩm giá vốn 1 ly Cà Phê Đen Đá (20g NL-CF-ROB + 2 gói NL-D-QUE + 160g NL-DA-VIEN)
--   bằng 1 câu SELECT JOIN ProductVariants theo ProductCode trước khi chốt bước tạo công thức BOM!

PRINT N'=== HOÀN TẤT NHẬP KHO ĐẦY ĐỦ NGUYÊN LIỆU, BAO BÌ & 6 MÓN BÁNH CHO 39 MÓN ===';
