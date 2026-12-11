-- =============================================================================
-- Migration 85: Fix Web Menu (4 result sets) + Fix POS Online Orders Sync
--               + Full-Column Logically-Ordered Demo Seed (No broken test items)
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- =============================================================================
-- 1. FIX dbo.sp_PUBLIC_GetMenu: Trả đủ 4 result sets (categories, products, variants, toppings)
--    đồng thời chặn sản phẩm thiếu danh mục, giá <= 0, hoặc đang Thiếu công thức (Cách 2)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMenu
AS
BEGIN
    SET NOCOUNT ON;

    -- Result Set 1: Categories đang hoạt động
    SELECT CategoryId, CategoryName, DisplayOrder
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY DisplayOrder ASC, CategoryId ASC;

    -- Result Set 2: Products đủ điều kiện hiển thị lên Web
    SELECT
        p.ProductId,
        p.CategoryId,
        c.CategoryName,
        p.ProductCode,
        p.ProductCode AS Sku,
        p.ProductName,
        p.Description,
        p.ImageUrl,
        p.Unit,
        p.IsActive AS IsAvailable,
        ISNULL(p.TrackInventory, 0) AS TrackInventory,
        ISNULL((
            SELECT MIN(pv.BasePrice)
            FROM dbo.ProductVariants pv
            WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1 AND pv.BasePrice > 0
        ), 0) AS BasePrice
    FROM dbo.Products p
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    WHERE p.IsActive = 1
      AND p.CanBeSold = 1
      AND ISNULL(p.ShowOnWeb, 1) = 1
      AND EXISTS (
          SELECT 1
          FROM dbo.ProductVariants pv
          WHERE pv.ProductId = p.ProductId
            AND pv.IsActive = 1
            AND pv.BasePrice > 0
            AND NOT (p.TrackInventory = 0 AND ISNULL(p.RequiresRecipe, 0) = 1 AND NOT EXISTS (
                SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.VariantId = pv.VariantId
            ))
      )
    ORDER BY c.DisplayOrder ASC, p.ProductId DESC;

    -- Result Set 3: Variants hợp lệ của các sản phẩm trên
    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        p.ProductCode AS Sku,
        pv.BasePrice,
        pv.BasePrice AS Price,
        pv.CurrentStock,
        p.TrackInventory
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    WHERE pv.IsActive = 1
      AND pv.BasePrice > 0
      AND p.IsActive = 1
      AND p.CanBeSold = 1
      AND ISNULL(p.ShowOnWeb, 1) = 1
      AND NOT (p.TrackInventory = 0 AND ISNULL(p.RequiresRecipe, 0) = 1 AND NOT EXISTS (
          SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.VariantId = pv.VariantId
      ))
    ORDER BY pv.ProductId, pv.BasePrice ASC, pv.VariantId ASC;

    -- Result Set 4: Toppings
    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId ASC;
END;
GO

-- =============================================================================
-- 2. FIX dbo.sp_Pos_GetOnlineOrders: Lấy đúng đơn Web (OnlineDelivery, OnlinePickUp, TakeAway)
--    kèm danh sách món đã đặt để POS hiển thị và phản hồi thật
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_Pos_GetOnlineOrders
    @BranchId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP 50
        o.OrderId,
        o.OrderCode,
        o.OrderType,
        o.OrderStatus,
        o.PaymentStatus,
        o.SubTotal,
        o.DiscountAmount,
        o.ShippingFee,
        o.TotalAmount,
        o.CancelReason,
        o.CreatedAt,
        ISNULL(u.FullName, N'Khách đặt Web') AS CustomerName,
        ISNULL(u.PhoneNumber, '') AS CustomerPhone,
        ISNULL((
            SELECT STRING_AGG(
                CAST(oi.Quantity AS NVARCHAR(10)) + N'x ' + oi.ProductName
                + CASE WHEN oi.SizeName <> N'Tiêu chuẩn' THEN N' (' + oi.SizeName + N')' ELSE N'' END
                + CASE WHEN NULLIF(LTRIM(RTRIM(oi.Notes)), N'') IS NOT NULL THEN N' [' + LTRIM(RTRIM(oi.Notes)) + N']' ELSE N'' END,
                N' || '
            )
            FROM dbo.OrderItems oi
            WHERE oi.OrderId = o.OrderId
        ), N'') AS ItemsSummary
    FROM dbo.Orders o
    LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
    LEFT JOIN dbo.Users u ON u.UserId = c.UserId
    WHERE o.OrderType IN ('OnlineDelivery', 'OnlinePickUp', 'TakeAway')
      AND (@BranchId IS NULL OR @BranchId <= 0 OR o.BranchId = @BranchId OR o.BranchId IS NULL)
    ORDER BY o.OrderId DESC;
END;
GO

-- =============================================================================
-- 3. NEW dbo.sp_POS_RespondOnlineOrder: POS phản hồi đơn Web (Duyệt / Thanh toán & Hoàn tất / Từ chối hoàn kho)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_RespondOnlineOrder
    @OrderId           INT,
    @Action            VARCHAR(20), -- 'Approve' | 'PayAndComplete' | 'Reject'
    @Reason            NVARCHAR(255) = NULL,
    @PerformedByUserId INT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @Status VARCHAR(20), @BranchId INT, @CustomerId INT, @Total DECIMAL(18,2), @PayStatus VARCHAR(20);
    SELECT
        @Status = OrderStatus,
        @BranchId = BranchId,
        @CustomerId = CustomerId,
        @Total = TotalAmount,
        @PayStatus = PaymentStatus
    FROM dbo.Orders WITH (UPDLOCK, HOLDLOCK)
    WHERE OrderId = @OrderId;

    IF @Status IS NULL
        THROW 52001, N'Không tìm thấy đơn hàng Online.', 1;

    IF @Action = 'Approve'
    BEGIN
        IF @Status NOT IN ('Pending', 'Confirmed')
            THROW 52002, N'Chỉ có thể duyệt đơn đang ở trạng thái Chờ duyệt.', 1;

        UPDATE dbo.Orders
        SET OrderStatus = 'Processing',
            UpdatedAt   = SYSDATETIME()
        WHERE OrderId = @OrderId;
    END
    ELSE IF @Action = 'PayAndComplete'
    BEGIN
        IF @Status = 'Cancelled'
            THROW 52003, N'Đơn hàng đã bị hủy, không thể xác nhận thanh toán.', 1;

        UPDATE dbo.Orders
        SET OrderStatus   = 'Completed',
            PaymentStatus = 'Paid',
            UpdatedAt     = SYSDATETIME()
        WHERE OrderId = @OrderId;

        IF @CustomerId IS NOT NULL AND @PayStatus <> 'Paid'
        BEGIN
            UPDATE dbo.Customers
            SET TotalOrders   = TotalOrders + 1,
                TotalSpent    = TotalSpent + @Total,
                LoyaltyPoints = LoyaltyPoints + CAST(FLOOR(@Total / 10000.0) AS INT),
                UpdatedAt     = SYSDATETIME()
            WHERE CustomerId = @CustomerId;
        END
    END
    ELSE IF @Action = 'Reject'
    BEGIN
        IF @Status IN ('Completed', 'Cancelled')
            THROW 52004, N'Đơn hàng đã hoàn tất hoặc đã hủy trước đó.', 1;

        UPDATE dbo.Orders
        SET OrderStatus  = 'Cancelled',
            CancelReason = ISNULL(NULLIF(LTRIM(RTRIM(@Reason)), N''), N'Quán từ chối đơn Online'),
            UpdatedAt    = SYSDATETIME()
        WHERE OrderId = @OrderId;

        -- Hoàn kho toàn bộ nguyên liệu & hàng bán 1-1 đã trừ lúc khách đặt Web
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId           = @OrderId,
            @BranchId          = @BranchId,
            @Direction         = 1,
            @PerformedByUserId = @PerformedByUserId,
            @Reason            = N'Hoàn kho POS từ chối đơn hàng Online';
    END
    ELSE
        THROW 52005, N'Hành động phản hồi không hợp lệ (Approve | PayAndComplete | Reject).', 1;

    COMMIT TRAN;

    SELECT OrderId, OrderCode, OrderStatus, PaymentStatus, CancelReason, TotalAmount, UpdatedAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO

-- =============================================================================
-- 4. FULL-COLUMN LOGICALLY-ORDERED DEMO SEED (Idempotent, KHÔNG tạo sản phẩm lỗi)
-- =============================================================================
BEGIN TRAN;

-- 4.1 Chi nhánh Trung tâm Quận 1 (IsCentralWarehouse = 1 để đồng bộ trực tiếp Kho chi nhánh <-> Kho tổng)
DECLARE @BranchId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE BranchCode = 'CN-Q1');
IF @BranchId IS NULL
BEGIN
    INSERT INTO dbo.Branches
        (BranchCode, BranchName, Address, PhoneNumber, IsActive, ParentBranchId, IsCentralWarehouse, Latitude, Longitude, AllowedRadiusMeters)
    VALUES
        ('CN-Q1', N'Cà Phê Fiin Quận 1 (Trung tâm)', N'128 Nguyễn Du, P. Bến Thành, Quận 1, TP.HCM', '02838221975', 1, NULL, 1, 10.774500, 106.696800, 150);
    SET @BranchId = CAST(SCOPE_IDENTITY() AS INT);
END

IF NOT EXISTS (SELECT 1 FROM dbo.BranchDeliverySettings WHERE BranchId = @BranchId)
BEGIN
    INSERT INTO dbo.BranchDeliverySettings
        (BranchId, IsDeliveryEnabled, MaxRadiusKm, BaseShippingFee, FeePerKm, FreeShipMinOrder, SupportedAreas, UpdatedAt)
    VALUES
        (@BranchId, 1, 10.0, 15000, 5000, 150000, N'Quận 1, Quận 3, Quận 4, Quận 5, Bình Thạnh', SYSDATETIME());
END

IF NOT EXISTS (SELECT 1 FROM dbo.PosStoreConfigs WHERE BranchId = @BranchId)
BEGIN
    INSERT INTO dbo.PosStoreConfigs
        (BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds, StoreTaxCode, InvoiceSeries, UpdatedAt)
    VALUES
        (@BranchId, 1, 1, 1, '0318999888', '1C26TFC', SYSDATETIME());
END

-- Khu vực bàn & 4 bàn mẫu
DECLARE @AreaId INT = (SELECT TOP 1 AreaId FROM dbo.DiningAreas WHERE BranchId = @BranchId AND AreaName = N'Tầng trệt');
IF @AreaId IS NULL
BEGIN
    INSERT INTO dbo.DiningAreas (BranchId, AreaName, DisplayOrder, IsActive)
    VALUES (@BranchId, N'Tầng trệt', 1, 1);
    SET @AreaId = CAST(SCOPE_IDENTITY() AS INT);
END

IF NOT EXISTS (SELECT 1 FROM dbo.DiningTables WHERE BranchId = @BranchId AND TableCode = 'B01')
    INSERT INTO dbo.DiningTables (AreaId, BranchId, TableCode, TableName, Capacity, TableStatus, IsActive)
    VALUES
        (@AreaId, @BranchId, 'B01', N'Bàn 01', 4, 'Available', 1),
        (@AreaId, @BranchId, 'B02', N'Bàn 02', 4, 'Available', 1),
        (@AreaId, @BranchId, 'B03', N'Bàn 03', 2, 'Available', 1),
        (@AreaId, @BranchId, 'B04', N'Bàn 04', 6, 'Available', 1);

-- Thiết bị POS quầy 01 (Mã kích hoạt sẵn: FIIN-2026)
DECLARE @TerminalId INT = (SELECT TOP 1 TerminalId FROM dbo.PosTerminals WHERE TerminalCode = 'POS-Q1-01');
IF @TerminalId IS NULL
BEGIN
    INSERT INTO dbo.PosTerminals
        (BranchId, TerminalCode, TerminalName, TerminalType, IsActive, ActivationCode, ActivationExpiresAt, DeviceLabel, PrinterMode, VietQrBankBin, VietQrAccountNo, VietQrAccountName)
    VALUES
        (@BranchId, 'POS-Q1-01', N'Quầy Thu Ngân 01 · Quận 1', 'Cashier', 1, 'FIIN-2026', DATEADD(DAY, 7, SYSDATETIME()), N'Máy POS Quầy 01', 'WebPrint', '970436', '0071009998888', N'CONG TY TNHH CA PHE FIIN');
    SET @TerminalId = CAST(SCOPE_IDENTITY() AS INT);
END

-- Ca bán hàng đang mở sẵn cho admin (UserId = 1)
DECLARE @AdminUserId INT = (SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin');
IF @AdminUserId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Shifts WHERE BranchId = @BranchId AND ShiftStatus = 'Open')
BEGIN
    INSERT INTO dbo.Shifts
        (CashierId, StartTime, StartingCash, TotalCashSales, ShiftStatus, Notes, BranchId, PosDeviceCode, TotalCashIn, TotalCashOut, ExpectedCash, TerminalId)
    VALUES
        (@AdminUserId, SYSDATETIME(), 2000000, 0, 'Open', N'Ca mở sẵn cho vận hành quầy POS Quận 1', @BranchId, 'POS-Q1-01', 0, 0, 2000000, @TerminalId);
END

-- 4.2 Toppings mẫu
IF NOT EXISTS (SELECT 1 FROM dbo.Toppings WHERE ToppingName = N'Trân châu trắng')
    INSERT INTO dbo.Toppings (ToppingName, Price, IsActive) VALUES (N'Trân châu trắng', 8000, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.Toppings WHERE ToppingName = N'Kem phô mai mặn')
    INSERT INTO dbo.Toppings (ToppingName, Price, IsActive) VALUES (N'Kem phô mai mặn', 12000, 1);

-- 4.3 Danh mục sản phẩm (2 danh mục chuẩn)
DECLARE @CatCoffee INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Cà phê pha chế');
IF @CatCoffee IS NULL
BEGIN
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Cà phê pha chế', 1, 1);
    SET @CatCoffee = CAST(SCOPE_IDENTITY() AS INT);
END

DECLARE @CatBakery INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Bánh & Đóng gói');
IF @CatBakery IS NULL
BEGIN
    INSERT INTO dbo.Categories (CategoryName, DisplayOrder, IsActive) VALUES (N'Bánh & Đóng gói', 2, 1);
    SET @CatBakery = CAST(SCOPE_IDENTITY() AS INT);
END

-- 4.4 Nhà cung cấp nền (dùng NCC đầu tiên hiện có hoặc tạo mới)
DECLARE @SupId INT = (SELECT TOP 1 SupplierId FROM dbo.Suppliers ORDER BY SupplierId ASC);
IF @SupId IS NULL
BEGIN
    INSERT INTO dbo.Suppliers
        (SupplierCode, SupplierName, CategoryGroup, ContactPerson, Phone, Email, Address, CurrentDebt, IsActive, TaxCode, BankName, BankAccountNo, BankAccountHolder)
    VALUES
        ('NCC-DALAT', N'Công ty TNHH Cà Phê Nguyên Chất Đà Lạt', N'Nguyên liệu', N'Anh Minh', '0909123456', 'kinhdoanh@caphedalat.vn', N'45 Trần Phú, TP. Đà Lạt, Lâm Đồng', 0, 1, '0312345678', N'Vietcombank', '0071001234567', N'CONG TY TNHH CA PHE NGUYEN CHAT DA LAT');
    SET @SupId = CAST(SCOPE_IDENTITY() AS INT);
END

-- 4.5 Nhập hàng chuẩn kế toán (1 PO hoàn chỉnh -> Mẫu 01-VT -> Thanh toán UNC -> Staging Stocked -> Kho tổng + Kho chi nhánh)
DECLARE @Vat8Id INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT8');
DECLARE @Vat10Id INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT10');

-- Tạo 3 Nguyên liệu/Vật tư + 1 Hàng bán 1-1 đầy đủ tất cả các trường cột
DECLARE @VarCafe INT, @VarSua INT, @VarLy INT, @VarBanh INT;

IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'NL-CAFE')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('NL-CAFE', N'Hạt cà phê Robusta rang mộc', NULL, N'Hạt Robusta nguyên chất dùng pha phin và espresso', NULL, 1, 0, 'STANDARD', 0, 0, 0, 1, 1, 0, N'Gram', N'Nguyên liệu pha chế');
    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (SCOPE_IDENTITY(), N'Tiêu chuẩn', 0, 1, 10000, 1000, 165);
END
SELECT @VarCafe = pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-CAFE';

IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'NL-SUA')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('NL-SUA', N'Sữa đặc có đường', NULL, N'Sữa đặc pha chế cà phê sữa Sài Gòn', NULL, 1, 0, 'STANDARD', 0, 0, 0, 1, 1, 0, N'Ml', N'Nguyên liệu pha chế');
    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (SCOPE_IDENTITY(), N'Tiêu chuẩn', 0, 1, 10000, 1000, 45);
END
SELECT @VarSua = pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-SUA';

IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'VT-LY')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('VT-LY', N'Ly nhựa Fiin kèm nắp và ống hút', NULL, N'Bộ ly nhựa in logo Cà Phê Fiin mang đi', NULL, 1, 0, 'STANDARD', 0, 0, 0, 1, 1, 0, N'Cái', N'Vật tư & Bao bì');
    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (SCOPE_IDENTITY(), N'Tiêu chuẩn', 0, 1, 500, 50, 1800);
END
SELECT @VarLy = pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'VT-LY';

IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'SP-BANH')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('SP-BANH', N'Bánh quy bơ hộp thiếc Fiin', @CatBakery, N'Bánh quy bơ thơm giòn đóng hộp thiếc 200g — hàng bán thẳng 1-1 trừ tồn kho trực tiếp.', '/assets/images/menu/banh-quy-bo.jpg', 1, 0, 'STANDARD', 1, 1, 1, 1, 1, 0, N'Hộp', N'Hàng bán & Kho');
    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (SCOPE_IDENTITY(), N'Hộp 200g', 85000, 1, 40, 5, 45000);
END
SELECT @VarBanh = pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'SP-BANH';

-- Đồng bộ tồn kho vào BranchInventory của CN-Q1 + ghi Sổ cái kho StockIn từ PNK mẫu
IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = 'PO-202612-0001')
BEGIN
    -- SubTotal = 10000*165 (1,650,000) + 10000*45 (450,000) + 500*1800 (900,000) + 40*45000 (1,800,000) = 4,800,000
    -- Tax = (1,650,000 + 450,000 + 900,000)*8% (240,000) + 1,800,000*10% (180,000) = 420,000 -> Total = 5,220,000 (>= 5tr -> BankTransfer UNC)
    INSERT INTO dbo.PurchaseOrders
        (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, CreatedBy, ReceivedAt,
         QuotedAt, ExpectedDeliveryDate, SupplierQuoteCode, InvoiceSerial, InvoiceNumber, InvoiceDate, InvoiceLookupCode, ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId)
    VALUES
        ('PO-202612-0001', @SupId, NULL, 'Received', 'Paid', 4800000, 420000, 5220000, 5220000, N'Đơn nhập hàng khai trương đầy đủ nguyên liệu và hàng bán thẳng 1-1', @AdminUserId, SYSDATETIME(),
         DATEADD(HOUR, -3, SYSDATETIME()), CAST(GETDATE() AS DATE), 'BG-DL-202601', '1C26TAA', '00001888', CAST(GETDATE() AS DATE), 'CQT-FIIN-20261206', 'PNK-202612-0001', N'Nguyễn Văn Giao', '152', '331', @AdminUserId);

    DECLARE @DemoPoId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.PurchaseOrderItems
        (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal)
    VALUES
        (@DemoPoId, @VarCafe, N'Hạt cà phê Robusta rang mộc', N'Gram', 10000, 10000, 10000, 165, @Vat8Id, 8, 1650000, 132000, 1782000),
        (@DemoPoId, @VarSua,  N'Sữa đặc có đường', N'Ml', 10000, 10000, 10000, 45, @Vat8Id, 8, 450000, 36000, 486000),
        (@DemoPoId, @VarLy,   N'Ly nhựa Fiin kèm nắp và ống hút', N'Cái', 500, 500, 500, 1800, @Vat8Id, 8, 900000, 72000, 972000),
        (@DemoPoId, @VarBanh, N'Bánh quy bơ hộp thiếc Fiin', N'Hộp', 40, 40, 40, 45000, @Vat10Id, 10, 1800000, 180000, 1980000);

    INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, CreatedBy, Notes)
    VALUES (@DemoPoId, 5220000, 'BankTransfer', 'UNC-VCB-20261206-001', @AdminUserId, N'Thanh toán chuyển khoản đủ hóa đơn >= 5 triệu theo Luật GTGT 48/2024');

    INSERT INTO dbo.IncomingStockQueue
        (PoItemId, TargetVariantId, AssignedKind, AccountCode, CategoryId, SellPrice, ReorderLevel, Status, ClassifiedBy, ClassifiedAt)
    SELECT
        poi.PoItemId,
        poi.VariantId,
        CASE poi.VariantId
            WHEN @VarBanh THEN 'RETAIL_1_1'
            WHEN @VarLy   THEN 'SUPPLY'
            ELSE 'MATERIAL'
        END,
        CASE poi.VariantId
            WHEN @VarBanh THEN '156'
            WHEN @VarLy   THEN '153'
            ELSE '152'
        END,
        CASE WHEN poi.VariantId = @VarBanh THEN @CatBakery ELSE NULL END,
        CASE WHEN poi.VariantId = @VarBanh THEN 85000 ELSE NULL END,
        CASE poi.VariantId WHEN @VarBanh THEN 5 WHEN @VarLy THEN 50 ELSE 1000 END,
        'Stocked',
        @AdminUserId,
        SYSDATETIME()
    FROM dbo.PurchaseOrderItems poi
    WHERE poi.PoId = @DemoPoId;

    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    VALUES
        (@VarCafe, 'StockIn', 10000, 10000, NULL, ISNULL(@AdminUserId, 1), N'Nhập kho chính thức từ PNK-202612-0001 (TK 152 · Giá vốn chưa VAT: 165đ)', @BranchId),
        (@VarSua,  'StockIn', 10000, 10000, NULL, ISNULL(@AdminUserId, 1), N'Nhập kho chính thức từ PNK-202612-0001 (TK 152 · Giá vốn chưa VAT: 45đ)', @BranchId),
        (@VarLy,   'StockIn', 500,   500,   NULL, ISNULL(@AdminUserId, 1), N'Nhập kho chính thức từ PNK-202612-0001 (TK 153 · Giá vốn chưa VAT: 1.800đ)', @BranchId),
        (@VarBanh, 'StockIn', 40,    40,    NULL, ISNULL(@AdminUserId, 1), N'Nhập kho chính thức từ PNK-202612-0001 (TK 156 · Giá vốn chưa VAT: 45.000đ)', @BranchId);
END

-- Đồng bộ tồn sang BranchInventory cho CN-Q1
INSERT INTO dbo.BranchInventory (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt)
SELECT @BranchId, pv.VariantId, pv.CurrentStock, pv.ReorderLevel, pv.AverageCost, SYSDATETIME()
FROM dbo.ProductVariants pv
JOIN dbo.Products p ON p.ProductId = pv.ProductId
WHERE p.TrackInventory = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.BranchInventory bi WHERE bi.BranchId = @BranchId AND bi.VariantId = pv.VariantId);

-- 4.6 Tạo 2 Món pha chế hoàn chỉnh (đủ Danh mục + Giá bán + Công thức định lượng cho TẤT CẢ Size)
IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'SP-CFSD')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('SP-CFSD', N'Cà phê sữa đá Sài Gòn', @CatCoffee, N'Cà phê phin Robusta đậm vị hòa quyện sữa đặc béo ngậy chuẩn gu Sài Gòn.', '/assets/images/menu/ca-phe-sua-da.jpg', 1, 1, 'ASSEMBLED', 1, 1, 1, 0, 0, 1, N'Ly', N'Đồ uống pha chế');
    DECLARE @ProdCfsd INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (@ProdCfsd, N'Size M', 29000, 1, 0, 0, 0);
    DECLARE @VarCfsdM INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (@ProdCfsd, N'Size L', 35000, 1, 0, 0, 0);
    DECLARE @VarCfsdL INT = CAST(SCOPE_IDENTITY() AS INT);

    -- Định mức đầy đủ: Size M (25g CF + 30ml Sữa + 1 Ly) | Size L (35g CF + 45ml Sữa + 1 Ly)
    INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity)
    VALUES
        (@VarCfsdM, @VarCafe, 25),
        (@VarCfsdM, @VarSua,  30),
        (@VarCfsdM, @VarLy,   1),
        (@VarCfsdL, @VarCafe, 35),
        (@VarCfsdL, @VarSua,  45),
        (@VarCfsdL, @VarLy,   1);
END

IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = 'SP-CFDD')
BEGIN
    INSERT INTO dbo.Products (ProductCode, ProductName, CategoryId, Description, ImageUrl, IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup)
    VALUES ('SP-CFDD', N'Cà phê đen đá truyền thống', @CatCoffee, N'Cà phê phin nguyên chất chiết xuất chậm, hậu vị ngọt thanh.', '/assets/images/menu/ca-phe-den-da.jpg', 1, 1, 'ASSEMBLED', 1, 1, 1, 0, 0, 1, N'Ly', N'Đồ uống pha chế');
    DECLARE @ProdCfdd INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (@ProdCfdd, N'Size M', 25000, 1, 0, 0, 0);
    DECLARE @VarCfddM INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
    VALUES (@ProdCfdd, N'Size L', 31000, 1, 0, 0, 0);
    DECLARE @VarCfddL INT = CAST(SCOPE_IDENTITY() AS INT);

    -- Định mức đầy đủ: Size M (25g CF + 1 Ly) | Size L (35g CF + 1 Ly)
    INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity)
    VALUES
        (@VarCfddM, @VarCafe, 25),
        (@VarCfddM, @VarLy,   1),
        (@VarCfddL, @VarCafe, 35),
        (@VarCfddL, @VarLy,   1);
END

COMMIT TRAN;
GO
