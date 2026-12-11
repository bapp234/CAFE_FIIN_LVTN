-- =============================================================================
-- Migration 86: Full 41-Item Saigon Vintage Menu (/mon/01..41) following exact
--               ERP chain: NCC -> PO/01-VT -> BankTransfer UNC -> Staging -> Stock -> Products & Recipes
--               + 4 Staff Accounts (2 with POS access & PINs) + 1 Verified Customer Account
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET NOCOUNT ON;
GO

BEGIN TRAN;

DECLARE @AdminUserId INT = (SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin');
DECLARE @BranchId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE BranchCode = 'CN-Q1');
DECLARE @Vat8Id INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT8');
DECLARE @Vat10Id INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT10');

-- =============================================================================
-- 1. DỌN 3 MÓN PLACEHOLDER CŨ CỦA MIGRATION 85 (không có ảnh thật /assets/...)
--    Giữ nguyên toàn bộ NCC & PO riêng của người dùng!
-- =============================================================================
DELETE FROM dbo.ProductRecipes
WHERE VariantId IN (SELECT VariantId FROM dbo.ProductVariants WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH')));
DELETE FROM dbo.CartItems
WHERE VariantId IN (SELECT VariantId FROM dbo.ProductVariants WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH')));
DELETE FROM dbo.IncomingStockQueue
WHERE TargetVariantId IN (SELECT VariantId FROM dbo.ProductVariants WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH')))
   OR PoItemId IN (SELECT PoItemId FROM dbo.PurchaseOrderItems WHERE PoId IN (SELECT PoId FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-0001'));
DELETE FROM dbo.SupplierPayments WHERE PoId IN (SELECT PoId FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-0001');
DELETE FROM dbo.PurchaseOrderItems WHERE PoId IN (SELECT PoId FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-0001');
DELETE FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-0001';
DELETE FROM dbo.BranchInventory
WHERE VariantId IN (SELECT VariantId FROM dbo.ProductVariants WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH')));
DELETE FROM dbo.InventoryTransactions
WHERE VariantId IN (SELECT VariantId FROM dbo.ProductVariants WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH')));
DELETE FROM dbo.ProductVariants
WHERE ProductId IN (SELECT ProductId FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH'));
DELETE FROM dbo.Products WHERE ProductCode IN ('SP-CFSD','SP-CFDD','SP-BANH');

-- =============================================================================
-- 2. DANH MỤC SẢN PHẨM CHUẨN (4 DANH MỤC ĐẶC TRƯNG SÀI GÒN)
-- =============================================================================
UPDATE dbo.Categories SET IsActive = 0 WHERE CategoryName IN (N'Cà phê pha chế', N'Bánh & Đóng gói');

DECLARE @CatCafe INT, @CatTraTraiCay INT, @CatTraSua INT, @CatBanh INT;

IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Cà Phê Phin & Đặc Sản')
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Cà Phê Phin & Đặc Sản', 1, 1);
SELECT @CatCafe = CategoryId FROM dbo.Categories WHERE CategoryName = N'Cà Phê Phin & Đặc Sản';
UPDATE dbo.Categories SET DisplayOrder = 1, IsActive = 1 WHERE CategoryId = @CatCafe;

IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Trà Trái Cây Thanh Mát')
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Trà Trái Cây Thanh Mát', 2, 1);
SELECT @CatTraTraiCay = CategoryId FROM dbo.Categories WHERE CategoryName = N'Trà Trái Cây Thanh Mát';
UPDATE dbo.Categories SET DisplayOrder = 2, IsActive = 1 WHERE CategoryId = @CatTraTraiCay;

IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Trà Sữa Đậm Vị Fiin')
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Trà Sữa Đậm Vị Fiin', 3, 1);
SELECT @CatTraSua = CategoryId FROM dbo.Categories WHERE CategoryName = N'Trà Sữa Đậm Vị Fiin';
UPDATE dbo.Categories SET DisplayOrder = 3, IsActive = 1 WHERE CategoryId = @CatTraSua;

IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE CategoryName = N'Bánh Ngọt & Đặc Sản')
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Bánh Ngọt & Đặc Sản', 4, 1);
SELECT @CatBanh = CategoryId FROM dbo.Categories WHERE CategoryName = N'Bánh Ngọt & Đặc Sản';
UPDATE dbo.Categories SET DisplayOrder = 4, IsActive = 1 WHERE CategoryId = @CatBanh;

-- =============================================================================
-- 3. NHÀ CUNG CẤP (3 NCC CHUYÊN BIỆT ĐẦY ĐỦ MST & NGÂN HÀNG)
-- =============================================================================
DECLARE @SupNL INT = (SELECT TOP 1 SupplierId FROM dbo.Suppliers ORDER BY SupplierId ASC);
IF @SupNL IS NULL
BEGIN
    INSERT INTO dbo.Suppliers (SupplierCode, SupplierName, CategoryGroup, ContactPerson, Phone, Email, Address, CurrentDebt, IsActive, TaxCode, BankName, BankAccountNo, BankAccountHolder)
    VALUES ('NCC-DALAT', N'Công ty TNHH Cà Phê & Trà Đà Lạt', N'Nguyên liệu', N'Anh Minh', '0909123456', 'kinhdoanh@caphedalat.vn', N'45 Trần Phú, TP. Đà Lạt, Lâm Đồng', 0, 1, '0312345678', N'Vietcombank', '0071001234567', N'CONG TY TNHH CA PHE VA TRA DA LAT');
    SET @SupNL = CAST(SCOPE_IDENTITY() AS INT);
END

DECLARE @SupBaoBi INT = (SELECT TOP 1 SupplierId FROM dbo.Suppliers WHERE SupplierCode = 'NCC-BAOBI');
IF @SupBaoBi IS NULL
BEGIN
    INSERT INTO dbo.Suppliers (SupplierCode, SupplierName, CategoryGroup, ContactPerson, Phone, Email, Address, CurrentDebt, IsActive, TaxCode, BankName, BankAccountNo, BankAccountHolder)
    VALUES ('NCC-BAOBI', N'Công ty CP Bao Bì Thực Phẩm Sài Gòn', N'Bao bì & Vật tư', N'Chị Hạnh', '0918223344', 'sales@baobisaigon.vn', N'210 Cộng Hòa, Q. Tân Bình, TP.HCM', 0, 1, '0315678901', N'Techcombank', '19031122334455', N'CONG TY CP BAO BI THUC PHAM SAI GON');
    SET @SupBaoBi = CAST(SCOPE_IDENTITY() AS INT);
END

DECLARE @SupBanh INT = (SELECT TOP 1 SupplierId FROM dbo.Suppliers WHERE SupplierCode = 'NCC-LOBANH');
IF @SupBanh IS NULL
BEGIN
    INSERT INTO dbo.Suppliers (SupplierCode, SupplierName, CategoryGroup, ContactPerson, Phone, Email, Address, CurrentDebt, IsActive, TaxCode, BankName, BankAccountNo, BankAccountHolder)
    VALUES ('NCC-LOBANH', N'Xưởng Bánh Truyền Thống Bến Thành', N'Bánh bán thẳng 1-1', N'Cô Sáu', '0903667788', 'xuongbanh@benthanhfood.vn', N'56 Lê Thánh Tôn, Q.1, TP.HCM', 0, 1, '0317890123', N'ACB', '889900112233', N'XUONG BANH TRUYEN THONG BEN THANH');
    SET @SupBanh = CAST(SCOPE_IDENTITY() AS INT);
END

-- =============================================================================
-- 4. BƯỚC 1 QUY TRÌNH: NHẬP KHO NGUYÊN VẬT LIỆU (16 MÃ) QUA PO -> 01-VT -> STAGING -> KHO
-- =============================================================================
DECLARE @Materials TABLE (
    Code VARCHAR(20), Name NVARCHAR(150), Unit NVARCHAR(40), InvGroup NVARCHAR(100),
    Qty DECIMAL(18,3), Reorder DECIMAL(18,3), NetCost DECIMAL(18,2), Kind VARCHAR(20), Acct VARCHAR(10), SupId INT
);

INSERT INTO @Materials VALUES
    ('NL-CAFE',     N'Hạt cà phê Robusta rang mộc',               N'Gram', N'Nguyên liệu pha chế', 15000, 1500, 165,  'MATERIAL', '152', @SupNL),
    ('NL-ARABICA',  N'Hạt cà phê Arabica Cầu Đất đặc sản',        N'Gram', N'Nguyên liệu pha chế', 10000, 1000, 240,  'MATERIAL', '152', @SupNL),
    ('NL-SUA',      N'Sữa đặc có đường',                          N'Ml',   N'Nguyên liệu pha chế', 15000, 1500, 45,   'MATERIAL', '152', @SupNL),
    ('NL-SUATUOI',  N'Sữa tươi thanh trùng không đường',          N'Ml',   N'Nguyên liệu pha chế', 20000, 2000, 38,   'MATERIAL', '152', @SupNL),
    ('NL-KEMBEO',   N'Kem béo thực vật & Kem sữa mặn Macchiato',  N'Ml',   N'Nguyên liệu pha chế', 10000, 1000, 85,   'MATERIAL', '152', @SupNL),
    ('NL-TRUNG',    N'Lòng đỏ trứng gà tươi đánh bông',           N'Quả',  N'Nguyên liệu pha chế', 300,   30,   4500, 'MATERIAL', '152', @SupNL),
    ('NL-COTDUA',   N'Nước cốt dừa đặc Bến Tre',                  N'Ml',   N'Nguyên liệu pha chế', 8000,  800,  55,   'MATERIAL', '152', @SupNL),
    ('NL-BO',       N'Bơ sáp Tây Nguyên nghiền mịn',              N'Gram', N'Nguyên liệu pha chế', 6000,  600,  70,   'MATERIAL', '152', @SupNL),
    ('NL-SUACHUA',  N'Sữa chua lên men tự nhiên',                 N'Hũ',   N'Nguyên liệu pha chế', 250,   25,   6000, 'MATERIAL', '152', @SupNL),
    ('NL-TRAOLONG', N'Lá trà Oolong nguyên lá Bảo Lộc',           N'Gram', N'Nguyên liệu pha chế', 10000, 1000, 320,  'MATERIAL', '152', @SupNL),
    ('NL-TRALAI',   N'Lá trà Lài ướp hương tự nhiên',             N'Gram', N'Nguyên liệu pha chế', 10000, 1000, 260,  'MATERIAL', '152', @SupNL),
    ('NL-TRATHAI',  N'Lá trà Thái Xanh & Thái Đỏ',                N'Gram', N'Nguyên liệu pha chế', 8000,  800,  220,  'MATERIAL', '152', @SupNL),
    ('NL-SIRO',     N'Syrup trái cây / Đường đen / Hạnh nhân',    N'Ml',   N'Nguyên liệu pha chế', 12000, 1200, 90,   'MATERIAL', '152', @SupNL),
    ('NL-TRAICAY',  N'Mứt & Trái cây tươi (Đào/Vải/Dâu/Sen/Ổi)', N'Gram', N'Nguyên liệu pha chế', 15000, 1500, 110,  'MATERIAL', '152', @SupNL),
    ('NL-KHOAIMON', N'Khoai môn nghiền & Bột gạo rang / Socola',  N'Gram', N'Nguyên liệu pha chế', 10000, 1000, 120,  'MATERIAL', '152', @SupNL),
    ('VT-LY',       N'Ly nhựa Fiin kèm nắp và ống hút',           N'Cái',  N'Vật tư & Bao bì',     2000,  200,  1800, 'SUPPLY',   '153', @SupBaoBi);

-- Upsert 16 Nguyên liệu / Vật tư vào Products + ProductVariants + BranchInventory
DECLARE @mCode VARCHAR(20), @mName NVARCHAR(150), @mUnit NVARCHAR(40), @mGrp NVARCHAR(100),
        @mQty DECIMAL(18,3), @mRe DECIMAL(18,3), @mCost DECIMAL(18,2), @mKind VARCHAR(20), @mAcct VARCHAR(10), @mSup INT;

DECLARE curM CURSOR LOCAL FAST_FORWARD FOR SELECT * FROM @Materials;
OPEN curM;
FETCH NEXT FROM curM INTO @mCode, @mName, @mUnit, @mGrp, @mQty, @mRe, @mCost, @mKind, @mAcct, @mSup;
WHILE @@FETCH_STATUS = 0
BEGIN
    DECLARE @mProdId INT = (SELECT ProductId FROM dbo.Products WHERE ProductCode = @mCode);
    DECLARE @mVarId INT;
    IF @mProdId IS NULL
    BEGIN
        INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
        VALUES (@mCode, @mName, NULL, @mGrp, NULL, 1, 0, 'STANDARD', 0, 0, 0, 1, 1, 0, @mUnit, @mGrp);
        SET @mProdId = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@mProdId, N'Tiêu chuẩn', 0, 1, @mQty, @mRe, @mCost);
        SET @mVarId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        UPDATE dbo.Products SET ProductName = @mName, Unit = @mUnit, InventoryGroup = @mGrp, IsActive = 1, TrackInventory = 1, CanBePurchased = 1, CanBeSold = 0 WHERE ProductId = @mProdId;
        SELECT TOP 1 @mVarId = VariantId FROM dbo.ProductVariants WHERE ProductId = @mProdId ORDER BY VariantId;
        UPDATE dbo.ProductVariants SET CurrentStock = @mQty, ReorderLevel = @mRe, AverageCost = @mCost, IsActive = 1 WHERE VariantId = @mVarId;
    END

    IF @BranchId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.BranchInventory WHERE BranchId = @BranchId AND VariantId = @mVarId)
            UPDATE dbo.BranchInventory SET CurrentStock = @mQty, ReorderLevel = @mRe, AverageCost = @mCost, UpdatedAt = SYSDATETIME() WHERE BranchId = @BranchId AND VariantId = @mVarId;
        ELSE
            INSERT INTO dbo.BranchInventory (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt) VALUES (@BranchId, @mVarId, @mQty, @mRe, @mCost, SYSDATETIME());
    END

    FETCH NEXT FROM curM INTO @mCode, @mName, @mUnit, @mGrp, @mQty, @mRe, @mCost, @mKind, @mAcct, @mSup;
END
CLOSE curM; DEALLOCATE curM;

-- Lập 2 Phiếu nhập 01-VT chuẩn kế toán cho Nguyên liệu (NCC-DALAT) & Bao bì (NCC-BAOBI)
IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-NL01')
BEGIN
    DECLARE @SubNL DECIMAL(18,2) = (SELECT SUM(Qty * NetCost) FROM @Materials WHERE SupId = @SupNL);
    DECLARE @TaxNL DECIMAL(18,2) = ROUND(@SubNL * 0.08, 2);
    DECLARE @TotNL DECIMAL(18,2) = @SubNL + @TaxNL;

    INSERT INTO dbo.PurchaseOrders
        (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, CreatedBy, ReceivedAt,
         QuotedAt, ExpectedDeliveryDate, SupplierQuoteCode, InvoiceSerial, InvoiceNumber, InvoiceDate, InvoiceLookupCode, ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId)
    VALUES
        ('PO-202612-NL01', @SupNL, NULL, 'Received', 'Paid', @SubNL, @TaxNL, @TotNL, @TotNL, N'Nhập lô 15 nguyên liệu pha chế cà phê & trà cho toàn bộ thực đơn 35 món', @AdminUserId, SYSDATETIME(),
         DATEADD(HOUR, -4, SYSDATETIME()), CAST(GETDATE() AS DATE), 'BG-DL-202602', '1C26TAA', '00001901', CAST(GETDATE() AS DATE), 'CQT-FIIN-NL01', 'PNK-202612-0002', N'Nguyễn Văn Giao', '152', '331', @AdminUserId);
    DECLARE @PoNlId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.PurchaseOrderItems (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal)
    SELECT @PoNlId, pv.VariantId, m.Name, m.Unit, m.Qty, m.Qty, m.Qty, m.NetCost, @Vat8Id, 8, ROUND(m.Qty * m.NetCost, 2), ROUND(m.Qty * m.NetCost * 0.08, 2), ROUND(m.Qty * m.NetCost * 1.08, 2)
    FROM @Materials m
    JOIN dbo.Products p ON p.ProductCode = m.Code
    JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
    WHERE m.SupId = @SupNL;

    INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, CreatedBy, Notes)
    VALUES (@PoNlId, @TotNL, 'BankTransfer', 'UNC-VCB-20261206-002', @AdminUserId, N'Chuyển khoản đủ hóa đơn nguyên liệu >= 5 triệu theo Luật GTGT 48/2024');

    INSERT INTO dbo.IncomingStockQueue (PoItemId, TargetVariantId, AssignedKind, AccountCode, ReorderLevel, Status, ClassifiedBy, ClassifiedAt)
    SELECT poi.PoItemId, poi.VariantId, 'MATERIAL', '152', pv.ReorderLevel, 'Stocked', @AdminUserId, SYSDATETIME()
    FROM dbo.PurchaseOrderItems poi JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId WHERE poi.PoId = @PoNlId;

    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    SELECT poi.VariantId, 'StockIn', poi.ReceivedQty, pv.CurrentStock, NULL, ISNULL(@AdminUserId, 1),
           N'Nhập kho chính thức từ PNK-202612-0002 (TK 152 · Giá vốn chưa VAT: ' + FORMAT(poi.UnitPrice, 'N0') + N'đ)', @BranchId
    FROM dbo.PurchaseOrderItems poi JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId WHERE poi.PoId = @PoNlId;
END

IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-VT01')
BEGIN
    DECLARE @SubVT DECIMAL(18,2) = 2000 * 1800;
    DECLARE @TaxVT DECIMAL(18,2) = ROUND(@SubVT * 0.08, 2);
    DECLARE @TotVT DECIMAL(18,2) = @SubVT + @TaxVT;

    INSERT INTO dbo.PurchaseOrders
        (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, CreatedBy, ReceivedAt,
         QuotedAt, ExpectedDeliveryDate, SupplierQuoteCode, InvoiceSerial, InvoiceNumber, InvoiceDate, InvoiceLookupCode, ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId)
    VALUES
        ('PO-202612-VT01', @SupBaoBi, NULL, 'Received', 'Paid', @SubVT, @TaxVT, @TotVT, @TotVT, N'Nhập lô 2.000 ly nhựa Fiin kèm nắp và ống hút', @AdminUserId, SYSDATETIME(),
         DATEADD(HOUR, -3, SYSDATETIME()), CAST(GETDATE() AS DATE), 'BG-BB-202601', '1C26TBB', '00000452', CAST(GETDATE() AS DATE), 'CQT-FIIN-VT01', 'PNK-202612-0003', N'Trần Minh Hùng', '153', '331', @AdminUserId);
    DECLARE @PoVtId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.PurchaseOrderItems (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal)
    SELECT @PoVtId, pv.VariantId, p.ProductName, p.Unit, 2000, 2000, 2000, 1800, @Vat8Id, 8, @SubVT, @TaxVT, @TotVT
    FROM dbo.Products p JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId WHERE p.ProductCode = 'VT-LY';

    INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, CreatedBy, Notes)
    VALUES (@PoVtId, @TotVT, 'BankTransfer', 'UNC-TCB-20261206-003', @AdminUserId, N'Thanh toán chuyển khoản lô ly bao bì');

    INSERT INTO dbo.IncomingStockQueue (PoItemId, TargetVariantId, AssignedKind, AccountCode, ReorderLevel, Status, ClassifiedBy, ClassifiedAt)
    SELECT poi.PoItemId, poi.VariantId, 'SUPPLY', '153', 200, 'Stocked', @AdminUserId, SYSDATETIME()
    FROM dbo.PurchaseOrderItems poi WHERE poi.PoId = @PoVtId;

    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    SELECT poi.VariantId, 'StockIn', 2000, 2000, NULL, ISNULL(@AdminUserId, 1),
           N'Nhập kho chính thức từ PNK-202612-0003 (TK 153 · Giá vốn chưa VAT: 1.800đ)', @BranchId
    FROM dbo.PurchaseOrderItems poi WHERE poi.PoId = @PoVtId;
END

-- =============================================================================
-- 5. BƯỚC 2 QUY TRÌNH: NHẬP 6 MÓN BÁNH BÁN THẲNG 1-1 (HÌNH 36..41) TỪ XƯỞNG BÁNH
--    NCC-LOBANH -> PO-202612-BN01 (01-VT) -> STAGING (RETAIL_1_1 TK 156) -> KHO + BÁN 1-1
-- =============================================================================
DECLARE @Cakes TABLE (
    Code VARCHAR(20), Name NVARCHAR(150), Img NVARCHAR(255), Unit NVARCHAR(40),
    Qty DECIMAL(18,3), Reorder DECIMAL(18,3), NetCost DECIMAL(18,2), SellPrice DECIMAL(18,2), Descr NVARCHAR(500)
);

INSERT INTO @Cakes VALUES
    ('BN-36', N'Bánh Flan Cà Phê',               N'/mon/36 Bánh Flan Cà Phê.png',               N'Phần', 40, 5, 14000, 29000, N'Bánh flan trứng sữa mềm mịn phủ sốt cà phê phin đậm đà — hàng bán thẳng 1-1.'),
    ('BN-37', N'Bánh Bò Thốt Nốt Nướng',         N'/mon/37 Bánh Bò Thốt Nốt Nướng.png',         N'Cái',  35, 5, 16000, 32000, N'Bánh bò thốt nốt nướng rễ tre thơm lừng chuẩn vị An Giang — hàng bán thẳng 1-1.'),
    ('BN-38', N'Bánh Da Lợn Lá Dứa Đậu Xanh',    N'/mon/38 Bánh Da Lợn Lá Dứa Đậu Xanh.png',    N'Phần', 45, 5, 13000, 28000, N'Bánh da lợn dẻo thơm hương lá dứa xen kẽ nhân đậu xanh bùi béo — hàng bán thẳng 1-1.'),
    ('BN-39', N'Bánh Bông Lan Trứng Muối',       N'/mon/39 Bánh Bông Lan Trứng Muối.png',       N'Cái',  30, 5, 20000, 39000, N'Bánh bông lan mềm ẩm phủ sốt dầu trứng, chà bông và trứng muối — hàng bán thẳng 1-1.'),
    ('BN-40', N'Bánh Đậu Xanh Nướng Hội An',     N'/mon/40 Bánh Đậu Xanh Nướng Hội An.png',     N'Hộp',  50, 5, 18000, 35000, N'Bánh đậu xanh nướng giòn tan dùng kèm trà nóng — hàng bán thẳng 1-1.'),
    ('BN-41', N'Bánh Pía Sầu Riêng Đậu Xanh',    N'/mon/41 Bánh Pía Sầu Riêng Đậu Xanh.png',    N'Cái',  40, 5, 19000, 38000, N'Bánh pía Sóc Trăng nhân sầu riêng đậu xanh trứng muối thơm béo — hàng bán thẳng 1-1.');

DECLARE @cCode VARCHAR(20), @cName NVARCHAR(150), @cImg NVARCHAR(255), @cUnit NVARCHAR(40),
        @cQty DECIMAL(18,3), @cRe DECIMAL(18,3), @cCost DECIMAL(18,2), @cSell DECIMAL(18,2), @cDesc NVARCHAR(500);

DECLARE curC CURSOR LOCAL FAST_FORWARD FOR SELECT * FROM @Cakes;
OPEN curC;
FETCH NEXT FROM curC INTO @cCode, @cName, @cImg, @cUnit, @cQty, @cRe, @cCost, @cSell, @cDesc;
WHILE @@FETCH_STATUS = 0
BEGIN
    DECLARE @cProdId INT = (SELECT ProductId FROM dbo.Products WHERE ProductCode = @cCode);
    DECLARE @cVarId INT;
    IF @cProdId IS NULL
    BEGIN
        INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
        VALUES (@cCode, @cName, @CatBanh, @cDesc, @cImg, 1, 1, 'STANDARD', 1, 1, 1, 1, 1, 0, @cUnit, N'Hàng bán & Kho');
        SET @cProdId = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@cProdId, N'Tiêu chuẩn', @cSell, 1, @cQty, @cRe, @cCost);
        SET @cVarId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        UPDATE dbo.Products SET ProductName = @cName, CategoryId = @CatBanh, Description = @cDesc, ImageUrl = @cImg, IsActive = 1, CanBeSold = 1, CanBePurchased = 1, TrackInventory = 1, RequiresRecipe = 0, ShowOnWeb = 1, ShowOnPos = 1, Unit = @cUnit WHERE ProductId = @cProdId;
        SELECT TOP 1 @cVarId = VariantId FROM dbo.ProductVariants WHERE ProductId = @cProdId ORDER BY VariantId;
        UPDATE dbo.ProductVariants SET BasePrice = @cSell, CurrentStock = @cQty, ReorderLevel = @cRe, AverageCost = @cCost, IsActive = 1 WHERE VariantId = @cVarId;
    END

    IF @BranchId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.BranchInventory WHERE BranchId = @BranchId AND VariantId = @cVarId)
            UPDATE dbo.BranchInventory SET CurrentStock = @cQty, ReorderLevel = @cRe, AverageCost = @cCost, UpdatedAt = SYSDATETIME() WHERE BranchId = @BranchId AND VariantId = @cVarId;
        ELSE
            INSERT INTO dbo.BranchInventory (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt) VALUES (@BranchId, @cVarId, @cQty, @cRe, @cCost, SYSDATETIME());
    END

    FETCH NEXT FROM curC INTO @cCode, @cName, @cImg, @cUnit, @cQty, @cRe, @cCost, @cSell, @cDesc;
END
CLOSE curC; DEALLOCATE curC;

IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-BN01')
BEGIN
    DECLARE @SubBN DECIMAL(18,2) = (SELECT SUM(Qty * NetCost) FROM @Cakes);
    DECLARE @TaxBN DECIMAL(18,2) = ROUND(@SubBN * 0.08, 2);
    DECLARE @TotBN DECIMAL(18,2) = @SubBN + @TaxBN;

    INSERT INTO dbo.PurchaseOrders
        (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, CreatedBy, ReceivedAt,
         QuotedAt, ExpectedDeliveryDate, SupplierQuoteCode, InvoiceSerial, InvoiceNumber, InvoiceDate, InvoiceLookupCode, ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId)
    VALUES
        ('PO-202612-BN01', @SupBanh, NULL, 'Received', 'Paid', @SubBN, @TaxBN, @TotBN, @TotBN, N'Nhập 6 dòng bánh ngọt đặc sản bán thẳng 1-1 từ Xưởng Bánh Bến Thành', @AdminUserId, SYSDATETIME(),
         DATEADD(HOUR, -2, SYSDATETIME()), CAST(GETDATE() AS DATE), 'BG-BN-202601', '1C26TBN', '00000819', CAST(GETDATE() AS DATE), 'CQT-FIIN-BN01', 'PNK-202612-0004', N'Lê Văn Tám', '156', '331', @AdminUserId);
    DECLARE @PoBnId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.PurchaseOrderItems (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal)
    SELECT @PoBnId, pv.VariantId, c.Name, c.Unit, c.Qty, c.Qty, c.Qty, c.NetCost, @Vat8Id, 8, ROUND(c.Qty * c.NetCost, 2), ROUND(c.Qty * c.NetCost * 0.08, 2), ROUND(c.Qty * c.NetCost * 1.08, 2)
    FROM @Cakes c
    JOIN dbo.Products p ON p.ProductCode = c.Code
    JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId;

    INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, CreatedBy, Notes)
    VALUES (@PoBnId, @TotBN, 'BankTransfer', 'UNC-ACB-20261206-004', @AdminUserId, N'Thanh toán chuyển khoản lô 6 loại bánh bán thẳng 1-1');

    INSERT INTO dbo.IncomingStockQueue (PoItemId, TargetVariantId, AssignedKind, AccountCode, CategoryId, SellPrice, ReorderLevel, Status, ClassifiedBy, ClassifiedAt)
    SELECT poi.PoItemId, poi.VariantId, 'RETAIL_1_1', '156', @CatBanh, pv.BasePrice, pv.ReorderLevel, 'Stocked', @AdminUserId, SYSDATETIME()
    FROM dbo.PurchaseOrderItems poi JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId WHERE poi.PoId = @PoBnId;

    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    SELECT poi.VariantId, 'StockIn', poi.ReceivedQty, pv.CurrentStock, NULL, ISNULL(@AdminUserId, 1),
           N'Nhập kho hàng bán 1-1 từ PNK-202612-0004 (TK 156 · Giá vốn chưa VAT: ' + FORMAT(poi.UnitPrice, 'N0') + N'đ)', @BranchId
    FROM dbo.PurchaseOrderItems poi JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId WHERE poi.PoId = @PoBnId;
END

-- =============================================================================
-- 6. BƯỚC 3 QUY TRÌNH: TẠO 35 MÓN PHA CHẾ (HÌNH 01..35) + CÔNG THỨC ĐỊNH LƯỢNG ĐẦY ĐỦ
--    Mỗi món có 2 Size (Size M, Size L) -> 70 Variants, 100% gắn ProductRecipes
-- =============================================================================
DECLARE @vCafe INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-CAFE');
DECLARE @vArab INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-ARABICA');
DECLARE @vSua  INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-SUA');
DECLARE @vSTuoi INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-SUATUOI');
DECLARE @vKem  INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-KEMBEO');
DECLARE @vTrung INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-TRUNG');
DECLARE @vDua  INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-COTDUA');
DECLARE @vBo   INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-BO');
DECLARE @vSChua INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-SUACHUA');
DECLARE @vOolong INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-TRAOLONG');
DECLARE @vLai  INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-TRALAI');
DECLARE @vThai INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-TRATHAI');
DECLARE @vSiro INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-SIRO');
DECLARE @vTCay INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-TRAICAY');
DECLARE @vKMon INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-KHOAIMON');
DECLARE @vLy   INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'VT-LY');

-- Bảng danh sách 35 món pha chế kèm công thức 3 thành phần chính (+ 1 Ly tự động)
DECLARE @Drinks TABLE (
    Code VARCHAR(20), Name NVARCHAR(150), CatId INT, Img NVARCHAR(255),
    PriceM DECIMAL(18,2), PriceL DECIMAL(18,2), Descr NVARCHAR(500),
    Ing1 INT, Qty1M DECIMAL(18,3), Qty1L DECIMAL(18,3),
    Ing2 INT NULL, Qty2M DECIMAL(18,3), Qty2L DECIMAL(18,3),
    Ing3 INT NULL, Qty3M DECIMAL(18,3), Qty3L DECIMAL(18,3)
);

INSERT INTO @Drinks VALUES
-- CÀ PHÊ PHIN & ĐẶC SẢN (01..16)
('CF-01', N'Phin Đen Đá',                      @CatCafe, N'/mon/01 Phin Đen Đá.png',                    29000, 35000, N'Cà phê Robusta pha phin nguyên chất đậm vị Sài Gòn.',                    @vCafe, 25, 35, @vSiro, 10, 15, NULL, 0, 0),
('CF-02', N'Phin Sữa Đá Sài Gòn',              @CatCafe, N'/mon/02 Phin Sữa Đá Sả Sài Gòn.png',         32000, 39000, N'Cà phê phin đậm vị hòa quyện sữa đặc béo ngọt chuẩn Sài Gòn xưa.',       @vCafe, 25, 35, @vSua,  35, 45, NULL, 0, 0),
('CF-03', N'Bạc Xỉu Sài Gòn Xưa',              @CatCafe, N'/mon/03 Bạc Xỉu Sài Gòn Xưa.png',            35000, 42000, N'Sữa tươi và sữa đặc béo thơm điểm xuyết lớp cà phê phin dịu nhẹ.',      @vCafe, 15, 20, @vSua,  35, 45, @vSTuoi, 80, 110),
('CF-04', N'Cà Phê Vợt Kho Truyền Thống',      @CatCafe, N'/mon/04 Vợt Kho CF-PHIN-02.png',             35000, 42000, N'Cà phê pha vợt bằng siêu đất nung giữ trọn hương thơm mộc mạc.',        @vCafe, 28, 38, @vSiro, 10, 15, NULL, 0, 0),
('CF-05', N'Cà Phê Vợt Kho Sữa Đặc',           @CatCafe, N'/mon/05 Vợt Kho CF-PHIN-04.png',             38000, 45000, N'Cà phê vợt kho sánh đậm kết hợp sữa đặc thơm béo đậm đà.',               @vCafe, 28, 38, @vSua,  35, 45, NULL, 0, 0),
('CF-06', N'Cà Phê Đặc Sản Rang Mộc',          @CatCafe, N'/mon/06 CF-SPEC-01.png',                     42000, 49000, N'Arabica Cầu Đất rang mộc chiết xuất tinh tế, hậu vị ngọt thanh.',       @vArab, 22, 30, @vSiro, 8,  12, NULL, 0, 0),
('CF-07', N'Cà Phê Cold Brew Sài Gòn',         @CatCafe, N'/mon/07 CF-SPEC-04.png',                     45000, 52000, N'Ủ lạnh 18 giờ từ hạt Arabica đặc sản cho hương trái cây tươi mát.',     @vArab, 28, 38, @vSiro, 12, 18, NULL, 0, 0),
('CF-08', N'Cà Phê Muối Siêu Đất',             @CatCafe, N'/mon/08 Cà Phê Muối trong Siêu Đất.png',     45000, 52000, N'Cà phê siêu đất đậm đà phủ lớp kem muối đánh mịn mặn ngọt hài hòa.',    @vCafe, 25, 35, @vSua,  25, 35, @vKem, 40, 55),
('CF-09', N'Cà Phê Muối Phin Xưa',             @CatCafe, N'/mon/09 Cà Phê Muối Phin Xưa.png',           39000, 46000, N'Phin xưa pha cùng lớp kem sữa muối béo nhẹ đậm chất cố đô.',             @vCafe, 25, 35, @vSua,  25, 35, @vKem, 35, 50),
('CF-10', N'Cà Phê Trứng Đánh Bông',           @CatCafe, N'/mon/10 Cà Phê Trứng Đánh Bông.png',         45000, 52000, N'Lớp kem trứng gà đánh bông mịn béo ngậy trên nền phin nóng đậm.',        @vCafe, 25, 35, @vTrung, 1, 1.5, @vSua, 30, 40),
('CF-11', N'Cà Phê Cốt Dừa',                   @CatCafe, N'/mon/11 Cà Phê Cốt Dừa.png',                 45000, 52000, N'Cốt dừa Bến Tre xay đá tuyết béo thơm quyện cùng cà phê phin.',          @vCafe, 22, 30, @vDua,  60, 80, @vSua, 30, 40),
('CF-12', N'Cà Phê Bơ Tây Nguyên',             @CatCafe, N'/mon/12 Cà Phê Bơ Tây Nguyên.png',           49000, 56000, N'Bơ sáp Tây Nguyên xay sánh mịn hòa cùng shot cà phê thơm lừng.',         @vCafe, 20, 28, @vBo,   70, 95, @vSua, 35, 45),
('CF-13', N'Phin Hạnh Nhân',                   @CatCafe, N'/mon/13 Phin Hạnh Nhân.png',                 42000, 49000, N'Cà phê phin phối syrup hạnh nhân rang bùi béo độc đáo.',                 @vCafe, 22, 30, @vSiro, 25, 35, @vSTuoi, 70, 100),
('CF-14', N'Phin Kem Sữa Macchiato',           @CatCafe, N'/mon/14 Phin Kem Sữa Macchiato.png',         42000, 49000, N'Nền cà phê phin đậm đà phủ lớp kem sữa Macchiato sóng sánh.',            @vCafe, 22, 30, @vKem,  45, 60, @vSua, 25, 35),
('CF-15', N'Sữa Chua Cà Phê',                  @CatCafe, N'/mon/15 Sữa Chua Cà Phê.png',                45000, 52000, N'Sữa chua lên men chua thanh mát lạnh cân bằng vị đắng cà phê.',          @vCafe, 18, 25, @vSChua, 1, 1.5, @vSua, 25, 35),
('CF-16', N'Cà Phê Sữa Đá Xay',                @CatCafe, N'/mon/16 Cà Phê Sữa Đá Xay.png',              49000, 56000, N'Cà phê sữa xay tuyết mịn phủ kem tươi béo ngậy mát lạnh.',               @vCafe, 22, 30, @vSua,  35, 45, @vKem, 45, 60),

-- TRÀ TRÁI CÂY THANH MÁT (17..25)
('TR-17', N'Trà Sen Vàng Củ Năng',             @CatTraTraiCay, N'/mon/17 Trà Sen Vàng Cú Năng.png',     45000, 52000, N'Trà Oolong thanh nhẹ kết hợp hạt sen bùi, củ năng giòn và kem sữa.',     @vOolong, 10, 14, @vTCay, 45, 60, @vKem, 35, 45),
('TR-18', N'Trà Thạch Đào',                    @CatTraTraiCay, N'/mon/18 Trà Thạch Đào.png',            42000, 49000, N'Trà Lài ủ tươi cùng đào miếng giòn ngọt và thạch đào thơm mát.',          @vLai,    10, 14, @vTCay, 45, 60, @vSiro, 25, 35),
('TR-19', N'Trà Vải Hạt Chia',                 @CatTraTraiCay, N'/mon/19 Trà Vải Hạt Chia.png',         42000, 49000, N'Trà Lài hương vải thiều thanh ngọt kết hợp hạt chia giải nhiệt.',         @vLai,    10, 14, @vTCay, 45, 60, @vSiro, 20, 30),
('TR-20', N'Trà Oolong Nhãn Nhục',             @CatTraTraiCay, N'/mon/20 Trà Oolong Nhãn Nhục.png',     45000, 52000, N'Oolong Bảo Lộc dịu nhẹ hòa quyện vị ngọt thanh của nhãn nhục.',          @vOolong, 10, 14, @vTCay, 45, 60, @vSiro, 20, 28),
('TR-21', N'Trà Mãng Cầu Xiêm',                @CatTraTraiCay, N'/mon/21 Trà Măng Cầu Xiêm.png',        45000, 52000, N'Mãng cầu xiêm tươi dầm chua ngọt sảng khoái trên nền trà Lài.',           @vLai,    10, 14, @vTCay, 60, 80, @vSiro, 20, 30),
('TR-22', N'Trà Dâu Tằm Đà Lạt',               @CatTraTraiCay, N'/mon/22 Trà Dâu Tằm Đà Lạt.png',       45000, 52000, N'Mứt dâu tằm Đà Lạt ngâm đường phèn đỏ mọng hòa cùng trà Lài.',           @vLai,    10, 14, @vTCay, 55, 75, @vSiro, 20, 28),
('TR-23', N'Trà Ổi Hồng Xí Muội',              @CatTraTraiCay, N'/mon/23 Trà Ổi Hồng Hồng Xí Muội.png', 42000, 49000, N'Hương ổi hồng chín mọng quyện vị mặn ngọt xí muội kích thích vị giác.',   @vLai,    10, 14, @vTCay, 50, 70, @vSiro, 22, 30),
('TR-24', N'Trà Cam Sả Quế Mật Ong',           @CatTraTraiCay, N'/mon/24 Trà Cam Sả Quế Mật Ong.png',   45000, 52000, N'Trà Oolong ấm hương quế sả, cam vàng tươi và mật ong nguyên chất.',      @vOolong, 10, 14, @vTCay, 50, 70, @vSiro, 25, 35),
('TR-25', N'Trà Chanh Dây Hạt Đác',            @CatTraTraiCay, N'/mon/25 Trà Chanh Dây Hạt Đác.png',    45000, 52000, N'Chanh dây chua thanh kết hợp hạt đác rim dẻo giòn sần sật.',             @vLai,    10, 14, @vTCay, 55, 75, @vSiro, 22, 30),

-- TRÀ SỮA ĐẬM VỊ FIIN (26..35)
('TS-26', N'Trà Sữa Truyền Thống Fiin',        @CatTraSua, N'/mon/26 Trà Sữa Truyền Thống Fiin.png',       39000, 46000, N'Cốt trà đen ủ đậm vị hòa quyện sữa béo mịn chuẩn gu Fiin.',            @vOolong, 12, 16, @vSTuoi, 90, 120, @vSua,  30, 40),
('TS-27', N'Trà Sữa Trân Châu Đường Đen',      @CatTraSua, N'/mon/27 Trà Sữa Trân Châu Đường Đen.png',     45000, 52000, N'Sữa tươi và cốt trà hòa quyện syrup đường đen thơm nồng.',             @vOolong, 10, 14, @vSTuoi, 100, 130, @vSiro, 35, 45),
('TS-28', N'Trà Sữa Oolong Rang',              @CatTraSua, N'/mon/28 Trà Sữa Oolong Rang.png',             45000, 52000, N'Oolong rang khói đậm đà hậu vị dài, béo ngậy mà không ngán.',          @vOolong, 14, 18, @vSTuoi, 90, 120, @vKem,  30, 40),
('TS-29', N'Trà Sữa Thái Xanh',                @CatTraSua, N'/mon/29 Trà Sữa Thái Xanh.png',               39000, 46000, N'Trà Thái Xanh thơm lừng đặc trưng pha cùng sữa đặc béo ngọt.',         @vThai,   12, 16, @vSua,   35, 45,  @vSTuoi, 80, 110),
('TS-30', N'Trà Sữa Thái Đỏ',                  @CatTraSua, N'/mon/30 Trà Sữa Thái Đỏ.png',                 39000, 46000, N'Trà Thái Đỏ đậm vị truyền thống quyện sữa đặc sánh mịn.',              @vThai,   12, 16, @vSua,   35, 45,  @vSTuoi, 80, 110),
('TS-31', N'Trà Sữa Khoai Môn Thái',           @CatTraSua, N'/mon/31 Trà Sữa Thái Môn.png',                42000, 49000, N'Trà Thái pha cùng hương khoai môn tím thơm bùi bắt mắt.',              @vThai,   10, 14, @vKMon,  30, 40,  @vSTuoi, 90, 120),
('TS-32', N'Trà Sữa Khoai Môn Nghiền',         @CatTraSua, N'/mon/32 Trà Sữa Khoai Môn Nghiền.png',        46000, 54000, N'Khoai môn tươi nghiền dẻo mịn đánh cùng trà sữa Oolong thơm béo.',     @vOolong, 10, 14, @vKMon,  55, 75,  @vSTuoi, 90, 120),
('TS-33', N'Trà Sữa Gạo Rang Hàn Quốc',        @CatTraSua, N'/mon/33 Trà Sữa Gạo Rang Hàn Quốc.png',       45000, 52000, N'Hương gạo lứt rang thơm bùi dịu nhẹ kết hợp sữa tươi thanh trùng.',    @vOolong, 10, 14, @vKMon,  35, 45,  @vSTuoi, 100, 130),
('TS-34', N'Trà Sữa Bá Tước Kem Cheese',       @CatTraSua, N'/mon/34 Trà Sữa Bá Tước Kem Cheese.png',      48000, 55000, N'Trà Bá Tước hương cam Bergamot phủ lớp kem phô mai mặn béo mịn.',      @vOolong, 12, 16, @vSTuoi, 85, 115, @vKem,  45, 60),
('TS-35', N'Trà Sữa Socola Bạc Hà',            @CatTraSua, N'/mon/35 Trà Sữa Socola Bạc Hà.png',           46000, 54000, N'Socola đậm vị kết hợp syrup bạc hà the mát sảng khoái.',               @vKMon,   30, 40, @vSiro,  25, 35,  @vSTuoi, 100, 130);

DECLARE @dCode VARCHAR(20), @dName NVARCHAR(150), @dCat INT, @dImg NVARCHAR(255),
        @dPM DECIMAL(18,2), @dPL DECIMAL(18,2), @dDesc NVARCHAR(500),
        @i1 INT, @q1M DECIMAL(18,3), @q1L DECIMAL(18,3),
        @i2 INT, @q2M DECIMAL(18,3), @q2L DECIMAL(18,3),
        @i3 INT, @q3M DECIMAL(18,3), @q3L DECIMAL(18,3);

DECLARE curD CURSOR LOCAL FAST_FORWARD FOR SELECT * FROM @Drinks;
OPEN curD;
FETCH NEXT FROM curD INTO @dCode, @dName, @dCat, @dImg, @dPM, @dPL, @dDesc, @i1, @q1M, @q1L, @i2, @q2M, @q2L, @i3, @q3M, @q3L;
WHILE @@FETCH_STATUS = 0
BEGIN
    DECLARE @pId INT = (SELECT ProductId FROM dbo.Products WHERE ProductCode = @dCode);
    DECLARE @vM INT = NULL, @vL INT = NULL;

    IF @pId IS NULL
    BEGIN
        INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
        VALUES (@dCode, @dName, @dCat, @dDesc, @dImg, 1, 1, 'ASSEMBLED', 1, 1, 1, 0, 0, 1, N'Ly', N'Đồ uống pha chế');
        SET @pId = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@pId, N'Size M', @dPM, 1, 0, 0, 0);
        SET @vM = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@pId, N'Size L', @dPL, 1, 0, 0, 0);
        SET @vL = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        UPDATE dbo.Products SET ProductName = @dName, CategoryId = @dCat, Description = @dDesc, ImageUrl = @dImg, IsActive = 1, CanBeSold = 1, CanBePurchased = 0, TrackInventory = 0, RequiresRecipe = 1, ShowOnWeb = 1, ShowOnPos = 1, Unit = N'Ly' WHERE ProductId = @pId;
        SELECT TOP 1 @vM = VariantId FROM dbo.ProductVariants WHERE ProductId = @pId AND SizeName = N'Size M';
        SELECT TOP 1 @vL = VariantId FROM dbo.ProductVariants WHERE ProductId = @pId AND SizeName = N'Size L';
        IF @vM IS NOT NULL UPDATE dbo.ProductVariants SET BasePrice = @dPM, IsActive = 1 WHERE VariantId = @vM;
        IF @vL IS NOT NULL UPDATE dbo.ProductVariants SET BasePrice = @dPL, IsActive = 1 WHERE VariantId = @vL;
    END

    -- Gắn công thức định lượng 100% đầy đủ cho Size M & Size L
    IF @vM IS NOT NULL
    BEGIN
        DELETE FROM dbo.ProductRecipes WHERE VariantId = @vM;
        INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vM, @i1, @q1M);
        IF @i2 IS NOT NULL AND @q2M > 0 INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vM, @i2, @q2M);
        IF @i3 IS NOT NULL AND @q3M > 0 INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vM, @i3, @q3M);
        INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vM, @vLy, 1);
    END
    IF @vL IS NOT NULL
    BEGIN
        DELETE FROM dbo.ProductRecipes WHERE VariantId = @vL;
        INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vL, @i1, @q1L);
        IF @i2 IS NOT NULL AND @q2L > 0 INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vL, @i2, @q2L);
        IF @i3 IS NOT NULL AND @q3L > 0 INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vL, @i3, @q3L);
        INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity) VALUES (@vL, @vLy, 1);
    END

    FETCH NEXT FROM curD INTO @dCode, @dName, @dCat, @dImg, @dPM, @dPL, @dDesc, @i1, @q1M, @q1L, @i2, @q2M, @q2L, @i3, @q3M, @q3L;
END
CLOSE curD; DEALLOCATE curD;

-- =============================================================================
-- 7. TẠO 4 TÀI KHOẢN NHÂN VIÊN + PHÂN QUYỀN RBAC (2 NGƯỜI CÓ QUYỀN MÁY POS)
--    Mật khẩu chung tất cả tài khoản demo: Fiin@123 (sao chép hash chuẩn của admin)
-- =============================================================================
DECLARE @PwdHash VARCHAR(255), @PwdSalt VARCHAR(255);
SELECT TOP 1 @PwdHash = PasswordHash, @PwdSalt = PasswordSalt FROM dbo.Users WHERE Username = 'admin';

DECLARE @RoleStaff INT = (SELECT RoleId FROM dbo.Roles WHERE RoleName = 'Staff');
DECLARE @RoleCustom INT = (SELECT RoleId FROM dbo.Roles WHERE RoleName = 'Custom');

-- (1) thungan1 — Trần Thảo Vy — Thu ngân POS Quầy 01 (CN-Q1, FULL quyền POS, PIN: 1111)
DECLARE @U1 INT = (SELECT UserId FROM dbo.Users WHERE Username = 'thungan1');
IF @U1 IS NULL
BEGIN
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    VALUES ('thungan1', @PwdHash, @PwdSalt, N'Trần Thảo Vy', '0901112233', 'thungan1@fiin.vn', 1, 0, 1, SYSDATETIME());
    SET @U1 = CAST(SCOPE_IDENTITY() AS INT);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE UserId = @U1)
    INSERT INTO dbo.Employees (UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId, Status, ContractType, Gender, FullName, PhoneNumber, Note)
    VALUES (@U1, 'NVTN0001', N'Thu ngân quầy POS', CAST(GETDATE() AS DATE), 32000, @BranchId, 'active', 'full_time', 'female', N'Trần Thảo Vy', '0901112233', N'Nhân sự quầy POS Quận 1 — được cấp quyền bán hàng, đơn Online, mở/đóng ca và duyệt hủy');
IF NOT EXISTS (SELECT 1 FROM dbo.UserRoles WHERE UserId = @U1 AND RoleId = @RoleStaff)
    INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@U1, @RoleStaff);
-- Cấp thêm POS_OVERRIDE cho Thu ngân trưởng
MERGE dbo.UserPermissionOverrides AS tgt
USING (SELECT @U1 AS UserId, PermissionId FROM dbo.Permissions WHERE PermissionCode = 'POS_OVERRIDE') AS src
ON tgt.UserId = src.UserId AND tgt.PermissionId = src.PermissionId
WHEN MATCHED THEN UPDATE SET IsGranted = 1, UpdatedAt = SYSDATETIME(), UpdatedBy = @AdminUserId
WHEN NOT MATCHED THEN INSERT (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy) VALUES (src.UserId, src.PermissionId, 1, SYSDATETIME(), @AdminUserId);

-- (2) barista1 — Lê Quốc Bảo — Pha chế Barista (CN-Q1, quyền POS KDS + Bán hàng/Online, PIN: 2222)
DECLARE @U2 INT = (SELECT UserId FROM dbo.Users WHERE Username = 'barista1');
IF @U2 IS NULL
BEGIN
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    VALUES ('barista1', @PwdHash, @PwdSalt, N'Lê Quốc Bảo', '0902223344', 'barista1@fiin.vn', 1, 0, 1, SYSDATETIME());
    SET @U2 = CAST(SCOPE_IDENTITY() AS INT);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE UserId = @U2)
    INSERT INTO dbo.Employees (UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId, Status, ContractType, Gender, FullName, PhoneNumber, Note)
    VALUES (@U2, 'NVBR0002', N'Nhân viên Pha chế (Barista)', CAST(GETDATE() AS DATE), 30000, @BranchId, 'active', 'full_time', 'male', N'Lê Quốc Bảo', '0902223344', N'Nhân sự pha chế POS Quận 1 — được cấp quyền KDS, Bán hàng và Đơn Online');
IF NOT EXISTS (SELECT 1 FROM dbo.UserRoles WHERE UserId = @U2 AND RoleId = @RoleStaff)
    INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@U2, @RoleStaff);
-- Thu hồi POS_CA_SHIFT (Barista không đóng/mở két tiền)
MERGE dbo.UserPermissionOverrides AS tgt
USING (SELECT @U2 AS UserId, PermissionId FROM dbo.Permissions WHERE PermissionCode = 'POS_CA_SHIFT') AS src
ON tgt.UserId = src.UserId AND tgt.PermissionId = src.PermissionId
WHEN MATCHED THEN UPDATE SET IsGranted = 0, UpdatedAt = SYSDATETIME(), UpdatedBy = @AdminUserId
WHEN NOT MATCHED THEN INSERT (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy) VALUES (src.UserId, src.PermissionId, 0, SYSDATETIME(), @AdminUserId);

-- (3) thukho1 — Phạm Hoàng Long — Thủ kho & Thu mua ERP (KHÔNG có quyền POS)
DECLARE @U3 INT = (SELECT UserId FROM dbo.Users WHERE Username = 'thukho1');
IF @U3 IS NULL
BEGIN
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    VALUES ('thukho1', @PwdHash, @PwdSalt, N'Phạm Hoàng Long', '0903334455', 'thukho1@fiin.vn', 1, 0, 1, SYSDATETIME());
    SET @U3 = CAST(SCOPE_IDENTITY() AS INT);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE UserId = @U3)
    INSERT INTO dbo.Employees (UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId, Status, ContractType, Gender, FullName, PhoneNumber, Note)
    VALUES (@U3, 'NVTK0003', N'Thủ kho & Thu mua ERP', CAST(GETDATE() AS DATE), 38000, NULL, 'active', 'full_time', 'male', N'Phạm Hoàng Long', '0903334455', N'Chuyên trách Nhập hàng NCC, Phân loại kho, Kho tổng và Định mức vật tư');
IF NOT EXISTS (SELECT 1 FROM dbo.UserRoles WHERE UserId = @U3 AND RoleId = @RoleCustom)
    INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@U3, @RoleCustom);
MERGE dbo.UserPermissionOverrides AS tgt
USING (
    SELECT @U3 AS UserId, PermissionId
    FROM dbo.Permissions
    WHERE PermissionCode LIKE 'ERP_PURCHASE%' OR PermissionCode LIKE 'ERP_INV%' OR PermissionCode LIKE 'ERP_PRODUCTS%' OR PermissionCode = 'ERP_DASHBOARD'
) AS src
ON tgt.UserId = src.UserId AND tgt.PermissionId = src.PermissionId
WHEN MATCHED THEN UPDATE SET IsGranted = 1, UpdatedAt = SYSDATETIME(), UpdatedBy = @AdminUserId
WHEN NOT MATCHED THEN INSERT (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy) VALUES (src.UserId, src.PermissionId, 1, SYSDATETIME(), @AdminUserId);

-- (4) content1 — Nguyễn Ngọc Linh — Nhân viên CMS & CSKH CRM (KHÔNG có quyền POS)
DECLARE @U4 INT = (SELECT UserId FROM dbo.Users WHERE Username = 'content1');
IF @U4 IS NULL
BEGIN
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    VALUES ('content1', @PwdHash, @PwdSalt, N'Nguyễn Ngọc Linh', '0904445566', 'content1@fiin.vn', 1, 0, 1, SYSDATETIME());
    SET @U4 = CAST(SCOPE_IDENTITY() AS INT);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE UserId = @U4)
    INSERT INTO dbo.Employees (UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId, Status, ContractType, Gender, FullName, PhoneNumber, Note)
    VALUES (@U4, 'NVCM0004', N'Chuyên viên CMS & CSKH', CAST(GETDATE() AS DATE), 35000, NULL, 'active', 'full_time', 'female', N'Nguyễn Ngọc Linh', '0904445566', N'Chuyên trách nội dung Website CMS và chăm sóc khách hàng CRM');
IF NOT EXISTS (SELECT 1 FROM dbo.UserRoles WHERE UserId = @U4 AND RoleId = @RoleCustom)
    INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@U4, @RoleCustom);
MERGE dbo.UserPermissionOverrides AS tgt
USING (
    SELECT @U4 AS UserId, PermissionId
    FROM dbo.Permissions
    WHERE ModuleCode IN ('CMS', 'CRM')
) AS src
ON tgt.UserId = src.UserId AND tgt.PermissionId = src.PermissionId
WHEN MATCHED THEN UPDATE SET IsGranted = 1, UpdatedAt = SYSDATETIME(), UpdatedBy = @AdminUserId
WHEN NOT MATCHED THEN INSERT (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy) VALUES (src.UserId, src.PermissionId, 1, SYSDATETIME(), @AdminUserId);

-- =============================================================================
-- 8. ĐẢM BẢO 1 TÀI KHOẢN KHÁCH HÀNG CHUẨN (khachhang / Fiin@123)
-- =============================================================================
DECLARE @CustUid INT = (SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'khachhang');
IF @CustUid IS NULL
BEGIN
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    VALUES ('khachhang', @PwdHash, @PwdSalt, N'Nguyễn Minh Khôi', '0909888777', 'khachhang@fiin.vn', 1, 0, 1, SYSDATETIME());
    SET @CustUid = CAST(SCOPE_IDENTITY() AS INT);
    INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@CustUid, 10);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Customers WHERE UserId = @CustUid)
BEGIN
    INSERT INTO dbo.Customers (UserId, CustomerCode, DefaultAddress, MembershipTier, LoyaltyPoints, TotalOrders, TotalSpent, Gender, Notes, UpdatedAt)
    VALUES (@CustUid, 'KH-0001', N'88 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM', 'Standard', 0, 0, 0, N'Nam', N'Khách hàng thành viên demo đặt hàng Website', SYSDATETIME());
END

COMMIT TRAN;
GO
