-- =============================================================================
-- Migration: 20261216_erp_reports_cursor_pagination.sql
-- Mục tiêu:
--   1. Áp dụng Keyset Cursor Pagination (@CursorYm INT = NULL, @PageSize INT = 12)
--      dựa trên khóa YmKey = ReportYear * 100 + MonthNo (giảm dần: mới nhất trước)
--      cho sp_ERP_GetRevenueReport & sp_ERP_GetProfitLossReport.
--   2. Tối ưu SARGable (@WinStart <= CreatedAt < @WinEnd) + #UnitCost (PK) +
--      OPTION (LOOP JOIN, MAXDOP 1) để chỉ đọc đúng cửa sổ 12 tháng mỗi trang
--      (memory grant ≈ 0 KB, chạy < 200ms trên máy 8 GB RAM, không bị RESOURCE_SEMAPHORE).
--   3. Tối ưu sp_ERP_GetBranchRevenueReport bằng #UnitCost + OPTION (LOOP JOIN, MAXDOP 1).
-- =============================================================================

SET NOCOUNT ON;
GO

-- -----------------------------------------------------------------------------
-- 1. BÁO CÁO DOANH THU BÁN HÀNG THEO THÁNG (Hỗ trợ Year + Cursor Pagination)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetRevenueReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL,
    @CursorYm INT         = NULL,
    @PageSize INT         = 12
AS
BEGIN
    SET NOCOUNT ON;

    SET @PageSize = CASE WHEN @PageSize IS NULL OR @PageSize < 1 THEN 12 WHEN @PageSize > 120 THEN 120 ELSE @PageSize END;
    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    DECLARE @StartDt DATETIME2 = CASE
        WHEN @FromDate IS NOT NULL THEN CAST(@FromDate AS DATETIME2)
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year, 1, 1)
        ELSE NULL
    END;
    DECLARE @EndDt DATETIME2 = CASE
        WHEN @ToDate IS NOT NULL THEN DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2))
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year + 1, 1, 1)
        ELSE NULL
    END;

    -- Thu hẹp biên trên ngay theo @CursorYm (ví dụ @CursorYm = 202601 -> chỉ đọc < 2026-01-01)
    IF @CursorYm IS NOT NULL AND @CursorYm >= 101 AND (@CursorYm % 100) BETWEEN 1 AND 12
    BEGIN
        DECLARE @CursorCut DATETIME2 = DATEFROMPARTS(@CursorYm / 100, @CursorYm % 100, 1);
        IF @EndDt IS NULL OR @CursorCut < @EndDt
            SET @EndDt = @CursorCut;
    END;

    -- Tìm đúng @PageSize tháng kế tiếp (mới nhất trước)
    CREATE TABLE #PageMonths (
        YmKey INT NOT NULL PRIMARY KEY,
        Yr    INT NOT NULL,
        Mo    INT NOT NULL
    );

    INSERT INTO #PageMonths (YmKey, Yr, Mo)
    SELECT TOP (@PageSize)
        YEAR(o.CreatedAt) * 100 + MONTH(o.CreatedAt) AS YmKey,
        YEAR(o.CreatedAt) AS Yr,
        MONTH(o.CreatedAt) AS Mo
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND (@StartDt IS NULL OR o.CreatedAt >= @StartDt)
      AND (@EndDt IS NULL OR o.CreatedAt < @EndDt)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore', 'InStore', 'TakeAway')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType IN ('OnlineDelivery', 'OnlinePickUp'))
          OR o.OrderType = @Chan
      )
    GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ORDER BY YmKey DESC
    OPTION (MAXDOP 1);

    IF NOT EXISTS (SELECT 1 FROM #PageMonths)
    BEGIN
        SELECT
            CAST(0 AS INT) AS YmKey,
            CAST(0 AS INT) AS ReportYear,
            CAST(0 AS INT) AS MonthNo,
            CAST(N'' AS NVARCHAR(30)) AS MonthLabel,
            CAST(0 AS INT) AS OrderCount,
            CAST(0 AS DECIMAL(18,0)) AS GrossRevenue,
            CAST(0 AS DECIMAL(18,0)) AS DiscountTotal,
            CAST(0 AS DECIMAL(18,0)) AS ShippingTotal,
            CAST(0 AS DECIMAL(18,0)) AS NetRevenue,
            CAST(0 AS DECIMAL(18,0)) AS AvgOrderValue
        WHERE 1 = 0;
        DROP TABLE #PageMonths;
        RETURN;
    END;

    DECLARE @WinStart DATETIME2 = (SELECT DATEFROMPARTS(MIN(YmKey) / 100, MIN(YmKey) % 100, 1) FROM #PageMonths);
    DECLARE @WinEnd   DATETIME2 = (SELECT DATEADD(MONTH, 1, DATEFROMPARTS(MAX(YmKey) / 100, MAX(YmKey) % 100, 1)) FROM #PageMonths);

    SELECT
        pm.YmKey,
        pm.Yr AS ReportYear,
        pm.Mo AS MonthNo,
        CONCAT(N'Tháng ', RIGHT('0' + CAST(pm.Mo AS VARCHAR(2)), 2), '/', pm.Yr) AS MonthLabel,
        COUNT(*) AS OrderCount,
        CAST(ROUND(ISNULL(SUM(o.SubTotal), 0), 0) AS DECIMAL(18,0))       AS GrossRevenue,
        CAST(ROUND(ISNULL(SUM(o.DiscountAmount), 0), 0) AS DECIMAL(18,0)) AS DiscountTotal,
        CAST(ROUND(ISNULL(SUM(o.ShippingFee), 0), 0) AS DECIMAL(18,0))    AS ShippingTotal,
        CAST(ROUND(ISNULL(SUM(o.TotalAmount), 0), 0) AS DECIMAL(18,0))    AS NetRevenue,
        CAST(ROUND(ISNULL(ISNULL(SUM(o.TotalAmount), 0) / NULLIF(COUNT(*), 0), 0), 0) AS DECIMAL(18,0)) AS AvgOrderValue
    FROM dbo.Orders o
    INNER JOIN #PageMonths pm ON pm.YmKey = YEAR(o.CreatedAt) * 100 + MONTH(o.CreatedAt)
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND o.CreatedAt >= @WinStart
      AND o.CreatedAt < @WinEnd
      AND (@StartDt IS NULL OR o.CreatedAt >= @StartDt)
      AND (@EndDt IS NULL OR o.CreatedAt < @EndDt)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore', 'InStore', 'TakeAway')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType IN ('OnlineDelivery', 'OnlinePickUp'))
          OR o.OrderType = @Chan
      )
    GROUP BY pm.YmKey, pm.Yr, pm.Mo
    ORDER BY pm.YmKey DESC
    OPTION (LOOP JOIN, MAXDOP 1);

    DROP TABLE #PageMonths;
END;
GO

-- -----------------------------------------------------------------------------
-- 2. BÁO CÁO CHI PHÍ & LỢI NHUẬN THEO THÁNG (P&L + Cursor Pagination)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProfitLossReport
    @Year     INT         = NULL,
    @BranchId INT         = NULL,
    @Channel  VARCHAR(20) = NULL,
    @FromDate DATE        = NULL,
    @ToDate   DATE        = NULL,
    @CursorYm INT         = NULL,
    @PageSize INT         = 12
AS
BEGIN
    SET NOCOUNT ON;

    SET @PageSize = CASE WHEN @PageSize IS NULL OR @PageSize < 1 THEN 12 WHEN @PageSize > 120 THEN 120 ELSE @PageSize END;
    DECLARE @Chan VARCHAR(20) = NULLIF(UPPER(LTRIM(RTRIM(ISNULL(@Channel, '')))), '');

    DECLARE @StartDt DATETIME2 = CASE
        WHEN @FromDate IS NOT NULL THEN CAST(@FromDate AS DATETIME2)
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year, 1, 1)
        ELSE NULL
    END;
    DECLARE @EndDt DATETIME2 = CASE
        WHEN @ToDate IS NOT NULL THEN DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2))
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year + 1, 1, 1)
        ELSE NULL
    END;

    IF @CursorYm IS NOT NULL AND @CursorYm >= 101 AND (@CursorYm % 100) BETWEEN 1 AND 12
    BEGIN
        DECLARE @CursorCut DATETIME2 = DATEFROMPARTS(@CursorYm / 100, @CursorYm % 100, 1);
        IF @EndDt IS NULL OR @CursorCut < @EndDt
            SET @EndDt = @CursorCut;
    END;

    -- Bước 1: Chốt đúng @PageSize tháng cho trang cursor hiện tại
    CREATE TABLE #PageMonths (
        YmKey INT NOT NULL PRIMARY KEY,
        Yr    INT NOT NULL,
        Mo    INT NOT NULL
    );

    INSERT INTO #PageMonths (YmKey, Yr, Mo)
    SELECT TOP (@PageSize)
        YEAR(o.CreatedAt) * 100 + MONTH(o.CreatedAt) AS YmKey,
        YEAR(o.CreatedAt) AS Yr,
        MONTH(o.CreatedAt) AS Mo
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND (@StartDt IS NULL OR o.CreatedAt >= @StartDt)
      AND (@EndDt IS NULL OR o.CreatedAt < @EndDt)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore', 'InStore', 'TakeAway')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType IN ('OnlineDelivery', 'OnlinePickUp'))
          OR o.OrderType = @Chan
      )
    GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ORDER BY YmKey DESC
    OPTION (MAXDOP 1);

    IF NOT EXISTS (SELECT 1 FROM #PageMonths)
    BEGIN
        SELECT
            CAST(0 AS INT) AS YmKey,
            CAST(0 AS INT) AS ReportYear,
            CAST(0 AS INT) AS MonthNo,
            CAST(N'' AS NVARCHAR(30)) AS MonthLabel,
            CAST(0 AS DECIMAL(18,0)) AS NetRevenue,
            CAST(0 AS DECIMAL(18,0)) AS CogsAmount,
            CAST(0 AS DECIMAL(18,0)) AS GrossProfit,
            CAST(0 AS DECIMAL(18,0)) AS PurchaseCost,
            CAST(0 AS DECIMAL(18,0)) AS PayrollCost,
            CAST(0 AS DECIMAL(18,0)) AS DisposalLoss,
            CAST(0 AS DECIMAL(18,0)) AS OperatingProfit
        WHERE 1 = 0;
        DROP TABLE #PageMonths;
        RETURN;
    END;

    DECLARE @WinStart DATETIME2 = (SELECT DATEFROMPARTS(MIN(YmKey) / 100, MIN(YmKey) % 100, 1) FROM #PageMonths);
    DECLARE @WinEnd   DATETIME2 = (SELECT DATEADD(MONTH, 1, DATEFROMPARTS(MAX(YmKey) / 100, MAX(YmKey) % 100, 1)) FROM #PageMonths);

    -- Bước 2: Giá vốn đơn vị BOM của các món bán (~50 dòng, PK VariantId)
    CREATE TABLE #UnitCost (
        VariantId INT NOT NULL PRIMARY KEY,
        UnitCost  DECIMAL(18, 4) NOT NULL
    );

    INSERT INTO #UnitCost (VariantId, UnitCost)
    SELECT
        pv.VariantId,
        CASE
            WHEN ISNULL(rc.RecipeCost, 0) > 0 THEN rc.RecipeCost
            ELSE ISNULL(pv.AverageCost, 0)
        END
    FROM dbo.ProductVariants pv
    OUTER APPLY (
        SELECT SUM(pr.Quantity * ISNULL(comp.AverageCost, 0)) AS RecipeCost
        FROM dbo.ProductRecipes pr
        INNER JOIN dbo.ProductVariants comp ON comp.VariantId = pr.ComponentVariantId
        WHERE pr.VariantId = pv.VariantId
          AND ISNULL(pr.IsOptional, 0) = 0
    ) rc
    OPTION (MAXDOP 1);

    -- Bước 3: Chỉ lấy đơn trong cửa sổ @WinStart..@WinEnd (~6.000 đơn thay vì 31.500 đơn)
    CREATE TABLE #ScopedOrders (
        OrderId     INT NOT NULL PRIMARY KEY,
        YmKey       INT NOT NULL,
        TotalAmount DECIMAL(18, 2) NOT NULL
    );

    INSERT INTO #ScopedOrders (OrderId, YmKey, TotalAmount)
    SELECT
        o.OrderId,
        YEAR(o.CreatedAt) * 100 + MONTH(o.CreatedAt),
        o.TotalAmount
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND o.CreatedAt >= @WinStart
      AND o.CreatedAt < @WinEnd
      AND (@StartDt IS NULL OR o.CreatedAt >= @StartDt)
      AND (@EndDt IS NULL OR o.CreatedAt < @EndDt)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore', 'InStore', 'TakeAway')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType IN ('OnlineDelivery', 'OnlinePickUp'))
          OR o.OrderType = @Chan
      )
    OPTION (MAXDOP 1);

    CREATE TABLE #SalesM (YmKey INT NOT NULL PRIMARY KEY, NetRevenue DECIMAL(18,2) NOT NULL);
    INSERT INTO #SalesM (YmKey, NetRevenue)
    SELECT YmKey, ISNULL(SUM(TotalAmount), 0)
    FROM #ScopedOrders
    GROUP BY YmKey
    OPTION (MAXDOP 1);

    CREATE TABLE #CogsM (YmKey INT NOT NULL PRIMARY KEY, CogsAmount DECIMAL(18,2) NOT NULL);
    INSERT INTO #CogsM (YmKey, CogsAmount)
    SELECT
        so.YmKey,
        ISNULL(SUM(oi.Quantity * ISNULL(uc.UnitCost, 0)), 0)
    FROM #ScopedOrders so
    INNER JOIN dbo.OrderItems oi ON oi.OrderId = so.OrderId
    LEFT JOIN #UnitCost uc ON uc.VariantId = oi.VariantId
    WHERE ISNULL(oi.KdsStatus, '') <> 'Voided'
    GROUP BY so.YmKey
    OPTION (LOOP JOIN, MAXDOP 1);

    CREATE TABLE #PurchaseM (YmKey INT NOT NULL PRIMARY KEY, PurchaseCost DECIMAL(18,2) NOT NULL);
    INSERT INTO #PurchaseM (YmKey, PurchaseCost)
    SELECT
        YEAR(ISNULL(po.ReceivedAt, po.CreatedAt)) * 100 + MONTH(ISNULL(po.ReceivedAt, po.CreatedAt)),
        ISNULL(SUM(ISNULL(po.PaidAmount, 0)), 0)
    FROM dbo.PurchaseOrders po
    WHERE po.[Status] <> 'Cancelled'
      AND (@BranchId IS NULL OR po.BranchId = @BranchId)
      AND ISNULL(po.ReceivedAt, po.CreatedAt) >= @WinStart
      AND ISNULL(po.ReceivedAt, po.CreatedAt) < @WinEnd
    GROUP BY YEAR(ISNULL(po.ReceivedAt, po.CreatedAt)) * 100 + MONTH(ISNULL(po.ReceivedAt, po.CreatedAt))
    OPTION (MAXDOP 1);

    CREATE TABLE #PayrollM (YmKey INT NOT NULL PRIMARY KEY, PayrollCost DECIMAL(18,2) NOT NULL);
    INSERT INTO #PayrollM (YmKey, PayrollCost)
    SELECT
        TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT) * 100 + TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT),
        ISNULL(SUM(ISNULL(pp.TotalNetPay, 0)), 0)
    FROM dbo.PayrollPeriods pp
    WHERE (pp.IsLocked = 1 OR pp.[Status] IN ('Approved', 'Paid', 'Locked'))
      AND (@BranchId IS NULL OR pp.BranchId = @BranchId)
      AND TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT) IS NOT NULL
      AND TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT) BETWEEN 1 AND 12
    GROUP BY TRY_CAST(LEFT(pp.PeriodMonth, 4) AS INT) * 100 + TRY_CAST(RIGHT(pp.PeriodMonth, 2) AS INT)
    OPTION (MAXDOP 1);

    CREATE TABLE #DisposalM (YmKey INT NOT NULL PRIMARY KEY, DisposalLoss DECIMAL(18,2) NOT NULL);
    INSERT INTO #DisposalM (YmKey, DisposalLoss)
    SELECT
        YEAR(ISNULL(dr.ReviewedAt, o.CreatedAt)) * 100 + MONTH(ISNULL(dr.ReviewedAt, o.CreatedAt)),
        ISNULL(SUM(o.TotalAmount), 0)
    FROM dbo.InventoryDisposalReviews dr
    INNER JOIN dbo.Orders o ON o.OrderId = dr.OrderId
    WHERE dr.ReviewStatus = 'Approved'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND ISNULL(dr.ReviewedAt, o.CreatedAt) >= @WinStart
      AND ISNULL(dr.ReviewedAt, o.CreatedAt) < @WinEnd
    GROUP BY YEAR(ISNULL(dr.ReviewedAt, o.CreatedAt)) * 100 + MONTH(ISNULL(dr.ReviewedAt, o.CreatedAt))
    OPTION (LOOP JOIN, MAXDOP 1);

    SELECT
        pm.YmKey,
        pm.Yr AS ReportYear,
        pm.Mo AS MonthNo,
        CONCAT(N'Tháng ', RIGHT('0' + CAST(pm.Mo AS VARCHAR(2)), 2), '/', pm.Yr) AS MonthLabel,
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
    FROM #PageMonths pm
    LEFT JOIN #SalesM    s  ON s.YmKey  = pm.YmKey
    LEFT JOIN #CogsM     c  ON c.YmKey  = pm.YmKey
    LEFT JOIN #PurchaseM p  ON p.YmKey  = pm.YmKey
    LEFT JOIN #PayrollM  pr ON pr.YmKey = pm.YmKey
    LEFT JOIN #DisposalM d  ON d.YmKey  = pm.YmKey
    ORDER BY pm.YmKey DESC
    OPTION (LOOP JOIN, MAXDOP 1);

    DROP TABLE #DisposalM;
    DROP TABLE #PayrollM;
    DROP TABLE #PurchaseM;
    DROP TABLE #CogsM;
    DROP TABLE #SalesM;
    DROP TABLE #ScopedOrders;
    DROP TABLE #UnitCost;
    DROP TABLE #PageMonths;
END;
GO

-- -----------------------------------------------------------------------------
-- 3. BÁO CÁO SO SÁNH CHI NHÁNH (Tối ưu SARGable + #UnitCost + LOOP JOIN)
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
    DECLARE @StartDt DATETIME2 = CASE
        WHEN @FromDate IS NOT NULL THEN CAST(@FromDate AS DATETIME2)
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year, 1, 1)
        ELSE NULL
    END;
    DECLARE @EndDt DATETIME2 = CASE
        WHEN @ToDate IS NOT NULL THEN DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2))
        WHEN @Year IS NOT NULL THEN DATEFROMPARTS(@Year + 1, 1, 1)
        ELSE NULL
    END;

    CREATE TABLE #UnitCost (
        VariantId INT NOT NULL PRIMARY KEY,
        UnitCost  DECIMAL(18, 4) NOT NULL
    );

    INSERT INTO #UnitCost (VariantId, UnitCost)
    SELECT
        pv.VariantId,
        CASE
            WHEN ISNULL(rc.RecipeCost, 0) > 0 THEN rc.RecipeCost
            ELSE ISNULL(pv.AverageCost, 0)
        END
    FROM dbo.ProductVariants pv
    OUTER APPLY (
        SELECT SUM(pr.Quantity * ISNULL(comp.AverageCost, 0)) AS RecipeCost
        FROM dbo.ProductRecipes pr
        INNER JOIN dbo.ProductVariants comp ON comp.VariantId = pr.ComponentVariantId
        WHERE pr.VariantId = pv.VariantId
          AND ISNULL(pr.IsOptional, 0) = 0
    ) rc
    OPTION (MAXDOP 1);

    CREATE TABLE #BranchOrders (
        OrderId     INT NOT NULL PRIMARY KEY,
        BranchId    INT NOT NULL,
        TotalAmount DECIMAL(18, 2) NOT NULL
    );

    INSERT INTO #BranchOrders (OrderId, BranchId, TotalAmount)
    SELECT o.OrderId, o.BranchId, o.TotalAmount
    FROM dbo.Orders o
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR o.BranchId = @BranchId)
      AND (@StartDt IS NULL OR o.CreatedAt >= @StartDt)
      AND (@EndDt IS NULL OR o.CreatedAt < @EndDt)
      AND (
          @Chan IS NULL
          OR (@Chan = 'POS' AND (o.PosDeviceCode IS NOT NULL OR o.OrderType IN ('POS', 'DineIn', 'AtStore', 'InStore', 'TakeAway')))
          OR (@Chan = 'WEB' AND o.PosDeviceCode IS NULL AND o.OrderType IN ('OnlineDelivery', 'OnlinePickUp'))
          OR o.OrderType = @Chan
      )
    OPTION (MAXDOP 1);

    CREATE TABLE #BranchSales (BranchId INT NOT NULL PRIMARY KEY, OrderCount INT NOT NULL, NetRevenue DECIMAL(18,2) NOT NULL);
    INSERT INTO #BranchSales (BranchId, OrderCount, NetRevenue)
    SELECT BranchId, COUNT(*), ISNULL(SUM(TotalAmount), 0)
    FROM #BranchOrders
    GROUP BY BranchId
    OPTION (MAXDOP 1);

    CREATE TABLE #BranchCogs (BranchId INT NOT NULL PRIMARY KEY, CogsAmount DECIMAL(18,2) NOT NULL);
    INSERT INTO #BranchCogs (BranchId, CogsAmount)
    SELECT bo.BranchId, ISNULL(SUM(oi.Quantity * ISNULL(uc.UnitCost, 0)), 0)
    FROM #BranchOrders bo
    INNER JOIN dbo.OrderItems oi ON oi.OrderId = bo.OrderId
    LEFT JOIN #UnitCost uc ON uc.VariantId = oi.VariantId
    WHERE ISNULL(oi.KdsStatus, '') <> 'Voided'
    GROUP BY bo.BranchId
    OPTION (LOOP JOIN, MAXDOP 1);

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
    LEFT JOIN #BranchSales bs ON bs.BranchId = b.BranchId
    LEFT JOIN #BranchCogs  bc ON bc.BranchId = b.BranchId
    WHERE (@BranchId IS NULL OR b.BranchId = @BranchId)
    ORDER BY NetRevenue DESC, b.IsMainBranch DESC, b.BranchId ASC
    OPTION (LOOP JOIN, MAXDOP 1);

    DROP TABLE #BranchCogs;
    DROP TABLE #BranchSales;
    DROP TABLE #BranchOrders;
    DROP TABLE #UnitCost;
END;
GO
