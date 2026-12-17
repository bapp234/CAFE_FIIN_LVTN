-- =============================================================================
-- Migration: 20261216_erp_revenue_reports_v2.sql
-- Mục tiêu:
--   Nâng cấp toàn diện 4 Stored Procedure báo cáo tài chính & doanh thu ERP:
--     1. dbo.sp_ERP_GetRevenueReport        (Doanh thu bán hàng theo tháng)
--     2. dbo.sp_ERP_GetProfitLossReport     (Chi phí & Lợi nhuận thực tế theo tháng)
--     3. dbo.sp_ERP_GetProductRevenueReport (Doanh thu & Lãi gộp theo Món & Danh mục)
--     4. dbo.sp_ERP_GetBranchRevenueReport  (So sánh hiệu quả giữa Cửa hàng chính & Chi nhánh)
--   Quy chuẩn kế toán:
--     - Chỉ ghi nhận doanh thu đơn OrderStatus = 'Completed' AND PaymentStatus = 'Paid'.
--     - Loại các dòng món bị hủy (ISNULL(oi.KdsStatus, '') <> 'Voided').
--     - Hỗ trợ lọc theo Năm hoặc Khoảng ngày (@FromDate..@ToDate), Chi nhánh (@BranchId),
--       và Kênh bán (@Channel: POS | WEB).
--     - Làm tròn toàn bộ giá trị tiền tệ sang VND nguyên.
-- =============================================================================

SET NOCOUNT ON;
GO

-- -----------------------------------------------------------------------------
-- 1. BÁO CÁO DOANH THU BÁN HÀNG THEO THÁNG
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetRevenueReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    SELECT
        YEAR(o.CreatedAt)  AS ReportYear,
        MONTH(o.CreatedAt) AS MonthNo,
        CONCAT(N'Tháng ', RIGHT('0' + CAST(MONTH(o.CreatedAt) AS VARCHAR(2)), 2), '/', YEAR(o.CreatedAt)) AS MonthLabel,
        COUNT(*) AS OrderCount,
        CAST(ROUND(ISNULL(SUM(o.SubTotal), 0), 0) AS DECIMAL(18,0))       AS GrossRevenue,
        CAST(ROUND(ISNULL(SUM(o.DiscountAmount), 0), 0) AS DECIMAL(18,0)) AS DiscountTotal,
        CAST(ROUND(ISNULL(SUM(o.ShippingFee), 0), 0) AS DECIMAL(18,0))    AS ShippingTotal,
        CAST(ROUND(ISNULL(SUM(o.TotalAmount), 0), 0) AS DECIMAL(18,0))    AS NetRevenue,
        CAST(ROUND(ISNULL(ISNULL(SUM(o.TotalAmount), 0) / NULLIF(COUNT(*), 0), 0), 0) AS DECIMAL(18,0)) AS AvgOrderValue
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
      AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
      AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
      )
    GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ORDER BY ReportYear ASC, MonthNo ASC;
END;
GO

-- -----------------------------------------------------------------------------
-- 2. BÁO CÁO CHI PHÍ & LỢI NHUẬN THEO THÁNG (P&L)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProfitLossReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    ;WITH VariantUnitCost AS (
        SELECT
            pv.VariantId,
            CASE
                WHEN ISNULL(rc.RecipeCost, 0) > 0 THEN rc.RecipeCost
                ELSE ISNULL(pv.AverageCost, 0)
            END AS UnitCost
        FROM dbo.ProductVariants pv
        OUTER APPLY (
            SELECT SUM(pr.Quantity * ISNULL(comp.AverageCost, 0)) AS RecipeCost
            FROM dbo.ProductRecipes pr
            INNER JOIN dbo.ProductVariants comp ON comp.VariantId = pr.ComponentVariantId
            WHERE pr.VariantId = pv.VariantId
              AND ISNULL(pr.IsOptional, 0) = 0
        ) rc
    ),
    SalesMonthly AS (
        SELECT
            YEAR(o.CreatedAt)  AS Y,
            MONTH(o.CreatedAt) AS M,
            ISNULL(SUM(o.TotalAmount), 0) AS NetRevenue
        FROM dbo.Orders o
        WHERE o.OrderStatus = 'Completed'
          AND o.PaymentStatus = 'Paid'
          AND (@BranchId IS NULL OR o.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
          AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
          AND (
              @Chan IS NULL
              OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
              OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
          )
        GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ),
    CogsMonthly AS (
        SELECT
            YEAR(o.CreatedAt)  AS Y,
            MONTH(o.CreatedAt) AS M,
            ISNULL(SUM(oi.Quantity * ISNULL(vuc.UnitCost, 0)), 0) AS CogsAmount
        FROM dbo.OrderItems oi
        INNER JOIN dbo.Orders o ON o.OrderId = oi.OrderId
        LEFT JOIN VariantUnitCost vuc ON vuc.VariantId = oi.VariantId
        WHERE o.OrderStatus = 'Completed'
          AND o.PaymentStatus = 'Paid'
          AND ISNULL(oi.KdsStatus, '') <> 'Voided'
          AND (@BranchId IS NULL OR o.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
          AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
          AND (
              @Chan IS NULL
              OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
              OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
          )
        GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ),
    PurchaseMonthly AS (
        SELECT
            YEAR(ISNULL(po.ReceivedAt, po.CreatedAt))  AS Y,
            MONTH(ISNULL(po.ReceivedAt, po.CreatedAt)) AS M,
            ISNULL(SUM(ISNULL(po.PaidAmount, 0)), 0)   AS PurchaseCost
        FROM dbo.PurchaseOrders po
        WHERE po.[Status] <> 'Cancelled'
          AND (@BranchId IS NULL OR po.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(ISNULL(po.ReceivedAt, po.CreatedAt)) = @Year)
          AND (@FromDate IS NULL OR CAST(ISNULL(po.ReceivedAt, po.CreatedAt) AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(ISNULL(po.ReceivedAt, po.CreatedAt) AS DATE) <= @ToDate)
        GROUP BY YEAR(ISNULL(po.ReceivedAt, po.CreatedAt)), MONTH(ISNULL(po.ReceivedAt, po.CreatedAt))
    ),
    PayrollMonthly AS (
        SELECT
            TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT)  AS Y,
            TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT) AS M,
            ISNULL(SUM(ISNULL(pp.TotalNetPay, 0)), 0) AS PayrollCost
        FROM dbo.PayrollPeriods pp
        WHERE (pp.IsLocked = 1 OR pp.[Status] IN ('Approved', 'Paid', 'Locked'))
          AND (@BranchId IS NULL OR pp.BranchId = @BranchId)
          AND TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT) IS NOT NULL
          AND TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT) BETWEEN 1 AND 12
          AND (@Year IS NULL OR TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT) = @Year)
          AND (@FromDate IS NULL OR DATEFROMPARTS(TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT), TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT), 1) >= DATEFROMPARTS(YEAR(@FromDate), MONTH(@FromDate), 1))
          AND (@ToDate IS NULL OR DATEFROMPARTS(TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT), TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT), 1) <= DATEFROMPARTS(YEAR(@ToDate), MONTH(@ToDate), 1))
        GROUP BY TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT), TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT)
    ),
    DisposalMonthly AS (
        SELECT
            YEAR(ISNULL(dr.ReviewedAt, o.CreatedAt))  AS Y,
            MONTH(ISNULL(dr.ReviewedAt, o.CreatedAt)) AS M,
            ISNULL(SUM(o.TotalAmount), 0)             AS DisposalLoss
        FROM dbo.InventoryDisposalReviews dr
        INNER JOIN dbo.Orders o ON o.OrderId = dr.OrderId
        WHERE dr.ReviewStatus = 'Approved'
          AND (@BranchId IS NULL OR o.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(ISNULL(dr.ReviewedAt, o.CreatedAt)) = @Year)
          AND (@FromDate IS NULL OR CAST(ISNULL(dr.ReviewedAt, o.CreatedAt) AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(ISNULL(dr.ReviewedAt, o.CreatedAt) AS DATE) <= @ToDate)
        GROUP BY YEAR(ISNULL(dr.ReviewedAt, o.CreatedAt)), MONTH(ISNULL(dr.ReviewedAt, o.CreatedAt))
    ),
    AllMonths AS (
        SELECT Y, M FROM SalesMonthly
        UNION SELECT Y, M FROM PurchaseMonthly
        UNION SELECT Y, M FROM PayrollMonthly
        UNION SELECT Y, M FROM DisposalMonthly
    )
    SELECT
        am.Y AS ReportYear,
        am.M AS MonthNo,
        CONCAT(N'Tháng ', RIGHT('0' + CAST(am.M AS VARCHAR(2)), 2), '/', am.Y) AS MonthLabel,
        CAST(ROUND(ISNULL(s.NetRevenue, 0), 0) AS DECIMAL(18,0))   AS NetRevenue,
        CAST(ROUND(ISNULL(c.CogsAmount, 0), 0) AS DECIMAL(18,0))   AS CogsAmount,
        CAST(ROUND(ISNULL(s.NetRevenue, 0) - ISNULL(c.CogsAmount, 0), 0) AS DECIMAL(18,0)) AS GrossProfit,
        CAST(ROUND(ISNULL(p.PurchaseCost, 0), 0) AS DECIMAL(18,0)) AS PurchaseCost,
        CAST(ROUND(ISNULL(pr.PayrollCost, 0), 0) AS DECIMAL(18,0)) AS PayrollCost,
        CAST(ROUND(ISNULL(d.DisposalLoss, 0), 0) AS DECIMAL(18,0)) AS DisposalLoss,
        CAST(ROUND(
            (ISNULL(s.NetRevenue, 0) - ISNULL(c.CogsAmount, 0))
            - ISNULL(pr.PayrollCost, 0)
            - ISNULL(d.DisposalLoss, 0),
        0) AS DECIMAL(18,0)) AS OperatingProfit
    FROM AllMonths am
    LEFT JOIN SalesMonthly    s  ON s.Y  = am.Y AND s.M  = am.M
    LEFT JOIN CogsMonthly     c  ON c.Y  = am.Y AND c.M  = am.M
    LEFT JOIN PurchaseMonthly p  ON p.Y  = am.Y AND p.M  = am.M
    LEFT JOIN PayrollMonthly  pr ON pr.Y = am.Y AND pr.M = am.M
    LEFT JOIN DisposalMonthly d  ON d.Y  = am.Y AND d.M  = am.M
    ORDER BY am.Y ASC, am.M ASC;
END;
GO

-- -----------------------------------------------------------------------------
-- 3. BÁO CÁO DOANH THU & LÃI GỘP THEO MÓN & DANH MỤC
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductRevenueReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    ;WITH VariantUnitCost AS (
        SELECT
            pv.VariantId,
            CASE
                WHEN ISNULL(rc.RecipeCost, 0) > 0 THEN rc.RecipeCost
                ELSE ISNULL(pv.AverageCost, 0)
            END AS UnitCost
        FROM dbo.ProductVariants pv
        OUTER APPLY (
            SELECT SUM(pr.Quantity * ISNULL(comp.AverageCost, 0)) AS RecipeCost
            FROM dbo.ProductRecipes pr
            INNER JOIN dbo.ProductVariants comp ON comp.VariantId = pr.ComponentVariantId
            WHERE pr.VariantId = pv.VariantId
              AND ISNULL(pr.IsOptional, 0) = 0
        ) rc
    )
    SELECT TOP 100
        p.ProductCode,
        p.ProductName,
        ISNULL(c.CategoryName, N'Chưa phân loại') AS CategoryName,
        ISNULL(SUM(oi.Quantity), 0) AS TotalQty,
        CAST(ROUND(ISNULL(SUM(oi.TotalPrice), 0), 0) AS DECIMAL(18,0)) AS TotalRevenue,
        CAST(ROUND(ISNULL(SUM(oi.Quantity * ISNULL(vuc.UnitCost, 0)), 0), 0) AS DECIMAL(18,0)) AS TotalCost,
        CAST(ROUND(ISNULL(SUM(oi.TotalPrice), 0) - ISNULL(SUM(oi.Quantity * ISNULL(vuc.UnitCost, 0)), 0), 0) AS DECIMAL(18,0)) AS GrossProfit
    FROM dbo.OrderItems oi
    INNER JOIN dbo.Orders o ON o.OrderId = oi.OrderId
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.Categories c ON c.CategoryId = p.CategoryId
    LEFT JOIN VariantUnitCost vuc ON vuc.VariantId = oi.VariantId
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND ISNULL(oi.KdsStatus, '') <> 'Voided'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
      AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
      AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
      )
    GROUP BY p.ProductCode, p.ProductName, c.CategoryName
    ORDER BY TotalRevenue DESC, TotalQty DESC;
END;
GO

-- -----------------------------------------------------------------------------
-- 4. BÁO CÁO SO SÁNH DOANH THU & LÃI GỘP GIỮA CÁC CHI NHÁNH
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranchRevenueReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    ;WITH VariantUnitCost AS (
        SELECT
            pv.VariantId,
            CASE
                WHEN ISNULL(rc.RecipeCost, 0) > 0 THEN rc.RecipeCost
                ELSE ISNULL(pv.AverageCost, 0)
            END AS UnitCost
        FROM dbo.ProductVariants pv
        OUTER APPLY (
            SELECT SUM(pr.Quantity * ISNULL(comp.AverageCost, 0)) AS RecipeCost
            FROM dbo.ProductRecipes pr
            INNER JOIN dbo.ProductVariants comp ON comp.VariantId = pr.ComponentVariantId
            WHERE pr.VariantId = pv.VariantId
              AND ISNULL(pr.IsOptional, 0) = 0
        ) rc
    ),
    BranchSales AS (
        SELECT
            o.BranchId,
            COUNT(*) AS OrderCount,
            ISNULL(SUM(o.TotalAmount), 0) AS NetRevenue
        FROM dbo.Orders o
        WHERE o.OrderStatus = 'Completed'
          AND o.PaymentStatus = 'Paid'
          AND (@BranchId IS NULL OR o.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
          AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
          AND (
              @Chan IS NULL
              OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
              OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
          )
        GROUP BY o.BranchId
    ),
    BranchCogs AS (
        SELECT
            o.BranchId,
            ISNULL(SUM(oi.Quantity * ISNULL(vuc.UnitCost, 0)), 0) AS CogsAmount
        FROM dbo.OrderItems oi
        INNER JOIN dbo.Orders o ON o.OrderId = oi.OrderId
        LEFT JOIN VariantUnitCost vuc ON vuc.VariantId = oi.VariantId
        WHERE o.OrderStatus = 'Completed'
          AND o.PaymentStatus = 'Paid'
          AND ISNULL(oi.KdsStatus, '') <> 'Voided'
          AND (@BranchId IS NULL OR o.BranchId = @BranchId)
          AND (@Year IS NULL OR YEAR(o.CreatedAt) = @Year)
          AND (@FromDate IS NULL OR CAST(o.CreatedAt AS DATE) >= @FromDate)
          AND (@ToDate IS NULL OR CAST(o.CreatedAt AS DATE) <= @ToDate)
          AND (
              @Chan IS NULL
              OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore')))
              OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType NOT IN ('POS', 'DineIn', 'AtStore'))
          )
        GROUP BY o.BranchId
    )
    SELECT
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        CASE WHEN b.IsMainBranch = 1 THEN N'Cửa hàng chính' ELSE N'Chi nhánh' END AS RoleLabel,
        b.IsMainBranch,
        ISNULL(bs.OrderCount, 0) AS OrderCount,
        CAST(ROUND(ISNULL(bs.NetRevenue, 0), 0) AS DECIMAL(18,0)) AS NetRevenue,
        CAST(ROUND(ISNULL(bc.CogsAmount, 0), 0) AS DECIMAL(18,0)) AS CogsAmount,
        CAST(ROUND(ISNULL(bs.NetRevenue, 0) - ISNULL(bc.CogsAmount, 0), 0) AS DECIMAL(18,0)) AS GrossProfit,
        CAST(ROUND(ISNULL(ISNULL(bs.NetRevenue, 0) / NULLIF(ISNULL(bs.OrderCount, 0), 0), 0), 0) AS DECIMAL(18,0)) AS AvgOrderValue
    FROM dbo.Branches b
    LEFT JOIN BranchSales bs ON bs.BranchId = b.BranchId
    LEFT JOIN BranchCogs  bc ON bc.BranchId = b.BranchId
    WHERE (@BranchId IS NULL OR b.BranchId = @BranchId)
    ORDER BY NetRevenue DESC, b.IsMainBranch DESC, b.BranchId ASC;
END;
GO

-- TODO [Middle Drill]:
-- Bài luyện bảo vệ luận văn (5-10 phút): Bổ sung cột "Doanh thu tiền mặt" và "Doanh thu chuyển khoản"
-- vào dbo.sp_ERP_GetBranchRevenueReport:
--   Bước 1: Kiểm tra bảng dbo.Payments (hoặc cột PaymentMethod trên dbo.Orders) bằng INFORMATION_SCHEMA.COLUMNS.
--   Bước 2: Trong CTE BranchSales, thêm SUM(CASE WHEN PaymentMethod = 'Cash' THEN o.TotalAmount ELSE 0 END) AS CashRevenue
--           và SUM(CASE WHEN PaymentMethod <> 'Cash' THEN o.TotalAmount ELSE 0 END) AS TransferRevenue.
--   Bước 3: Trả 2 cột này ra SELECT cuối cùng (ROUND về VND nguyên) và khai báo thêm 2 GridColumn type 'currency'
--           trong src/frontend/src/app/admin/modules/erp/erp_reports/erp_reports.ts.

PRINT N'=== ĐÃ NÂNG CẤP TRỌN BỘ 4 STORED PROCEDURE BÁO CÁO DOANH THU & LỢI NHUẬN ERP ===';
GO
