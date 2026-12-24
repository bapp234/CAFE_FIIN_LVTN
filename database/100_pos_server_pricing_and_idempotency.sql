-- =======================================================================================
-- Script: 100_pos_server_pricing_and_idempotency.sql
-- Mục đích:
--   1. Tạo unique filtered index UX_Orders_ClientOrderId chống double-click / trùng đơn POS.
--   2. Nâng cấp dbo.sp_POS_CheckoutOrder:
--      - Idempotent theo @ClientOrderId (trùng mã trả về đơn đã tạo, không trừ kho 2 lần).
--      - Server tự kiểm tra giá tối thiểu từ dbo.ProductVariants.BasePrice, tính lại TotalPrice,
--        SubTotal, kiểm tra Voucher từ dbo.Vouchers và tăng UsedCount đúng 1 lần.
--      - Khấu trừ tiền thối khi ghi két: chỉ cộng phần tiền mặt thực thu (@AppliedCash)
--        vào PaymentTransactions & Shifts.TotalCashSales/ExpectedCash.
-- =======================================================================================
SET NOCOUNT ON;
GO

-- 1. UNIQUE FILTERED INDEX CHỐNG TRÙNG ClientOrderId
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'UX_Orders_ClientOrderId'
      AND object_id = OBJECT_ID('dbo.Orders')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_Orders_ClientOrderId
    ON dbo.Orders (ClientOrderId)
    WHERE ClientOrderId IS NOT NULL;
    PRINT N'-> Đã tạo unique index UX_Orders_ClientOrderId trên dbo.Orders.';
END
GO

-- 2. NÂNG CẤP dbo.sp_POS_CheckoutOrder (TÍNH GIÁ SERVER-SIDE + IDEMPOTENCY + TIỀN KÉT CHUẨN)
CREATE OR ALTER PROCEDURE dbo.sp_POS_CheckoutOrder
    @BranchId        INT,
    @ShiftId         INT,
    @CashierId       INT,
    @OrderType       VARCHAR(20),
    @DiningTableId   INT              = NULL,
    @CustomerId      INT              = NULL,
    @VoucherCode     VARCHAR(50)      = NULL,
    @SubTotal        DECIMAL(18,0)    = 0,
    @DiscountAmount  DECIMAL(18,0)    = 0,
    @RoundingAmount  DECIMAL(18,0)    = 0,
    @TotalAmount     DECIMAL(18,0)    = 0,
    @CashAmount      DECIMAL(18,0)    = 0,
    @VietQrAmount    DECIMAL(18,0)    = 0,
    @ItemsJson       NVARCHAR(MAX),
    @BuyerTaxCode    VARCHAR(20)      = NULL,
    @BuyerName       NVARCHAR(200)    = NULL,
    @BuyerAddress    NVARCHAR(300)    = NULL,
    @ClientOrderId   UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @CashAmount < 0 OR @VietQrAmount < 0
    BEGIN
        RAISERROR(N'Số tiền thanh toán không được âm.', 16, 1);
        RETURN;
    END;

    DECLARE @NormOrderType VARCHAR(20) = CASE
        WHEN @OrderType IN ('DineIn', 'InStore') THEN 'InStore'
        WHEN @OrderType IN ('TakeAway', 'Takeaway') THEN 'TakeAway'
        WHEN @OrderType IN ('OnlinePickUp', 'OnlineDelivery') THEN @OrderType
        ELSE 'InStore'
    END;

    BEGIN TRAN;

    -- Idempotency: nếu ClientOrderId đã tồn tại -> trả lại đúng đơn đã thanh toán, không tạo trùng
    IF @ClientOrderId IS NOT NULL
    BEGIN
        DECLARE @ExistingOrderId INT = NULL;
        SELECT @ExistingOrderId = o.OrderId
        FROM dbo.Orders o WITH (UPDLOCK, HOLDLOCK)
        WHERE o.ClientOrderId = @ClientOrderId;

        IF @ExistingOrderId IS NOT NULL
        BEGIN
            COMMIT TRAN;
            SELECT
                o.OrderId,
                o.OrderCode,
                ISNULL(v.InvoiceNumber, '') AS InvoiceNumber,
                ISNULL(v.LookupCode, 'FNC-' + o.OrderCode) AS LookupCode,
                ISNULL(v.NetAmount, o.TotalAmount - ISNULL(o.TaxAmount, 0)) AS NetAmount,
                ISNULL(v.VatAmount, ISNULL(o.TaxAmount, 0)) AS VatAmount,
                o.TotalAmount AS GrandTotal,
                ISNULL(v.VatRateSnapshot, 8.00) AS VatRate
            FROM dbo.Orders o
            LEFT JOIN dbo.VatInvoices v ON v.OrderId = o.OrderId
            WHERE o.OrderId = @ExistingOrderId;
            RETURN;
        END
    END;

    SELECT
        j.VariantId,
        j.ProductName,
        j.SizeName,
        j.UnitPrice AS ClientUnitPrice,
        j.Quantity,
        j.IcePercent,
        j.SugarPercent,
        j.Notes,
        pv.BasePrice AS ServerBasePrice
    INTO #RawItems
    FROM OPENJSON(@ItemsJson)
    WITH (
        VariantId    INT           '$.variantId',
        ProductName  NVARCHAR(200) '$.productName',
        SizeName     NVARCHAR(50)  '$.sizeName',
        UnitPrice    DECIMAL(18,0) '$.unitPrice',
        Quantity     INT           '$.quantity',
        IcePercent   TINYINT       '$.icePercent',
        SugarPercent TINYINT       '$.sugarPercent',
        Notes        NVARCHAR(300) '$.notes'
    ) j
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = j.VariantId;

    IF NOT EXISTS (SELECT 1 FROM #RawItems)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Đơn hàng phải có ít nhất 1 sản phẩm.', 16, 1);
        RETURN;
    END;

    IF EXISTS (SELECT 1 FROM #RawItems WHERE ISNULL(Quantity, 0) <= 0)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Số lượng sản phẩm phải lớn hơn 0.', 16, 1);
        RETURN;
    END;

    IF EXISTS (SELECT 1 FROM #RawItems WHERE ServerBasePrice IS NULL)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Có sản phẩm không tồn tại trong danh mục giá hệ thống.', 16, 1);
        RETURN;
    END;

    -- Server tự chốt đơn giá (>= giá gốc DB để chống sửa giá về 0đ) & tính lại thành tiền từng dòng
    SELECT
        VariantId,
        ProductName,
        SizeName,
        CASE
            WHEN ISNULL(ClientUnitPrice, 0) >= ServerBasePrice THEN ClientUnitPrice
            ELSE ServerBasePrice
        END AS UnitPrice,
        Quantity,
        (CASE
            WHEN ISNULL(ClientUnitPrice, 0) >= ServerBasePrice THEN ClientUnitPrice
            ELSE ServerBasePrice
        END) * Quantity AS TotalPrice,
        IcePercent,
        SugarPercent,
        Notes
    INTO #OrderItems
    FROM #RawItems;

    DECLARE @ServerSubTotal DECIMAL(18,0) = ISNULL((SELECT SUM(TotalPrice) FROM #OrderItems), 0);
    DECLARE @ServerDiscount DECIMAL(18,0) = 0;
    DECLARE @NormVoucherCode VARCHAR(50) = NULLIF(LTRIM(RTRIM(@VoucherCode)), '');

    -- Xác thực và tính giảm giá Voucher phía Server (không tin DiscountAmount từ client)
    IF @NormVoucherCode IS NOT NULL
    BEGIN
        DECLARE @VoucherId INT = NULL;
        DECLARE @DiscountType VARCHAR(20), @DiscountValue DECIMAL(18,2), @MaxDiscount DECIMAL(18,2), @MinOrder DECIMAL(18,2);
        DECLARE @UsageLimit INT, @UsedCount INT, @StartAt DATETIME2, @EndAt DATETIME2, @VoucherActive BIT;

        SELECT
            @VoucherId     = VoucherId,
            @DiscountType  = DiscountType,
            @DiscountValue = ISNULL(DiscountValue, 0),
            @MaxDiscount   = MaxDiscountAmount,
            @MinOrder      = ISNULL(MinOrderAmount, 0),
            @UsageLimit    = UsageLimit,
            @UsedCount     = ISNULL(UsedCount, 0),
            @StartAt       = StartAt,
            @EndAt         = EndAt,
            @VoucherActive = IsActive
        FROM dbo.Vouchers WITH (UPDLOCK)
        WHERE VoucherCode = @NormVoucherCode;

        IF @VoucherId IS NULL OR @VoucherActive <> 1
            OR (@StartAt IS NOT NULL AND @StartAt > SYSDATETIME())
            OR (@EndAt IS NOT NULL AND @EndAt < SYSDATETIME())
            OR (@UsageLimit IS NOT NULL AND @UsedCount >= @UsageLimit)
            OR @ServerSubTotal < @MinOrder
        BEGIN
            ROLLBACK TRAN;
            RAISERROR(N'Mã giảm giá không hợp lệ, đã hết hạn hoặc chưa đủ giá trị đơn tối thiểu.', 16, 1);
            RETURN;
        END;

        IF LOWER(ISNULL(@DiscountType, '')) IN ('percent', 'percentage')
        BEGIN
            SET @ServerDiscount = ROUND(@ServerSubTotal * (@DiscountValue / 100.0), 0);
            IF @MaxDiscount IS NOT NULL AND @MaxDiscount > 0 AND @ServerDiscount > @MaxDiscount
                SET @ServerDiscount = ROUND(@MaxDiscount, 0);
        END
        ELSE
        BEGIN
            SET @ServerDiscount = ROUND(@DiscountValue, 0);
        END;

        IF @ServerDiscount > @ServerSubTotal SET @ServerDiscount = @ServerSubTotal;
        IF @ServerDiscount < 0 SET @ServerDiscount = 0;

        UPDATE dbo.Vouchers
        SET UsedCount = ISNULL(UsedCount, 0) + 1
        WHERE VoucherId = @VoucherId;
    END;

    -- Cho phép làm tròn tối đa ±1.000đ, tính tổng thanh toán cuối cùng ở Server
    DECLARE @SafeRounding DECIMAL(18,0) = CASE
        WHEN ABS(ISNULL(@RoundingAmount, 0)) <= 1000 THEN ISNULL(@RoundingAmount, 0)
        ELSE 0
    END;

    DECLARE @ServerTotal DECIMAL(18,0) = @ServerSubTotal - @ServerDiscount + @SafeRounding;
    IF @ServerTotal < 0 SET @ServerTotal = 0;

    IF (@CashAmount + @VietQrAmount) < @ServerTotal
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Số tiền thanh toán không đủ cho tổng hóa đơn đã xác thực.', 16, 1);
        RETURN;
    END;

    -- Chỉ cộng đúng phần tiền mặt thực thu sau khi trả tiền thối cho khách
    DECLARE @RemainingCashDue DECIMAL(18,0) = CASE
        WHEN (@ServerTotal - @VietQrAmount) > 0 THEN (@ServerTotal - @VietQrAmount)
        ELSE 0
    END;
    DECLARE @AppliedCash DECIMAL(18,0) = CASE
        WHEN @CashAmount > @RemainingCashDue THEN @RemainingCashDue
        ELSE @CashAmount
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

    DECLARE @NetAmount DECIMAL(18,0) = ROUND(@ServerTotal / (1.0 + (@VatRate / 100.0)), 0);
    DECLARE @VatAmount DECIMAL(18,0) = @ServerTotal - @NetAmount;

    DECLARE @OrderCode VARCHAR(40) = CONCAT(
        'POS-', FORMAT(SYSDATETIME(), 'yyMMdd-HHmmss'), '-', RIGHT('000' + CAST(ABS(CHECKSUM(NEWID())) % 1000 AS VARCHAR(3)), 3)
    );

    INSERT INTO dbo.Orders (
        OrderCode, ClientOrderId, OrderType, CustomerId, CashierId, ShiftId, BranchId, DiningTableId,
        OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TaxAmount, RoundingAmount, TotalAmount,
        VoucherCode, PointsUsed, PreBillPrintCount, IsPreBillLocked, CreatedAt, UpdatedAt
    )
    VALUES (
        @OrderCode, @ClientOrderId, @NormOrderType, @CustomerId, @CashierId, @ShiftId, @BranchId, @DiningTableId,
        'Processing', 'Paid', @ServerSubTotal, @ServerDiscount, 0, @VatAmount, @SafeRounding, @ServerTotal,
        @NormVoucherCode, 0, 0, 0, SYSDATETIME(), SYSDATETIME()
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

    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @NewOrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @CashierId,
        @Reason = N'Xuất kho bán hàng POS';

    IF @AppliedCash > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions (
            OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ShiftId, VerificationMode, ConfirmedByUserId
        )
        VALUES (@NewOrderId, 'Payment', 'Cash', @AppliedCash, @CashierId, @ShiftId, 'Manual', @CashierId);

        UPDATE dbo.Shifts
        SET TotalCashSales = ISNULL(TotalCashSales, 0) + @AppliedCash,
            ExpectedCash   = ISNULL(ExpectedCash, StartingCash) + @AppliedCash
        WHERE ShiftId = @ShiftId;
    END;

    IF @VietQrAmount > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions (
            OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ShiftId, VerificationMode, ConfirmedByUserId
        )
        VALUES (@NewOrderId, 'Payment', 'VietQR', @VietQrAmount, @CashierId, @ShiftId, 'Auto', @CashierId);
    END;

    DECLARE @InvoiceNo  VARCHAR(40) = CONCAT(@InvoiceSeries, '-', RIGHT('000000' + CAST(@NewOrderId AS VARCHAR(10)), 6));
    DECLARE @LookupCode VARCHAR(50) = CONCAT('FNC-', @OrderCode);

    IF @TaxRateId IS NOT NULL
    BEGIN
        INSERT INTO dbo.VatInvoices (
            OrderId, BranchId, TaxRateId, InvoiceSeries, InvoiceNumber, LookupCode,
            StoreTaxCode, BuyerTaxCode, BuyerName, BuyerAddress,
            VatRateSnapshot, NetAmount, VatAmount, GrandTotal
        )
        VALUES (
            @NewOrderId, @BranchId, @TaxRateId, @InvoiceSeries, @InvoiceNo, @LookupCode,
            @StoreTaxCode, @BuyerTaxCode, @BuyerName, @BuyerAddress,
            @VatRate, @NetAmount, @VatAmount, @ServerTotal
        );
    END;

    IF @CustomerId IS NOT NULL
    BEGIN
        DECLARE @EarnedPoints INT = FLOOR(@ServerTotal / 10000.0);
        UPDATE dbo.Customers
        SET LoyaltyPoints = LoyaltyPoints + @EarnedPoints,
            TotalOrders   = TotalOrders + 1,
            TotalSpent    = TotalSpent + @ServerTotal,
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
        @ServerTotal AS GrandTotal,
        @VatRate     AS VatRate;
END;
GO
PRINT N'-> Đã nâng cấp dbo.sp_POS_CheckoutOrder (Server-side pricing + Voucher + Idempotency + Net Cash).';
GO
