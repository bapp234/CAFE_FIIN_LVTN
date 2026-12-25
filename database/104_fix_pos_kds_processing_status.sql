/* ==========================================================================
   104_fix_pos_kds_processing_status.sql
   Fix sp_POS_GetKdsQueue & sp_POS_UpdateKdsStatus to match dbo.Orders
   CHECK constraint ('Processing' instead of 'Preparing') so both Counter
   orders (sp_POS_CheckoutOrder) and Approved Online orders appear on KDS!
   ========================================================================== */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_POS_GetKdsQueue
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        o.OrderId,
        o.OrderCode,
        o.OrderType,
        o.OrderStatus,
        o.PaymentStatus,
        o.DiningTableId,
        dt.TableName,
        u.FullName     AS CustomerName,
        u.PhoneNumber  AS CustomerPhone,
        o.VoucherCode,
        o.SubTotal,
        o.DiscountAmount,
        o.RoundingAmount,
        o.TotalAmount,
        ISNULL(pay.CashAmount, 0)   AS CashAmount,
        ISNULL(pay.VietQrAmount, 0) AS VietQrAmount,
        o.CreatedAt,
        o.UpdatedAt
    INTO #KdsOrders
    FROM dbo.Orders o
    LEFT JOIN dbo.DiningTables dt ON dt.TableId = o.DiningTableId
    LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
    LEFT JOIN dbo.Users u ON u.UserId = c.UserId
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN pt.PaymentMethod = 'Cash' THEN pt.Amount ELSE 0 END) AS CashAmount,
            SUM(CASE WHEN pt.PaymentMethod <> 'Cash' THEN pt.Amount ELSE 0 END) AS VietQrAmount
        FROM dbo.PaymentTransactions pt
        WHERE pt.OrderId = o.OrderId
          AND ISNULL(pt.TransactionType, 'Payment') <> 'Refund'
    ) pay
    WHERE o.BranchId = @BranchId
      AND o.OrderStatus IN ('Processing', 'Preparing', 'Ready')
      AND ISNULL(o.PaymentStatus, '') <> 'Refunded'
      AND o.CreatedAt >= DATEADD(HOUR, -24, SYSDATETIME())
    ORDER BY o.CreatedAt ASC, o.OrderId ASC;

    SELECT *
    FROM #KdsOrders
    ORDER BY CreatedAt ASC, OrderId ASC;

    SELECT
        oi.OrderItemId,
        oi.OrderId,
        oi.VariantId,
        ISNULL(pv.ProductId, 0) AS ProductId,
        oi.ProductName,
        ISNULL(oi.SizeName, N'M') AS SizeName,
        oi.UnitPrice,
        oi.Quantity,
        oi.TotalPrice,
        ISNULL(oi.IcePercent, 100)   AS IcePercent,
        ISNULL(oi.SugarPercent, 100) AS SugarPercent,
        ISNULL(oi.Notes, N'')        AS Notes,
        ISNULL(NULLIF(oi.KdsStatus, ''), 'Sent') AS KdsStatus,
        ISNULL(oi.IsStickerPrinted, 1) AS IsStickerPrinted,
        oi.VoidReason
    FROM dbo.OrderItems oi
    INNER JOIN #KdsOrders ko ON ko.OrderId = oi.OrderId
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    ORDER BY oi.OrderId ASC, oi.OrderItemId ASC;
END;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_POS_UpdateKdsStatus
    @BranchId    INT,
    @OrderId     INT,
    @OrderItemId INT         = NULL,
    @NextStatus  VARCHAR(20) -- 'Sent' | 'Preparing' | 'Ready'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @NextStatus NOT IN ('Sent', 'Preparing', 'Ready')
    BEGIN
        RAISERROR(N'Trạng thái KDS không hợp lệ (chỉ nhận Sent, Preparing hoặc Ready).', 16, 1);
        RETURN;
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Orders
        WHERE OrderId = @OrderId
          AND BranchId = @BranchId
          AND OrderStatus NOT IN ('Completed', 'Cancelled')
    )
    BEGIN
        RAISERROR(N'Không tìm thấy đơn đang pha chế thuộc chi nhánh này.', 16, 1);
        RETURN;
    END;

    BEGIN TRAN;

    IF @OrderItemId IS NOT NULL AND @OrderItemId > 0
    BEGIN
        UPDATE dbo.OrderItems
        SET KdsStatus = @NextStatus
        WHERE OrderId = @OrderId
          AND OrderItemId = @OrderItemId
          AND ISNULL(KdsStatus, 'Sent') <> 'Voided';
    END
    ELSE
    BEGIN
        UPDATE dbo.OrderItems
        SET KdsStatus = @NextStatus
        WHERE OrderId = @OrderId
          AND ISNULL(KdsStatus, 'Sent') <> 'Voided';
    END;

    DECLARE @TotalActive INT = 0, @TotalReady INT = 0;
    SELECT
        @TotalActive = COUNT(*),
        @TotalReady  = SUM(CASE WHEN KdsStatus = 'Ready' THEN 1 ELSE 0 END)
    FROM dbo.OrderItems
    WHERE OrderId = @OrderId
      AND ISNULL(KdsStatus, 'Sent') <> 'Voided';

    DECLARE @NewOrderStatus VARCHAR(20) = CASE
        WHEN @TotalActive > 0 AND @TotalActive = @TotalReady THEN 'Ready'
        ELSE 'Processing'
    END;

    UPDATE dbo.Orders
    SET OrderStatus = @NewOrderStatus,
        PreparedAt  = CASE WHEN @NewOrderStatus = 'Ready' THEN ISNULL(PreparedAt, DATEADD(HOUR, 7, SYSUTCDATETIME())) ELSE PreparedAt END,
        UpdatedAt   = SYSDATETIME()
    WHERE OrderId = @OrderId
      AND BranchId = @BranchId;

    COMMIT TRAN;

    SELECT
        @OrderId        AS OrderId,
        @NewOrderStatus AS OrderStatus,
        @TotalActive    AS ActiveItemCount,
        @TotalReady     AS ReadyItemCount;
END;
GO

PRINT N'=== 104_fix_pos_kds_processing_status.sql APPLIED SUCCESSFULLY ===';
GO
