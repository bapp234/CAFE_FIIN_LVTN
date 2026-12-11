-- =============================================================================
-- Migration 87: Customer Online Payment (VietQR / Cash) + Notes on My Orders
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- 1. dbo.sp_CUST_PayOrder: Khách hàng xác nhận thanh toán Online (VietQR)
--    Ghi nhận giao dịch thực vào dbo.PaymentTransactions, đổi Orders.PaymentStatus = 'Paid'
--    và cộng điểm thưởng Loyalty (POS sẽ không cộng trùng nhờ kiểm tra @PayStatus <> 'Paid')
CREATE OR ALTER PROCEDURE dbo.sp_CUST_PayOrder
    @UserId        INT,
    @OrderId       INT,
    @PaymentMethod VARCHAR(20) = 'VietQR',
    @ReferenceCode VARCHAR(60) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @PaymentMethod NOT IN ('VietQR', 'Cash')
        THROW 52101, N'Phương thức thanh toán không hợp lệ (VietQR | Cash).', 1;

    BEGIN TRAN;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL
        THROW 52102, N'Không tìm thấy hồ sơ khách hàng.', 1;

    DECLARE @OrderCode VARCHAR(30), @OrderStatus VARCHAR(20), @PayStatus VARCHAR(20), @Total DECIMAL(18,2);
    SELECT
        @OrderCode   = OrderCode,
        @OrderStatus = OrderStatus,
        @PayStatus   = PaymentStatus,
        @Total       = TotalAmount
    FROM dbo.Orders WITH (UPDLOCK, HOLDLOCK)
    WHERE OrderId = @OrderId AND CustomerId = @CustomerId;

    IF @OrderCode IS NULL
        THROW 52103, N'Không tìm thấy đơn hàng thuộc tài khoản này.', 1;

    IF @OrderStatus = 'Cancelled'
        THROW 52104, N'Đơn hàng đã bị hủy, không thể thanh toán.', 1;

    IF @PayStatus = 'Paid'
        THROW 52105, N'Đơn hàng này đã được thanh toán trước đó.', 1;

    UPDATE dbo.Orders
    SET PaymentStatus = 'Paid',
        UpdatedAt     = SYSDATETIME()
    WHERE OrderId = @OrderId;

    IF @Total > 0
    BEGIN
        INSERT INTO dbo.PaymentTransactions
            (OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, ReferenceCode, Notes, VerificationMode, ConfirmedByUserId)
        VALUES
            (
                @OrderId,
                'Payment',
                @PaymentMethod,
                @Total,
                @UserId,
                ISNULL(NULLIF(LTRIM(RTRIM(@ReferenceCode)), ''), 'VQR-' + @OrderCode),
                N'Khách hàng thanh toán trực tuyến trên Website (' + @PaymentMethod + N')',
                CASE WHEN @PaymentMethod = 'VietQR' THEN 'Auto' ELSE 'Manual' END,
                @UserId
            );
    END

    UPDATE dbo.Customers
    SET TotalOrders   = TotalOrders + 1,
        TotalSpent    = TotalSpent + @Total,
        LoyaltyPoints = LoyaltyPoints + CAST(FLOOR(@Total / 10000.0) AS INT),
        UpdatedAt     = SYSDATETIME()
    WHERE CustomerId = @CustomerId;

    DECLARE @Points INT = (SELECT LoyaltyPoints FROM dbo.Customers WHERE CustomerId = @CustomerId);

    COMMIT TRAN;

    SELECT
        @OrderId     AS OrderId,
        @OrderCode   AS OrderCode,
        'Paid'       AS PaymentStatus,
        @Total       AS TotalAmount,
        @Points      AS LoyaltyPoints;
END;
GO

-- 2. Cập nhật dbo.sp_CUST_GetMyOrders: hiển thị luôn ghi chú Đường/Đá/Topping đã chọn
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
    WHERE o.CustomerId = @CustomerId
    ORDER BY o.OrderId DESC;
END;
GO
