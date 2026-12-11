/* ==========================================================================
   70_pos_schema_and_sync_procs.sql
   POS Multi-Branch Schema (3NF), Tax/VAT E-Invoice (NĐ 123 & NĐ 70/2025),
   Inline TVFs (fn_POS_*) & Focused Stored Procedures (sp_POS_*)
   ========================================================================== */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

/* --------------------------------------------------------------------------
   1. NEW 3NF POS & VAT TABLES (Idempotent)
   -------------------------------------------------------------------------- */

-- 1.1 Trạm máy POS theo Chi nhánh (1 Branch -> N Terminals: QUAY-01, QUAY-02, KDS-01)
IF OBJECT_ID('dbo.PosTerminals', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PosTerminals (
        TerminalId    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PosTerminals PRIMARY KEY,
        BranchId      INT               NOT NULL CONSTRAINT FK_PosTerminals_Branches FOREIGN KEY REFERENCES dbo.Branches(BranchId),
        TerminalCode  VARCHAR(30)       NOT NULL CONSTRAINT UQ_PosTerminals_Code UNIQUE,
        TerminalName  NVARCHAR(100)     NOT NULL,
        TerminalType  VARCHAR(20)       NOT NULL CONSTRAINT DF_PosTerminals_Type DEFAULT ('COUNTER'), -- COUNTER | KDS
        IsActive      BIT               NOT NULL CONSTRAINT DF_PosTerminals_IsActive DEFAULT (1),
        CreatedAt     DATETIME2(0)      NOT NULL CONSTRAINT DF_PosTerminals_CreatedAt DEFAULT (SYSDATETIME())
    );
END;
GO

-- 1.2 Cấu hình vận hành POS riêng từng Chi nhánh (không phụ thuộc ngành cà phê)
IF OBJECT_ID('dbo.PosStoreConfigs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PosStoreConfigs (
        BranchId                INT           NOT NULL CONSTRAINT PK_PosStoreConfigs PRIMARY KEY
                                              CONSTRAINT FK_PosStoreConfigs_Branches FOREIGN KEY REFERENCES dbo.Branches(BranchId),
        EnableFloorMap          BIT           NOT NULL CONSTRAINT DF_PosStoreConfigs_Floor DEFAULT (1),
        AllowMultiOrderPerTable BIT           NOT NULL CONSTRAINT DF_PosStoreConfigs_Multi DEFAULT (1),
        EnableKds               BIT           NOT NULL CONSTRAINT DF_PosStoreConfigs_Kds DEFAULT (1),
        StoreTaxCode            VARCHAR(20)   NOT NULL CONSTRAINT DF_PosStoreConfigs_TaxCode DEFAULT ('0316891975'),
        InvoiceSeries           VARCHAR(20)   NOT NULL CONSTRAINT DF_PosStoreConfigs_Series DEFAULT ('1C26TFC'),
        UpdatedAt               DATETIME2(0)  NOT NULL CONSTRAINT DF_PosStoreConfigs_UpdatedAt DEFAULT (SYSDATETIME())
    );
END;
GO

-- 1.3 Danh mục thuế suất GTGT (3NF: tách riêng khỏi hóa đơn)
IF OBJECT_ID('dbo.TaxRates', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaxRates (
        TaxRateId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TaxRates PRIMARY KEY,
        TaxCode        VARCHAR(20)       NOT NULL CONSTRAINT UQ_TaxRates_Code UNIQUE,
        TaxName        NVARCHAR(100)     NOT NULL,
        RatePercent    DECIMAL(5,2)      NOT NULL,
        IsTaxInclusive BIT               NOT NULL CONSTRAINT DF_TaxRates_Inclusive DEFAULT (1),
        EffectiveFrom  DATE              NOT NULL,
        EffectiveTo    DATE              NULL,
        IsDefault      BIT               NOT NULL CONSTRAINT DF_TaxRates_Default DEFAULT (0),
        IsActive       BIT               NOT NULL CONSTRAINT DF_TaxRates_Active DEFAULT (1)
    );
END;
GO

-- 1.4 Hóa đơn điện tử / Snapshot VAT bất biến theo từng Order (NĐ 123/2020 & NĐ 70/2025)
IF OBJECT_ID('dbo.VatInvoices', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.VatInvoices (
        VatInvoiceId    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_VatInvoices PRIMARY KEY,
        OrderId         INT               NOT NULL CONSTRAINT UQ_VatInvoices_Order UNIQUE
                                                   CONSTRAINT FK_VatInvoices_Orders FOREIGN KEY REFERENCES dbo.Orders(OrderId),
        BranchId        INT               NOT NULL CONSTRAINT FK_VatInvoices_Branches FOREIGN KEY REFERENCES dbo.Branches(BranchId),
        TaxRateId       INT               NOT NULL CONSTRAINT FK_VatInvoices_TaxRates FOREIGN KEY REFERENCES dbo.TaxRates(TaxRateId),
        InvoiceSeries   VARCHAR(20)       NOT NULL,
        InvoiceNumber   VARCHAR(40)       NOT NULL,
        LookupCode      VARCHAR(50)       NOT NULL CONSTRAINT UQ_VatInvoices_Lookup UNIQUE,
        StoreTaxCode    VARCHAR(20)       NOT NULL,
        BuyerTaxCode    VARCHAR(20)       NULL,
        BuyerName       NVARCHAR(200)     NULL,
        BuyerAddress    NVARCHAR(300)     NULL,
        BuyerEmail      VARCHAR(150)      NULL,
        VatRateSnapshot DECIMAL(5,2)      NOT NULL,
        NetAmount       DECIMAL(18,0)     NOT NULL,
        VatAmount       DECIMAL(18,0)     NOT NULL,
        GrandTotal      DECIMAL(18,0)     NOT NULL,
        IssuedAt        DATETIME2(0)      NOT NULL CONSTRAINT DF_VatInvoices_IssuedAt DEFAULT (SYSDATETIME())
    );
END;
GO

-- 1.5 Bổ sung cột TerminalId cho Shifts (nếu chưa có) để 1 chi nhánh mở nhiều két độc lập
IF COL_LENGTH('dbo.Shifts', 'TerminalId') IS NULL
BEGIN
    ALTER TABLE dbo.Shifts
        ADD TerminalId INT NULL CONSTRAINT FK_Shifts_PosTerminals FOREIGN KEY REFERENCES dbo.PosTerminals(TerminalId);
END;
GO

-- 1.6 Index tối ưu cho truy vấn POS theo Chi nhánh & Thẻ bàn (1 Bàn -> 0..N Đơn)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Orders_Branch_Table_Status' AND object_id = OBJECT_ID('dbo.Orders'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Orders_Branch_Table_Status
        ON dbo.Orders (BranchId, DiningTableId, OrderStatus, PaymentStatus)
        INCLUDE (OrderCode, TotalAmount, CreatedAt);
END;
GO

/* --------------------------------------------------------------------------
   2. IDEMPOTENT SEED DATA (TaxRates, PosTerminals, PosStoreConfigs)
   -------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM dbo.TaxRates WHERE TaxCode = 'VAT8')
BEGIN
    INSERT INTO dbo.TaxRates (TaxCode, TaxName, RatePercent, IsTaxInclusive, EffectiveFrom, EffectiveTo, IsDefault, IsActive)
    VALUES
        ('VAT8',  N'Thuế GTGT 8% (NQ 204/2025/QH15)', 8.00,  1, '2025-07-01', '2026-12-31', 1, 1),
        ('VAT10', N'Thuế GTGT 10% (Chuẩn)',           10.00, 1, '2025-01-01', NULL,         0, 1),
        ('VAT0',  N'Không chịu thuế / 0%',            0.00,  1, '2025-01-01', NULL,         0, 1);
END;
GO

-- Tự tạo PosStoreConfigs và Terminal QUAY-01 cho mọi chi nhánh bán lẻ (không phải Kho Tổng)
INSERT INTO dbo.PosStoreConfigs (BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds)
SELECT b.BranchId, 1, 1, 1
FROM dbo.Branches b
WHERE b.IsCentralWarehouse = 0
  AND NOT EXISTS (SELECT 1 FROM dbo.PosStoreConfigs c WHERE c.BranchId = b.BranchId);

INSERT INTO dbo.PosTerminals (BranchId, TerminalCode, TerminalName, TerminalType)
SELECT b.BranchId, CONCAT(b.BranchCode, '-POS01'), N'Quầy 01 · ' + b.BranchName, 'COUNTER'
FROM dbo.Branches b
WHERE b.IsCentralWarehouse = 0
  AND NOT EXISTS (
      SELECT 1 FROM dbo.PosTerminals t WHERE t.TerminalCode = CONCAT(b.BranchCode, '-POS01')
  );
GO

/* --------------------------------------------------------------------------
   3. INLINE TABLE-VALUED FUNCTIONS (fn_POS_*)
   (Chỉ dùng Inline TVF để SQL Server tối ưu execution plan, không row-by-row)
   -------------------------------------------------------------------------- */

-- 3.1 Trạng thái động của toàn bộ Thẻ bàn trong 1 Chi nhánh (1 Bàn -> 0..N Đơn, Kiểu 1 Trả trước)
CREATE OR ALTER FUNCTION dbo.fn_POS_GetTableStatus
(
    @BranchId INT
)
RETURNS TABLE
AS
RETURN
(
    SELECT
        t.TableId,
        t.AreaId,
        a.AreaName,
        t.TableCode,
        t.TableName,
        COUNT(o.OrderId) AS ActiveOrderCount,
        SUM(CASE WHEN o.PaymentStatus = 'Paid' AND o.OrderStatus NOT IN ('Completed', 'Cancelled') THEN 1 ELSE 0 END) AS WaitingHandoffCount,
        ISNULL(SUM(o.TotalAmount), 0) AS ActiveTotalAmount,
        MIN(o.CreatedAt) AS EarliestOpenedAt,
        CASE WHEN COUNT(o.OrderId) > 0 THEN 'Occupied' ELSE 'Available' END AS LiveStatus
    FROM dbo.DiningTables t
    INNER JOIN dbo.DiningAreas a ON a.AreaId = t.AreaId
    LEFT JOIN dbo.Orders o
        ON o.DiningTableId = t.TableId
       AND o.BranchId = @BranchId
       AND o.OrderStatus NOT IN ('Completed', 'Cancelled', 'Refunded', 'Voided')
    WHERE a.BranchId = @BranchId
      AND a.IsActive = 1
      AND t.IsActive = 1
    GROUP BY t.TableId, t.AreaId, a.AreaName, t.TableCode, t.TableName
);
GO

-- 3.2 Tổng hợp dòng tiền két của 1 Ca làm việc (tính động từ PaymentTransactions & CashDrawerTransactions)
CREATE OR ALTER FUNCTION dbo.fn_POS_GetShiftCashSummary
(
    @ShiftId INT
)
RETURNS TABLE
AS
RETURN
(
    SELECT
        s.ShiftId,
        s.BranchId,
        s.TerminalId,
        s.CashierId,
        s.StartTime,
        s.EndTime,
        s.ShiftStatus,
        s.StartingCash,
        ISNULL(pt.CashSales, 0)   AS CashSales,
        ISNULL(pt.VietQrSales, 0) AS VietQrSales,
        ISNULL(cd.CashIn, 0)      AS TotalCashIn,
        ISNULL(cd.CashOut, 0)     AS TotalCashOut,
        s.StartingCash + ISNULL(pt.CashSales, 0) + ISNULL(cd.CashIn, 0) - ISNULL(cd.CashOut, 0) AS ExpectedCash
    FROM dbo.Shifts s
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN p.PaymentMethod = 'Cash'   AND p.TransactionType = 'Sale' THEN p.Amount
                     WHEN p.PaymentMethod = 'Cash'   AND p.TransactionType = 'Refund' THEN -p.Amount ELSE 0 END) AS CashSales,
            SUM(CASE WHEN p.PaymentMethod = 'VietQR' AND p.TransactionType = 'Sale' THEN p.Amount
                     WHEN p.PaymentMethod = 'VietQR' AND p.TransactionType = 'Refund' THEN -p.Amount ELSE 0 END) AS VietQrSales
        FROM dbo.PaymentTransactions p
        WHERE p.ShiftId = s.ShiftId
    ) pt
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN c.TxType = 'CASH_IN'  THEN c.Amount ELSE 0 END) AS CashIn,
            SUM(CASE WHEN c.TxType = 'CASH_OUT' THEN c.Amount ELSE 0 END) AS CashOut
        FROM dbo.CashDrawerTransactions c
        WHERE c.ShiftId = s.ShiftId
    ) cd
    WHERE s.ShiftId = @ShiftId
);
GO

/* --------------------------------------------------------------------------
   4. FOCUSED STORED PROCEDURES (sp_POS_*)
   (Dùng #TempTable cho các SP tổng hợp/multi-resultset, mỗi SP đúng 1 nhiệm vụ)
   -------------------------------------------------------------------------- */

-- 4.1 Khởi tạo toàn bộ dữ liệu trạm POS theo Chi nhánh & Terminal (Dapper QueryMultipleAsync)
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetBootstrap
    @BranchId     INT,
    @TerminalCode VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Đổ trạng thái bàn vào #TempTable 1 lần để dùng chung nếu cần mở rộng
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

    -- Result 2: Ca đang mở của Chi nhánh / Terminal + dòng tiền từ fn_POS_GetShiftCashSummary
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

    -- Result 4: Danh sách thẻ bàn + trạng thái động từ #ActiveTables
    SELECT TableId, AreaId, AreaName, TableCode, TableName,
           ActiveOrderCount, WaitingHandoffCount, ActiveTotalAmount, EarliestOpenedAt, LiveStatus
    FROM #ActiveTables
    ORDER BY AreaId, TableCode;

    -- Result 5: Thuế suất mặc định đang hiệu lực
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

    -- Result 7: Sản phẩm đang bán (ERP)
    SELECT ProductId, ISNULL(CategoryId, 0) AS CategoryId, ProductCode, ProductName, ImageUrl, IsPerishable
    FROM dbo.Products
    WHERE IsActive = 1
    ORDER BY ProductId;

    -- Result 8: Biến thể / Size & Giá bán (ERP)
    SELECT VariantId, ProductId, SizeName, BasePrice
    FROM dbo.ProductVariants
    WHERE IsActive = 1
    ORDER BY ProductId, BasePrice;

    -- Result 9: Topping (EXT_FNB)
    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId;

    -- Result 10: Khách hàng tích điểm (CRM)
    SELECT TOP 100
        c.CustomerId,
        u.FullName,
        ISNULL(u.PhoneNumber, '') AS PhoneNumber,
        c.LoyaltyPoints
    FROM dbo.Customers c
    INNER JOIN dbo.Users u ON u.UserId = c.UserId
    WHERE u.IsActive = 1
    ORDER BY c.LoyaltyPoints DESC, c.CustomerId;

    -- Result 11: Mã giảm giá còn hiệu lực (CRM)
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

-- 4.2 Cập nhật cấu hình quầy POS theo Chi nhánh (/pos/shift -> tab Cấu hình quầy)
CREATE OR ALTER PROCEDURE dbo.sp_POS_UpdateStoreConfig
    @BranchId                INT,
    @EnableFloorMap          BIT,
    @AllowMultiOrderPerTable BIT,
    @EnableKds               BIT
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM dbo.PosStoreConfigs WHERE BranchId = @BranchId)
    BEGIN
        UPDATE dbo.PosStoreConfigs
        SET EnableFloorMap          = @EnableFloorMap,
            AllowMultiOrderPerTable = @AllowMultiOrderPerTable,
            EnableKds               = @EnableKds,
            UpdatedAt               = SYSDATETIME()
        WHERE BranchId = @BranchId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.PosStoreConfigs (BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds)
        VALUES (@BranchId, @EnableFloorMap, @AllowMultiOrderPerTable, @EnableKds);
    END;

    SELECT BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds, StoreTaxCode, InvoiceSeries, UpdatedAt
    FROM dbo.PosStoreConfigs
    WHERE BranchId = @BranchId;
END;
GO

-- 4.3 Thanh toán đơn POS (Kiểu 1 Trả trước) + Sinh VAT Invoice bất biến + Cộng điểm CRM (nếu có)
CREATE OR ALTER PROCEDURE dbo.sp_POS_CheckoutOrder
    @BranchId        INT,
    @ShiftId         INT,
    @CashierId       INT,
    @OrderType       VARCHAR(20),        -- 'DineIn' | 'TakeAway'
    @DiningTableId   INT          = NULL,
    @CustomerId      INT          = NULL,
    @VoucherCode     VARCHAR(50)  = NULL,
    @SubTotal        DECIMAL(18,0),
    @DiscountAmount  DECIMAL(18,0) = 0,
    @RoundingAmount  DECIMAL(18,0) = 0,
    @TotalAmount     DECIMAL(18,0),
    @CashAmount      DECIMAL(18,0) = 0,
    @VietQrAmount    DECIMAL(18,0) = 0,
    @ItemsJson       NVARCHAR(MAX),      -- JSON array: [{variantId, productName, sizeName, unitPrice, quantity, totalPrice, icePercent, sugarPercent, notes}]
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

    -- Parse danh sách món vào #OrderItems để kiểm tra & insert gọn 1 lần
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
        RAISERROR(N'Đơn hàng phải có ít nhất 1 món.', 16, 1);
        RETURN;
    END;

    -- Lấy thuế suất GTGT mặc định (8%) & thông tin hóa đơn của chi nhánh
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

    -- Tính ngược VAT 8% giá đã gồm thuế (NĐ 123 / NĐ 70)
    DECLARE @NetAmount DECIMAL(18,0) = ROUND(@TotalAmount / (1.0 + (@VatRate / 100.0)), 0);
    DECLARE @VatAmount DECIMAL(18,0) = @TotalAmount - @NetAmount;

    -- Sinh mã đơn theo ngày
    DECLARE @OrderCode VARCHAR(40) = CONCAT(
        'POS-', FORMAT(SYSDATETIME(), 'yyMMdd-HHmmss'), '-', RIGHT('000' + CAST(ABS(CHECKSUM(NEWID())) % 1000 AS VARCHAR(3)), 3)
    );

    -- 1) Tạo Order (Kiểu 1 Trả trước: PaymentStatus='Paid', OrderStatus='Preparing' -> giữ thẻ bàn ĐỎ tới khi giao nước)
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

    -- 2) Insert OrderItems từ #OrderItems (KdsStatus = 'Sent' để đẩy thẳng sang KDS)
    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        @NewOrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, 'Sent', 1, 0, IcePercent, SugarPercent
    FROM #OrderItems;

    -- 3) Ghi PaymentTransactions (hỗ trợ thanh toán kết hợp Tiền mặt + VietQR)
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

    -- 4) Sinh VatInvoices bất biến (Snapshot thuế GTGT)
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

    -- 5) Cộng điểm CRM nếu đơn có gắn khách hàng (1 điểm / 10.000đ)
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

-- 4.4 Xác nhận giao nước xong & tự nhả thẻ bàn (Kiểu 1 Trả trước)
CREATE OR ALTER PROCEDURE dbo.sp_POS_CompleteHandoff
    @BranchId INT,
    @OrderId  INT
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.Orders
    SET OrderStatus = 'Completed',
        UpdatedAt   = SYSDATETIME()
    WHERE OrderId = @OrderId
      AND BranchId = @BranchId
      AND PaymentStatus = 'Paid'
      AND OrderStatus NOT IN ('Completed', 'Cancelled', 'Refunded', 'Voided');

    IF @@ROWCOUNT = 0
    BEGIN
        RAISERROR(N'Không tìm thấy đơn đã thanh toán hợp lệ để xác nhận giao món.', 16, 1);
        RETURN;
    END;

    UPDATE dbo.OrderItems
    SET KdsStatus = 'Ready'
    WHERE OrderId = @OrderId
      AND KdsStatus <> 'Voided';

    SELECT OrderId, OrderCode, DiningTableId, OrderStatus, UpdatedAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO

-- 4.5 Chuyển đơn sang thẻ bàn khác (kiểm tra AllowMultiOrderPerTable qua fn_POS_GetTableStatus)
CREATE OR ALTER PROCEDURE dbo.sp_POS_MoveOrderToTable
    @BranchId      INT,
    @OrderId       INT,
    @TargetTableId INT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @AllowMulti BIT = 1;
    SELECT @AllowMulti = AllowMultiOrderPerTable
    FROM dbo.PosStoreConfigs
    WHERE BranchId = @BranchId;

    DECLARE @TargetActiveCount INT = 0;
    SELECT @TargetActiveCount = ActiveOrderCount
    FROM dbo.fn_POS_GetTableStatus(@BranchId)
    WHERE TableId = @TargetTableId;

    IF @AllowMulti = 0 AND @TargetActiveCount > 0
    BEGIN
        RAISERROR(N'Thẻ bàn đích đang có khách và chi nhánh đang tắt chế độ ngồi ghép.', 16, 1);
        RETURN;
    END;

    UPDATE dbo.Orders
    SET DiningTableId = @TargetTableId,
        OrderType     = 'DineIn',
        UpdatedAt     = SYSDATETIME()
    WHERE OrderId = @OrderId
      AND BranchId = @BranchId
      AND OrderStatus NOT IN ('Completed', 'Cancelled', 'Refunded', 'Voided');

    SELECT OrderId, OrderCode, DiningTableId, OrderType, UpdatedAt
    FROM dbo.Orders
    WHERE OrderId = @OrderId;
END;
GO

-- 4.6 Đóng ca mù (Blind Close) dùng fn_POS_GetShiftCashSummary
CREATE OR ALTER PROCEDURE dbo.sp_POS_CloseShiftBlind
    @BranchId    INT,
    @ShiftId     INT,
    @CountedCash DECIMAL(18,0),
    @Notes       NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ExpectedCash DECIMAL(18,0), @CashSales DECIMAL(18,0), @CashIn DECIMAL(18,0), @CashOut DECIMAL(18,0);

    SELECT
        @ExpectedCash = ExpectedCash,
        @CashSales    = CashSales,
        @CashIn       = TotalCashIn,
        @CashOut      = TotalCashOut
    FROM dbo.fn_POS_GetShiftCashSummary(@ShiftId)
    WHERE BranchId = @BranchId
      AND ShiftStatus = 'Open';

    IF @ExpectedCash IS NULL
    BEGIN
        RAISERROR(N'Ca làm việc không tồn tại hoặc đã đóng.', 16, 1);
        RETURN;
    END;

    DECLARE @Diff DECIMAL(18,0) = @CountedCash - @ExpectedCash;

    UPDATE dbo.Shifts
    SET EndTime        = SYSDATETIME(),
        EndingCash     = @CountedCash,
        ExpectedCash   = @ExpectedCash,
        TotalCashSales = @CashSales,
        TotalCashIn    = @CashIn,
        TotalCashOut   = @CashOut,
        Difference     = @Diff,
        ShiftStatus    = 'Closed',
        Notes          = ISNULL(@Notes, Notes)
    WHERE ShiftId = @ShiftId;

    DECLARE @HandoverTables INT = (
        SELECT COUNT(*) FROM dbo.fn_POS_GetTableStatus(@BranchId) WHERE LiveStatus = 'Occupied'
    );

    SELECT
        @ShiftId        AS ShiftId,
        @ExpectedCash   AS ExpectedCash,
        @CountedCash    AS CountedCash,
        @Diff           AS Difference,
        @HandoverTables AS HandoverTables;
END;
GO
