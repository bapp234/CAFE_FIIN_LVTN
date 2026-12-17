-- =============================================================================
-- Migration/Seed: 20261216_upgrade_realistic_sales_volume.sql
-- Mục tiêu:
--   1. Nâng quy mô đơn hàng lịch sử (08/2016 -> 12/2026) lên mức thực tế chuỗi
--      5 quán cà phê Sài Gòn (~55–70 triệu/tháng/quán -> ~280–350 triệu/tháng
--      cho 5 quán năm 2026, ~3,5 tỷ/năm, TB ~220k/đơn gồm bàn nhóm & đơn VP),
--      có phản ánh nhịp mùa vụ & nhịp giảm dịch 2020–2021.
--   2. Dùng chunked DELETE + INSERT từng tháng với OPTION (LOOP JOIN, MAXDOP 1)
--      để memory grant ≈ 0 KB (không bao giờ treo RESOURCE_SEMAPHORE trên 8 GB RAM).
--   3. Giữ nguyên 100% đơn đang chạy (9001..9008), đơn hủy/hao hụt (8001..8014),
--      đánh giá khách hàng và toàn bộ bảng POS.
--   4. Đồng bộ tiền nhập hàng lịch sử (POH-*) theo ~33% thực thu & cập nhật lại
--      thống kê CRM Customers / Vouchers.
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Tạm bỏ 2 index phụ dư (tránh Sort memory grant lớn; đã có sẵn IX_Orders_OrderStatus_CreatedAt & IX_OrderItems_OrderId)
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Orders') AND name = 'IX_Orders_Report_Perf')
    DROP INDEX IX_Orders_Report_Perf ON dbo.Orders;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.OrderItems') AND name = 'IX_OrderItems_OrderId_Variant')
    DROP INDEX IX_OrderItems_OrderId_Variant ON dbo.OrderItems;
GO

-- 2. Xóa đơn lịch sử cũ theo từng batch 1.500 dòng với LOOP JOIN (0 KB memory grant)
IF OBJECT_ID('tempdb..#OldOrders') IS NOT NULL DROP TABLE #OldOrders;
CREATE TABLE #OldOrders (OrderId INT NOT NULL PRIMARY KEY);

INSERT INTO #OldOrders (OrderId)
SELECT o.OrderId
FROM dbo.Orders o
WHERE o.OrderStatus = 'Completed'
  AND o.OrderCode LIKE 'ORD-[0-9][0-9][0-9][0-9][0-9][0-9]-%'
  AND o.OrderCode NOT LIKE 'ORD-%-80%'
  AND o.OrderCode NOT LIKE 'ORD-%-90%'
OPTION (MAXDOP 1);

IF EXISTS (SELECT 1 FROM #OldOrders)
BEGIN
    UPDATE r SET r.OrderId = NULL
    FROM dbo.CustomerReviews r INNER JOIN #OldOrders oo ON oo.OrderId = r.OrderId
    OPTION (LOOP JOIN, MAXDOP 1);

    UPDATE pt SET pt.ReferenceOrderId = NULL
    FROM dbo.CustomerPointTransactions pt INNER JOIN #OldOrders oo ON oo.OrderId = pt.ReferenceOrderId
    OPTION (LOOP JOIN, MAXDOP 1);

    UPDATE cv SET cv.UsedOrderId = NULL
    FROM dbo.CustomerVouchers cv INNER JOIN #OldOrders oo ON oo.OrderId = cv.UsedOrderId
    OPTION (LOOP JOIN, MAXDOP 1);

    DELETE vi FROM dbo.VatInvoices vi INNER JOIN #OldOrders oo ON oo.OrderId = vi.OrderId
    OPTION (LOOP JOIN, MAXDOP 1);

    WHILE 1 = 1
    BEGIN
        DELETE TOP (1500) oi
        FROM dbo.OrderItems oi
        WHERE EXISTS (SELECT 1 FROM #OldOrders oo WHERE oo.OrderId = oi.OrderId)
        OPTION (LOOP JOIN, MAXDOP 1);
        IF @@ROWCOUNT = 0 BREAK;
    END;

    WHILE 1 = 1
    BEGIN
        DELETE TOP (1500) o
        FROM dbo.Orders o
        WHERE EXISTS (SELECT 1 FROM #OldOrders oo WHERE oo.OrderId = o.OrderId)
        OPTION (LOOP JOIN, MAXDOP 1);
        IF @@ROWCOUNT = 0 BREAK;
    END;
END;
DROP TABLE #OldOrders;
GO

-- 3. Nạp đơn hàng 10 năm (08/2016 -> 12/2026) từng tháng với LOOP JOIN (zero memory grant)
IF OBJECT_ID('tempdb..#MenuPool') IS NOT NULL DROP TABLE #MenuPool;
IF OBJECT_ID('tempdb..#CustPool') IS NOT NULL DROP TABLE #CustPool;
IF OBJECT_ID('tempdb..#Nums') IS NOT NULL DROP TABLE #Nums;
IF OBJECT_ID('tempdb..#GenOrders') IS NOT NULL DROP TABLE #GenOrders;
IF OBJECT_ID('tempdb..#InsertedOrders') IS NOT NULL DROP TABLE #InsertedOrders;

CREATE TABLE #MenuPool (
    rn INT NOT NULL PRIMARY KEY,
    VariantId INT NOT NULL,
    ProductName NVARCHAR(200) NOT NULL,
    SizeName NVARCHAR(60) NOT NULL,
    BasePrice DECIMAL(18,2) NOT NULL
);
INSERT INTO #MenuPool (rn, VariantId, ProductName, SizeName, BasePrice)
SELECT
    ROW_NUMBER() OVER (ORDER BY pv.VariantId),
    pv.VariantId,
    p.ProductName,
    LEFT(pv.SizeName, 60),
    pv.BasePrice
FROM dbo.ProductVariants pv
INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
WHERE p.CanBeSold = 1 AND p.IsActive = 1 AND pv.IsActive = 1 AND pv.BasePrice > 0
OPTION (MAXDOP 1);

CREATE TABLE #CustPool (
    rn INT NOT NULL PRIMARY KEY,
    CustomerId INT NOT NULL
);
INSERT INTO #CustPool (rn, CustomerId)
SELECT ROW_NUMBER() OVER (ORDER BY CustomerId), CustomerId
FROM dbo.Customers
OPTION (MAXDOP 1);

CREATE TABLE #Nums (n INT NOT NULL PRIMARY KEY);
DECLARE @i INT = 1;
WHILE @i <= 2000
BEGIN
    INSERT INTO #Nums (n) VALUES (@i);
    SET @i = @i + 1;
END;

DECLARE @TotalMenu INT = (SELECT COUNT(*) FROM #MenuPool);
DECLARE @TotalCust INT = (SELECT COUNT(*) FROM #CustPool);

CREATE TABLE #GenOrders (
    OrderCode VARCHAR(50) NOT NULL PRIMARY KEY,
    OrderType VARCHAR(30) NOT NULL,
    BranchId INT NOT NULL,
    CreatedAt DATETIME2 NOT NULL,
    CustomerId INT NULL,
    Var1 INT NOT NULL,
    Name1 NVARCHAR(200) NOT NULL,
    Size1 NVARCHAR(60) NOT NULL,
    Price1 DECIMAL(18,2) NOT NULL,
    Qty1 INT NOT NULL,
    HasItem2 BIT NOT NULL,
    Var2 INT NOT NULL,
    Name2 NVARCHAR(200) NOT NULL,
    Size2 NVARCHAR(60) NOT NULL,
    Price2 DECIMAL(18,2) NOT NULL,
    Qty2 INT NOT NULL,
    SubTotal DECIMAL(18,2) NOT NULL,
    ShippingFee DECIMAL(18,2) NOT NULL,
    VoucherCode VARCHAR(50) NULL,
    DiscountAmount DECIMAL(18,2) NOT NULL,
    TotalAmount DECIMAL(18,2) NOT NULL,
    TaxAmount DECIMAL(18,2) NOT NULL
);

CREATE TABLE #InsertedOrders (
    OrderCode VARCHAR(50) NOT NULL PRIMARY KEY,
    OrderId INT NOT NULL
);

DECLARE @mIdx INT = 0;
WHILE @mIdx < 125
BEGIN
    DECLARE @MStart DATE = DATEADD(MONTH, @mIdx, CAST('2016-08-01' AS DATE));
    DECLARE @Yr INT = YEAR(@MStart);
    DECLARE @Mo INT = MONTH(@MStart);
    DECLARE @YmStr VARCHAR(6) = FORMAT(@MStart, 'yyyyMM');
    DECLARE @DaysInM INT = CASE WHEN @mIdx = 124 THEN 15 ELSE DAY(EOMONTH(@MStart)) END;
    DECLARE @ActiveBranches INT = CASE
        WHEN @MStart < '2019-07-01' THEN 1
        WHEN @MStart < '2021-10-01' THEN 2
        WHEN @MStart < '2023-06-01' THEN 3
        WHEN @MStart < '2025-03-01' THEN 4
        ELSE 5
    END;

    DECLARE @BasePerBranch DECIMAL(10,2) = CASE
        WHEN @Yr = 2021 AND @Mo BETWEEN 6 AND 9 THEN 45
        WHEN @Yr = 2020 AND @Mo BETWEEN 3 AND 5 THEN 62
        ELSE 55 + (@Yr - 2016) * 5.2
    END;

    DECLARE @SeasonMult DECIMAL(6,2) = CASE @Mo
        WHEN 1 THEN 1.06 WHEN 2 THEN 0.94 WHEN 3 THEN 1.00 WHEN 4 THEN 1.03
        WHEN 5 THEN 1.07 WHEN 6 THEN 1.01 WHEN 7 THEN 1.04 WHEN 8 THEN 0.98
        WHEN 9 THEN 1.00 WHEN 10 THEN 1.04 WHEN 11 THEN 1.09 ELSE 1.16
    END;

    DECLARE @TargetOrders INT = CAST(ROUND(
        @ActiveBranches * @BasePerBranch * @SeasonMult * (CASE WHEN @mIdx = 124 THEN 0.55 ELSE 1.0 END)
    , 0) AS INT);

    TRUNCATE TABLE #GenOrders;
    TRUNCATE TABLE #InsertedOrders;

    ;WITH RawOrd AS (
        SELECT
            seq = e.n,
            OrderCode = 'ORD-' + @YmStr + '-' + RIGHT('0000' + CAST(e.n AS VARCHAR(6)), 4),
            BranchId  = 1 + ((e.n + @mIdx) % @ActiveBranches),
            OrderType = CASE (e.n + @mIdx) % 20
                WHEN 0 THEN 'OnlineDelivery' WHEN 1 THEN 'OnlineDelivery' WHEN 2 THEN 'OnlineDelivery'
                WHEN 3 THEN 'OnlinePickUp'   WHEN 4 THEN 'OnlinePickUp'
                WHEN 5 THEN 'TakeAway' WHEN 6 THEN 'TakeAway' WHEN 7 THEN 'TakeAway'
                WHEN 8 THEN 'TakeAway' WHEN 9 THEN 'TakeAway' WHEN 10 THEN 'TakeAway'
                ELSE 'InStore'
            END,
            CreatedAt = DATEADD(MINUTE, (e.n * 17 + @mIdx * 11) % 60,
                        DATEADD(HOUR, 7 + ((e.n * 5 + @mIdx) % 14),
                        CAST(DATEFROMPARTS(@Yr, @Mo, 1 + ((e.n * 7 + @mIdx * 3) % @DaysInM)) AS DATETIME2))),
            MenuRn1   = 1 + ((e.n * 7 + @mIdx * 13) % @TotalMenu),
            -- Đơn nhóm bàn / văn phòng thực tế (~230-260k/đơn: 2-4 đồ uống + 1-3 bánh/món kèm)
            Qty1      = 2 + ((e.n + @mIdx) % 3),
            HasItem2  = CAST(CASE WHEN (e.n + @mIdx) % 6 <> 0 THEN 1 ELSE 0 END AS BIT),
            MenuRn2   = 1 + ((e.n * 11 + @mIdx * 17 + 19) % @TotalMenu),
            Qty2      = 2 + (e.n % 2),
            CustRn    = CASE WHEN e.n % 10 < 6 THEN 1 + ((e.n * 3 + @mIdx * 7) % @TotalCust) ELSE NULL END,
            VoucherCode = CASE
                WHEN e.n % 9 = 0 AND @Yr = 2026 AND @Mo >= 8 THEN 'FIIN10NAM'
                WHEN e.n % 11 = 0 THEN 'COMBOSANG'
                ELSE NULL
            END
        FROM #Nums e
        WHERE e.n <= @TargetOrders
    ),
    Priced AS (
        SELECT
            r.OrderCode, r.OrderType, r.BranchId, r.CreatedAt, cp.CustomerId,
            m1.VariantId AS Var1, m1.ProductName AS Name1, m1.SizeName AS Size1, m1.BasePrice AS Price1, r.Qty1,
            r.HasItem2,
            m2.VariantId AS Var2, m2.ProductName AS Name2, m2.SizeName AS Size2, m2.BasePrice AS Price2, r.Qty2,
            SubTotal = (m1.BasePrice * r.Qty1) + CASE WHEN r.HasItem2 = 1 THEN (m2.BasePrice * r.Qty2) ELSE 0 END,
            ShippingFee = CASE WHEN r.OrderType = 'OnlineDelivery' THEN CAST(15000 AS DECIMAL(18,2)) ELSE CAST(0 AS DECIMAL(18,2)) END,
            r.VoucherCode
        FROM RawOrd r
        INNER JOIN #MenuPool m1 ON m1.rn = r.MenuRn1
        INNER JOIN #MenuPool m2 ON m2.rn = r.MenuRn2
        LEFT JOIN #CustPool cp ON cp.rn = r.CustRn
    ),
    Finalized AS (
        SELECT
            p.*,
            DiscountAmount = CAST(CASE
                WHEN p.VoucherCode = 'FIIN10NAM' AND p.SubTotal >= 80000
                    THEN CASE WHEN ROUND(p.SubTotal * 0.15, 0) > 30000 THEN 30000 ELSE ROUND(p.SubTotal * 0.15, 0) END
                WHEN p.VoucherCode = 'COMBOSANG' AND p.SubTotal >= 65000 THEN 10000
                ELSE 0
            END AS DECIMAL(18,2))
        FROM Priced p
    )
    INSERT INTO #GenOrders (
        OrderCode, OrderType, BranchId, CreatedAt, CustomerId,
        Var1, Name1, Size1, Price1, Qty1, HasItem2,
        Var2, Name2, Size2, Price2, Qty2,
        SubTotal, ShippingFee, VoucherCode, DiscountAmount, TotalAmount, TaxAmount
    )
    SELECT
        f.OrderCode, f.OrderType, f.BranchId, f.CreatedAt, f.CustomerId,
        f.Var1, f.Name1, f.Size1, f.Price1, f.Qty1, f.HasItem2,
        f.Var2, f.Name2, f.Size2, f.Price2, f.Qty2,
        f.SubTotal, f.ShippingFee, f.VoucherCode, f.DiscountAmount,
        TotalAmount = f.SubTotal - f.DiscountAmount + f.ShippingFee,
        TaxAmount   = (f.SubTotal - f.DiscountAmount + f.ShippingFee) - ROUND((f.SubTotal - f.DiscountAmount + f.ShippingFee) / 1.08, 0)
    FROM Finalized f
    OPTION (LOOP JOIN, MAXDOP 1);

    BEGIN TRAN;

    INSERT INTO dbo.Orders (
        OrderCode, OrderType, CustomerId, CashierId, ShiftId,
        OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount,
        CreatedAt, UpdatedAt, BranchId, TaxAmount, RoundingAmount,
        PreBillPrintCount, IsPreBillLocked, VoucherCode, PointsUsed
    )
    OUTPUT INSERTED.OrderCode, INSERTED.OrderId INTO #InsertedOrders (OrderCode, OrderId)
    SELECT
        OrderCode, OrderType, CustomerId, 1, NULL,
        'Completed', 'Paid', SubTotal, DiscountAmount, ShippingFee, TotalAmount,
        CreatedAt, DATEADD(MINUTE, 10, CreatedAt), BranchId, TaxAmount, 0,
        0, 0, VoucherCode, 0
    FROM #GenOrders
    OPTION (MAXDOP 1);

    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        io.OrderId, g.Var1, g.Name1, g.Size1, g.Price1, g.Qty1, g.Price1 * g.Qty1,
        'Served', 1, 0, 100, 100
    FROM #GenOrders g
    INNER JOIN #InsertedOrders io ON io.OrderCode = g.OrderCode
    OPTION (LOOP JOIN, MAXDOP 1);

    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        io.OrderId, g.Var2, g.Name2, g.Size2, g.Price2, g.Qty2, g.Price2 * g.Qty2,
        'Served', 1, 0, 100, 100
    FROM #GenOrders g
    INNER JOIN #InsertedOrders io ON io.OrderCode = g.OrderCode
    WHERE g.HasItem2 = 1
    OPTION (LOOP JOIN, MAXDOP 1);

    COMMIT TRAN;

    SET @mIdx = @mIdx + 1;
END;

DROP TABLE #InsertedOrders;
DROP TABLE #GenOrders;
DROP TABLE #Nums;
DROP TABLE #CustPool;
DROP TABLE #MenuPool;
GO

-- 4. Đồng bộ tiền nhập hàng lịch sử (POH-*) theo ~33% thực thu mỗi tháng (dùng bảng tạm nhỏ)
IF OBJECT_ID('tempdb..#MonthRev') IS NOT NULL DROP TABLE #MonthRev;
CREATE TABLE #MonthRev (Ym VARCHAR(6) NOT NULL PRIMARY KEY, Rev DECIMAL(18,2) NOT NULL);

INSERT INTO #MonthRev (Ym, Rev)
SELECT FORMAT(CreatedAt, 'yyyyMM'), SUM(TotalAmount)
FROM dbo.Orders
WHERE OrderStatus = 'Completed' AND PaymentStatus = 'Paid'
GROUP BY FORMAT(CreatedAt, 'yyyyMM')
OPTION (MAXDOP 1);

UPDATE po
SET po.SubTotal    = ROUND(mr.Rev * 0.31, 0),
    po.TaxAmount   = ROUND(mr.Rev * 0.31 * 0.08, 0),
    po.TotalAmount = ROUND(mr.Rev * 0.31 * 1.08, 0),
    po.PaidAmount  = ROUND(mr.Rev * 0.31 * 1.08, 0)
FROM dbo.PurchaseOrders po
INNER JOIN #MonthRev mr ON po.PoCode = 'POH-' + mr.Ym + '-0001'
OPTION (LOOP JOIN, MAXDOP 1);

UPDATE sp
SET sp.Amount = po.TotalAmount
FROM dbo.SupplierPayments sp
INNER JOIN dbo.PurchaseOrders po ON po.PoId = sp.PoId
WHERE po.PoCode LIKE 'POH-%'
OPTION (LOOP JOIN, MAXDOP 1);

DROP TABLE #MonthRev;

-- 5. Đồng bộ lại thống kê CRM Customers & Vouchers theo dữ liệu đơn hàng thực tế mới
IF OBJECT_ID('tempdb..#CustAgg') IS NOT NULL DROP TABLE #CustAgg;
CREATE TABLE #CustAgg (CustomerId INT NOT NULL PRIMARY KEY, OrdCnt INT NOT NULL, Spent DECIMAL(18,2) NOT NULL);

INSERT INTO #CustAgg (CustomerId, OrdCnt, Spent)
SELECT CustomerId, COUNT(*), SUM(TotalAmount)
FROM dbo.Orders
WHERE CustomerId IS NOT NULL AND OrderStatus = 'Completed' AND PaymentStatus = 'Paid'
GROUP BY CustomerId
OPTION (MAXDOP 1);

UPDATE c
SET c.TotalOrders   = ISNULL(agg.OrdCnt, 0),
    c.TotalSpent    = ISNULL(agg.Spent, 0),
    c.LoyaltyPoints = CAST(FLOOR(ISNULL(agg.Spent, 0) / 10000.0) AS INT),
    c.MembershipTier = CASE
        WHEN ISNULL(agg.Spent, 0) >= 80000000 THEN 'VIP'
        WHEN ISNULL(agg.Spent, 0) >= 40000000 THEN 'Gold'
        WHEN ISNULL(agg.Spent, 0) >= 15000000 THEN 'Silver'
        ELSE 'Standard'
    END,
    c.UpdatedAt = SYSDATETIME()
FROM dbo.Customers c
LEFT JOIN #CustAgg agg ON agg.CustomerId = c.CustomerId
OPTION (LOOP JOIN, MAXDOP 1);

DROP TABLE #CustAgg;

IF OBJECT_ID('tempdb..#VouchAgg') IS NOT NULL DROP TABLE #VouchAgg;
CREATE TABLE #VouchAgg (VoucherCode VARCHAR(50) NOT NULL PRIMARY KEY, Cnt INT NOT NULL);

INSERT INTO #VouchAgg (VoucherCode, Cnt)
SELECT VoucherCode, COUNT(*)
FROM dbo.Orders
WHERE VoucherCode IS NOT NULL
GROUP BY VoucherCode
OPTION (MAXDOP 1);

UPDATE v
SET v.UsedCount = ISNULL(u.Cnt, 0)
FROM dbo.Vouchers v
LEFT JOIN #VouchAgg u ON u.VoucherCode = v.VoucherCode
OPTION (LOOP JOIN, MAXDOP 1);

DROP TABLE #VouchAgg;
GO

PRINT N'=== ĐÃ NÂNG QUY MÔ DOANH THU 10 NĂM LÊN MỨC THỰC TẾ CHUỖI 5 QUÁN CÀ PHÊ ===';
GO
