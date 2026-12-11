-- =============================================================================
-- Migration 88: Fix Full Web <-> POS <-> KDS <-> ERP Revenue Sync
--   1. Fix Shifts.ShiftId = 0 (falsy in JS & rejected by ShiftId <= 0 in C#)
--   2. Fix sp_POS_CheckoutOrder check constraint bugs ('Preparing' -> 'Processing',
--      'Sale' -> 'Payment', 'DineIn' -> 'InStore') + update Shifts cash totals
--   3. Fix sp_POS_RespondOnlineOrder ('PayAndComplete') to link active ShiftId,
--      record PaymentTransactions for COD & backfill ShiftId for VietQR online
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- 1. Sửa ShiftId = 0 nếu tồn tại (để serverShiftId luôn >= 1)
IF EXISTS (SELECT 1 FROM dbo.Shifts WHERE ShiftId = 0 AND ShiftStatus = 'Open')
   AND NOT EXISTS (SELECT 1 FROM dbo.Orders WHERE ShiftId = 0)
   AND NOT EXISTS (SELECT 1 FROM dbo.PaymentTransactions WHERE ShiftId = 0)
BEGIN
    DECLARE @Cashier0 INT, @StartCash0 DECIMAL(18,2), @Branch0 INT, @Dev0 VARCHAR(50), @Term0 INT, @Notes0 NVARCHAR(255);
    SELECT TOP 1
        @Cashier0 = CashierId, @StartCash0 = StartingCash, @Branch0 = BranchId,
        @Dev0 = PosDeviceCode, @Term0 = TerminalId, @Notes0 = Notes
    FROM dbo.Shifts WHERE ShiftId = 0;

    DELETE FROM dbo.Shifts WHERE ShiftId = 0;

    DECLARE @MaxShiftId INT = ISNULL((SELECT MAX(ShiftId) FROM dbo.Shifts), 0);
    IF @MaxShiftId < 1
        DBCC CHECKIDENT ('dbo.Shifts', RESEED, 0) WITH NO_INFOMSGS;

    INSERT INTO dbo.Shifts
        (CashierId, StartTime, StartingCash, TotalCashSales, ShiftStatus, Notes, BranchId, PosDeviceCode, TotalCashIn, TotalCashOut, ExpectedCash, TerminalId)
    VALUES
        (ISNULL(@Cashier0, 1), SYSDATETIME(), ISNULL(@StartCash0, 2000000), 0, 'Open',
         ISNULL(@Notes0, N'Ca mở sẵn cho vận hành quầy POS Quận 1'),
         ISNULL(@Branch0, 1), ISNULL(@Dev0, 'POS-Q1-01'), 0, 0, ISNULL(@StartCash0, 2000000), @Term0);
END;
GO

-- 2. Fix dbo.sp_POS_CheckoutOrder: khớp 100% Check Constraints + cộng sổ ca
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

    -- Chuẩn hóa OrderType về đúng Check Constraint (InStore | TakeAway | OnlinePickUp | OnlineDelivery)
    DECLARE @NormOrderType VARCHAR(20) = CASE
        WHEN @OrderType IN ('DineIn', 'InStore') THEN 'InStore'
        WHEN @OrderType IN ('TakeAway', 'Takeaway') THEN 'TakeAway'
        WHEN @OrderType IN ('OnlinePickUp', 'OnlineDelivery') THEN @OrderType
        ELSE 'InStore'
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
        @OrderCode, @NormOrderType, @CustomerId, @CashierId, @ShiftId, @BranchId, @DiningTableId,
        'Processing', 'Paid', @SubTotal, @DiscountAmount, 0, @VatAmount, @RoundingAmount, @TotalAmount,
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

    -- Tự động trừ kho theo định mức công thức / 1-1 + ghi sổ cái
    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @NewOrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @CashierId,
        @Reason = N'Xuất kho bán hàng POS';

    IF @CashAmount > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions (
            OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ShiftId, VerificationMode, ConfirmedByUserId
        )
        VALUES (@NewOrderId, 'Payment', 'Cash', @CashAmount, @CashierId, @ShiftId, 'Manual', @CashierId);

        UPDATE dbo.Shifts
        SET TotalCashSales = ISNULL(TotalCashSales, 0) + @CashAmount,
            ExpectedCash   = ISNULL(ExpectedCash, StartingCash) + @CashAmount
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
            @VatRate, @NetAmount, @VatAmount, @TotalAmount
        );
    END;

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

-- 3. Fix dbo.sp_POS_RespondOnlineOrder: ghi đủ ShiftId + PaymentTransactions + Completed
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

    DECLARE @Status VARCHAR(20), @BranchId INT, @CustomerId INT, @Total DECIMAL(18,2), @PayStatus VARCHAR(20), @OrderCode VARCHAR(40);
    SELECT
        @Status     = OrderStatus,
        @BranchId   = ISNULL(BranchId, 1),
        @CustomerId = CustomerId,
        @Total      = TotalAmount,
        @PayStatus  = PaymentStatus,
        @OrderCode  = OrderCode
    FROM dbo.Orders WITH (UPDLOCK, HOLDLOCK)
    WHERE OrderId = @OrderId;

    IF @Status IS NULL
        THROW 52001, N'Không tìm thấy đơn hàng Online.', 1;

    DECLARE @OpenShiftId INT = (
        SELECT TOP 1 ShiftId
        FROM dbo.Shifts
        WHERE BranchId = @BranchId AND ShiftStatus = 'Open'
        ORDER BY ShiftId DESC
    );

    IF @Action = 'Approve'
    BEGIN
        IF @Status NOT IN ('Pending', 'Confirmed')
            THROW 52002, N'Chỉ có thể duyệt đơn đang ở trạng thái Chờ duyệt.', 1;

        UPDATE dbo.Orders
        SET OrderStatus = 'Processing',
            ShiftId     = ISNULL(ShiftId, @OpenShiftId),
            CashierId   = ISNULL(CashierId, @PerformedByUserId),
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
            ShiftId       = ISNULL(ShiftId, @OpenShiftId),
            CashierId     = ISNULL(CashierId, @PerformedByUserId),
            UpdatedAt     = SYSDATETIME()
        WHERE OrderId = @OrderId;

        UPDATE dbo.OrderItems
        SET KdsStatus = 'Ready'
        WHERE OrderId = @OrderId AND ISNULL(KdsStatus, '') <> 'Voided';

        -- Nếu đơn COD (chưa trả online) -> ghi PaymentTransaction Cash + cộng doanh thu ca
        IF @PayStatus <> 'Paid' AND @Total > 0
        BEGIN
            INSERT INTO dbo.PaymentTransactions
                (OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ReferenceCode, Notes, ShiftId, VerificationMode, ConfirmedByUserId)
            VALUES
                (@OrderId, 'Payment', 'Cash', @Total, @PerformedByUserId, 'COD-' + @OrderCode,
                 N'POS xác nhận thu tiền COD & hoàn tất đơn Online', @OpenShiftId, 'Manual', @PerformedByUserId);

            IF @OpenShiftId IS NOT NULL
            BEGIN
                UPDATE dbo.Shifts
                SET TotalCashSales = ISNULL(TotalCashSales, 0) + @Total,
                    ExpectedCash   = ISNULL(ExpectedCash, StartingCash) + @Total
                WHERE ShiftId = @OpenShiftId;
            END;
        END
        ELSE IF @PayStatus = 'Paid' AND @OpenShiftId IS NOT NULL
        BEGIN
            -- Nếu khách đã trả VietQR Online từ trước -> gắn ShiftId để đồng bộ báo cáo ca POS
            UPDATE dbo.PaymentTransactions
            SET ShiftId = ISNULL(ShiftId, @OpenShiftId)
            WHERE OrderId = @OrderId;
        END;

        IF @CustomerId IS NOT NULL AND @PayStatus <> 'Paid'
        BEGIN
            UPDATE dbo.Customers
            SET TotalOrders   = TotalOrders + 1,
                TotalSpent    = TotalSpent + @Total,
                LoyaltyPoints = LoyaltyPoints + CAST(FLOOR(@Total / 10000.0) AS INT),
                UpdatedAt     = SYSDATETIME()
            WHERE CustomerId = @CustomerId;
        END;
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

    SELECT OrderId, OrderCode, OrderStatus, PaymentStatus, ShiftId, CancelReason, TotalAmount, UpdatedAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO

-- Kiểm tra lại ShiftId sau fix
SELECT ShiftId, BranchId, ShiftStatus, StartingCash, TotalCashSales, ExpectedCash
FROM dbo.Shifts
WHERE ShiftStatus = 'Open';
GO
