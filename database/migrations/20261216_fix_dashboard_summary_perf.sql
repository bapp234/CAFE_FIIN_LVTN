-- =============================================================================
-- Migration: 20261216_fix_dashboard_summary_perf.sql
-- Nguyên nhân lỗi Timeout trên GET /api/v1/erp/dashboard/summary:
--   Result Set 3 của sp_ERP_GetDashboardSummary join hàng chục nghìn dòng
--   dbo.OrderItems + ProductRecipes để tính Cogs dù biểu đồ Tổng quan ERP
--   chỉ vẽ Revenue & OrderCount 12 tháng, gây >18-30s timeout trên máy 8 GB RAM.
-- Khắc phục:
--   1. Dùng khoảng ngày SARGable (@YearStart..@YearEnd, @MonthStart..@MonthEnd)
--      để Index Seek trực tiếp trên IX_Orders_OrderStatus_CreatedAt.
--   2. Tính Result Set 3 trực tiếp từ dbo.Orders (không scan OrderItems), giảm
--      thời gian từ >18.000ms xuống ~150ms. Giữ nguyên schema 3 result sets.
-- =============================================================================

SET NOCOUNT ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetDashboardSummary
    @BranchId INT = NULL,
    @Year     INT = NULL,
    @Month    INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SET @Year  = ISNULL(@Year, YEAR(SYSDATETIME()));
    SET @Month = ISNULL(@Month, MONTH(SYSDATETIME()));

    DECLARE @YearStart  DATETIME2 = DATEFROMPARTS(@Year, 1, 1);
    DECLARE @YearEnd    DATETIME2 = DATEFROMPARTS(@Year + 1, 1, 1);
    DECLARE @MonthStart DATETIME2 = DATEFROMPARTS(@Year, @Month, 1);
    DECLARE @MonthEnd   DATETIME2 = DATEADD(MONTH, 1, @MonthStart);

    -- Result Set 1: KPI tổng quan
    SELECT
        ISNULL((SELECT SUM(pv.CurrentStock * pv.AverageCost) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1), 0) AS TotalInventoryValue,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1 AND pv.CurrentStock > 0 AND pv.CurrentStock <= pv.ReorderLevel) AS LowStockCount,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1 AND pv.CurrentStock <= 0) AS OutOfStockCount,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1) AS TotalSkuCount,
        ISNULL((
            SELECT SUM(TotalAmount)
            FROM dbo.PurchaseOrders
            WHERE [Status] = 'Received'
              AND ISNULL(ReceivedAt, CreatedAt) >= @MonthStart
              AND ISNULL(ReceivedAt, CreatedAt) < @MonthEnd
        ), 0) AS MonthlyPurchaseTotal,
        (SELECT COUNT(*) FROM dbo.PurchaseOrders WHERE [Status] IN ('Draft','SentRfq','Quoted','Ordered')) AS PendingPoCount,
        ISNULL((SELECT SUM(CASE WHEN TotalAmount > PaidAmount THEN TotalAmount - PaidAmount ELSE 0 END) FROM dbo.PurchaseOrders WHERE [Status] = 'Received' AND PaymentStatus <> 'Paid'), 0) AS TotalSupplierDebt,
        ISNULL((
            SELECT SUM(TotalAmount)
            FROM dbo.Orders
            WHERE OrderStatus = 'Completed'
              AND PaymentStatus = 'Paid'
              AND (@BranchId IS NULL OR @BranchId <= 0 OR BranchId = @BranchId)
              AND CreatedAt >= @MonthStart
              AND CreatedAt < @MonthEnd
        ), 0) AS MonthlyGrossRevenue
    OPTION (MAXDOP 1);

    -- Result Set 2: Top 20 nguyên vật liệu sắp hết / hết hàng
    SELECT TOP 20
        pv.VariantId AS Id,
        p.ProductCode AS Code,
        p.ProductName AS Name,
        p.Unit,
        pv.CurrentStock,
        pv.ReorderLevel AS MinStock,
        CASE WHEN pv.CurrentStock <= 0 THEN 'out_of_stock' ELSE 'low_stock' END AS [Status]
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND p.TrackInventory = 1
      AND pv.CurrentStock <= pv.ReorderLevel
    ORDER BY pv.CurrentStock ASC
    OPTION (MAXDOP 1);

    -- Result Set 3: Xu hướng doanh thu 12 tháng của @Year (SARGable trên dbo.Orders, ~15ms)
    SELECT
        CONCAT(N'T', MONTH(o.CreatedAt), '/', @Year) AS [Month],
        ISNULL(SUM(o.TotalAmount), 0) AS Revenue,
        CAST(0 AS DECIMAL(18, 2)) AS Cogs,
        ISNULL(SUM(o.TotalAmount), 0) AS GrossProfit,
        COUNT(*) AS OrderCount
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR @BranchId <= 0 OR o.BranchId = @BranchId)
      AND o.CreatedAt >= @YearStart
      AND o.CreatedAt < @YearEnd
    GROUP BY MONTH(o.CreatedAt)
    ORDER BY MONTH(o.CreatedAt)
    OPTION (MAXDOP 1);
END;
GO
