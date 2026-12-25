-- ============================================================================
-- MIGRATION 101: VNPay Sandbox IPN + 5-Stage Delivery Tracking (Ponytail Lite)
-- - 0 bảng mới: Chỉ mở rộng 5 cột tracking trên dbo.Orders
-- - Co-Coding Drills: TODO [Middle Drill #1], #3, #4
-- ============================================================================
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
GO

-- 1. Mở rộng 5 cột tracking trên dbo.Orders (idempotent)
IF COL_LENGTH('dbo.Orders', 'PreparedAt') IS NULL
    ALTER TABLE dbo.Orders ADD PreparedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.Orders', 'DeliveringAt') IS NULL
    ALTER TABLE dbo.Orders ADD DeliveringAt DATETIME2 NULL;
IF COL_LENGTH('dbo.Orders', 'EstimatedDeliveryAt') IS NULL
    ALTER TABLE dbo.Orders ADD EstimatedDeliveryAt DATETIME2 NULL;
IF COL_LENGTH('dbo.Orders', 'DeliveredAt') IS NULL
    ALTER TABLE dbo.Orders ADD DeliveredAt DATETIME2 NULL;
IF COL_LENGTH('dbo.Orders', 'DeliveryDistanceKm') IS NULL
    ALTER TABLE dbo.Orders ADD DeliveryDistanceKm DECIMAL(6,2) NULL;

-- Cho phép PaymentMethod = 'VNPay' trong dbo.PaymentTransactions (idempotent)
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_PaymentTransactions_Method' AND parent_object_id = OBJECT_ID('dbo.PaymentTransactions'))
    ALTER TABLE dbo.PaymentTransactions DROP CONSTRAINT CK_PaymentTransactions_Method;
ALTER TABLE dbo.PaymentTransactions
    ADD CONSTRAINT CK_PaymentTransactions_Method CHECK (PaymentMethod IN ('Cash', 'VietQR', 'VNPay'));
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 2. dbo.sp_PAYMENT_ConfirmVnPayIpn (Chống trùng IPN + khớp số tiền + khóa dòng)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_PAYMENT_ConfirmVnPayIpn
    @OrderCode        VARCHAR(40),
    @AmountVnd        DECIMAL(18,2),
    @VnpTransactionNo VARCHAR(64),
    @VnpBankCode      VARCHAR(32) = NULL,
    @VnpPayDate       VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE
        @OrderId       INT,
        @TotalAmount   DECIMAL(18,2),
        @OrderStatus   VARCHAR(30),
        @PaymentStatus VARCHAR(30),
        @CustomerId    INT,
        @NowVn         DATETIME2 = DATEADD(HOUR, 7, SYSUTCDATETIME());

    BEGIN TRAN;
        SELECT
            @OrderId       = o.OrderId,
            @TotalAmount   = o.TotalAmount,
            @OrderStatus   = o.OrderStatus,
            @PaymentStatus = o.PaymentStatus,
            @CustomerId    = o.CustomerId
        FROM dbo.Orders o WITH (UPDLOCK, HOLDLOCK)
        WHERE o.OrderCode = @OrderCode;

    IF @OrderId IS NULL
    BEGIN
        ROLLBACK TRAN;
        SELECT '01' AS RspCode, 'Order not found' AS Message;
        RETURN;
    END

    IF @AmountVnd IS NULL OR @AmountVnd <= 0 OR @AmountVnd <> @TotalAmount
    BEGIN
        ROLLBACK TRAN;
        SELECT '04' AS RspCode, 'Invalid amount' AS Message;
        RETURN;
    END

    IF @PaymentStatus = 'Paid'
    BEGIN
        ROLLBACK TRAN;
        SELECT '02' AS RspCode, 'Order already confirmed' AS Message;
        RETURN;
    END

    IF @OrderStatus = 'Cancelled'
    BEGIN
        ROLLBACK TRAN;
        SELECT '02' AS RspCode, 'Order already cancelled' AS Message;
        RETURN;
    END

    UPDATE dbo.Orders
    SET PaymentStatus = 'Paid',
        UpdatedAt     = @NowVn
    WHERE OrderId = @OrderId;

    DECLARE @TransactedByUserId INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Customers WHERE CustomerId = @CustomerId), 1);

    INSERT INTO dbo.PaymentTransactions
        (OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ReferenceCode, Notes, VerificationMode)
    VALUES
        (@OrderId, 'Payment', 'VNPay', @AmountVnd, @TransactedByUserId, @VnpTransactionNo,
         N'VNPay Sandbox IPN (' + ISNULL(@VnpBankCode, N'VNPAY') + N')', 'Webhook');

    IF @CustomerId IS NOT NULL
    BEGIN
        UPDATE dbo.Customers
        SET TotalOrders   = ISNULL(TotalOrders, 0) + 1,
            TotalSpent    = ISNULL(TotalSpent, 0) + @AmountVnd,
            LoyaltyPoints = ISNULL(LoyaltyPoints, 0) + CAST(FLOOR(@AmountVnd / 10000.0) AS INT),
            UpdatedAt     = @NowVn
        WHERE CustomerId = @CustomerId;
    END

    COMMIT TRAN;
    SELECT '00' AS RspCode, 'Confirm Success' AS Message;
END;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 3. dbo.sp_POS_RespondOnlineOrder (Giữ nguyên Approve/PayAndComplete/Reject + thêm MarkReady/StartDelivery)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_RespondOnlineOrder
    @OrderId           INT,
    @Action            VARCHAR(20), -- 'Approve' | 'MarkReady' | 'StartDelivery' | 'PayAndComplete' | 'Reject'
    @Reason            NVARCHAR(255) = NULL,
    @PerformedByUserId INT = 1,
    @DistanceKm        DECIMAL(6,2) = 2.5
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
    ELSE IF @Action = 'MarkReady'
    BEGIN
        IF @Status <> 'Processing'
            THROW 52006, N'Chỉ có thể đánh dấu Sẵn sàng cho đơn đang pha chế (Processing).', 1;

        UPDATE dbo.Orders
        SET OrderStatus = 'Ready',
            PreparedAt  = ISNULL(PreparedAt, SYSDATETIME()),
            UpdatedAt   = SYSDATETIME()
        WHERE OrderId = @OrderId;
    END
    ELSE IF @Action = 'StartDelivery'
    BEGIN
        IF @Status NOT IN ('Processing', 'Ready')
            THROW 52007, N'Chỉ có thể bắt đầu giao đơn đang Pha chế hoặc Sẵn sàng.', 1;

        DECLARE @SafeKm DECIMAL(6,2) = CASE
            WHEN ISNULL(@DistanceKm, 0) <= 0 THEN 2.5
            WHEN @DistanceKm > 50.0 THEN 50.0
            ELSE @DistanceKm
        END;
        DECLARE @EtaMinutes INT = CASE
            WHEN @SafeKm <= 1.0 THEN 10
            ELSE CAST(CEILING(10 + @SafeKm * 4.5) AS INT)
        END;
        DECLARE @NowVn DATETIME2 = DATEADD(HOUR, 7, SYSUTCDATETIME());

        UPDATE dbo.Orders
        SET OrderStatus         = 'Delivering',
            PreparedAt          = ISNULL(PreparedAt, @NowVn),
            DeliveringAt        = @NowVn,
            EstimatedDeliveryAt = DATEADD(MINUTE, @EtaMinutes, @NowVn),
            DeliveryDistanceKm  = @SafeKm,
            UpdatedAt           = @NowVn
        WHERE OrderId = @OrderId;
    END
    ELSE IF @Action = 'PayAndComplete'
    BEGIN
        IF @Status = 'Cancelled'
            THROW 52003, N'Đơn hàng đã bị hủy, không thể xác nhận thanh toán.', 1;

        UPDATE dbo.Orders
        SET OrderStatus   = 'Completed',
            PaymentStatus = 'Paid',
            DeliveredAt   = ISNULL(DeliveredAt, SYSDATETIME()),
            ShiftId       = ISNULL(ShiftId, @OpenShiftId),
            CashierId     = ISNULL(CashierId, @PerformedByUserId),
            UpdatedAt     = SYSDATETIME()
        WHERE OrderId = @OrderId;

        UPDATE dbo.OrderItems
        SET KdsStatus = 'Ready'
        WHERE OrderId = @OrderId AND ISNULL(KdsStatus, '') <> 'Voided';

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

        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId           = @OrderId,
            @BranchId          = @BranchId,
            @Direction         = 1,
            @PerformedByUserId = @PerformedByUserId,
            @Reason            = N'Hoàn kho POS từ chối đơn hàng Online';
    END
    ELSE
        THROW 52005, N'Hành động phản hồi không hợp lệ (Approve | MarkReady | StartDelivery | PayAndComplete | Reject).', 1;

    COMMIT TRAN;

    SELECT OrderId, OrderCode, OrderStatus, PaymentStatus, ShiftId, CancelReason, TotalAmount,
           PreparedAt, DeliveringAt, EstimatedDeliveryAt, DeliveredAt, DeliveryDistanceKm, UpdatedAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 4. dbo.sp_CUST_ConfirmReceivedOrder (Khách xác nhận đã nhận hàng — CHẶN COD)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CUST_ConfirmReceivedOrder
    @UserId  INT,
    @OrderId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL
        THROW 52020, N'Không tìm thấy hồ sơ khách hàng.', 1;

    DECLARE @Status VARCHAR(30), @PayStatus VARCHAR(30), @NowVn DATETIME2 = DATEADD(HOUR, 7, SYSUTCDATETIME());

    BEGIN TRAN;
        SELECT
            @Status    = OrderStatus,
            @PayStatus = PaymentStatus
        FROM dbo.Orders WITH (UPDLOCK, HOLDLOCK)
        WHERE OrderId = @OrderId AND CustomerId = @CustomerId;

        IF @Status IS NULL
            THROW 52021, N'Đơn hàng không tồn tại hoặc không thuộc tài khoản của bạn.', 1;
        IF @Status <> 'Delivering'
            THROW 52022, N'Chỉ có thể xác nhận nhận hàng khi đơn đang giao (Delivering).', 1;
        IF ISNULL(@PayStatus, '') <> 'Paid'
            THROW 52023, N'Đơn thanh toán tiền mặt (COD) cần nhân viên xác nhận thu tiền tại quầy/POS.', 1;

        UPDATE dbo.Orders
        SET OrderStatus = 'Completed',
            DeliveredAt = @NowVn,
            UpdatedAt   = @NowVn
        WHERE OrderId = @OrderId;
    COMMIT TRAN;

    SELECT OrderId, OrderCode, OrderStatus, PaymentStatus, DeliveredAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 5. dbo.sp_CUST_GetMyOrders (Bổ sung 5 cột tracking + tên chi nhánh)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CUST_GetMyOrders
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);

    SELECT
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
        o.PreparedAt,
        o.DeliveringAt,
        o.EstimatedDeliveryAt,
        o.DeliveredAt,
        o.DeliveryDistanceKm,
        b.BranchName,
        ISNULL((
            SELECT STRING_AGG(
                oi.ProductName + N' (' + oi.SizeName + N' x' + CAST(oi.Quantity AS NVARCHAR(10)) + N')'
                + CASE WHEN NULLIF(LTRIM(RTRIM(oi.Notes)), N'') IS NOT NULL THEN N' [' + LTRIM(RTRIM(oi.Notes)) + N']' ELSE N'' END,
                N', '
            )
            FROM dbo.OrderItems oi
            WHERE oi.OrderId = o.OrderId
        ), N'') AS ItemsSummary
    FROM dbo.Orders o
    LEFT JOIN dbo.Branches b ON b.BranchId = o.BranchId
    WHERE o.CustomerId = @CustomerId
    ORDER BY o.OrderId DESC;
END;
GO
