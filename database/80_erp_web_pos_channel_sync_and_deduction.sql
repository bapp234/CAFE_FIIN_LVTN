-- ============================================================================
-- MIGRATION 80: ĐỒNG BỘ KÊNH BÁN (WEB & POS) + TỰ ĐỘNG TRỪ/HOÀN KHO 3 KIỂU SẢN PHẨM
--   - Web đặt món: lọc ShowOnWeb = 1 + trả ProductType & MaxSellableQty
--   - Máy POS:     lọc ShowOnPos = 1 + trả ProductType & MaxSellableQty theo Chi nhánh
--   - Trừ / Hoàn kho tự động cho cả STANDARD | ASSEMBLED | COMBO qua fn_ERP_ExpandVariantDeduction
-- Database: [CoffeeShopDB] (SQL Server, 3NF, Single Source of Truth)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- ============================================================================
-- 1. SP DÙNG CHUNG: Áp dụng trừ kho (-1) hoặc hoàn kho (+1) cho 1 đơn hàng
--    Tự động bung định mức cả 3 kiểu STANDARD | ASSEMBLED | COMBO + ghi sổ cái InventoryTransactions
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ApplyOrderInventoryDelta
    @OrderId           INT,
    @BranchId          INT = NULL,
    @Direction         INT = -1, -- -1 = Xuất kho bán hàng, +1 = Hoàn kho hủy/trả
    @PerformedByUserId INT = 1,
    @Reason            NVARCHAR(255) = NULL,
    @OnlyNonPerishable BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EffectiveBranchId INT = @BranchId;
    IF @EffectiveBranchId IS NULL OR @EffectiveBranchId <= 0
    BEGIN
        SELECT TOP 1 @EffectiveBranchId = BranchId
        FROM dbo.Branches
        ORDER BY CASE WHEN IsCentralWarehouse = 1 THEN 1 ELSE 0 END, BranchId ASC;
    END

    DECLARE @ActorId INT = ISNULL(NULLIF(@PerformedByUserId, 0), (SELECT TOP 1 UserId FROM dbo.Users ORDER BY UserId ASC));
    DECLARE @TxType VARCHAR(20) = CASE WHEN @Direction < 0 THEN 'OrderDeduct' ELSE 'Adjustment' END;
    DECLARE @TxNote NVARCHAR(255) = ISNULL(@Reason, CASE WHEN @Direction < 0 THEN N'Xuất kho tự động theo đơn hàng' ELSE N'Hoàn kho hủy/trả đơn hàng' END);

    CREATE TABLE #DeltaItems
    (
        IngredientId INT PRIMARY KEY,
        DeltaQty     DECIMAL(18,3) NOT NULL
    );

    INSERT INTO #DeltaItems (IngredientId, DeltaQty)
    SELECT
        d.IngredientId,
        SUM(d.TotalDeductQty) * @Direction AS DeltaQty
    FROM dbo.OrderItems oi
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    CROSS APPLY dbo.fn_ERP_ExpandVariantDeduction(oi.VariantId, oi.Quantity) d
    WHERE oi.OrderId = @OrderId
      AND ISNULL(oi.KdsStatus, '') <> 'Voided'
      AND (@OnlyNonPerishable = 0 OR ISNULL(p.IsPerishable, 0) = 0)
    GROUP BY d.IngredientId
    HAVING SUM(d.TotalDeductQty) > 0;

    IF NOT EXISTS (SELECT 1 FROM #DeltaItems)
    BEGIN
        DROP TABLE #DeltaItems;
        RETURN;
    END

    -- Cập nhật kho chi nhánh (nếu có chi nhánh) + ghi sổ cái InventoryTransactions
    IF @EffectiveBranchId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @EffectiveBranchId)
    BEGIN
        -- Đảm bảo dòng BranchInventory tồn tại cho các mã kho phát sinh
        INSERT INTO dbo.BranchInventory (BranchId, IngredientId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt)
        SELECT @EffectiveBranchId, di.IngredientId, 0, i.ReorderLevel, i.AverageCost, SYSDATETIME()
        FROM #DeltaItems di
        INNER JOIN dbo.Ingredients i ON i.IngredientId = di.IngredientId
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.BranchInventory bi
            WHERE bi.BranchId = @EffectiveBranchId AND bi.IngredientId = di.IngredientId
        );

        UPDATE bi
        SET bi.CurrentStock = CASE WHEN bi.CurrentStock + di.DeltaQty < 0 THEN 0 ELSE bi.CurrentStock + di.DeltaQty END,
            bi.UpdatedAt = SYSDATETIME()
        FROM dbo.BranchInventory bi
        INNER JOIN #DeltaItems di ON di.IngredientId = bi.IngredientId
        WHERE bi.BranchId = @EffectiveBranchId;

        -- Nếu chi nhánh chính là Kho Tổng thì đồng bộ luôn cột CurrentStock trên dbo.Ingredients
        IF EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @EffectiveBranchId AND IsCentralWarehouse = 1)
        BEGIN
            UPDATE i
            SET i.CurrentStock = bi.CurrentStock
            FROM dbo.Ingredients i
            INNER JOIN dbo.BranchInventory bi ON bi.IngredientId = i.IngredientId AND bi.BranchId = @EffectiveBranchId
            INNER JOIN #DeltaItems di ON di.IngredientId = i.IngredientId;
        END

        INSERT INTO dbo.InventoryTransactions (IngredientId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT
            di.IngredientId,
            @TxType,
            ABS(di.DeltaQty),
            bi.CurrentStock,
            @OrderId,
            @ActorId,
            SYSDATETIME(),
            @TxNote,
            @EffectiveBranchId
        FROM #DeltaItems di
        INNER JOIN dbo.BranchInventory bi ON bi.IngredientId = di.IngredientId AND bi.BranchId = @EffectiveBranchId;
    END
    ELSE
    BEGIN
        -- Trường hợp hệ thống chưa tạo chi nhánh nào -> trừ trực tiếp trên Kho Tổng (dbo.Ingredients)
        UPDATE i
        SET i.CurrentStock = CASE WHEN i.CurrentStock + di.DeltaQty < 0 THEN 0 ELSE i.CurrentStock + di.DeltaQty END
        FROM dbo.Ingredients i
        INNER JOIN #DeltaItems di ON di.IngredientId = i.IngredientId;

        INSERT INTO dbo.InventoryTransactions (IngredientId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT
            di.IngredientId,
            @TxType,
            ABS(di.DeltaQty),
            i.CurrentStock,
            @OrderId,
            @ActorId,
            SYSDATETIME(),
            @TxNote,
            NULL
        FROM #DeltaItems di
        INNER JOIN dbo.Ingredients i ON i.IngredientId = di.IngredientId;
    END

    DROP TABLE #DeltaItems;
END;
GO

-- ============================================================================
-- 2. WEB ĐẶT MÓN: dbo.sp_PUBLIC_GetMenu (lọc ShowOnWeb = 1 + trả ProductType & MaxSellableQty)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMenu
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        CategoryId,
        ParentCategoryId,
        CategoryName,
        DisplayOrder,
        DisplayOrder AS SortOrder
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY DisplayOrder ASC, CategoryId ASC;

    SELECT
        p.ProductId,
        p.CategoryId,
        ISNULL(c.CategoryName, N'Khác') AS CategoryName,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.[Description],
        p.ImageUrl,
        ISNULL((SELECT MIN(pv.BasePrice) FROM dbo.ProductVariants pv WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1), 0) AS BasePrice
    FROM dbo.Products p
    LEFT JOIN dbo.Categories c ON c.CategoryId = p.CategoryId
    WHERE p.IsActive = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
    ORDER BY p.ProductId ASC;

    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        pv.BasePrice,
        va.MaxSellableQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(NULL) va ON va.VariantId = pv.VariantId
    WHERE pv.IsActive = 1
      AND p.IsActive = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
    ORDER BY pv.ProductId ASC, pv.BasePrice ASC;

    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId ASC;
END;
GO

-- ============================================================================
-- 3. MÁY POS: dbo.sp_POS_GetBootstrap (lọc ShowOnPos = 1 + ProductType & MaxSellableQty)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetBootstrap
    @BranchId     INT,
    @TerminalCode VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT *
    INTO #ActiveTables
    FROM dbo.fn_POS_GetTableStatus(@BranchId);

    -- Result 1: Thông tin Chi nhánh + Terminal + Cấu hình quầy
    SELECT TOP 1
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address AS BranchAddress,
        t.TerminalId,
        t.TerminalCode,
        t.TerminalName,
        ISNULL(c.EnableFloorMap, 1)          AS EnableFloorMap,
        ISNULL(c.AllowMultiOrderPerTable, 1) AS AllowMultiOrderPerTable,
        ISNULL(c.EnableKds, 1)               AS EnableKds,
        ISNULL(c.StoreTaxCode, '0316891975') AS StoreTaxCode,
        ISNULL(c.InvoiceSeries, '1C26TFC')   AS InvoiceSeries
    FROM dbo.Branches b
    LEFT JOIN dbo.PosStoreConfigs c ON c.BranchId = b.BranchId
    LEFT JOIN dbo.PosTerminals t
        ON t.BranchId = b.BranchId
       AND t.IsActive = 1
       AND (@TerminalCode IS NULL OR t.TerminalCode = @TerminalCode)
    WHERE b.BranchId = @BranchId
    ORDER BY CASE WHEN t.TerminalCode = @TerminalCode THEN 0 ELSE 1 END, t.TerminalId;

    -- Result 2: Ca đang mở của Chi nhánh / Terminal
    DECLARE @OpenShiftId INT;
    SELECT TOP 1 @OpenShiftId = s.ShiftId
    FROM dbo.Shifts s
    LEFT JOIN dbo.PosTerminals t ON t.TerminalId = s.TerminalId
    WHERE s.BranchId = @BranchId
      AND s.ShiftStatus = 'Open'
      AND (@TerminalCode IS NULL OR t.TerminalCode = @TerminalCode OR s.PosDeviceCode = @TerminalCode)
    ORDER BY s.StartTime DESC;

    SELECT
        f.*,
        u.FullName AS CashierName
    FROM dbo.fn_POS_GetShiftCashSummary(@OpenShiftId) f
    INNER JOIN dbo.Users u ON u.UserId = f.CashierId;

    -- Result 3: Khu vực bàn của Chi nhánh
    SELECT AreaId, AreaName, DisplayOrder
    FROM dbo.DiningAreas
    WHERE BranchId = @BranchId AND IsActive = 1
    ORDER BY DisplayOrder, AreaId;

    -- Result 4: Danh sách thẻ bàn
    SELECT TableId, AreaId, AreaName, TableCode, TableName,
           ActiveOrderCount, WaitingHandoffCount, ActiveTotalAmount, EarliestOpenedAt, LiveStatus
    FROM #ActiveTables
    ORDER BY AreaId, TableCode;

    -- Result 5: Thuế suất mặc định
    SELECT TOP 1 TaxRateId, TaxCode, TaxName, RatePercent, IsTaxInclusive
    FROM dbo.TaxRates
    WHERE IsActive = 1
      AND EffectiveFrom <= CAST(SYSDATETIME() AS DATE)
      AND (EffectiveTo IS NULL OR EffectiveTo >= CAST(SYSDATETIME() AS DATE))
    ORDER BY IsDefault DESC, TaxRateId ASC;

    -- Result 6: Danh mục sản phẩm (ERP)
    SELECT CategoryId, CategoryName
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY DisplayOrder, CategoryId;

    -- Result 7: Sản phẩm đang bán trên POS (ShowOnPos = 1)
    SELECT
        p.ProductId,
        ISNULL(p.CategoryId, 0) AS CategoryId,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.ImageUrl,
        p.IsPerishable
    FROM dbo.Products p
    WHERE p.IsActive = 1
      AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY p.ProductId;

    -- Result 8: Biến thể / Size & Giá bán + Số lượng tối đa bán được theo kho chi nhánh
    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        pv.BasePrice,
        va.MaxSellableQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(@BranchId) va ON va.VariantId = pv.VariantId
    WHERE pv.IsActive = 1
      AND p.IsActive = 1
      AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY pv.ProductId, pv.BasePrice;

    -- Result 9: Topping
    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId;

    -- Result 10: Khách hàng tích điểm
    SELECT TOP 100
        c.CustomerId,
        u.FullName,
        ISNULL(u.PhoneNumber, '') AS PhoneNumber,
        c.LoyaltyPoints
    FROM dbo.Customers c
    INNER JOIN dbo.Users u ON u.UserId = c.UserId
    WHERE u.IsActive = 1
    ORDER BY c.LoyaltyPoints DESC, c.CustomerId;

    -- Result 11: Mã giảm giá còn hiệu lực
    SELECT
        VoucherCode,
        VoucherName,
        DiscountType,
        DiscountValue,
        MinOrderAmount
    FROM dbo.Vouchers
    WHERE IsActive = 1
      AND StartAt <= SYSDATETIME()
      AND EndAt >= SYSDATETIME()
      AND (UsageLimit IS NULL OR UsedCount < UsageLimit)
    ORDER BY VoucherId;
END;
GO

-- ============================================================================
-- 4. MÁY POS OFFLINE SNAPSHOT: dbo.sp_Pos_PullCatalog (lọc ShowOnPos = 1 + tự báo hết hàng theo tồn kho)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_Pos_PullCatalog
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT BranchId, BranchCode, BranchName, Address, PhoneNumber, Latitude, Longitude, AllowedRadiusMeters
    FROM dbo.Branches
    WHERE BranchId = @BranchId;

    SELECT CategoryId, CategoryName
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY CategoryId;

    SELECT
        p.ProductId,
        p.CategoryId,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.ImageUrl,
        p.IsPerishable,
        pv.VariantId,
        pv.SizeName,
        pv.BasePrice,
        va.MaxSellableQty,
        CASE
            WHEN ISNULL(bps.IsSoldOut, 0) = 1 OR (va.MaxSellableQty IS NOT NULL AND va.MaxSellableQty <= 0) THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
        END AS IsSoldOut
    FROM dbo.Products p
    INNER JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId AND pv.IsActive = 1
    LEFT JOIN dbo.BranchProductStatus bps ON bps.BranchId = @BranchId AND bps.ProductId = p.ProductId
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(@BranchId) va ON va.VariantId = pv.VariantId
    WHERE p.IsActive = 1
      AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY p.CategoryId, p.ProductName, pv.BasePrice;

    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingName;

    SELECT AreaId, BranchId, AreaName, DisplayOrder
    FROM dbo.DiningAreas
    WHERE BranchId = @BranchId AND IsActive = 1
    ORDER BY DisplayOrder, AreaId;

    SELECT TableId, AreaId, BranchId, TableCode, TableName, Capacity, TableStatus, CurrentOrderId
    FROM dbo.DiningTables
    WHERE BranchId = @BranchId AND IsActive = 1
    ORDER BY AreaId, TableCode;

    SELECT UserId, Username, FullName, ManagerPinHash
    FROM dbo.Users
    WHERE IsActive = 1 AND ManagerPinHash IS NOT NULL;
END;
GO

-- ============================================================================
-- 5. THANH TOÁN POS: dbo.sp_POS_CheckoutOrder (thêm bước trừ kho tự động 3 kiểu SP)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_CheckoutOrder
    @BranchId        INT,
    @ShiftId         INT,
    @CashierId       INT,
    @OrderType       VARCHAR(20),
    @DiningTableId   INT          = NULL,
    @CustomerId      INT          = NULL,
    @VoucherCode     VARCHAR(50)  = NULL,
    @SubTotal        DECIMAL(18,0),
    @DiscountAmount  DECIMAL(18,0) = 0,
    @RoundingAmount  DECIMAL(18,0) = 0,
    @TotalAmount     DECIMAL(18,0),
    @CashAmount      DECIMAL(18,0) = 0,
    @VietQrAmount    DECIMAL(18,0) = 0,
    @ItemsJson       NVARCHAR(MAX),
    @BuyerTaxCode    VARCHAR(20)   = NULL,
    @BuyerName       NVARCHAR(200) = NULL,
    @BuyerAddress    NVARCHAR(300) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @TotalAmount < 0 OR (@CashAmount + @VietQrAmount) < @TotalAmount
    BEGIN
        RAISERROR(N'Số tiền thanh toán không đủ cho tổng hóa đơn.', 16, 1);
        RETURN;
    END;

    BEGIN TRAN;

    SELECT
        VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        IcePercent, SugarPercent, Notes
    INTO #OrderItems
    FROM OPENJSON(@ItemsJson)
    WITH (
        VariantId    INT           '$.variantId',
        ProductName  NVARCHAR(200) '$.productName',
        SizeName     NVARCHAR(50)  '$.sizeName',
        UnitPrice    DECIMAL(18,0) '$.unitPrice',
        Quantity     INT           '$.quantity',
        TotalPrice   DECIMAL(18,0) '$.totalPrice',
        IcePercent   TINYINT       '$.icePercent',
        SugarPercent TINYINT       '$.sugarPercent',
        Notes        NVARCHAR(300) '$.notes'
    );

    IF NOT EXISTS (SELECT 1 FROM #OrderItems)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Đơn hàng phải có ít nhất 1 sản phẩm.', 16, 1);
        RETURN;
    END;

    DECLARE @TaxRateId INT, @VatRate DECIMAL(5,2), @StoreTaxCode VARCHAR(20), @InvoiceSeries VARCHAR(20);
    SELECT TOP 1 @TaxRateId = TaxRateId, @VatRate = RatePercent
    FROM dbo.TaxRates
    WHERE IsActive = 1 AND IsDefault = 1
    ORDER BY TaxRateId;

    SELECT @StoreTaxCode = StoreTaxCode, @InvoiceSeries = InvoiceSeries
    FROM dbo.PosStoreConfigs
    WHERE BranchId = @BranchId;

    SET @VatRate       = ISNULL(@VatRate, 8.00);
    SET @StoreTaxCode  = ISNULL(@StoreTaxCode, '0316891975');
    SET @InvoiceSeries = ISNULL(@InvoiceSeries, '1C26TFC');

    DECLARE @NetAmount DECIMAL(18,0) = ROUND(@TotalAmount / (1.0 + (@VatRate / 100.0)), 0);
    DECLARE @VatAmount DECIMAL(18,0) = @TotalAmount - @NetAmount;

    DECLARE @OrderCode VARCHAR(40) = CONCAT(
        'POS-', FORMAT(SYSDATETIME(), 'yyMMdd-HHmmss'), '-', RIGHT('000' + CAST(ABS(CHECKSUM(NEWID())) % 1000 AS VARCHAR(3)), 3)
    );

    INSERT INTO dbo.Orders (
        OrderCode, OrderType, CustomerId, CashierId, ShiftId, BranchId, DiningTableId,
        OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TaxAmount, RoundingAmount, TotalAmount,
        VoucherCode, PointsUsed, PreBillPrintCount, IsPreBillLocked, CreatedAt, UpdatedAt
    )
    VALUES (
        @OrderCode, @OrderType, @CustomerId, @CashierId, @ShiftId, @BranchId, @DiningTableId,
        'Preparing', 'Paid', @SubTotal, @DiscountAmount, 0, @VatAmount, @RoundingAmount, @TotalAmount,
        @VoucherCode, 0, 0, 0, SYSDATETIME(), SYSDATETIME()
    );

    DECLARE @NewOrderId INT = SCOPE_IDENTITY();

    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        @NewOrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, 'Sent', 1, 0, IcePercent, SugarPercent
    FROM #OrderItems;

    -- Tự động trừ kho cho cả 3 kiểu STANDARD | ASSEMBLED | COMBO + ghi sổ cái
    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @NewOrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @CashierId,
        @Reason = N'Xuất kho bán hàng POS';

    IF @CashAmount > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions (
            OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ShiftId, VerificationMode
        )
        VALUES (@NewOrderId, 'Sale', 'Cash', @CashAmount, @CashierId, @ShiftId, 'Manual');
    END;

    IF @VietQrAmount > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions (
            OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ShiftId, VerificationMode
        )
        VALUES (@NewOrderId, 'Sale', 'VietQR', @VietQrAmount, @CashierId, @ShiftId, 'Auto');
    END;

    DECLARE @InvoiceNo  VARCHAR(40) = CONCAT(@InvoiceSeries, '-', RIGHT('000000' + CAST(@NewOrderId AS VARCHAR(10)), 6));
    DECLARE @LookupCode VARCHAR(50) = CONCAT('FNC-', @OrderCode);

    INSERT INTO dbo.VatInvoices (
        OrderId, BranchId, TaxRateId, InvoiceSeries, InvoiceNumber, LookupCode,
        StoreTaxCode, BuyerTaxCode, BuyerName, BuyerAddress,
        VatRateSnapshot, NetAmount, VatAmount, GrandTotal
    )
    VALUES (
        @NewOrderId, @BranchId, @TaxRateId, @InvoiceSeries, @InvoiceNo, @LookupCode,
        @StoreTaxCode, @BuyerTaxCode, @BuyerName, @BuyerAddress,
        @VatRate, @NetAmount, @VatAmount, @TotalAmount
    );

    IF @CustomerId IS NOT NULL
    BEGIN
        DECLARE @EarnedPoints INT = FLOOR(@TotalAmount / 10000.0);
        UPDATE dbo.Customers
        SET LoyaltyPoints = LoyaltyPoints + @EarnedPoints,
            TotalOrders   = TotalOrders + 1,
            TotalSpent    = TotalSpent + @TotalAmount,
            UpdatedAt     = SYSDATETIME()
        WHERE CustomerId = @CustomerId;
    END;

    COMMIT TRAN;

    SELECT
        @NewOrderId  AS OrderId,
        @OrderCode   AS OrderCode,
        @InvoiceNo   AS InvoiceNumber,
        @LookupCode  AS LookupCode,
        @NetAmount   AS NetAmount,
        @VatAmount   AS VatAmount,
        @TotalAmount AS GrandTotal,
        @VatRate     AS VatRate;
END;
GO

-- ============================================================================
-- 6. HOÀN / HỦY ĐƠN POS: dbo.sp_Pos_RefundOrVoidOrder (hoàn kho qua fn_ERP_ExpandVariantDeduction)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_Pos_RefundOrVoidOrder
    @OrderId              INT,
    @ActionType           VARCHAR(20),
    @Reason               NVARCHAR(400),
    @PerformedByUserId    INT,
    @ApprovedByManagerId  INT,
    @RefundMethod         VARCHAR(20) = 'Cash',
    @RestockNonPerishable BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @BranchId INT, @ShiftId INT, @TotalAmount DECIMAL(18,2), @OrderStatus VARCHAR(30);
    SELECT @BranchId = BranchId, @ShiftId = ShiftId, @TotalAmount = TotalAmount, @OrderStatus = OrderStatus
    FROM dbo.Orders WHERE OrderId = @OrderId;

    IF @OrderStatus IS NULL
    BEGIN
        RAISERROR(N'Không tìm thấy hóa đơn cần hoàn/hủy.', 16, 1);
        RETURN;
    END

    IF @OrderStatus IN ('Refunded', 'Voided')
    BEGIN
        RAISERROR(N'Hóa đơn này đã được hoàn/hủy trước đó.', 16, 1);
        RETURN;
    END

    BEGIN TRAN;

    UPDATE dbo.Orders
    SET OrderStatus = CASE WHEN @ActionType = 'REFUND_BILL' THEN 'Refunded' ELSE 'Voided' END,
        PaymentStatus = 'Refunded',
        CancelReason = @Reason,
        UpdatedAt = SYSUTCDATETIME()
    WHERE OrderId = @OrderId;

    INSERT INTO dbo.PaymentTransactions (OrderId, ShiftId, TransactionType, PaymentMethod, Amount, TransactedBy, TransactedAt, Notes, VerificationMode, ConfirmedByUserId)
    VALUES (@OrderId, @ShiftId, 'Refund', @RefundMethod, -ABS(@TotalAmount), @PerformedByUserId, SYSUTCDATETIME(), @Reason, 'Manual', @ApprovedByManagerId);

    INSERT INTO dbo.PosWasteLogs (BranchId, ShiftId, OrderId, OrderItemId, ProductId, VariantId, Quantity, Reason, RecordedByUserId)
    SELECT
        ISNULL(@BranchId, 1), @ShiftId, @OrderId, oi.OrderItemId, pv.ProductId, oi.VariantId, oi.Quantity,
        N'[' + @ActionType + N'] ' + @Reason, @PerformedByUserId
    FROM dbo.OrderItems oi
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE oi.OrderId = @OrderId
      AND oi.KdsStatus <> 'Voided'
      AND (p.IsPerishable = 1 OR @RestockNonPerishable = 0);

    IF @RestockNonPerishable = 1
    BEGIN
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId = @OrderId,
            @BranchId = @BranchId,
            @Direction = 1,
            @PerformedByUserId = @PerformedByUserId,
            @Reason = N'Hoàn kho hóa đơn POS hủy/hoàn',
            @OnlyNonPerishable = 1;
    END

    INSERT INTO dbo.PosAuditLogs (BranchId, ShiftId, OrderId, ActionType, Reason, PerformedByUserId, ApprovedByManagerId)
    VALUES (ISNULL(@BranchId, 1), @ShiftId, @OrderId, @ActionType, @Reason, @PerformedByUserId, @ApprovedByManagerId);

    COMMIT TRAN;

    SELECT @OrderId AS OrderId, @TotalAmount AS RefundedAmount;
END;
GO

-- ============================================================================
-- 7. ĐẶT HÀNG WEB: dbo.sp_CUST_PlaceOrder (lưu BranchId + trừ kho tự động 3 kiểu SP)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CUST_PlaceOrder
    @UserId            INT,
    @OrderType         VARCHAR(20) = 'OnlineDelivery',
    @CustomerVoucherId INT         = NULL,
    @BranchId          INT         = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.CartItems WHERE CustomerId = @CustomerId)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Giỏ hàng đang trống.', 16, 1);
        RETURN;
    END

    DECLARE @SubTotal DECIMAL(18,2) = (
        SELECT ISNULL(SUM(pv.BasePrice * ci.Quantity), 0)
        FROM dbo.CartItems ci
        JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
        WHERE ci.CustomerId = @CustomerId
    );

    DECLARE @Discount DECIMAL(18,2) = 0;
    DECLARE @VoucherId INT = NULL;
    IF @CustomerVoucherId IS NOT NULL
    BEGIN
        SELECT @VoucherId = cv.VoucherId
        FROM dbo.CustomerVouchers cv
        WHERE cv.CustomerVoucherId = @CustomerVoucherId AND cv.CustomerId = @CustomerId AND cv.[Status] = 'Available';

        IF @VoucherId IS NOT NULL
            SET @Discount = dbo.fn_CUST_CalculateVoucherDiscount(@VoucherId, @SubTotal);
    END

    DECLARE @ShipFee DECIMAL(18,2) = 0;
    IF @OrderType = 'OnlineDelivery'
    BEGIN
        SELECT TOP 1
            @ShipFee = CASE WHEN @SubTotal >= FreeShipMinOrder THEN 0 ELSE BaseShippingFee END
        FROM dbo.BranchDeliverySettings
        WHERE (@BranchId IS NULL OR BranchId = @BranchId) AND IsDeliveryEnabled = 1;
        IF @ShipFee IS NULL SET @ShipFee = 15000;
    END

    DECLARE @Total DECIMAL(18,2) = CASE WHEN @SubTotal - @Discount + @ShipFee < 0 THEN 0 ELSE @SubTotal - @Discount + @ShipFee END;
    DECLARE @OrderCode VARCHAR(30) = 'ORD-' + FORMAT(SYSDATETIME(), 'yyMMddHHmmss');

    INSERT INTO dbo.Orders (OrderCode, OrderType, CustomerId, BranchId, OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount)
    VALUES (@OrderCode, @OrderType, @CustomerId, @BranchId, 'Pending', 'Unpaid', @SubTotal, @Discount, @ShipFee, @Total);

    DECLARE @OrderId INT = SCOPE_IDENTITY();

    INSERT INTO dbo.OrderItems (OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice, Notes)
    SELECT @OrderId, ci.VariantId, p.ProductName, pv.SizeName, pv.BasePrice, ci.Quantity, pv.BasePrice * ci.Quantity, ci.Notes
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId;

    -- Tự động trừ kho 3 kiểu sản phẩm (STANDARD | ASSEMBLED | COMBO)
    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @OrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @UserId,
        @Reason = N'Xuất kho đơn hàng Web';

    IF @VoucherId IS NOT NULL AND @Discount > 0
    BEGIN
        UPDATE dbo.CustomerVouchers SET [Status] = 'Used', UsedAt = SYSDATETIME(), UsedOrderId = @OrderId
        WHERE CustomerVoucherId = @CustomerVoucherId;
        UPDATE dbo.Vouchers SET UsedCount = UsedCount + 1 WHERE VoucherId = @VoucherId;
    END

    DELETE FROM dbo.CartItems WHERE CustomerId = @CustomerId;

    COMMIT TRAN;
    SELECT @OrderId AS OrderId, @OrderCode AS OrderCode, @Total AS TotalAmount;
END;
GO

-- ============================================================================
-- 8. HỦY / TRẢ ĐƠN WEB: dbo.sp_CUST_CancelOrReturnOrder (hoàn kho nếu hủy ở bước Pending)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CUST_CancelOrReturnOrder
    @UserId  INT,
    @OrderId INT,
    @Reason  NVARCHAR(255) = N'Khách hàng yêu cầu hủy/trả'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    DECLARE @CurStatus VARCHAR(30), @OrderBranchId INT;
    SELECT @CurStatus = OrderStatus, @OrderBranchId = BranchId
    FROM dbo.Orders
    WHERE OrderId = @OrderId AND CustomerId = @CustomerId;

    IF @CurStatus IS NULL OR @CurStatus IN ('Completed', 'Cancelled')
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Đơn hàng không thể hủy hoặc trả ở trạng thái hiện tại.', 16, 1);
        RETURN;
    END

    UPDATE dbo.Orders
    SET OrderStatus = 'Cancelled', CancelReason = @Reason, UpdatedAt = SYSDATETIME()
    WHERE OrderId = @OrderId;

    UPDATE dbo.CustomerVouchers
    SET [Status] = 'Available', UsedAt = NULL, UsedOrderId = NULL
    WHERE UsedOrderId = @OrderId;

    -- Nếu hủy khi chưa làm món (Pending) -> tự động hoàn kho ngay lập tức
    IF @CurStatus = 'Pending'
    BEGIN
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId = @OrderId,
            @BranchId = @OrderBranchId,
            @Direction = 1,
            @PerformedByUserId = @UserId,
            @Reason = N'Hoàn kho khách hủy đơn trước xử lý';
    END
    ELSE IF @CurStatus IN ('Processing', 'Ready', 'Delivering')
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.InventoryDisposalReviews WHERE OrderId = @OrderId)
            INSERT INTO dbo.InventoryDisposalReviews (OrderId, ReviewStatus, SituationType, ManagerDecisionNotes)
            VALUES (@OrderId, 'PendingManagerReview', 'CustomerReturn', @Reason);
    END

    COMMIT TRAN;
END;
GO
