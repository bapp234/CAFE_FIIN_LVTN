-- =============================================================================
-- Migration: 20261216_seed_33_drinks_variants_and_bom.sql
-- Mục tiêu:
--   1. Nhập bổ sung VT-LY-700 (Ly nhựa PET 700ml in logo FIIN cho Size L) từ NCC Bao Bì Minh Đức
--      qua đúng quy trình PO -> Duyệt -> PNK 01-VT -> Thanh toán UNC -> Kho tổng (TK 153).
--   2. Tạo trọn bộ 33 món đồ uống (8 Cà Phê + 7 Trà Sữa + 10 Trà Trái Cây + 8 Nước Ép Tươi)
--      cùng 81 biến thể Size (S/M/L theo đúng từng nhóm) và bảng công thức định lượng BOM riêng
--      cho từng Size trong dbo.ProductRecipes thông qua dbo.sp_ERP_SaveProduct.
--   3. Đánh dấu ProductType = 'ASSEMBLED', RequiresRecipe = 1, TrackInventory = 0 chuẩn ERP.
-- Idempotent: Kiểm tra theo PoCode & ProductCode, chạy lại an toàn 100%.
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @AdminUserId INT  = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin'), 1);
DECLARE @BranchId    INT  = ISNULL((SELECT TOP 1 BranchId FROM dbo.Branches ORDER BY BranchId), 1);
DECLARE @Today       DATE = CAST(GETDATE() AS DATE);

-- -----------------------------------------------------------------------------
-- 1. NHẬP BỔ SUNG LY NHỰA PET 700ML (SIZE L) TỪ NCC BAO BÌ MINH ĐỨC (SupplierId = 1)
-- -----------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'VT-LY-700')
BEGIN
    DECLARE @PoCodeLy700 VARCHAR(30) = 'PO-INIT-202612-16';
    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @PoCodeLy700)
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM dbo.ErpSupplierItems
            WHERE SupplierId = 1 AND ItemName = N'Ly nhựa PET 700ml in logo FIIN (Cây 50 cái)' AND Unit = N'Cây'
        )
        BEGIN
            INSERT INTO dbo.ErpSupplierItems (SupplierId, VariantId, ItemName, Unit, Notes, IsActive)
            VALUES (1, NULL, N'Ly nhựa PET 700ml in logo FIIN (Cây 50 cái)', N'Cây', N'Bổ sung ly Size L (650-750ml)', 1);
        END;

        DECLARE @LyItemsJson NVARCHAR(MAX) = N'[{"variantId":0,"itemName":"Ly nhựa PET 700ml in logo FIIN (Cây 50 cái)","unit":"Cây","orderedQty":20,"unitPrice":78000,"taxRateId":4,"notes":"Nhập ly Size L cho menu 39 món"}]';
        DECLARE @SavePo TABLE (PoId INT);
        INSERT INTO @SavePo (PoId)
        EXEC dbo.sp_ERP_SavePurchaseOrder
            @PoId                 = NULL,
            @PoCode               = @PoCodeLy700,
            @SupplierId           = 1,
            @BranchId             = @BranchId,
            @Status               = 'Quoted',
            @PaymentStatus        = 'Unpaid',
            @TotalAmount          = 0,
            @PaidAmount           = 0,
            @Notes                = N'Nhập bổ sung Ly nhựa PET 700ml cho Size L',
            @ExpectedDeliveryDate = @Today,
            @DebitAccount         = '153',
            @CreditAccount        = '331',
            @ItemsJson            = @LyItemsJson,
            @CreatedBy            = @AdminUserId;

        DECLARE @LyPoId INT = (SELECT TOP 1 PoId FROM @SavePo);

        EXEC dbo.sp_ERP_ApprovePurchaseOrder
            @PoId   = @LyPoId,
            @Action = 'Approve',
            @Notes  = N'Duyệt nhập bổ sung ly Size L';

        EXEC dbo.sp_ERP_ReceivePurchaseOrder
            @PoId               = @LyPoId,
            @DeliveryPersonName = N'Trịnh Văn Đức (Bao Bì Minh Đức)',
            @InvoiceSerial      = '1C26TAA',
            @InvoiceNumber      = '00002116',
            @InvoiceDate        = @Today,
            @InvoiceLookupCode  = 'MTC20261200002116',
            @DebitAccount       = '153',
            @CreditAccount      = '331',
            @ItemsJson          = NULL,
            @ReceivedByUserId   = @AdminUserId;

        DECLARE @LyTotal DECIMAL(18,2) = (SELECT TotalAmount FROM dbo.PurchaseOrders WHERE PoId = @LyPoId);
        EXEC dbo.sp_ERP_RecordSupplierPayment
            @PoId           = @LyPoId,
            @Amount         = @LyTotal,
            @PaymentMethod  = 'BankTransfer',
            @PaymentRefCode = 'FT261200002116',
            @ProofUrl       = NULL,
            @Notes          = N'Thanh toán đủ 100% đơn ly Size L',
            @CreatedBy      = @AdminUserId;

        DECLARE @LyQueueId INT = (
            SELECT TOP 1 q.QueueId
            FROM dbo.IncomingStockQueue q
            JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
            WHERE poi.PoId = @LyPoId AND q.Status = 'PendingClassification'
        );

        IF @LyQueueId IS NOT NULL
        BEGIN
            EXEC dbo.sp_ERP_ClassifyAndStockIncomingItem
                @QueueId          = @LyQueueId,
                @AssignedKind     = 'SUPPLY',
                @TargetVariantId  = NULL,
                @NewProductCode   = 'VT-LY-700',
                @CategoryId       = NULL,
                @SellPrice        = NULL,
                @ReorderLevel     = 200,
                @ClassifiedBy     = @AdminUserId,
                @StockUnit        = N'cái',
                @ConversionFactor = 50;
        END;
    END;
END;

-- -----------------------------------------------------------------------------
-- 2. LẤY CATEGORY ID CỦA 4 NHÓM ĐỒ UỐNG
-- -----------------------------------------------------------------------------
DECLARE @CatCoffee    INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Cà Phê');
DECLARE @CatMilkTea   INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Trà Sữa');
DECLARE @CatFruitTea  INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Trà Trái Cây');
DECLARE @CatJuice     INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Nước Ép Tươi');

IF @CatCoffee IS NULL OR @CatMilkTea IS NULL OR @CatFruitTea IS NULL OR @CatJuice IS NULL
    THROW 52001, N'Thiếu danh mục đồ uống trong dbo.Categories. Hãy chạy migration nhập kho trước.', 1;

-- -----------------------------------------------------------------------------
-- 3. KHAI BÁO BẢNG TẠM 33 MÓN ĐỒ UỐNG, 81 BIẾN THỂ SIZE & BOM RIÊNG TỪNG SIZE
-- -----------------------------------------------------------------------------
IF OBJECT_ID('tempdb..#SeedDrinkProducts') IS NOT NULL DROP TABLE #SeedDrinkProducts;
CREATE TABLE #SeedDrinkProducts (
    RowOrder       INT IDENTITY(1,1) PRIMARY KEY,
    ProductCode    VARCHAR(20)   NOT NULL UNIQUE,
    ProductName    NVARCHAR(150) NOT NULL,
    CategoryId     INT           NOT NULL,
    Description    NVARCHAR(500) NOT NULL
);

IF OBJECT_ID('tempdb..#SeedDrinkVariants') IS NOT NULL DROP TABLE #SeedDrinkVariants;
CREATE TABLE #SeedDrinkVariants (
    VarOrder       INT IDENTITY(1,1) PRIMARY KEY,
    ProductCode    VARCHAR(20)   NOT NULL,
    SizeName       NVARCHAR(60)  NOT NULL,
    BasePrice      DECIMAL(18,2) NOT NULL
);

IF OBJECT_ID('tempdb..#SeedDrinkBom') IS NOT NULL DROP TABLE #SeedDrinkBom;
CREATE TABLE #SeedDrinkBom (
    BomOrder       INT IDENTITY(1,1) PRIMARY KEY,
    ProductCode    VARCHAR(20)   NOT NULL,
    SizeName       NVARCHAR(60)  NOT NULL,
    CompCode       VARCHAR(20)   NOT NULL,
    Quantity       DECIMAL(12,3) NOT NULL
);

-- === 3.1. NHÓM 1: CÀ PHÊ (8 MÓN) ===
INSERT INTO #SeedDrinkProducts (ProductCode, ProductName, CategoryId, Description) VALUES
('CF-DEN',    N'Cà Phê Đen',               @CatCoffee, N'Cà phê Robusta Buôn Ma Thuột rang mộc đậm đà, phục vụ kèm đường que riêng để tùy chỉnh độ ngọt.'),
('CF-SUA',    N'Cà Phê Sữa',               @CatCoffee, N'Cà phê phin đậm vị hòa quyện cùng sữa đặc Ông Thọ béo ngậy chuẩn gu Sài Gòn.'),
('CF-BACXIU', N'Bạc Xỉu',                  @CatCoffee, N'Ba tầng sữa đặc, sữa tươi thanh nhẹ và lớp bọt cà phê phin thơm lừng.'),
('CF-PHIN',   N'Cà Phê Phin',              @CatCoffee, N'Cà phê phối trộn Robusta Buôn Ma Thuột & Arabica Cầu Đất, nhỏ giọt chậm qua phin nhôm tại bàn.'),
('CF-KEMUOI', N'Cà Phê Kem Muối',          @CatCoffee, N'Cà phê sữa đậm phủ lớp kem béo đánh bông vị muối mặn nhẹ và bột cacao Đắk Lắk.'),
('CF-CHUOI',  N'Cà Phê Sữa Chuối',         @CatCoffee, N'Sữa chuối vàng thơm mịn hòa quyện cốt cà phê phin đậm đà, điểm lát chuối sấy giòn.'),
('CF-COTDUA', N'Cà Phê Cốt Dừa Đá Xay',    @CatCoffee, N'Nước cốt dừa đặc Vietcoco xay tuyết mịn kết hợp cà phê phin đậm và dừa khô sấy giòn.'),
('CF-TRUNG',  N'Cà Phê Trứng',             @CatCoffee, N'Lòng đỏ trứng gà ta đánh bông mịn cùng mật ong, vani phủ trên nền cà phê phin nóng hoặc đá.');

-- Biến thể Size nhóm Cà Phê
INSERT INTO #SeedDrinkVariants (ProductCode, SizeName, BasePrice) VALUES
('CF-DEN',    N'Size S (Nóng)',        25000),
('CF-DEN',    N'Size S (Đá)',          25000),
('CF-DEN',    N'Size M (Đá)',          31000),
('CF-DEN',    N'Size L (Đá)',          37000),
('CF-SUA',    N'Size S (Nóng)',        29000),
('CF-SUA',    N'Size S (Đá)',          29000),
('CF-SUA',    N'Size M (Đá)',          35000),
('CF-SUA',    N'Size L (Đá)',          42000),
('CF-BACXIU', N'Size S (Nóng)',        32000),
('CF-BACXIU', N'Size S (Đá)',          32000),
('CF-BACXIU', N'Size M (Đá)',          38000),
('CF-BACXIU', N'Size L (Đá)',          45000),
('CF-PHIN',   N'Phin Đen (Size S)',    30000),
('CF-PHIN',   N'Phin Sữa (Size S)',    34000),
('CF-PHIN',   N'Phin Sữa Lớn (Size M)',42000),
('CF-KEMUOI', N'Size M',               42000),
('CF-KEMUOI', N'Size L',               52000),
('CF-CHUOI',  N'Size M',               45000),
('CF-CHUOI',  N'Size L',               55000),
('CF-COTDUA', N'Size M',               48000),
('CF-COTDUA', N'Size L',               58000),
('CF-TRUNG',  N'Size S (Nóng)',        45000),
('CF-TRUNG',  N'Size M (Đá)',          49000);

-- BOM chi tiết nhóm Cà Phê (từng Size riêng)
INSERT INTO #SeedDrinkBom (ProductCode, SizeName, CompCode, Quantity) VALUES
-- 1. Cà Phê Đen
('CF-DEN', N'Size S (Nóng)', 'NL-CF-ROB',  20), ('CF-DEN', N'Size S (Nóng)', 'NL-D-QUE',    2), ('CF-DEN', N'Size S (Nóng)', 'VT-LY-8OZ',  1),
('CF-DEN', N'Size S (Đá)',   'NL-CF-ROB',  20), ('CF-DEN', N'Size S (Đá)',   'NL-D-QUE',    2), ('CF-DEN', N'Size S (Đá)',   'NL-DA-VIEN', 160), ('CF-DEN', N'Size S (Đá)', 'VT-LY-360', 1), ('CF-DEN', N'Size S (Đá)', 'VT-NAP-93', 1), ('CF-DEN', N'Size S (Đá)', 'VT-OH-06', 1),
('CF-DEN', N'Size M (Đá)',   'NL-CF-ROB',  27), ('CF-DEN', N'Size M (Đá)',   'NL-D-QUE',    2), ('CF-DEN', N'Size M (Đá)',   'NL-DA-VIEN', 220), ('CF-DEN', N'Size M (Đá)', 'VT-LY-500', 1), ('CF-DEN', N'Size M (Đá)', 'VT-NAP-93', 1), ('CF-DEN', N'Size M (Đá)', 'VT-OH-06', 1),
('CF-DEN', N'Size L (Đá)',   'NL-CF-ROB',  35), ('CF-DEN', N'Size L (Đá)',   'NL-D-QUE',    3), ('CF-DEN', N'Size L (Đá)',   'NL-DA-VIEN', 290), ('CF-DEN', N'Size L (Đá)', 'VT-LY-700', 1), ('CF-DEN', N'Size L (Đá)', 'VT-NAP-93', 1), ('CF-DEN', N'Size L (Đá)', 'VT-OH-06', 1),

-- 2. Cà Phê Sữa
('CF-SUA', N'Size S (Nóng)', 'NL-CF-ROB',  18), ('CF-SUA', N'Size S (Nóng)', 'NL-SUA-DAC', 40), ('CF-SUA', N'Size S (Nóng)', 'VT-LY-8OZ',  1),
('CF-SUA', N'Size S (Đá)',   'NL-CF-ROB',  18), ('CF-SUA', N'Size S (Đá)',   'NL-SUA-DAC', 40), ('CF-SUA', N'Size S (Đá)',   'NL-DA-VIEN', 160), ('CF-SUA', N'Size S (Đá)', 'VT-LY-360', 1), ('CF-SUA', N'Size S (Đá)', 'VT-NAP-93', 1), ('CF-SUA', N'Size S (Đá)', 'VT-OH-06', 1),
('CF-SUA', N'Size M (Đá)',   'NL-CF-ROB',  24), ('CF-SUA', N'Size M (Đá)',   'NL-SUA-DAC', 55), ('CF-SUA', N'Size M (Đá)',   'NL-DA-VIEN', 220), ('CF-SUA', N'Size M (Đá)', 'VT-LY-500', 1), ('CF-SUA', N'Size M (Đá)', 'VT-NAP-93', 1), ('CF-SUA', N'Size M (Đá)', 'VT-OH-06', 1),
('CF-SUA', N'Size L (Đá)',   'NL-CF-ROB',  32), ('CF-SUA', N'Size L (Đá)',   'NL-SUA-DAC', 70), ('CF-SUA', N'Size L (Đá)',   'NL-DA-VIEN', 290), ('CF-SUA', N'Size L (Đá)', 'VT-LY-700', 1), ('CF-SUA', N'Size L (Đá)', 'VT-NAP-93', 1), ('CF-SUA', N'Size L (Đá)', 'VT-OH-06', 1),

-- 3. Bạc Xỉu
('CF-BACXIU', N'Size S (Nóng)', 'NL-CF-ROB', 10), ('CF-BACXIU', N'Size S (Nóng)', 'NL-SUA-DAC', 40), ('CF-BACXIU', N'Size S (Nóng)', 'NL-SUA-TUOI',  80), ('CF-BACXIU', N'Size S (Nóng)', 'VT-LY-8OZ', 1),
('CF-BACXIU', N'Size S (Đá)',   'NL-CF-ROB', 10), ('CF-BACXIU', N'Size S (Đá)',   'NL-SUA-DAC', 40), ('CF-BACXIU', N'Size S (Đá)',   'NL-SUA-TUOI',  60), ('CF-BACXIU', N'Size S (Đá)', 'NL-DA-VIEN', 160), ('CF-BACXIU', N'Size S (Đá)', 'VT-LY-360', 1), ('CF-BACXIU', N'Size S (Đá)', 'VT-NAP-93', 1), ('CF-BACXIU', N'Size S (Đá)', 'VT-OH-06', 1),
('CF-BACXIU', N'Size M (Đá)',   'NL-CF-ROB', 14), ('CF-BACXIU', N'Size M (Đá)',   'NL-SUA-DAC', 55), ('CF-BACXIU', N'Size M (Đá)',   'NL-SUA-TUOI',  85), ('CF-BACXIU', N'Size M (Đá)', 'NL-DA-VIEN', 220), ('CF-BACXIU', N'Size M (Đá)', 'VT-LY-500', 1), ('CF-BACXIU', N'Size M (Đá)', 'VT-NAP-93', 1), ('CF-BACXIU', N'Size M (Đá)', 'VT-OH-06', 1),
('CF-BACXIU', N'Size L (Đá)',   'NL-CF-ROB', 18), ('CF-BACXIU', N'Size L (Đá)',   'NL-SUA-DAC', 70), ('CF-BACXIU', N'Size L (Đá)',   'NL-SUA-TUOI', 110), ('CF-BACXIU', N'Size L (Đá)', 'NL-DA-VIEN', 290), ('CF-BACXIU', N'Size L (Đá)', 'VT-LY-700', 1), ('CF-BACXIU', N'Size L (Đá)', 'VT-NAP-93', 1), ('CF-BACXIU', N'Size L (Đá)', 'VT-OH-06', 1),

-- 4. Cà Phê Phin (uống tại bàn bằng ly thủy tinh + phin nhôm, không tính ly nhựa mang đi)
('CF-PHIN', N'Phin Đen (Size S)',     'NL-CF-ROB', 18), ('CF-PHIN', N'Phin Đen (Size S)',     'NL-CF-ARA',  7), ('CF-PHIN', N'Phin Đen (Size S)',     'NL-D-QUE',    2), ('CF-PHIN', N'Phin Đen (Size S)',     'NL-DA-VIEN', 160),
('CF-PHIN', N'Phin Sữa (Size S)',     'NL-CF-ROB', 18), ('CF-PHIN', N'Phin Sữa (Size S)',     'NL-CF-ARA',  7), ('CF-PHIN', N'Phin Sữa (Size S)',     'NL-SUA-DAC', 40), ('CF-PHIN', N'Phin Sữa (Size S)',     'NL-DA-VIEN', 160),
('CF-PHIN', N'Phin Sữa Lớn (Size M)', 'NL-CF-ROB', 24), ('CF-PHIN', N'Phin Sữa Lớn (Size M)', 'NL-CF-ARA', 10), ('CF-PHIN', N'Phin Sữa Lớn (Size M)', 'NL-SUA-DAC', 55), ('CF-PHIN', N'Phin Sữa Lớn (Size M)', 'NL-DA-VIEN', 220),

-- 5. Cà Phê Kem Muối
('CF-KEMUOI', N'Size M', 'NL-CF-ROB', 16), ('CF-KEMUOI', N'Size M', 'NL-SUA-DAC', 30), ('CF-KEMUOI', N'Size M', 'NL-SUA-TUOI', 50), ('CF-KEMUOI', N'Size M', 'NL-KEM-BEO', 35), ('CF-KEMUOI', N'Size M', 'NL-BOT-KM', 10), ('CF-KEMUOI', N'Size M', 'NL-MUOI', 0.3), ('CF-KEMUOI', N'Size M', 'NL-CACAO', 1), ('CF-KEMUOI', N'Size M', 'NL-DA-VIEN', 160), ('CF-KEMUOI', N'Size M', 'VT-LY-500', 1), ('CF-KEMUOI', N'Size M', 'VT-NAP-93', 1), ('CF-KEMUOI', N'Size M', 'VT-OH-06', 1),
('CF-KEMUOI', N'Size L', 'NL-CF-ROB', 22), ('CF-KEMUOI', N'Size L', 'NL-SUA-DAC', 40), ('CF-KEMUOI', N'Size L', 'NL-SUA-TUOI', 70), ('CF-KEMUOI', N'Size L', 'NL-KEM-BEO', 48), ('CF-KEMUOI', N'Size L', 'NL-BOT-KM', 14), ('CF-KEMUOI', N'Size L', 'NL-MUOI', 0.4), ('CF-KEMUOI', N'Size L', 'NL-CACAO', 1), ('CF-KEMUOI', N'Size L', 'NL-DA-VIEN', 220), ('CF-KEMUOI', N'Size L', 'VT-LY-700', 1), ('CF-KEMUOI', N'Size L', 'VT-NAP-93', 1), ('CF-KEMUOI', N'Size L', 'VT-OH-06', 1),

-- 6. Cà Phê Sữa Chuối
('CF-CHUOI', N'Size M', 'NL-CF-ROB', 12), ('CF-CHUOI', N'Size M', 'NL-SY-CHUOI', 30), ('CF-CHUOI', N'Size M', 'NL-SUA-TUOI',  80), ('CF-CHUOI', N'Size M', 'NL-SUA-DAC', 25), ('CF-CHUOI', N'Size M', 'NL-CHUOI-SY', 3), ('CF-CHUOI', N'Size M', 'NL-DA-VIEN', 180), ('CF-CHUOI', N'Size M', 'VT-LY-500', 1), ('CF-CHUOI', N'Size M', 'VT-NAP-93', 1), ('CF-CHUOI', N'Size M', 'VT-OH-06', 1),
('CF-CHUOI', N'Size L', 'NL-CF-ROB', 16), ('CF-CHUOI', N'Size L', 'NL-SY-CHUOI', 40), ('CF-CHUOI', N'Size L', 'NL-SUA-TUOI', 110), ('CF-CHUOI', N'Size L', 'NL-SUA-DAC', 35), ('CF-CHUOI', N'Size L', 'NL-CHUOI-SY', 4), ('CF-CHUOI', N'Size L', 'NL-DA-VIEN', 240), ('CF-CHUOI', N'Size L', 'VT-LY-700', 1), ('CF-CHUOI', N'Size L', 'VT-NAP-93', 1), ('CF-CHUOI', N'Size L', 'VT-OH-06', 1),

-- 7. Cà Phê Cốt Dừa Đá Xay
('CF-COTDUA', N'Size M', 'NL-CF-ROB', 12), ('CF-COTDUA', N'Size M', 'NL-COT-DUA', 60), ('CF-COTDUA', N'Size M', 'NL-SUA-DAC', 50), ('CF-COTDUA', N'Size M', 'NL-KEM-BEO', 20), ('CF-COTDUA', N'Size M', 'NL-FRAPPE', 5), ('CF-COTDUA', N'Size M', 'NL-DUA-KHO', 5), ('CF-COTDUA', N'Size M', 'NL-DA-VIEN', 230), ('CF-COTDUA', N'Size M', 'VT-LY-500', 1), ('CF-COTDUA', N'Size M', 'VT-NAP-93', 1), ('CF-COTDUA', N'Size M', 'VT-OH-12', 1),
('CF-COTDUA', N'Size L', 'NL-CF-ROB', 16), ('CF-COTDUA', N'Size L', 'NL-COT-DUA', 80), ('CF-COTDUA', N'Size L', 'NL-SUA-DAC', 68), ('CF-COTDUA', N'Size L', 'NL-KEM-BEO', 28), ('CF-COTDUA', N'Size L', 'NL-FRAPPE', 7), ('CF-COTDUA', N'Size L', 'NL-DUA-KHO', 6), ('CF-COTDUA', N'Size L', 'NL-DA-VIEN', 310), ('CF-COTDUA', N'Size L', 'VT-LY-700', 1), ('CF-COTDUA', N'Size L', 'VT-NAP-93', 1), ('CF-COTDUA', N'Size L', 'VT-OH-12', 1),

-- 8. Cà Phê Trứng (luôn dùng số nguyên 1 quả trứng!)
('CF-TRUNG', N'Size S (Nóng)', 'NL-CF-ROB', 18), ('CF-TRUNG', N'Size S (Nóng)', 'NL-TRUNG', 1), ('CF-TRUNG', N'Size S (Nóng)', 'NL-SUA-DAC', 30), ('CF-TRUNG', N'Size S (Nóng)', 'NL-D-CAT', 5), ('CF-TRUNG', N'Size S (Nóng)', 'NL-MAT-ONG', 3), ('CF-TRUNG', N'Size S (Nóng)', 'NL-VANI', 0.5), ('CF-TRUNG', N'Size S (Nóng)', 'NL-CACAO', 1), ('CF-TRUNG', N'Size S (Nóng)', 'VT-LY-8OZ', 1),
('CF-TRUNG', N'Size M (Đá)',   'NL-CF-ROB', 22), ('CF-TRUNG', N'Size M (Đá)',   'NL-TRUNG', 1), ('CF-TRUNG', N'Size M (Đá)',   'NL-SUA-DAC', 38), ('CF-TRUNG', N'Size M (Đá)',   'NL-D-CAT', 6), ('CF-TRUNG', N'Size M (Đá)',   'NL-MAT-ONG', 4), ('CF-TRUNG', N'Size M (Đá)',   'NL-VANI', 0.5), ('CF-TRUNG', N'Size M (Đá)',   'NL-CACAO', 1), ('CF-TRUNG', N'Size M (Đá)', 'NL-DA-VIEN', 140), ('CF-TRUNG', N'Size M (Đá)', 'VT-LY-500', 1), ('CF-TRUNG', N'Size M (Đá)', 'VT-NAP-93', 1), ('CF-TRUNG', N'Size M (Đá)', 'VT-OH-06', 1);

-- === 3.2. NHÓM 2: TRÀ SỮA (7 MÓN — CHỈ MỞ 2 SIZE M / L) ===
INSERT INTO #SeedDrinkProducts (ProductCode, ProductName, CategoryId, Description) VALUES
('TS-TRUYEN', N'Trà Sữa Truyền Thống',         @CatMilkTea, N'Hồng trà ủ đậm vị hòa quyện bột sữa béo mượt, đi kèm trân châu đen đường đen dẻo mềm.'),
('TS-OLONG',  N'Trà Sữa Ô Long Rang',          @CatMilkTea, N'Trà Ô Long Bảo Lộc rang mộc thơm hậu khói nhẹ, quyện vị caramel đường nâu ấm áp.'),
('TS-HOALAI', N'Trà Sữa Hoa Lài',              @CatMilkTea, N'Trà xanh ướp hoa lài thanh mát kết hợp sữa tươi và trân châu trắng 3Q giòn sần sật.'),
('TS-STTC',   N'Sữa Tươi Trân Châu Đường Đen', @CatMilkTea, N'Sữa tươi không đường béo mịn vằn hổ sốt đường đen Hàn Quốc cùng trân châu đen nóng dẻo.'),
('TS-KEMUOI', N'Trà Sữa Kem Muối',             @CatMilkTea, N'Nền hồng trà sữa đậm vị phủ lớp foam kem muối mặn béo mịn màng và cacao nhẹ.'),
('TS-MATCHA', N'Trà Sữa Matcha Latte',         @CatMilkTea, N'Bột Matcha Nhật Bản nguyên chất đánh tan rót tầng cùng sữa tươi béo thanh.'),
('TS-KHOAIM', N'Trà Sữa Khoai Môn Tươi',       @CatMilkTea, N'Vị khoai môn bùi béo tự nhiên hòa quyện trà xanh hoa lài và sữa tươi dịu nhẹ.');

INSERT INTO #SeedDrinkVariants (ProductCode, SizeName, BasePrice) VALUES
('TS-TRUYEN', N'Size M', 35000), ('TS-TRUYEN', N'Size L', 45000),
('TS-OLONG',  N'Size M', 40000), ('TS-OLONG',  N'Size L', 50000),
('TS-HOALAI', N'Size M', 38000), ('TS-HOALAI', N'Size L', 48000),
('TS-STTC',   N'Size M', 42000), ('TS-STTC',   N'Size L', 52000),
('TS-KEMUOI', N'Size M', 45000), ('TS-KEMUOI', N'Size L', 55000),
('TS-MATCHA', N'Size M', 45000), ('TS-MATCHA', N'Size L', 55000),
('TS-KHOAIM', N'Size M', 45000), ('TS-KHOAIM', N'Size L', 55000);

INSERT INTO #SeedDrinkBom (ProductCode, SizeName, CompCode, Quantity) VALUES
-- 1. Trà Sữa Truyền Thống
('TS-TRUYEN', N'Size M', 'NL-T-HONG', 6),   ('TS-TRUYEN', N'Size M', 'NL-BOT-SUA', 25), ('TS-TRUYEN', N'Size M', 'NL-SUA-DAC', 15), ('TS-TRUYEN', N'Size M', 'NL-D-CAT', 15), ('TS-TRUYEN', N'Size M', 'NL-TC-DEN', 25), ('TS-TRUYEN', N'Size M', 'NL-D-DEN', 10), ('TS-TRUYEN', N'Size M', 'NL-DA-VIEN', 200), ('TS-TRUYEN', N'Size M', 'VT-LY-500', 1), ('TS-TRUYEN', N'Size M', 'VT-NAP-93', 1), ('TS-TRUYEN', N'Size M', 'VT-OH-12', 1),
('TS-TRUYEN', N'Size L', 'NL-T-HONG', 8),   ('TS-TRUYEN', N'Size L', 'NL-BOT-SUA', 34), ('TS-TRUYEN', N'Size L', 'NL-SUA-DAC', 20), ('TS-TRUYEN', N'Size L', 'NL-D-CAT', 20), ('TS-TRUYEN', N'Size L', 'NL-TC-DEN', 35), ('TS-TRUYEN', N'Size L', 'NL-D-DEN', 14), ('TS-TRUYEN', N'Size L', 'NL-DA-VIEN', 270), ('TS-TRUYEN', N'Size L', 'VT-LY-700', 1), ('TS-TRUYEN', N'Size L', 'VT-NAP-93', 1), ('TS-TRUYEN', N'Size L', 'VT-OH-12', 1),

-- 2. Trà Sữa Ô Long Rang
('TS-OLONG', N'Size M', 'NL-T-OLONG', 6),   ('TS-OLONG', N'Size M', 'NL-BOT-SUA', 22), ('TS-OLONG', N'Size M', 'NL-SUA-DAC', 15), ('TS-OLONG', N'Size M', 'NL-SUA-TUOI', 30), ('TS-OLONG', N'Size M', 'NL-SY-DNAU', 15), ('TS-OLONG', N'Size M', 'NL-DA-VIEN', 200), ('TS-OLONG', N'Size M', 'VT-LY-500', 1), ('TS-OLONG', N'Size M', 'VT-NAP-93', 1), ('TS-OLONG', N'Size M', 'VT-OH-06', 1),
('TS-OLONG', N'Size L', 'NL-T-OLONG', 8),   ('TS-OLONG', N'Size L', 'NL-BOT-SUA', 30), ('TS-OLONG', N'Size L', 'NL-SUA-DAC', 20), ('TS-OLONG', N'Size L', 'NL-SUA-TUOI', 40), ('TS-OLONG', N'Size L', 'NL-SY-DNAU', 20), ('TS-OLONG', N'Size L', 'NL-DA-VIEN', 270), ('TS-OLONG', N'Size L', 'VT-LY-700', 1), ('TS-OLONG', N'Size L', 'VT-NAP-93', 1), ('TS-OLONG', N'Size L', 'VT-OH-06', 1),

-- 3. Trà Sữa Hoa Lài
('TS-HOALAI', N'Size M', 'NL-T-LAI', 5.5),  ('TS-HOALAI', N'Size M', 'NL-BOT-SUA', 18), ('TS-HOALAI', N'Size M', 'NL-SUA-TUOI', 40), ('TS-HOALAI', N'Size M', 'NL-D-CAT', 15), ('TS-HOALAI', N'Size M', 'NL-TC-3Q', 45), ('TS-HOALAI', N'Size M', 'NL-DA-VIEN', 200), ('TS-HOALAI', N'Size M', 'VT-LY-500', 1), ('TS-HOALAI', N'Size M', 'VT-NAP-93', 1), ('TS-HOALAI', N'Size M', 'VT-OH-12', 1),
('TS-HOALAI', N'Size L', 'NL-T-LAI', 7.5),  ('TS-HOALAI', N'Size L', 'NL-BOT-SUA', 24), ('TS-HOALAI', N'Size L', 'NL-SUA-TUOI', 55), ('TS-HOALAI', N'Size L', 'NL-D-CAT', 20), ('TS-HOALAI', N'Size L', 'NL-TC-3Q', 60), ('TS-HOALAI', N'Size L', 'NL-DA-VIEN', 270), ('TS-HOALAI', N'Size L', 'VT-LY-700', 1), ('TS-HOALAI', N'Size L', 'VT-NAP-93', 1), ('TS-HOALAI', N'Size L', 'VT-OH-12', 1),

-- 4. Sữa Tươi Trân Châu Đường Đen
('TS-STTC', N'Size M', 'NL-SUA-TUOI', 160), ('TS-STTC', N'Size M', 'NL-KEM-BEO', 20), ('TS-STTC', N'Size M', 'NL-TC-DEN', 30), ('TS-STTC', N'Size M', 'NL-D-DEN', 25), ('TS-STTC', N'Size M', 'NL-DA-VIEN', 180), ('TS-STTC', N'Size M', 'VT-LY-500', 1), ('TS-STTC', N'Size M', 'VT-NAP-93', 1), ('TS-STTC', N'Size M', 'VT-OH-12', 1),
('TS-STTC', N'Size L', 'NL-SUA-TUOI', 220), ('TS-STTC', N'Size L', 'NL-KEM-BEO', 28), ('TS-STTC', N'Size L', 'NL-TC-DEN', 40), ('TS-STTC', N'Size L', 'NL-D-DEN', 35), ('TS-STTC', N'Size L', 'NL-DA-VIEN', 240), ('TS-STTC', N'Size L', 'VT-LY-700', 1), ('TS-STTC', N'Size L', 'VT-NAP-93', 1), ('TS-STTC', N'Size L', 'VT-OH-12', 1),

-- 5. Trà Sữa Kem Muối
('TS-KEMUOI', N'Size M', 'NL-T-HONG', 5.5), ('TS-KEMUOI', N'Size M', 'NL-BOT-SUA', 20), ('TS-KEMUOI', N'Size M', 'NL-SUA-DAC', 15), ('TS-KEMUOI', N'Size M', 'NL-D-CAT', 10), ('TS-KEMUOI', N'Size M', 'NL-KEM-BEO', 35), ('TS-KEMUOI', N'Size M', 'NL-SUA-TUOI', 20), ('TS-KEMUOI', N'Size M', 'NL-BOT-KM', 10), ('TS-KEMUOI', N'Size M', 'NL-MUOI', 0.3), ('TS-KEMUOI', N'Size M', 'NL-CACAO', 1), ('TS-KEMUOI', N'Size M', 'NL-DA-VIEN', 180), ('TS-KEMUOI', N'Size M', 'VT-LY-500', 1), ('TS-KEMUOI', N'Size M', 'VT-NAP-93', 1), ('TS-KEMUOI', N'Size M', 'VT-OH-06', 1),
('TS-KEMUOI', N'Size L', 'NL-T-HONG', 7.5), ('TS-KEMUOI', N'Size L', 'NL-BOT-SUA', 27), ('TS-KEMUOI', N'Size L', 'NL-SUA-DAC', 20), ('TS-KEMUOI', N'Size L', 'NL-D-CAT', 14), ('TS-KEMUOI', N'Size L', 'NL-KEM-BEO', 48), ('TS-KEMUOI', N'Size L', 'NL-SUA-TUOI', 28), ('TS-KEMUOI', N'Size L', 'NL-BOT-KM', 14), ('TS-KEMUOI', N'Size L', 'NL-MUOI', 0.4), ('TS-KEMUOI', N'Size L', 'NL-CACAO', 1), ('TS-KEMUOI', N'Size L', 'NL-DA-VIEN', 240), ('TS-KEMUOI', N'Size L', 'VT-LY-700', 1), ('TS-KEMUOI', N'Size L', 'VT-NAP-93', 1), ('TS-KEMUOI', N'Size L', 'VT-OH-06', 1),

-- 6. Trà Sữa Matcha Latte
('TS-MATCHA', N'Size M', 'NL-MATCHA', 4),   ('TS-MATCHA', N'Size M', 'NL-SUA-TUOI', 160), ('TS-MATCHA', N'Size M', 'NL-SUA-DAC', 20), ('TS-MATCHA', N'Size M', 'NL-KEM-BEO', 15), ('TS-MATCHA', N'Size M', 'NL-D-CAT', 10), ('TS-MATCHA', N'Size M', 'NL-DA-VIEN', 180), ('TS-MATCHA', N'Size M', 'VT-LY-500', 1), ('TS-MATCHA', N'Size M', 'VT-NAP-93', 1), ('TS-MATCHA', N'Size M', 'VT-OH-06', 1),
('TS-MATCHA', N'Size L', 'NL-MATCHA', 5.5), ('TS-MATCHA', N'Size L', 'NL-SUA-TUOI', 220), ('TS-MATCHA', N'Size L', 'NL-SUA-DAC', 28), ('TS-MATCHA', N'Size L', 'NL-KEM-BEO', 20), ('TS-MATCHA', N'Size L', 'NL-D-CAT', 14), ('TS-MATCHA', N'Size L', 'NL-DA-VIEN', 240), ('TS-MATCHA', N'Size L', 'VT-LY-700', 1), ('TS-MATCHA', N'Size L', 'VT-NAP-93', 1), ('TS-MATCHA', N'Size L', 'VT-OH-06', 1),

-- 7. Trà Sữa Khoai Môn Tươi
('TS-KHOAIM', N'Size M', 'NL-T-LAI', 4.5),  ('TS-KHOAIM', N'Size M', 'NL-KHOAIMON', 30), ('TS-KHOAIM', N'Size M', 'NL-BOT-SUA', 20), ('TS-KHOAIM', N'Size M', 'NL-SUA-TUOI', 40), ('TS-KHOAIM', N'Size M', 'NL-D-CAT', 12), ('TS-KHOAIM', N'Size M', 'NL-DA-VIEN', 200), ('TS-KHOAIM', N'Size M', 'VT-LY-500', 1), ('TS-KHOAIM', N'Size M', 'VT-NAP-93', 1), ('TS-KHOAIM', N'Size M', 'VT-OH-12', 1),
('TS-KHOAIM', N'Size L', 'NL-T-LAI', 6.0),  ('TS-KHOAIM', N'Size L', 'NL-KHOAIMON', 40), ('TS-KHOAIM', N'Size L', 'NL-BOT-SUA', 27), ('TS-KHOAIM', N'Size L', 'NL-SUA-TUOI', 55), ('TS-KHOAIM', N'Size L', 'NL-D-CAT', 16), ('TS-KHOAIM', N'Size L', 'NL-DA-VIEN', 270), ('TS-KHOAIM', N'Size L', 'VT-LY-700', 1), ('TS-KHOAIM', N'Size L', 'VT-NAP-93', 1), ('TS-KHOAIM', N'Size L', 'VT-OH-12', 1);

-- === 3.3. NHÓM 3: TRÀ TRÁI CÂY (10 MÓN — CHỈ MỞ 2 SIZE M / L) ===
INSERT INTO #SeedDrinkProducts (ProductCode, ProductName, CategoryId, Description) VALUES
('TT-DAO',     N'Trà Đào Cam Sả',          @CatFruitTea, N'Hồng trà ủ sả tươi thơm dịu kết hợp lát cam vàng và miếng đào ngâm giòn ngọt.'),
('TT-VAI',     N'Trà Vải Hoa Lài',         @CatFruitTea, N'Trà xanh ướp hoa lài thanh mát cùng trái vải ngâm mọng nước.'),
('TT-OIHONG',  N'Trà Ô Long Ổi Hồng',      @CatFruitTea, N'Trà Ô Long chát dịu hòa quyện mứt ổi hồng pastel thơm lừng và lát ổi tươi.'),
('TT-DAUTAY',  N'Trà Dâu Tây Hoa Lài',     @CatFruitTea, N'Trà hoa lài kết hợp mứt dâu nguyên xác chua ngọt và dâu tây Đà Lạt tươi.'),
('TT-MANGCAU', N'Trà Mãng Cầu Xiêm',       @CatFruitTea, N'Trà hoa lài dầm thịt mãng cầu xiêm tươi giòn dai và tắc xanh giải nhiệt.'),
('TT-TACMO',   N'Trà Tắc Mật Ong Sài Gòn', @CatFruitTea, N'Trà xanh hoa lài pha mật ong hoa cà phê nguyên chất và tắc tươi thanh mát.'),
('TT-SENVANG', N'Trà Sen Vàng Kem Muối',   @CatFruitTea, N'Trà Ô Long vàng óng cùng hạt sen bùi bở phủ lớp kem muối béo mặn.'),
('TT-XOAICD',  N'Trà Xoài Chanh Dây',      @CatFruitTea, N'Hương nhiệt đới bùng nổ từ xoài cát chín ngọt dịu và chanh dây Đà Lạt chua thanh.'),
('TT-BUOI',    N'Trà Bưởi Hồng Mật Ong',   @CatFruitTea, N'Trà hoa lài thanh nhẹ ít ngọt cùng mật ong và tép bưởi hồng tươi mọng nước.'),
('TT-DUALUOI', N'Trà Dưa Lưới Hoa Lài',    @CatFruitTea, N'Trà xanh hoa lài thơm dịu mùi dưa lưới thanh mát kèm viên dưa lưới tươi.');

INSERT INTO #SeedDrinkVariants (ProductCode, SizeName, BasePrice) VALUES
('TT-DAO',     N'Size M', 42000), ('TT-DAO',     N'Size L', 52000),
('TT-VAI',     N'Size M', 42000), ('TT-VAI',     N'Size L', 52000),
('TT-OIHONG',  N'Size M', 45000), ('TT-OIHONG',  N'Size L', 55000),
('TT-DAUTAY',  N'Size M', 45000), ('TT-DAUTAY',  N'Size L', 55000),
('TT-MANGCAU', N'Size M', 45000), ('TT-MANGCAU', N'Size L', 55000),
('TT-TACMO',   N'Size M', 32000), ('TT-TACMO',   N'Size L', 40000),
('TT-SENVANG', N'Size M', 48000), ('TT-SENVANG', N'Size L', 58000),
('TT-XOAICD',  N'Size M', 45000), ('TT-XOAICD',  N'Size L', 55000),
('TT-BUOI',    N'Size M', 45000), ('TT-BUOI',    N'Size L', 55000),
('TT-DUALUOI', N'Size M', 45000), ('TT-DUALUOI', N'Size L', 55000);

INSERT INTO #SeedDrinkBom (ProductCode, SizeName, CompCode, Quantity) VALUES
-- 1. Trà Đào Cam Sả (garnish sả & cam giữ gọn, tăng đào miếng & cốt trà)
('TT-DAO', N'Size M', 'NL-T-HONG', 5),   ('TT-DAO', N'Size M', 'NL-SY-DAO', 25), ('TT-DAO', N'Size M', 'NL-D-CAT', 10), ('TT-DAO', N'Size M', 'NL-DAO-LON', 55), ('TT-DAO', N'Size M', 'NL-TC-CAM', 25), ('TT-DAO', N'Size M', 'NL-TC-SA', 10), ('TT-DAO', N'Size M', 'NL-DA-VIEN', 200), ('TT-DAO', N'Size M', 'VT-LY-500', 1), ('TT-DAO', N'Size M', 'VT-NAP-93', 1), ('TT-DAO', N'Size M', 'VT-OH-06', 1),
('TT-DAO', N'Size L', 'NL-T-HONG', 7),   ('TT-DAO', N'Size L', 'NL-SY-DAO', 34), ('TT-DAO', N'Size L', 'NL-D-CAT', 14), ('TT-DAO', N'Size L', 'NL-DAO-LON', 80), ('TT-DAO', N'Size L', 'NL-TC-CAM', 30), ('TT-DAO', N'Size L', 'NL-TC-SA', 12), ('TT-DAO', N'Size L', 'NL-DA-VIEN', 270), ('TT-DAO', N'Size L', 'VT-LY-700', 1), ('TT-DAO', N'Size L', 'VT-NAP-93', 1), ('TT-DAO', N'Size L', 'VT-OH-06', 1),

-- 2. Trà Vải Hoa Lài
('TT-VAI', N'Size M', 'NL-T-LAI', 5),    ('TT-VAI', N'Size M', 'NL-SY-VAI', 20), ('TT-VAI', N'Size M', 'NL-D-CAT', 10), ('TT-VAI', N'Size M', 'NL-VAI-LON', 45), ('TT-VAI', N'Size M', 'NL-TC-TAC', 5), ('TT-VAI', N'Size M', 'NL-DA-VIEN', 200), ('TT-VAI', N'Size M', 'VT-LY-500', 1), ('TT-VAI', N'Size M', 'VT-NAP-93', 1), ('TT-VAI', N'Size M', 'VT-OH-06', 1),
('TT-VAI', N'Size L', 'NL-T-LAI', 7),    ('TT-VAI', N'Size L', 'NL-SY-VAI', 28), ('TT-VAI', N'Size L', 'NL-D-CAT', 14), ('TT-VAI', N'Size L', 'NL-VAI-LON', 60), ('TT-VAI', N'Size L', 'NL-TC-TAC', 8), ('TT-VAI', N'Size L', 'NL-DA-VIEN', 270), ('TT-VAI', N'Size L', 'VT-LY-700', 1), ('TT-VAI', N'Size L', 'VT-NAP-93', 1), ('TT-VAI', N'Size L', 'VT-OH-06', 1),

-- 3. Trà Ô Long Ổi Hồng
('TT-OIHONG', N'Size M', 'NL-T-OLONG', 5), ('TT-OIHONG', N'Size M', 'NL-SY-OI', 35), ('TT-OIHONG', N'Size M', 'NL-D-CAT', 10), ('TT-OIHONG', N'Size M', 'NL-TC-OI', 30), ('TT-OIHONG', N'Size M', 'NL-TC-TAC', 10), ('TT-OIHONG', N'Size M', 'NL-DA-VIEN', 200), ('TT-OIHONG', N'Size M', 'VT-LY-500', 1), ('TT-OIHONG', N'Size M', 'VT-NAP-93', 1), ('TT-OIHONG', N'Size M', 'VT-OH-06', 1),
('TT-OIHONG', N'Size L', 'NL-T-OLONG', 7), ('TT-OIHONG', N'Size L', 'NL-SY-OI', 48), ('TT-OIHONG', N'Size L', 'NL-D-CAT', 14), ('TT-OIHONG', N'Size L', 'NL-TC-OI', 40), ('TT-OIHONG', N'Size L', 'NL-TC-TAC', 14), ('TT-OIHONG', N'Size L', 'NL-DA-VIEN', 270), ('TT-OIHONG', N'Size L', 'VT-LY-700', 1), ('TT-OIHONG', N'Size L', 'VT-NAP-93', 1), ('TT-OIHONG', N'Size L', 'VT-OH-06', 1),

-- 4. Trà Dâu Tây Hoa Lài
('TT-DAUTAY', N'Size M', 'NL-T-LAI', 5), ('TT-DAUTAY', N'Size M', 'NL-MUT-DAU', 35), ('TT-DAUTAY', N'Size M', 'NL-D-CAT', 10), ('TT-DAUTAY', N'Size M', 'NL-TC-DAU', 25), ('TT-DAUTAY', N'Size M', 'NL-TC-TAC', 10), ('TT-DAUTAY', N'Size M', 'NL-DA-VIEN', 200), ('TT-DAUTAY', N'Size M', 'VT-LY-500', 1), ('TT-DAUTAY', N'Size M', 'VT-NAP-93', 1), ('TT-DAUTAY', N'Size M', 'VT-OH-12', 1),
('TT-DAUTAY', N'Size L', 'NL-T-LAI', 7), ('TT-DAUTAY', N'Size L', 'NL-MUT-DAU', 48), ('TT-DAUTAY', N'Size L', 'NL-D-CAT', 14), ('TT-DAUTAY', N'Size L', 'NL-TC-DAU', 35), ('TT-DAUTAY', N'Size L', 'NL-TC-TAC', 14), ('TT-DAUTAY', N'Size L', 'NL-DA-VIEN', 270), ('TT-DAUTAY', N'Size L', 'VT-LY-700', 1), ('TT-DAUTAY', N'Size L', 'VT-NAP-93', 1), ('TT-DAUTAY', N'Size L', 'VT-OH-12', 1),

-- 5. Trà Mãng Cầu Xiêm
('TT-MANGCAU', N'Size M', 'NL-T-LAI', 5), ('TT-MANGCAU', N'Size M', 'NL-TC-MCAU', 60), ('TT-MANGCAU', N'Size M', 'NL-D-CAT', 25), ('TT-MANGCAU', N'Size M', 'NL-TC-TAC', 15), ('TT-MANGCAU', N'Size M', 'NL-MUOI', 0.2), ('TT-MANGCAU', N'Size M', 'NL-DA-VIEN', 200), ('TT-MANGCAU', N'Size M', 'VT-LY-500', 1), ('TT-MANGCAU', N'Size M', 'VT-NAP-93', 1), ('TT-MANGCAU', N'Size M', 'VT-OH-12', 1),
('TT-MANGCAU', N'Size L', 'NL-T-LAI', 7), ('TT-MANGCAU', N'Size L', 'NL-TC-MCAU', 80), ('TT-MANGCAU', N'Size L', 'NL-D-CAT', 34), ('TT-MANGCAU', N'Size L', 'NL-TC-TAC', 20), ('TT-MANGCAU', N'Size L', 'NL-MUOI', 0.3), ('TT-MANGCAU', N'Size L', 'NL-DA-VIEN', 270), ('TT-MANGCAU', N'Size L', 'VT-LY-700', 1), ('TT-MANGCAU', N'Size L', 'VT-NAP-93', 1), ('TT-MANGCAU', N'Size L', 'VT-OH-12', 1),

-- 6. Trà Tắc Mật Ong Sài Gòn
('TT-TACMO', N'Size M', 'NL-T-LAI', 5),  ('TT-TACMO', N'Size M', 'NL-MAT-ONG', 20), ('TT-TACMO', N'Size M', 'NL-D-CAT', 15), ('TT-TACMO', N'Size M', 'NL-TC-TAC', 25), ('TT-TACMO', N'Size M', 'NL-DA-VIEN', 220), ('TT-TACMO', N'Size M', 'VT-LY-500', 1), ('TT-TACMO', N'Size M', 'VT-NAP-93', 1), ('TT-TACMO', N'Size M', 'VT-OH-06', 1),
('TT-TACMO', N'Size L', 'NL-T-LAI', 7),  ('TT-TACMO', N'Size L', 'NL-MAT-ONG', 28), ('TT-TACMO', N'Size L', 'NL-D-CAT', 20), ('TT-TACMO', N'Size L', 'NL-TC-TAC', 35), ('TT-TACMO', N'Size L', 'NL-DA-VIEN', 290), ('TT-TACMO', N'Size L', 'VT-LY-700', 1), ('TT-TACMO', N'Size L', 'VT-NAP-93', 1), ('TT-TACMO', N'Size L', 'VT-OH-06', 1),

-- 7. Trà Sen Vàng Kem Muối
('TT-SENVANG', N'Size M', 'NL-T-OLONG', 5.5), ('TT-SENVANG', N'Size M', 'NL-D-CAT', 15), ('TT-SENVANG', N'Size M', 'NL-SEN-LON', 40), ('TT-SENVANG', N'Size M', 'NL-KEM-BEO', 35), ('TT-SENVANG', N'Size M', 'NL-SUA-TUOI', 20), ('TT-SENVANG', N'Size M', 'NL-BOT-KM', 10), ('TT-SENVANG', N'Size M', 'NL-MUOI', 0.3), ('TT-SENVANG', N'Size M', 'NL-DA-VIEN', 180), ('TT-SENVANG', N'Size M', 'VT-LY-500', 1), ('TT-SENVANG', N'Size M', 'VT-NAP-93', 1), ('TT-SENVANG', N'Size M', 'VT-OH-12', 1),
('TT-SENVANG', N'Size L', 'NL-T-OLONG', 7.5), ('TT-SENVANG', N'Size L', 'NL-D-CAT', 20), ('TT-SENVANG', N'Size L', 'NL-SEN-LON', 55), ('TT-SENVANG', N'Size L', 'NL-KEM-BEO', 48), ('TT-SENVANG', N'Size L', 'NL-SUA-TUOI', 28), ('TT-SENVANG', N'Size L', 'NL-BOT-KM', 14), ('TT-SENVANG', N'Size L', 'NL-MUOI', 0.4), ('TT-SENVANG', N'Size L', 'NL-DA-VIEN', 240), ('TT-SENVANG', N'Size L', 'VT-LY-700', 1), ('TT-SENVANG', N'Size L', 'VT-NAP-93', 1), ('TT-SENVANG', N'Size L', 'VT-OH-12', 1),

-- 8. Trà Xoài Chanh Dây
('TT-XOAICD', N'Size M', 'NL-T-LAI', 5), ('TT-XOAICD', N'Size M', 'NL-MUT-XOAI', 25), ('TT-XOAICD', N'Size M', 'NL-TC-CDAY', 25), ('TT-XOAICD', N'Size M', 'NL-TC-XOAI', 25), ('TT-XOAICD', N'Size M', 'NL-D-CAT', 15), ('TT-XOAICD', N'Size M', 'NL-DA-VIEN', 200), ('TT-XOAICD', N'Size M', 'VT-LY-500', 1), ('TT-XOAICD', N'Size M', 'VT-NAP-93', 1), ('TT-XOAICD', N'Size M', 'VT-OH-12', 1),
('TT-XOAICD', N'Size L', 'NL-T-LAI', 7), ('TT-XOAICD', N'Size L', 'NL-MUT-XOAI', 34), ('TT-XOAICD', N'Size L', 'NL-TC-CDAY', 35), ('TT-XOAICD', N'Size L', 'NL-TC-XOAI', 35), ('TT-XOAICD', N'Size L', 'NL-D-CAT', 20), ('TT-XOAICD', N'Size L', 'NL-DA-VIEN', 270), ('TT-XOAICD', N'Size L', 'VT-LY-700', 1), ('TT-XOAICD', N'Size L', 'VT-NAP-93', 1), ('TT-XOAICD', N'Size L', 'VT-OH-12', 1),

-- 9. Trà Bưởi Hồng Mật Ong
('TT-BUOI', N'Size M', 'NL-T-LAI', 5),   ('TT-BUOI', N'Size M', 'NL-SY-BUOI', 30), ('TT-BUOI', N'Size M', 'NL-MAT-ONG', 15), ('TT-BUOI', N'Size M', 'NL-TC-BUOI', 30), ('TT-BUOI', N'Size M', 'NL-DA-VIEN', 200), ('TT-BUOI', N'Size M', 'VT-LY-500', 1), ('TT-BUOI', N'Size M', 'VT-NAP-93', 1), ('TT-BUOI', N'Size M', 'VT-OH-12', 1),
('TT-BUOI', N'Size L', 'NL-T-LAI', 7),   ('TT-BUOI', N'Size L', 'NL-SY-BUOI', 40), ('TT-BUOI', N'Size L', 'NL-MAT-ONG', 20), ('TT-BUOI', N'Size L', 'NL-TC-BUOI', 40), ('TT-BUOI', N'Size L', 'NL-DA-VIEN', 270), ('TT-BUOI', N'Size L', 'VT-LY-700', 1), ('TT-BUOI', N'Size L', 'VT-NAP-93', 1), ('TT-BUOI', N'Size L', 'VT-OH-12', 1),

-- 10. Trà Dưa Lưới Hoa Lài
('TT-DUALUOI', N'Size M', 'NL-T-LAI', 5), ('TT-DUALUOI', N'Size M', 'NL-SY-DLUOI', 30), ('TT-DUALUOI', N'Size M', 'NL-D-CAT', 10), ('TT-DUALUOI', N'Size M', 'NL-TC-DLUOI', 35), ('TT-DUALUOI', N'Size M', 'NL-TC-TAC', 5), ('TT-DUALUOI', N'Size M', 'NL-DA-VIEN', 200), ('TT-DUALUOI', N'Size M', 'VT-LY-500', 1), ('TT-DUALUOI', N'Size M', 'VT-NAP-93', 1), ('TT-DUALUOI', N'Size M', 'VT-OH-06', 1),
('TT-DUALUOI', N'Size L', 'NL-T-LAI', 7), ('TT-DUALUOI', N'Size L', 'NL-SY-DLUOI', 40), ('TT-DUALUOI', N'Size L', 'NL-D-CAT', 14), ('TT-DUALUOI', N'Size L', 'NL-TC-DLUOI', 48), ('TT-DUALUOI', N'Size L', 'NL-TC-TAC', 8), ('TT-DUALUOI', N'Size L', 'NL-DA-VIEN', 270), ('TT-DUALUOI', N'Size L', 'VT-LY-700', 1), ('TT-DUALUOI', N'Size L', 'VT-NAP-93', 1), ('TT-DUALUOI', N'Size L', 'VT-OH-06', 1);

-- === 3.4. NHÓM 4: NƯỚC ÉP TƯƠI (8 MÓN — 3 SIZE S / M / L + ĐƯỜNG QUE SỐ NGUYÊN) ===
INSERT INTO #SeedDrinkProducts (ProductCode, ProductName, CategoryId, Description) VALUES
('NE-CAM',    N'Nước Ép Cam Tươi',                          @CatJuice, N'Cam tươi vắt nguyên chất giàu vitamin C, phục vụ kèm đường que để tự chỉnh độ ngọt.'),
('NE-OIHONG', N'Nước Ép Ổi Hồng',                           @CatJuice, N'Ổi hồng tươi ép lạnh thơm ngọt thanh, dằn chút muối tinh và kèm đường que riêng.'),
('NE-THOM',   N'Nước Ép Thơm (Dứa)',                        @CatJuice, N'Thơm chín gọt sạch mắt ép nguyên chất chua ngọt giải nhiệt, phục vụ kèm đường que.'),
('NE-DUAHAU', N'Nước Ép Dưa Hấu',                           @CatJuice, N'Dưa hấu đỏ không hạt ép tươi mát lạnh nguyên vị, kèm đường que tùy chọn.'),
('NE-TAO',    N'Nước Ép Táo Tươi',                          @CatJuice, N'Táo nhập khẩu ép lạnh thanh ngọt tự nhiên, điểm nhẹ tắc tươi giữ màu vàng trong.'),
('NE-CAROT',  N'Nước Ép Cà Rốt',                            @CatJuice, N'Cà rốt Đà Lạt ép tươi sánh mịn tốt cho mắt và da, phục vụ kèm đường que.'),
('NE-CAMCR',  N'Nước Ép Cam – Cà Rốt',                      @CatJuice, N'Sự kết hợp hoàn hảo giữa cam tươi chua thanh và cà rốt Đà Lạt ngọt dịu.'),
('NE-DETOX',  N'Nước Ép Detox Xanh (Táo – Thơm – Cần Tây)', @CatJuice, N'Công thức ép lạnh healthy từ cần tây Đà Lạt, táo tươi và thơm chín cân vị dễ uống.');

INSERT INTO #SeedDrinkVariants (ProductCode, SizeName, BasePrice) VALUES
('NE-CAM',    N'Size S', 38000), ('NE-CAM',    N'Size M', 48000), ('NE-CAM',    N'Size L', 58000),
('NE-OIHONG', N'Size S', 38000), ('NE-OIHONG', N'Size M', 48000), ('NE-OIHONG', N'Size L', 58000),
('NE-THOM',   N'Size S', 38000), ('NE-THOM',   N'Size M', 48000), ('NE-THOM',   N'Size L', 58000),
('NE-DUAHAU', N'Size S', 35000), ('NE-DUAHAU', N'Size M', 45000), ('NE-DUAHAU', N'Size L', 55000),
('NE-TAO',    N'Size S', 42000), ('NE-TAO',    N'Size M', 52000), ('NE-TAO',    N'Size L', 62000),
('NE-CAROT',  N'Size S', 38000), ('NE-CAROT',  N'Size M', 48000), ('NE-CAROT',  N'Size L', 58000),
('NE-CAMCR',  N'Size S', 42000), ('NE-CAMCR',  N'Size M', 52000), ('NE-CAMCR',  N'Size L', 62000),
('NE-DETOX',  N'Size S', 45000), ('NE-DETOX',  N'Size M', 55000), ('NE-DETOX',  N'Size L', 65000);

INSERT INTO #SeedDrinkBom (ProductCode, SizeName, CompCode, Quantity) VALUES
-- 1. Nước Ép Cam Tươi
('NE-CAM', N'Size S', 'NL-TC-CAM', 400), ('NE-CAM', N'Size S', 'NL-D-QUE', 2), ('NE-CAM', N'Size S', 'NL-MUOI', 0.2), ('NE-CAM', N'Size S', 'NL-DA-VIEN', 140), ('NE-CAM', N'Size S', 'VT-LY-360', 1), ('NE-CAM', N'Size S', 'VT-NAP-93', 1), ('NE-CAM', N'Size S', 'VT-OH-06', 1),
('NE-CAM', N'Size M', 'NL-TC-CAM', 560), ('NE-CAM', N'Size M', 'NL-D-QUE', 2), ('NE-CAM', N'Size M', 'NL-MUOI', 0.3), ('NE-CAM', N'Size M', 'NL-DA-VIEN', 190), ('NE-CAM', N'Size M', 'VT-LY-500', 1), ('NE-CAM', N'Size M', 'VT-NAP-93', 1), ('NE-CAM', N'Size M', 'VT-OH-06', 1),
('NE-CAM', N'Size L', 'NL-TC-CAM', 760), ('NE-CAM', N'Size L', 'NL-D-QUE', 3), ('NE-CAM', N'Size L', 'NL-MUOI', 0.4), ('NE-CAM', N'Size L', 'NL-DA-VIEN', 260), ('NE-CAM', N'Size L', 'VT-LY-700', 1), ('NE-CAM', N'Size L', 'VT-NAP-93', 1), ('NE-CAM', N'Size L', 'VT-OH-06', 1),

-- 2. Nước Ép Ổi Hồng
('NE-OIHONG', N'Size S', 'NL-TC-OI', 320), ('NE-OIHONG', N'Size S', 'NL-D-CAT', 5),  ('NE-OIHONG', N'Size S', 'NL-D-QUE', 1), ('NE-OIHONG', N'Size S', 'NL-MUOI', 0.3), ('NE-OIHONG', N'Size S', 'NL-DA-VIEN', 140), ('NE-OIHONG', N'Size S', 'VT-LY-360', 1), ('NE-OIHONG', N'Size S', 'VT-NAP-93', 1), ('NE-OIHONG', N'Size S', 'VT-OH-06', 1),
('NE-OIHONG', N'Size M', 'NL-TC-OI', 450), ('NE-OIHONG', N'Size M', 'NL-D-CAT', 7),  ('NE-OIHONG', N'Size M', 'NL-D-QUE', 1), ('NE-OIHONG', N'Size M', 'NL-MUOI', 0.4), ('NE-OIHONG', N'Size M', 'NL-DA-VIEN', 190), ('NE-OIHONG', N'Size M', 'VT-LY-500', 1), ('NE-OIHONG', N'Size M', 'VT-NAP-93', 1), ('NE-OIHONG', N'Size M', 'VT-OH-06', 1),
('NE-OIHONG', N'Size L', 'NL-TC-OI', 600), ('NE-OIHONG', N'Size L', 'NL-D-CAT', 10), ('NE-OIHONG', N'Size L', 'NL-D-QUE', 2), ('NE-OIHONG', N'Size L', 'NL-MUOI', 0.5), ('NE-OIHONG', N'Size L', 'NL-DA-VIEN', 260), ('NE-OIHONG', N'Size L', 'VT-LY-700', 1), ('NE-OIHONG', N'Size L', 'VT-NAP-93', 1), ('NE-OIHONG', N'Size L', 'VT-OH-06', 1),

-- 3. Nước Ép Thơm (Dứa)
('NE-THOM', N'Size S', 'NL-TC-THOM', 320), ('NE-THOM', N'Size S', 'NL-D-CAT', 5),  ('NE-THOM', N'Size S', 'NL-D-QUE', 1), ('NE-THOM', N'Size S', 'NL-MUOI', 0.3), ('NE-THOM', N'Size S', 'NL-DA-VIEN', 140), ('NE-THOM', N'Size S', 'VT-LY-360', 1), ('NE-THOM', N'Size S', 'VT-NAP-93', 1), ('NE-THOM', N'Size S', 'VT-OH-06', 1),
('NE-THOM', N'Size M', 'NL-TC-THOM', 450), ('NE-THOM', N'Size M', 'NL-D-CAT', 7),  ('NE-THOM', N'Size M', 'NL-D-QUE', 1), ('NE-THOM', N'Size M', 'NL-MUOI', 0.4), ('NE-THOM', N'Size M', 'NL-DA-VIEN', 190), ('NE-THOM', N'Size M', 'VT-LY-500', 1), ('NE-THOM', N'Size M', 'VT-NAP-93', 1), ('NE-THOM', N'Size M', 'VT-OH-06', 1),
('NE-THOM', N'Size L', 'NL-TC-THOM', 600), ('NE-THOM', N'Size L', 'NL-D-CAT', 10), ('NE-THOM', N'Size L', 'NL-D-QUE', 2), ('NE-THOM', N'Size L', 'NL-MUOI', 0.5), ('NE-THOM', N'Size L', 'NL-DA-VIEN', 260), ('NE-THOM', N'Size L', 'VT-LY-700', 1), ('NE-THOM', N'Size L', 'VT-NAP-93', 1), ('NE-THOM', N'Size L', 'VT-OH-06', 1),

-- 4. Nước Ép Dưa Hấu
('NE-DUAHAU', N'Size S', 'NL-TC-DUAH', 380), ('NE-DUAHAU', N'Size S', 'NL-D-QUE', 1), ('NE-DUAHAU', N'Size S', 'NL-DA-VIEN', 130), ('NE-DUAHAU', N'Size S', 'VT-LY-360', 1), ('NE-DUAHAU', N'Size S', 'VT-NAP-93', 1), ('NE-DUAHAU', N'Size S', 'VT-OH-06', 1),
('NE-DUAHAU', N'Size M', 'NL-TC-DUAH', 530), ('NE-DUAHAU', N'Size M', 'NL-D-QUE', 1), ('NE-DUAHAU', N'Size M', 'NL-DA-VIEN', 180), ('NE-DUAHAU', N'Size M', 'VT-LY-500', 1), ('NE-DUAHAU', N'Size M', 'VT-NAP-93', 1), ('NE-DUAHAU', N'Size M', 'VT-OH-06', 1),
('NE-DUAHAU', N'Size L', 'NL-TC-DUAH', 720), ('NE-DUAHAU', N'Size L', 'NL-D-QUE', 2), ('NE-DUAHAU', N'Size L', 'NL-DA-VIEN', 240), ('NE-DUAHAU', N'Size L', 'VT-LY-700', 1), ('NE-DUAHAU', N'Size L', 'VT-NAP-93', 1), ('NE-DUAHAU', N'Size L', 'VT-OH-06', 1),

-- 5. Nước Ép Táo Tươi
('NE-TAO', N'Size S', 'NL-TC-TAO', 320), ('NE-TAO', N'Size S', 'NL-TC-TAC', 5), ('NE-TAO', N'Size S', 'NL-D-QUE', 1), ('NE-TAO', N'Size S', 'NL-DA-VIEN', 140), ('NE-TAO', N'Size S', 'VT-LY-360', 1), ('NE-TAO', N'Size S', 'VT-NAP-93', 1), ('NE-TAO', N'Size S', 'VT-OH-06', 1),
('NE-TAO', N'Size M', 'NL-TC-TAO', 450), ('NE-TAO', N'Size M', 'NL-TC-TAC', 7), ('NE-TAO', N'Size M', 'NL-D-QUE', 1), ('NE-TAO', N'Size M', 'NL-DA-VIEN', 190), ('NE-TAO', N'Size M', 'VT-LY-500', 1), ('NE-TAO', N'Size M', 'VT-NAP-93', 1), ('NE-TAO', N'Size M', 'VT-OH-06', 1),
('NE-TAO', N'Size L', 'NL-TC-TAO', 600), ('NE-TAO', N'Size L', 'NL-TC-TAC', 10),('NE-TAO', N'Size L', 'NL-D-QUE', 2), ('NE-TAO', N'Size L', 'NL-DA-VIEN', 260), ('NE-TAO', N'Size L', 'VT-LY-700', 1), ('NE-TAO', N'Size L', 'VT-NAP-93', 1), ('NE-TAO', N'Size L', 'VT-OH-06', 1),

-- 6. Nước Ép Cà Rốt
('NE-CAROT', N'Size S', 'NL-TC-CAROT', 380), ('NE-CAROT', N'Size S', 'NL-D-CAT', 5),  ('NE-CAROT', N'Size S', 'NL-D-QUE', 2), ('NE-CAROT', N'Size S', 'NL-DA-VIEN', 140), ('NE-CAROT', N'Size S', 'VT-LY-360', 1), ('NE-CAROT', N'Size S', 'VT-NAP-93', 1), ('NE-CAROT', N'Size S', 'VT-OH-06', 1),
('NE-CAROT', N'Size M', 'NL-TC-CAROT', 530), ('NE-CAROT', N'Size M', 'NL-D-CAT', 7),  ('NE-CAROT', N'Size M', 'NL-D-QUE', 2), ('NE-CAROT', N'Size M', 'NL-DA-VIEN', 190), ('NE-CAROT', N'Size M', 'VT-LY-500', 1), ('NE-CAROT', N'Size M', 'VT-NAP-93', 1), ('NE-CAROT', N'Size M', 'VT-OH-06', 1),
('NE-CAROT', N'Size L', 'NL-TC-CAROT', 720), ('NE-CAROT', N'Size L', 'NL-D-CAT', 10), ('NE-CAROT', N'Size L', 'NL-D-QUE', 3), ('NE-CAROT', N'Size L', 'NL-DA-VIEN', 260), ('NE-CAROT', N'Size L', 'VT-LY-700', 1), ('NE-CAROT', N'Size L', 'VT-NAP-93', 1), ('NE-CAROT', N'Size L', 'VT-OH-06', 1),

-- 7. Nước Ép Cam – Cà Rốt
('NE-CAMCR', N'Size S', 'NL-TC-CAM', 220), ('NE-CAMCR', N'Size S', 'NL-TC-CAROT', 180), ('NE-CAMCR', N'Size S', 'NL-D-QUE', 1), ('NE-CAMCR', N'Size S', 'NL-DA-VIEN', 140), ('NE-CAMCR', N'Size S', 'VT-LY-360', 1), ('NE-CAMCR', N'Size S', 'VT-NAP-93', 1), ('NE-CAMCR', N'Size S', 'VT-OH-06', 1),
('NE-CAMCR', N'Size M', 'NL-TC-CAM', 310), ('NE-CAMCR', N'Size M', 'NL-TC-CAROT', 250), ('NE-CAMCR', N'Size M', 'NL-D-QUE', 2), ('NE-CAMCR', N'Size M', 'NL-DA-VIEN', 190), ('NE-CAMCR', N'Size M', 'VT-LY-500', 1), ('NE-CAMCR', N'Size M', 'VT-NAP-93', 1), ('NE-CAMCR', N'Size M', 'VT-OH-06', 1),
('NE-CAMCR', N'Size L', 'NL-TC-CAM', 420), ('NE-CAMCR', N'Size L', 'NL-TC-CAROT', 340), ('NE-CAMCR', N'Size L', 'NL-D-QUE', 2), ('NE-CAMCR', N'Size L', 'NL-DA-VIEN', 260), ('NE-CAMCR', N'Size L', 'VT-LY-700', 1), ('NE-CAMCR', N'Size L', 'VT-NAP-93', 1), ('NE-CAMCR', N'Size L', 'VT-OH-06', 1),

-- 8. Nước Ép Detox Xanh (Táo – Thơm – Cần Tây)
('NE-DETOX', N'Size S', 'NL-TC-TAO', 160), ('NE-DETOX', N'Size S', 'NL-TC-THOM', 120), ('NE-DETOX', N'Size S', 'NL-TC-CTAY',  80), ('NE-DETOX', N'Size S', 'NL-TC-TAC',  5), ('NE-DETOX', N'Size S', 'NL-D-QUE', 1), ('NE-DETOX', N'Size S', 'NL-DA-VIEN', 130), ('NE-DETOX', N'Size S', 'VT-LY-360', 1), ('NE-DETOX', N'Size S', 'VT-NAP-93', 1), ('NE-DETOX', N'Size S', 'VT-OH-06', 1),
('NE-DETOX', N'Size M', 'NL-TC-TAO', 225), ('NE-DETOX', N'Size M', 'NL-TC-THOM', 170), ('NE-DETOX', N'Size M', 'NL-TC-CTAY', 110), ('NE-DETOX', N'Size M', 'NL-TC-TAC',  7), ('NE-DETOX', N'Size M', 'NL-D-QUE', 1), ('NE-DETOX', N'Size M', 'NL-DA-VIEN', 180), ('NE-DETOX', N'Size M', 'VT-LY-500', 1), ('NE-DETOX', N'Size M', 'VT-NAP-93', 1), ('NE-DETOX', N'Size M', 'VT-OH-06', 1),
('NE-DETOX', N'Size L', 'NL-TC-TAO', 300), ('NE-DETOX', N'Size L', 'NL-TC-THOM', 230), ('NE-DETOX', N'Size L', 'NL-TC-CTAY', 150), ('NE-DETOX', N'Size L', 'NL-TC-TAC', 10), ('NE-DETOX', N'Size L', 'NL-D-QUE', 2), ('NE-DETOX', N'Size L', 'NL-DA-VIEN', 240), ('NE-DETOX', N'Size L', 'VT-LY-700', 1), ('NE-DETOX', N'Size L', 'VT-NAP-93', 1), ('NE-DETOX', N'Size L', 'VT-OH-06', 1);

-- -----------------------------------------------------------------------------
-- 4. KIỂM TRA TOÀN VẸN: MỌI CompCode TRONG BOM PHẢI TỒN TẠI TRONG dbo.Products
-- -----------------------------------------------------------------------------
IF EXISTS (
    SELECT 1
    FROM #SeedDrinkBom b
    LEFT JOIN dbo.Products p ON p.ProductCode = b.CompCode
    WHERE p.ProductId IS NULL
)
BEGIN
    DECLARE @MissingCode VARCHAR(20) = (
        SELECT TOP 1 b.CompCode
        FROM #SeedDrinkBom b
        LEFT JOIN dbo.Products p ON p.ProductCode = b.CompCode
        WHERE p.ProductId IS NULL
    );
    DECLARE @ErrMsg NVARCHAR(200) = N'Thiếu mã nguyên liệu/vật tư trong kho: ' + ISNULL(@MissingCode, '');
    THROW 52002, @ErrMsg, 1;
END;

-- -----------------------------------------------------------------------------
-- 5. LƯU 33 MÓN ĐỒ UỐNG + 81 BIẾN THỂ SIZE + BOM QUA dbo.sp_ERP_SaveProduct
-- -----------------------------------------------------------------------------
DECLARE
    @PCode        VARCHAR(20),
    @PName        NVARCHAR(150),
    @PCatId       INT,
    @PDesc        NVARCHAR(500),
    @MinPrice     DECIMAL(18,2),
    @VariantsJson NVARCHAR(MAX),
    @SavedProdId  INT;

DECLARE @SaveProdRes TABLE (ProductId INT);

DECLARE drink_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT ProductCode, ProductName, CategoryId, Description
    FROM #SeedDrinkProducts
    ORDER BY RowOrder;

OPEN drink_cursor;
FETCH NEXT FROM drink_cursor INTO @PCode, @PName, @PCatId, @PDesc;

WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @PCode)
    BEGIN
        SELECT @MinPrice = MIN(BasePrice) FROM #SeedDrinkVariants WHERE ProductCode = @PCode;

        SELECT @VariantsJson = (
            SELECT
                CAST(0 AS INT)       AS variantId,
                v.SizeName           AS sizeName,
                v.BasePrice          AS basePrice,
                CAST(0 AS DECIMAL(18,3)) AS currentStock,
                CAST(0 AS DECIMAL(18,3)) AS reorderLevel,
                CAST(0 AS DECIMAL(18,2)) AS averageCost,
                CAST(1 AS BIT)       AS isActive,
                (
                    SELECT
                        compPv.VariantId AS ingredientId,
                        b.Quantity       AS quantity
                    FROM #SeedDrinkBom b
                    JOIN dbo.Products compP ON compP.ProductCode = b.CompCode
                    JOIN dbo.ProductVariants compPv ON compPv.ProductId = compP.ProductId AND compPv.IsActive = 1
                    WHERE b.ProductCode = v.ProductCode
                      AND b.SizeName    = v.SizeName
                    ORDER BY b.BomOrder
                    FOR JSON PATH
                ) AS recipes
            FROM #SeedDrinkVariants v
            WHERE v.ProductCode = @PCode
            ORDER BY v.VarOrder
            FOR JSON PATH
        );

        DELETE FROM @SaveProdRes;
        INSERT INTO @SaveProdRes (ProductId)
        EXEC dbo.sp_ERP_SaveProduct
            @ProductId      = NULL,
            @ProductCode    = @PCode,
            @ProductName    = @PName,
            @CategoryId     = @PCatId,
            @BasePrice      = @MinPrice,
            @ImageUrl       = NULL,
            @IsActive       = 1,
            @Unit           = N'Ly',
            @InventoryGroup = N'Đồ uống pha chế',
            @CanBeSold      = 1,
            @CanBePurchased = 0,
            @TrackInventory = 0,
            @RequiresRecipe = 1,
            @ProductType    = 'ASSEMBLED',
            @Description    = @PDesc,
            @ShowOnWeb      = 1,
            @ShowOnPos      = 1,
            @VariantsJson   = @VariantsJson;

        SELECT TOP 1 @SavedProdId = ProductId FROM @SaveProdRes;

        -- Đồng bộ ProductType = 'ASSEMBLED' giống sp_ERP_SaveProductRecipe cho món pha chế theo BOM
        UPDATE dbo.Products
        SET ProductType = 'ASSEMBLED'
        WHERE ProductId = @SavedProdId;
    END;

    FETCH NEXT FROM drink_cursor INTO @PCode, @PName, @PCatId, @PDesc;
END;

CLOSE drink_cursor;
DEALLOCATE drink_cursor;

-- TODO [Middle Drill]:
-- Bước 1: Chạy truy vấn kiểm tra giá vốn (COGS) và biên lợi nhuận gộp (Gross Margin %) cho từng Size:
--   SELECT p.ProductCode, p.ProductName, pv.SizeName, pv.BasePrice,
--          CAST(SUM(pr.Quantity * cv.AverageCost) AS DECIMAL(18,0)) AS CogsPerCup,
--          CAST((pv.BasePrice - SUM(pr.Quantity * cv.AverageCost)) * 100.0 / pv.BasePrice AS DECIMAL(5,1)) AS MarginPct
--   FROM dbo.Products p
--   JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
--   JOIN dbo.ProductRecipes pr ON pr.VariantId = pv.VariantId
--   JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
--   WHERE p.ProductCode IN ('CF-DEN', 'CF-KEMUOI', 'TS-TRUYEN', 'TT-DAO', 'NE-CAM')
--   GROUP BY p.ProductCode, p.ProductName, pv.SizeName, pv.BasePrice
--   ORDER BY p.ProductCode, pv.BasePrice;
-- Bước 2: Thử chỉnh 1 món có Margin < 55% (nếu có) ngay trên giao diện Admin -> ERP -> Sản phẩm & Định mức!

PRINT N'=== HOÀN TẤT NHẬP LY 700ML & TẠO 33 MÓN ĐỒ UỐNG (81 SIZE) KÈM BOM RIÊNG TỪNG SIZE ===';
