-- =============================================================================
-- Migration 83: ERP B2B Procurement (Magic Link RFQ -> PO -> 01-VT) + VAT 2026
--               + Supplier Payments (3NF) + Periodic Rules + Incoming Stock Staging
-- Legal basis:
--   - Thông tư 99/2025/TT-BTC (hiệu lực 01/01/2026): Mẫu số 01-VT Phiếu nhập kho
--   - Luật Thuế GTGT 48/2024/QH15 & NĐ 181/2025/NĐ-CP: Ngưỡng không dùng tiền mặt 5.000.000đ
--   - Nghị định 123/2020/NĐ-CP: Thông tin Hóa đơn điện tử đầu vào
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- =============================================================================
-- 1. NEW TABLE: dbo.VatTaxRates (Chỉ quản lý Thuế GTGT đầu vào/đầu ra ERP & POS)
-- =============================================================================
IF OBJECT_ID('dbo.VatTaxRates', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.VatTaxRates (
        TaxRateId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_VatTaxRates PRIMARY KEY,
        TaxCode        VARCHAR(10)       NOT NULL CONSTRAINT UQ_VatTaxRates_Code UNIQUE,
        TaxName        NVARCHAR(100)     NOT NULL,
        RatePercent    DECIMAL(5,2)      NOT NULL CONSTRAINT DF_VatTaxRates_Rate DEFAULT (0),
        IsTaxExempt    BIT               NOT NULL CONSTRAINT DF_VatTaxRates_Exempt DEFAULT (0),
        EffectiveFrom  DATE              NOT NULL CONSTRAINT DF_VatTaxRates_From DEFAULT ('2025-07-01'),
        EffectiveTo    DATE              NULL,
        SortOrder      INT               NOT NULL CONSTRAINT DF_VatTaxRates_Sort DEFAULT (0),
        IsActive       BIT               NOT NULL CONSTRAINT DF_VatTaxRates_Active DEFAULT (1)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.VatTaxRates WHERE TaxCode = 'KCT')
    INSERT INTO dbo.VatTaxRates (TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder, IsActive)
    VALUES ('KCT', N'Không chịu thuế GTGT (KCT)', 0.00, 1, '2025-07-01', NULL, 1, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.VatTaxRates WHERE TaxCode = 'VAT0')
    INSERT INTO dbo.VatTaxRates (TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder, IsActive)
    VALUES ('VAT0', N'Thuế suất 0%', 0.00, 0, '2025-07-01', NULL, 2, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.VatTaxRates WHERE TaxCode = 'VAT5')
    INSERT INTO dbo.VatTaxRates (TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder, IsActive)
    VALUES ('VAT5', N'Thuế suất 5%', 5.00, 0, '2025-07-01', NULL, 3, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.VatTaxRates WHERE TaxCode = 'VAT8')
    INSERT INTO dbo.VatTaxRates (TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder, IsActive)
    VALUES ('VAT8', N'Thuế suất 8% (Giảm 2% đến 31/12/2026)', 8.00, 0, '2025-07-01', '2026-12-31', 4, 1);
IF NOT EXISTS (SELECT 1 FROM dbo.VatTaxRates WHERE TaxCode = 'VAT10')
    INSERT INTO dbo.VatTaxRates (TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder, IsActive)
    VALUES ('VAT10', N'Thuế suất 10%', 10.00, 0, '2025-07-01', NULL, 5, 1);
GO

-- =============================================================================
-- 2. EXPAND: dbo.Suppliers (MST & Tài khoản ngân hàng chuyển khoản >= 5tr)
-- =============================================================================
IF COL_LENGTH('dbo.Suppliers', 'TaxCode') IS NULL
    ALTER TABLE dbo.Suppliers ADD TaxCode VARCHAR(20) NULL;
IF COL_LENGTH('dbo.Suppliers', 'BankName') IS NULL
    ALTER TABLE dbo.Suppliers ADD BankName NVARCHAR(120) NULL;
IF COL_LENGTH('dbo.Suppliers', 'BankAccountNo') IS NULL
    ALTER TABLE dbo.Suppliers ADD BankAccountNo VARCHAR(40) NULL;
IF COL_LENGTH('dbo.Suppliers', 'BankAccountHolder') IS NULL
    ALTER TABLE dbo.Suppliers ADD BankAccountHolder NVARCHAR(120) NULL;
GO

-- =============================================================================
-- 3. EXPAND: dbo.PurchaseOrders (B2B Magic Link + VAT + HĐĐT + Mẫu 01-VT)
-- =============================================================================
IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'PurchaseOrders' AND COLUMN_NAME = 'BranchId' AND IS_NULLABLE = 'NO'
)
BEGIN
    ALTER TABLE dbo.PurchaseOrders ALTER COLUMN BranchId INT NULL;
END;
GO

IF COL_LENGTH('dbo.PurchaseOrders', 'QuoteToken') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD QuoteToken VARCHAR(64) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'QuoteTokenExpiresAt') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD QuoteTokenExpiresAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'QuotedAt') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD QuotedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'ExpectedDeliveryDate') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD ExpectedDeliveryDate DATE NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'SupplierQuoteCode') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD SupplierQuoteCode VARCHAR(40) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'SupplierQuoteNote') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD SupplierQuoteNote NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'SubTotal') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD SubTotal DECIMAL(18,2) NOT NULL CONSTRAINT DF_PO_SubTotal DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrders', 'TaxAmount') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD TaxAmount DECIMAL(18,2) NOT NULL CONSTRAINT DF_PO_TaxAmount DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrders', 'InvoiceSerial') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD InvoiceSerial VARCHAR(20) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'InvoiceNumber') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD InvoiceNumber VARCHAR(20) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'InvoiceDate') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD InvoiceDate DATE NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'InvoiceLookupCode') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD InvoiceLookupCode VARCHAR(80) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'ReceiptCode') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD ReceiptCode VARCHAR(30) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'DeliveryPersonName') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD DeliveryPersonName NVARCHAR(120) NULL;
IF COL_LENGTH('dbo.PurchaseOrders', 'DebitAccount') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD DebitAccount VARCHAR(10) NOT NULL CONSTRAINT DF_PO_DebitAcct DEFAULT ('152');
IF COL_LENGTH('dbo.PurchaseOrders', 'CreditAccount') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD CreditAccount VARCHAR(10) NOT NULL CONSTRAINT DF_PO_CreditAcct DEFAULT ('331');
IF COL_LENGTH('dbo.PurchaseOrders', 'ReceivedByUserId') IS NULL
    ALTER TABLE dbo.PurchaseOrders ADD ReceivedByUserId INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_PurchaseOrders_QuoteToken' AND object_id = OBJECT_ID('dbo.PurchaseOrders'))
BEGIN
    CREATE UNIQUE INDEX UX_PurchaseOrders_QuoteToken
        ON dbo.PurchaseOrders(QuoteToken)
        WHERE QuoteToken IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_PurchaseOrders_Status')
BEGIN
    ALTER TABLE dbo.PurchaseOrders WITH NOCHECK
    ADD CONSTRAINT CK_PurchaseOrders_Status
        CHECK (Status IN ('Draft', 'SentRfq', 'Quoted', 'Ordered', 'Received', 'Cancelled'));
END;
GO

-- =============================================================================
-- 4. EXPAND: dbo.PurchaseOrderItems (VariantId NULL + SL Chứng từ/Thực nhập + VAT)
-- =============================================================================
IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'PurchaseOrderItems' AND COLUMN_NAME = 'VariantId' AND IS_NULLABLE = 'NO'
)
BEGIN
    ALTER TABLE dbo.PurchaseOrderItems ALTER COLUMN VariantId INT NULL;
END;
GO

IF COL_LENGTH('dbo.PurchaseOrderItems', 'ItemName') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD ItemName NVARCHAR(150) NOT NULL CONSTRAINT DF_POI_ItemName DEFAULT (N'');
IF COL_LENGTH('dbo.PurchaseOrderItems', 'Unit') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD Unit NVARCHAR(40) NOT NULL CONSTRAINT DF_POI_Unit DEFAULT (N'Cái');
IF COL_LENGTH('dbo.PurchaseOrderItems', 'OrderedQty') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD OrderedQty DECIMAL(18,3) NOT NULL CONSTRAINT DF_POI_OrderedQty DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'ReceivedQty') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD ReceivedQty DECIMAL(18,3) NOT NULL CONSTRAINT DF_POI_ReceivedQty DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'TaxRateId') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD TaxRateId INT NULL CONSTRAINT FK_POI_VatTaxRates FOREIGN KEY REFERENCES dbo.VatTaxRates(TaxRateId);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'VatRateSnapshot') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD VatRateSnapshot DECIMAL(5,2) NOT NULL CONSTRAINT DF_POI_VatSnap DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'LineSubTotal') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD LineSubTotal DECIMAL(18,2) NOT NULL CONSTRAINT DF_POI_SubTotal DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'LineTaxAmount') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD LineTaxAmount DECIMAL(18,2) NOT NULL CONSTRAINT DF_POI_TaxAmt DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'LineTotal') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD LineTotal DECIMAL(18,2) NOT NULL CONSTRAINT DF_POI_LineTotal DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'Notes') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD Notes NVARCHAR(200) NULL;
GO

-- =============================================================================
-- 5. NEW TABLE (3NF): dbo.SupplierPayments (Thanh toán nhiều đợt & số UNC)
-- =============================================================================
IF OBJECT_ID('dbo.SupplierPayments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SupplierPayments (
        PaymentId      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SupplierPayments PRIMARY KEY,
        PoId           INT               NOT NULL CONSTRAINT FK_SupplierPayments_PO FOREIGN KEY REFERENCES dbo.PurchaseOrders(PoId),
        Amount         DECIMAL(18,2)     NOT NULL CONSTRAINT CK_SupplierPayments_Amount CHECK (Amount > 0),
        PaymentMethod  VARCHAR(20)       NOT NULL CONSTRAINT CK_SupplierPayments_Method CHECK (PaymentMethod IN ('Cash', 'BankTransfer')),
        PaymentRefCode VARCHAR(80)       NULL,
        PaidAt         DATETIME2         NOT NULL CONSTRAINT DF_SupplierPayments_PaidAt DEFAULT (SYSUTCDATETIME()),
        CreatedBy      INT               NULL,
        Notes          NVARCHAR(300)     NULL
    );
    CREATE INDEX IX_SupplierPayments_PoId ON dbo.SupplierPayments(PoId);
END;
GO

-- =============================================================================
-- 6. NEW TABLE (3NF): dbo.SupplierPeriodicRules (Lịch đặt hàng NCC định kỳ)
-- =============================================================================
IF OBJECT_ID('dbo.SupplierPeriodicRules', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SupplierPeriodicRules (
        RuleId         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SupplierPeriodicRules PRIMARY KEY,
        SupplierId     INT               NOT NULL CONSTRAINT FK_SPR_Suppliers FOREIGN KEY REFERENCES dbo.Suppliers(SupplierId),
        VariantId      INT               NULL     CONSTRAINT FK_SPR_Variants  FOREIGN KEY REFERENCES dbo.ProductVariants(VariantId),
        CustomItemName NVARCHAR(150)     NULL,
        CustomUnit     NVARCHAR(40)      NULL,
        DefaultQty     DECIMAL(18,3)     NOT NULL CONSTRAINT CK_SPR_Qty CHECK (DefaultQty > 0),
        CycleType      VARCHAR(20)       NOT NULL CONSTRAINT CK_SPR_Cycle CHECK (CycleType IN ('Weekly', 'BiWeekly', 'Monthly')),
        NextRunDate    DATE              NOT NULL,
        IsActive       BIT               NOT NULL CONSTRAINT DF_SPR_Active DEFAULT (1),
        CreatedAt      DATETIME2         NOT NULL CONSTRAINT DF_SPR_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_SPR_Due ON dbo.SupplierPeriodicRules(IsActive, NextRunDate, SupplierId);
END;
GO

-- =============================================================================
-- 7. NEW TABLE (3NF): dbo.IncomingStockQueue (Bảng trung gian Chờ phân loại Kho)
--    Không lặp lại ItemName/Unit/ReceivedQty/NetUnitCost — JOIN từ PurchaseOrderItems
-- =============================================================================
IF OBJECT_ID('dbo.IncomingStockQueue', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.IncomingStockQueue (
        QueueId         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_IncomingStockQueue PRIMARY KEY,
        PoItemId        INT               NOT NULL CONSTRAINT UQ_ISQ_PoItem UNIQUE
                                                   CONSTRAINT FK_ISQ_PoItem FOREIGN KEY REFERENCES dbo.PurchaseOrderItems(PoItemId),
        TargetVariantId INT               NULL     CONSTRAINT FK_ISQ_Variant FOREIGN KEY REFERENCES dbo.ProductVariants(VariantId),
        AssignedKind    VARCHAR(20)       NULL     CONSTRAINT CK_ISQ_Kind CHECK (AssignedKind IS NULL OR AssignedKind IN ('MATERIAL', 'SUPPLY', 'RETAIL_1_1')),
        AccountCode     VARCHAR(10)       NULL     CONSTRAINT CK_ISQ_Acct CHECK (AccountCode IS NULL OR AccountCode IN ('152', '153', '156')),
        CategoryId      INT               NULL     CONSTRAINT FK_ISQ_Category FOREIGN KEY REFERENCES dbo.Categories(CategoryId),
        SellPrice       DECIMAL(18,2)     NULL,
        ReorderLevel    DECIMAL(18,3)     NOT NULL CONSTRAINT DF_ISQ_Reorder DEFAULT (10),
        Status          VARCHAR(30)       NOT NULL CONSTRAINT DF_ISQ_Status DEFAULT ('PendingClassification')
                                                   CONSTRAINT CK_ISQ_Status CHECK (Status IN ('PendingClassification', 'Stocked')),
        ClassifiedBy    INT               NULL,
        ClassifiedAt    DATETIME2         NULL,
        CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_ISQ_Created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_ISQ_Status ON dbo.IncomingStockQueue(Status, CreatedAt DESC);
END;
GO

-- =============================================================================
-- 8. RBAC: Seed 2 quyền mới cho 2 tab Nhập định kỳ & Chờ phân loại kho
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'ERP_PURCHASE_PERIODIC')
BEGIN
    INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, PermissionName, Description, SortOrder, MenuGroup)
    VALUES ('ERP_PURCHASE_PERIODIC', 'ERP', N'ERP · Vận hành & Kho', N'Nhập định kỳ NCC', N'Thiết lập lịch yêu cầu nhập hàng định kỳ và cảnh báo tồn tối thiểu', 413, N'Nhập hàng & NCC');
END;
IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'ERP_PURCHASE_STAGING')
BEGIN
    INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, PermissionName, Description, SortOrder, MenuGroup)
    VALUES ('ERP_PURCHASE_STAGING', 'ERP', N'ERP · Vận hành & Kho', N'Chờ phân loại kho', N'Phân loại hàng vừa nhận từ NCC vào Nguyên liệu, Vật tư hoặc Hàng bán thẳng 1-1', 414, N'Nhập hàng & NCC');
END;

INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT r.RoleId, p.PermissionId
FROM dbo.Roles r
CROSS JOIN dbo.Permissions p
WHERE r.RoleName IN ('Admin', 'Office')
  AND p.PermissionCode IN ('ERP_PURCHASE_PERIODIC', 'ERP_PURCHASE_STAGING')
  AND NOT EXISTS (
      SELECT 1 FROM dbo.RolePermissions rp
      WHERE rp.RoleId = r.RoleId AND rp.PermissionId = p.PermissionId
  );
GO

-- =============================================================================
-- 9. FUNCTIONS (2 fn_)
-- =============================================================================
CREATE OR ALTER FUNCTION dbo.fn_ERP_CalcWeightedAvgCost
(
    @OldStock     DECIMAL(18,3),
    @OldCost      DECIMAL(18,2),
    @AddQty       DECIMAL(18,3),
    @NetUnitCost  DECIMAL(18,2)
)
RETURNS DECIMAL(18,2)
AS
BEGIN
    IF ISNULL(@AddQty, 0) <= 0
        RETURN ISNULL(@OldCost, 0);

    DECLARE @EffectiveOldStock DECIMAL(18,3) = CASE WHEN ISNULL(@OldStock, 0) > 0 THEN @OldStock ELSE 0 END;
    DECLARE @TotalQty DECIMAL(18,3) = @EffectiveOldStock + @AddQty;

    IF @TotalQty <= 0
        RETURN ISNULL(@NetUnitCost, 0);

    RETURN CAST(ROUND((@EffectiveOldStock * ISNULL(@OldCost, 0) + @AddQty * ISNULL(@NetUnitCost, 0)) / @TotalQty, 2) AS DECIMAL(18,2));
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_ERP_CheckPoRequiresNonCash
(
    @PoId INT
)
RETURNS BIT
AS
BEGIN
    DECLARE @SupplierId INT, @TotalAmount DECIMAL(18,2), @RefDate DATE;
    SELECT
        @SupplierId = SupplierId,
        @TotalAmount = ISNULL(TotalAmount, 0),
        @RefDate = COALESCE(InvoiceDate, CAST(ReceivedAt AS DATE), CAST(CreatedAt AS DATE))
    FROM dbo.PurchaseOrders
    WHERE PoId = @PoId;

    IF @SupplierId IS NULL
        RETURN 0;

    -- Luật Thuế GTGT 48/2024/QH15 & NĐ 181/2025/NĐ-CP:
    -- Hóa đơn >= 5.000.000đ hoặc cộng dồn nhiều hóa đơn cùng NCC trong cùng ngày >= 5.000.000đ
    IF @TotalAmount >= 5000000
        RETURN 1;

    DECLARE @SameDayTotal DECIMAL(18,2) = 0;
    SELECT @SameDayTotal = ISNULL(SUM(TotalAmount), 0)
    FROM dbo.PurchaseOrders
    WHERE SupplierId = @SupplierId
      AND Status <> 'Cancelled'
      AND COALESCE(InvoiceDate, CAST(ReceivedAt AS DATE), CAST(CreatedAt AS DATE)) = @RefDate;

    RETURN CASE WHEN @SameDayTotal >= 5000000 THEN 1 ELSE 0 END;
END;
GO

-- =============================================================================
-- 10. STORED PROCEDURES — NHÓM 1: THUẾ GTGT & NHÀ CUNG CẤP (3 SP)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetTaxRates
    @AsOfDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @D DATE = ISNULL(@AsOfDate, CAST(GETDATE() AS DATE));
    SELECT TaxRateId, TaxCode, TaxName, RatePercent, IsTaxExempt, EffectiveFrom, EffectiveTo, SortOrder
    FROM dbo.VatTaxRates
    WHERE IsActive = 1
      AND EffectiveFrom <= @D
      AND (EffectiveTo IS NULL OR EffectiveTo >= @D)
    ORDER BY SortOrder, TaxRateId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetSuppliers
    @Search NVARCHAR(150) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        s.SupplierId,
        s.SupplierCode,
        s.SupplierName,
        s.TaxCode,
        s.CategoryGroup,
        s.ContactPerson,
        s.Phone,
        s.Email,
        s.Address,
        s.BankName,
        s.BankAccountNo,
        s.BankAccountHolder,
        s.CurrentDebt,
        s.IsActive,
        s.CreatedAt,
        (SELECT COUNT(*) FROM dbo.PurchaseOrders po WHERE po.SupplierId = s.SupplierId AND po.Status <> 'Cancelled') AS OrderCount
    FROM dbo.Suppliers s
    WHERE (@Search IS NULL
           OR s.SupplierCode LIKE N'%' + @Search + N'%'
           OR s.SupplierName LIKE N'%' + @Search + N'%'
           OR ISNULL(s.TaxCode, '') LIKE N'%' + @Search + N'%'
           OR ISNULL(s.Phone, '') LIKE N'%' + @Search + N'%')
    ORDER BY s.IsActive DESC, s.SupplierId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveSupplier
    @SupplierId        INT = NULL,
    @SupplierCode      VARCHAR(30),
    @SupplierName      NVARCHAR(150),
    @CategoryGroup     NVARCHAR(100) = NULL,
    @ContactPerson     NVARCHAR(100) = NULL,
    @Phone             VARCHAR(20) = NULL,
    @Email             VARCHAR(100) = NULL,
    @Address           NVARCHAR(255) = NULL,
    @CurrentDebt       DECIMAL(18,2) = 0, -- Kept for backward compat; ignored on update (ledger-controlled)
    @IsActive          BIT = 1,
    @TaxCode           VARCHAR(20) = NULL,
    @BankName          NVARCHAR(120) = NULL,
    @BankAccountNo     VARCHAR(40) = NULL,
    @BankAccountHolder NVARCHAR(120) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SupplierCode = UPPER(LTRIM(RTRIM(@SupplierCode)));
    SET @SupplierName = LTRIM(RTRIM(@SupplierName));

    IF @SupplierId IS NULL OR @SupplierId <= 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.Suppliers WHERE SupplierCode = @SupplierCode)
            THROW 51001, N'Mã nhà cung cấp đã tồn tại.', 1;

        INSERT INTO dbo.Suppliers
            (SupplierCode, SupplierName, CategoryGroup, ContactPerson, Phone, Email, Address, CurrentDebt, IsActive, TaxCode, BankName, BankAccountNo, BankAccountHolder)
        VALUES
            (@SupplierCode, @SupplierName, @CategoryGroup, @ContactPerson, @Phone, @Email, @Address, 0, @IsActive, @TaxCode, @BankName, @BankAccountNo, @BankAccountHolder);

        SELECT CAST(SCOPE_IDENTITY() AS INT) AS SupplierId;
    END
    ELSE
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.Suppliers WHERE SupplierCode = @SupplierCode AND SupplierId <> @SupplierId)
            THROW 51002, N'Mã nhà cung cấp đã được dùng bởi đơn vị khác.', 1;

        UPDATE dbo.Suppliers
        SET SupplierCode      = @SupplierCode,
            SupplierName      = @SupplierName,
            CategoryGroup     = @CategoryGroup,
            ContactPerson     = @ContactPerson,
            Phone             = @Phone,
            Email             = @Email,
            Address           = @Address,
            IsActive          = @IsActive,
            TaxCode           = @TaxCode,
            BankName          = @BankName,
            BankAccountNo     = @BankAccountNo,
            BankAccountHolder = @BankAccountHolder
        WHERE SupplierId = @SupplierId;

        SELECT @SupplierId AS SupplierId;
    END
END;
GO

-- =============================================================================
-- 11. STORED PROCEDURES — NHÓM 2: CHỨNG TỪ RFQ / PO / KIỂM NHẬN 01-VT (6 SP)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetPurchaseOrders
    @Search NVARCHAR(150) = NULL,
    @Status VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        po.PoId,
        po.PoCode,
        po.ReceiptCode,
        po.SupplierId,
        s.SupplierCode,
        s.SupplierName,
        s.TaxCode AS SupplierTaxCode,
        po.BranchId,
        po.Status,
        po.PaymentStatus,
        po.SubTotal,
        po.TaxAmount,
        po.TotalAmount,
        po.PaidAmount,
        (po.TotalAmount - po.PaidAmount) AS RemainingDebt,
        dbo.fn_ERP_CheckPoRequiresNonCash(po.PoId) AS RequiresNonCashPayment,
        po.QuoteToken,
        po.QuoteTokenExpiresAt,
        po.QuotedAt,
        po.ExpectedDeliveryDate,
        po.InvoiceSerial,
        po.InvoiceNumber,
        po.InvoiceDate,
        po.Notes,
        po.CreatedAt,
        po.ReceivedAt,
        (SELECT COUNT(*) FROM dbo.PurchaseOrderItems poi WHERE poi.PoId = po.PoId) AS ItemCount,
        (SELECT COUNT(*)
         FROM dbo.IncomingStockQueue q
         JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
         WHERE poi.PoId = po.PoId AND q.Status = 'PendingClassification') AS PendingStagingCount
    FROM dbo.PurchaseOrders po
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    WHERE (@Status IS NULL OR po.Status = @Status)
      AND (@Search IS NULL
           OR po.PoCode LIKE N'%' + @Search + N'%'
           OR ISNULL(po.ReceiptCode, '') LIKE N'%' + @Search + N'%'
           OR ISNULL(po.InvoiceNumber, '') LIKE N'%' + @Search + N'%'
           OR s.SupplierName LIKE N'%' + @Search + N'%'
           OR ISNULL(s.TaxCode, '') LIKE N'%' + @Search + N'%')
    ORDER BY po.PoId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetPurchaseOrderDetail
    @PoId INT
AS
BEGIN
    SET NOCOUNT ON;

    -- Result Set 1: PO Header + Supplier info
    SELECT
        po.PoId,
        po.PoCode,
        po.ReceiptCode,
        po.SupplierId,
        s.SupplierCode,
        s.SupplierName,
        s.TaxCode AS SupplierTaxCode,
        s.Address AS SupplierAddress,
        s.Phone AS SupplierPhone,
        s.Email AS SupplierEmail,
        s.BankName AS SupplierBankName,
        s.BankAccountNo AS SupplierBankAccountNo,
        s.BankAccountHolder AS SupplierBankAccountHolder,
        po.BranchId,
        po.Status,
        po.PaymentStatus,
        po.SubTotal,
        po.TaxAmount,
        po.TotalAmount,
        po.PaidAmount,
        (po.TotalAmount - po.PaidAmount) AS RemainingDebt,
        dbo.fn_ERP_CheckPoRequiresNonCash(po.PoId) AS RequiresNonCashPayment,
        po.QuoteToken,
        po.QuoteTokenExpiresAt,
        po.QuotedAt,
        po.ExpectedDeliveryDate,
        po.SupplierQuoteCode,
        po.SupplierQuoteNote,
        po.InvoiceSerial,
        po.InvoiceNumber,
        po.InvoiceDate,
        po.InvoiceLookupCode,
        po.DeliveryPersonName,
        po.DebitAccount,
        po.CreditAccount,
        po.Notes,
        po.CreatedBy,
        po.CreatedAt,
        po.ReceivedAt,
        po.ReceivedByUserId
    FROM dbo.PurchaseOrders po
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    WHERE po.PoId = @PoId;

    -- Result Set 2: Line items
    SELECT
        poi.PoItemId,
        poi.PoId,
        poi.VariantId,
        p.ProductCode AS VariantCode,
        poi.ItemName,
        poi.Unit,
        poi.OrderedQty,
        poi.ReceivedQty,
        poi.UnitPrice,
        poi.TaxRateId,
        t.TaxCode,
        t.TaxName,
        ISNULL(t.IsTaxExempt, 0) AS IsTaxExempt,
        poi.VatRateSnapshot,
        poi.LineSubTotal,
        poi.LineTaxAmount,
        poi.LineTotal,
        poi.Notes,
        q.QueueId,
        q.Status AS StagingStatus,
        q.AssignedKind
    FROM dbo.PurchaseOrderItems poi
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.VatTaxRates t ON t.TaxRateId = poi.TaxRateId
    LEFT JOIN dbo.IncomingStockQueue q ON q.PoItemId = poi.PoItemId
    WHERE poi.PoId = @PoId
    ORDER BY poi.PoItemId ASC;

    -- Result Set 3: Supplier Payments
    SELECT
        sp.PaymentId,
        sp.PoId,
        sp.Amount,
        sp.PaymentMethod,
        sp.PaymentRefCode,
        sp.PaidAt,
        sp.CreatedBy,
        sp.Notes
    FROM dbo.SupplierPayments sp
    WHERE sp.PoId = @PoId
    ORDER BY sp.PaidAt DESC, sp.PaymentId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SavePurchaseOrder
    @PoId                 INT = NULL,
    @PoCode               VARCHAR(30) = NULL,
    @SupplierId           INT,
    @BranchId             INT = NULL,
    @Status               VARCHAR(30) = 'Draft',
    @PaymentStatus        VARCHAR(30) = 'Unpaid',
    @TotalAmount          DECIMAL(18,2) = 0,
    @PaidAmount           DECIMAL(18,2) = 0,
    @Notes                NVARCHAR(500) = NULL,
    @ExpectedDeliveryDate DATE = NULL,
    @DebitAccount         VARCHAR(10) = '152',
    @CreditAccount        VARCHAR(10) = '331',
    @ItemsJson            NVARCHAR(MAX) = NULL,
    @CreatedBy            INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Suppliers WHERE SupplierId = @SupplierId)
        THROW 51010, N'Nhà cung cấp không tồn tại.', 1;

    BEGIN TRAN;

    DECLARE @TargetPoId INT = @PoId;
    DECLARE @EffectiveStatus VARCHAR(30) = ISNULL(NULLIF(LTRIM(RTRIM(@Status)), ''), 'Draft');

    IF @TargetPoId IS NULL OR @TargetPoId <= 0
    BEGIN
        IF @PoCode IS NULL OR LTRIM(RTRIM(@PoCode)) = ''
        BEGIN
            DECLARE @Seq INT = (SELECT COUNT(*) + 1 FROM dbo.PurchaseOrders WHERE YEAR(CreatedAt) = YEAR(GETDATE()) AND MONTH(CreatedAt) = MONTH(GETDATE()));
            SET @PoCode = 'RFQ-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
            WHILE EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @PoCode)
            BEGIN
                SET @Seq = @Seq + 1;
                SET @PoCode = 'RFQ-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
            END
        END
        ELSE IF EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @PoCode)
            THROW 51011, N'Mã phiếu mua hàng đã tồn tại.', 1;

        INSERT INTO dbo.PurchaseOrders
            (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, ExpectedDeliveryDate, DebitAccount, CreditAccount, CreatedBy)
        VALUES
            (@PoCode, @SupplierId, @BranchId,
             CASE WHEN @EffectiveStatus IN ('Draft','SentRfq','Quoted') THEN @EffectiveStatus ELSE 'Draft' END,
             'Unpaid', 0, 0, ISNULL(@TotalAmount, 0), 0, @Notes, @ExpectedDeliveryDate,
             ISNULL(NULLIF(@DebitAccount, ''), '152'), ISNULL(NULLIF(@CreditAccount, ''), '331'), @CreatedBy);

        SET @TargetPoId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        DECLARE @CurrentStatus VARCHAR(30);
        SELECT @CurrentStatus = Status FROM dbo.PurchaseOrders WITH (UPDLOCK, HOLDLOCK) WHERE PoId = @TargetPoId;
        IF @CurrentStatus IS NULL
            THROW 51012, N'Không tìm thấy phiếu mua hàng.', 1;
        IF @CurrentStatus IN ('Received', 'Cancelled')
            THROW 51013, N'Phiếu đã nhập kho hoặc đã hủy, không thể chỉnh sửa nội dung hàng hóa.', 1;

        UPDATE dbo.PurchaseOrders
        SET SupplierId           = @SupplierId,
            BranchId             = @BranchId,
            Status               = CASE WHEN @EffectiveStatus IN ('Draft','SentRfq','Quoted') THEN @EffectiveStatus ELSE Status END,
            Notes                = @Notes,
            ExpectedDeliveryDate = @ExpectedDeliveryDate,
            DebitAccount         = ISNULL(NULLIF(@DebitAccount, ''), DebitAccount),
            CreditAccount        = ISNULL(NULLIF(@CreditAccount, ''), CreditAccount)
        WHERE PoId = @TargetPoId;
    END

    IF @ItemsJson IS NOT NULL AND LEN(LTRIM(RTRIM(@ItemsJson))) > 2
    BEGIN
        DELETE FROM dbo.PurchaseOrderItems WHERE PoId = @TargetPoId;

        DECLARE @DefaultVatId INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT8' AND IsActive = 1);
        IF @DefaultVatId IS NULL
            SET @DefaultVatId = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE IsActive = 1 ORDER BY SortOrder);

        INSERT INTO dbo.PurchaseOrderItems
            (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal, Notes)
        SELECT
            @TargetPoId,
            CASE WHEN j.VariantId > 0 THEN j.VariantId ELSE NULL END,
            COALESCE(NULLIF(LTRIM(RTRIM(j.ItemName)), N''),
                     CASE WHEN pv.VariantId IS NOT NULL THEN p.ProductName + CASE WHEN pv.SizeName <> N'Tiêu chuẩn' THEN N' (' + pv.SizeName + N')' ELSE N'' END ELSE N'Mặt hàng mới' END),
            COALESCE(NULLIF(LTRIM(RTRIM(j.Unit)), N''), p.Unit, N'Cái'),
            j.OrderedQty,
            j.OrderedQty,
            0,
            ISNULL(j.UnitPrice, 0),
            ISNULL(t.TaxRateId, @DefaultVatId),
            CASE WHEN ISNULL(t.IsTaxExempt, 0) = 1 THEN 0 ELSE ISNULL(t.RatePercent, 0) END,
            ROUND(j.OrderedQty * ISNULL(j.UnitPrice, 0), 2),
            ROUND(j.OrderedQty * ISNULL(j.UnitPrice, 0) * (CASE WHEN ISNULL(t.IsTaxExempt, 0) = 1 THEN 0 ELSE ISNULL(t.RatePercent, 0) END) / 100.0, 2),
            ROUND(j.OrderedQty * ISNULL(j.UnitPrice, 0), 2)
                + ROUND(j.OrderedQty * ISNULL(j.UnitPrice, 0) * (CASE WHEN ISNULL(t.IsTaxExempt, 0) = 1 THEN 0 ELSE ISNULL(t.RatePercent, 0) END) / 100.0, 2),
            j.Notes
        FROM OPENJSON(@ItemsJson) WITH (
            VariantId  INT           '$.variantId',
            ItemName   NVARCHAR(150) '$.itemName',
            Unit       NVARCHAR(40)  '$.unit',
            OrderedQty DECIMAL(18,3) '$.orderedQty',
            UnitPrice  DECIMAL(18,2) '$.unitPrice',
            TaxRateId  INT           '$.taxRateId',
            Notes      NVARCHAR(200) '$.notes'
        ) j
        LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = j.VariantId
        LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
        LEFT JOIN dbo.VatTaxRates t ON t.TaxRateId = ISNULL(j.TaxRateId, @DefaultVatId)
        WHERE ISNULL(j.OrderedQty, 0) > 0;

        UPDATE dbo.PurchaseOrders
        SET SubTotal    = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @TargetPoId), 0),
            TaxAmount   = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @TargetPoId), 0),
            TotalAmount = ISNULL((SELECT SUM(LineTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @TargetPoId), 0)
        WHERE PoId = @TargetPoId;
    END

    COMMIT TRAN;
    SELECT @TargetPoId AS PoId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SendPurchaseRfq
    @PoId          INT,
    @QuoteToken    VARCHAR(64),
    @ExpireHours   INT = 72
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Status VARCHAR(30), @ItemCount INT;
    SELECT @Status = Status FROM dbo.PurchaseOrders WHERE PoId = @PoId;

    IF @Status IS NULL
        THROW 51020, N'Không tìm thấy phiếu yêu cầu.', 1;
    IF @Status NOT IN ('Draft', 'SentRfq')
        THROW 51021, N'Chỉ được phát hành Magic Link báo giá khi phiếu ở trạng thái Nháp hoặc Chờ báo giá.', 1;

    SELECT @ItemCount = COUNT(*) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId;
    IF @ItemCount = 0
        THROW 51022, N'Phiếu yêu cầu cần có ít nhất 1 dòng hàng hóa trước khi gửi Nhà cung cấp.', 1;

    DECLARE @Exp DATETIME2 = DATEADD(HOUR, ISNULL(NULLIF(@ExpireHours, 0), 72), SYSUTCDATETIME());

    UPDATE dbo.PurchaseOrders
    SET Status              = 'SentRfq',
        QuoteToken          = @QuoteToken,
        QuoteTokenExpiresAt = @Exp
    WHERE PoId = @PoId;

    SELECT
        po.PoId,
        po.PoCode,
        po.QuoteToken,
        po.QuoteTokenExpiresAt,
        s.SupplierName,
        s.Email AS SupplierEmail
    FROM dbo.PurchaseOrders po
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    WHERE po.PoId = @PoId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ApprovePurchaseOrder
    @PoId       INT,
    @Action     VARCHAR(20) = 'Approve', -- 'Approve' | 'Cancel'
    @Notes      NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Status VARCHAR(30);
    SELECT @Status = Status FROM dbo.PurchaseOrders WHERE PoId = @PoId;

    IF @Status IS NULL
        THROW 51030, N'Không tìm thấy phiếu mua hàng.', 1;

    IF @Action = 'Cancel'
    BEGIN
        IF @Status = 'Received'
            THROW 51031, N'Phiếu đã kiểm nhận nhập kho, không thể hủy.', 1;

        UPDATE dbo.PurchaseOrders
        SET Status = 'Cancelled',
            QuoteToken = NULL,
            Notes = COALESCE(NULLIF(@Notes, N''), Notes)
        WHERE PoId = @PoId;
    END
    ELSE
    BEGIN
        IF @Status NOT IN ('Draft', 'SentRfq', 'Quoted')
            THROW 51032, N'Chỉ có thể duyệt đặt hàng từ trạng thái Nháp / Chờ báo giá / Đã báo giá.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrderItems WHERE PoId = @PoId)
            THROW 51033, N'Phiếu chưa có dòng hàng hóa nào để xác nhận đặt hàng.', 1;

        UPDATE dbo.PurchaseOrders
        SET Status = 'Ordered',
            QuoteToken = NULL,
            Notes = COALESCE(NULLIF(@Notes, N''), Notes)
        WHERE PoId = @PoId;
    END

    SELECT po.PoId, po.PoCode, po.Status, s.SupplierName, s.Email AS SupplierEmail
    FROM dbo.PurchaseOrders po
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    WHERE po.PoId = @PoId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ReceivePurchaseOrder
    @PoId               INT,
    @DeliveryPersonName NVARCHAR(120) = NULL,
    @InvoiceSerial      VARCHAR(20) = NULL,
    @InvoiceNumber      VARCHAR(20) = NULL,
    @InvoiceDate        DATE = NULL,
    @InvoiceLookupCode  VARCHAR(80) = NULL,
    @DebitAccount       VARCHAR(10) = '152',
    @CreditAccount      VARCHAR(10) = '331',
    @ItemsJson          NVARCHAR(MAX) = NULL,
    @ReceivedByUserId   INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @Status VARCHAR(30), @SupplierId INT, @OldPaid DECIMAL(18,2);
    SELECT @Status = Status, @SupplierId = SupplierId, @OldPaid = ISNULL(PaidAmount, 0)
    FROM dbo.PurchaseOrders WITH (UPDLOCK, HOLDLOCK)
    WHERE PoId = @PoId;

    IF @Status IS NULL
        THROW 51040, N'Không tìm thấy phiếu đặt hàng.', 1;
    IF @Status = 'Received'
        THROW 51041, N'Phiếu này đã được kiểm nhận nhập kho trước đó (chống trùng lặp).', 1;
    IF @Status <> 'Ordered'
        THROW 51042, N'Chỉ được kiểm nhận hàng khi phiếu đang ở trạng thái Đã đặt hàng (Ordered).', 1;

    -- Cập nhật SL thực nhập, đơn giá chưa VAT và thuế suất theo hóa đơn thực tế nếu gửi lên
    IF @ItemsJson IS NOT NULL AND LEN(LTRIM(RTRIM(@ItemsJson))) > 2
    BEGIN
        UPDATE poi
        SET poi.ReceivedQty     = CASE WHEN j.ReceivedQty >= 0 THEN j.ReceivedQty ELSE poi.OrderedQty END,
            poi.UnitPrice       = COALESCE(j.UnitPrice, poi.UnitPrice),
            poi.TaxRateId       = COALESCE(j.TaxRateId, poi.TaxRateId),
            poi.VatRateSnapshot = CASE
                                      WHEN t.TaxRateId IS NOT NULL THEN CASE WHEN t.IsTaxExempt = 1 THEN 0 ELSE t.RatePercent END
                                      ELSE poi.VatRateSnapshot
                                  END
        FROM dbo.PurchaseOrderItems poi
        JOIN OPENJSON(@ItemsJson) WITH (
            PoItemId    INT           '$.poItemId',
            ReceivedQty DECIMAL(18,3) '$.receivedQty',
            UnitPrice   DECIMAL(18,2) '$.unitPrice',
            TaxRateId   INT           '$.taxRateId'
        ) j ON j.PoItemId = poi.PoItemId
        LEFT JOIN dbo.VatTaxRates t ON t.TaxRateId = j.TaxRateId
        WHERE poi.PoId = @PoId;
    END
    ELSE
    BEGIN
        UPDATE dbo.PurchaseOrderItems
        SET ReceivedQty = OrderedQty
        WHERE PoId = @PoId AND ReceivedQty = 0;
    END

    -- Tính lại tiền hàng & VAT theo SL thực nhập (chuẩn Mẫu 01-VT)
    UPDATE dbo.PurchaseOrderItems
    SET Quantity      = ReceivedQty,
        LineSubTotal  = ROUND(ReceivedQty * UnitPrice, 2),
        LineTaxAmount = ROUND(ReceivedQty * UnitPrice * VatRateSnapshot / 100.0, 2),
        LineTotal     = ROUND(ReceivedQty * UnitPrice, 2) + ROUND(ReceivedQty * UnitPrice * VatRateSnapshot / 100.0, 2)
    WHERE PoId = @PoId;

    DECLARE @SubTotal DECIMAL(18,2) = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId), 0);
    DECLARE @TaxAmount DECIMAL(18,2) = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId), 0);
    DECLARE @TotalAmount DECIMAL(18,2) = @SubTotal + @TaxAmount;

    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND ReceivedQty > 0)
        THROW 51043, N'Số lượng thực nhập của phiếu phải lớn hơn 0.', 1;

    -- Sinh số Phiếu nhập kho Mẫu 01-VT: PNK-YYYYMM-xxxx
    DECLARE @Seq INT = (SELECT COUNT(*) + 1 FROM dbo.PurchaseOrders WHERE ReceiptCode LIKE 'PNK-' + FORMAT(GETDATE(), 'yyyyMM') + '-%');
    DECLARE @ReceiptCode VARCHAR(30) = 'PNK-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    WHILE EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE ReceiptCode = @ReceiptCode)
    BEGIN
        SET @Seq = @Seq + 1;
        SET @ReceiptCode = 'PNK-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    END

    UPDATE dbo.PurchaseOrders
    SET Status             = 'Received',
        ReceiptCode        = @ReceiptCode,
        DeliveryPersonName = @DeliveryPersonName,
        InvoiceSerial      = @InvoiceSerial,
        InvoiceNumber      = @InvoiceNumber,
        InvoiceDate        = ISNULL(@InvoiceDate, CAST(GETDATE() AS DATE)),
        InvoiceLookupCode  = @InvoiceLookupCode,
        DebitAccount       = ISNULL(NULLIF(@DebitAccount, ''), DebitAccount),
        CreditAccount      = ISNULL(NULLIF(@CreditAccount, ''), CreditAccount),
        SubTotal           = @SubTotal,
        TaxAmount          = @TaxAmount,
        TotalAmount        = @TotalAmount,
        PaymentStatus      = CASE
                                 WHEN @OldPaid >= @TotalAmount AND @TotalAmount > 0 THEN 'Paid'
                                 WHEN @OldPaid > 0 THEN 'Partial'
                                 ELSE 'Unpaid'
                             END,
        ReceivedAt         = SYSUTCDATETIME(),
        ReceivedByUserId   = @ReceivedByUserId,
        QuoteToken         = NULL
    WHERE PoId = @PoId;

    -- Ghi nhận công nợ NCC (tăng ngay khi ký nhận hàng từ NCC)
    DECLARE @DebtDelta DECIMAL(18,2) = CASE WHEN (@TotalAmount - @OldPaid) > 0 THEN (@TotalAmount - @OldPaid) ELSE 0 END;
    UPDATE dbo.Suppliers
    SET CurrentDebt = ISNULL(CurrentDebt, 0) + @DebtDelta
    WHERE SupplierId = @SupplierId;

    -- Đẩy từng dòng thực nhập > 0 vào Bảng Chờ phân loại (IncomingStockQueue) — CHƯA cộng CurrentStock!
    INSERT INTO dbo.IncomingStockQueue
        (PoItemId, TargetVariantId, AssignedKind, AccountCode, CategoryId, SellPrice, ReorderLevel, Status)
    SELECT
        poi.PoItemId,
        poi.VariantId,
        CASE
            WHEN p.ProductId IS NULL THEN NULL
            WHEN p.CanBeSold = 1 THEN 'RETAIL_1_1'
            WHEN ISNULL(p.InventoryGroup, N'') LIKE N'%vật tư%' OR ISNULL(p.InventoryGroup, N'') LIKE N'%bao bì%' THEN 'SUPPLY'
            ELSE 'MATERIAL'
        END,
        CASE
            WHEN p.ProductId IS NULL THEN NULL
            WHEN p.CanBeSold = 1 THEN '156'
            WHEN ISNULL(p.InventoryGroup, N'') LIKE N'%vật tư%' OR ISNULL(p.InventoryGroup, N'') LIKE N'%bao bì%' THEN '153'
            ELSE '152'
        END,
        p.CategoryId,
        CASE WHEN p.CanBeSold = 1 THEN pv.BasePrice ELSE NULL END,
        ISNULL(pv.ReorderLevel, 10),
        'PendingClassification'
    FROM dbo.PurchaseOrderItems poi
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = poi.VariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE poi.PoId = @PoId
      AND poi.ReceivedQty > 0
      AND NOT EXISTS (SELECT 1 FROM dbo.IncomingStockQueue q WHERE q.PoItemId = poi.PoItemId);

    COMMIT TRAN;

    SELECT
        @PoId AS PoId,
        @ReceiptCode AS ReceiptCode,
        @SubTotal AS SubTotal,
        @TaxAmount AS TaxAmount,
        @TotalAmount AS TotalAmount,
        dbo.fn_ERP_CheckPoRequiresNonCash(@PoId) AS RequiresNonCashPayment,
        (SELECT COUNT(*) FROM dbo.IncomingStockQueue q JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId WHERE poi.PoId = @PoId) AS QueuedItemsCount;
END;
GO

-- =============================================================================
-- 12. STORED PROCEDURES — NHÓM 3: B2B PUBLIC MAGIC LINK (2 SP)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetSupplierQuoteByToken
    @QuoteToken VARCHAR(64)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @PoId INT, @Status VARCHAR(30), @ExpiresAt DATETIME2;
    SELECT @PoId = PoId, @Status = Status, @ExpiresAt = QuoteTokenExpiresAt
    FROM dbo.PurchaseOrders
    WHERE QuoteToken = @QuoteToken;

    IF @PoId IS NULL
        THROW 51050, N'TOKEN_NOT_FOUND', 1;
    IF @Status <> 'SentRfq'
        THROW 51051, N'TOKEN_USED', 1;
    IF @ExpiresAt IS NOT NULL AND @ExpiresAt < SYSUTCDATETIME()
        THROW 51052, N'TOKEN_EXPIRED', 1;

    -- Result Set 1: Thông tin công khai của đúng 1 tờ RFQ
    SELECT
        po.PoId,
        po.PoCode,
        po.QuoteTokenExpiresAt,
        po.ExpectedDeliveryDate,
        po.Notes,
        s.SupplierName,
        s.TaxCode AS SupplierTaxCode,
        s.BankName AS SupplierBankName,
        s.BankAccountNo AS SupplierBankAccountNo,
        s.BankAccountHolder AS SupplierBankAccountHolder
    FROM dbo.PurchaseOrders po
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    WHERE po.PoId = @PoId;

    -- Result Set 2: Danh sách hàng yêu cầu báo giá
    SELECT
        poi.PoItemId,
        poi.ItemName,
        poi.Unit,
        poi.OrderedQty,
        poi.UnitPrice,
        poi.TaxRateId,
        poi.VatRateSnapshot,
        poi.Notes
    FROM dbo.PurchaseOrderItems poi
    WHERE poi.PoId = @PoId
    ORDER BY poi.PoItemId ASC;

    -- Result Set 3: Danh mục thuế suất GTGT hiệu lực
    EXEC dbo.sp_ERP_GetTaxRates;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_SubmitSupplierQuote
    @QuoteToken           VARCHAR(64),
    @SupplierQuoteCode    VARCHAR(40) = NULL,
    @ExpectedDeliveryDate DATE = NULL,
    @SupplierQuoteNote    NVARCHAR(500) = NULL,
    @BankName             NVARCHAR(120) = NULL,
    @BankAccountNo        VARCHAR(40) = NULL,
    @BankAccountHolder    NVARCHAR(120) = NULL,
    @ItemsJson            NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @PoId INT, @SupplierId INT, @Status VARCHAR(30), @ExpiresAt DATETIME2;
    SELECT @PoId = PoId, @SupplierId = SupplierId, @Status = Status, @ExpiresAt = QuoteTokenExpiresAt
    FROM dbo.PurchaseOrders WITH (UPDLOCK, HOLDLOCK)
    WHERE QuoteToken = @QuoteToken;

    IF @PoId IS NULL
        THROW 51050, N'TOKEN_NOT_FOUND', 1;
    IF @Status <> 'SentRfq'
        THROW 51051, N'TOKEN_USED', 1;
    IF @ExpiresAt IS NOT NULL AND @ExpiresAt < SYSUTCDATETIME()
        THROW 51052, N'TOKEN_EXPIRED', 1;

    UPDATE poi
    SET poi.UnitPrice       = CASE WHEN ISNULL(j.UnitPrice, 0) >= 0 THEN j.UnitPrice ELSE 0 END,
        poi.TaxRateId       = COALESCE(t.TaxRateId, poi.TaxRateId),
        poi.VatRateSnapshot = CASE
                                  WHEN t.TaxRateId IS NOT NULL THEN CASE WHEN t.IsTaxExempt = 1 THEN 0 ELSE t.RatePercent END
                                  ELSE poi.VatRateSnapshot
                              END,
        poi.Notes           = COALESCE(j.Notes, poi.Notes)
    FROM dbo.PurchaseOrderItems poi
    JOIN OPENJSON(@ItemsJson) WITH (
        PoItemId  INT           '$.poItemId',
        UnitPrice DECIMAL(18,2) '$.unitPrice',
        TaxRateId INT           '$.taxRateId',
        Notes     NVARCHAR(200) '$.notes'
    ) j ON j.PoItemId = poi.PoItemId
    LEFT JOIN dbo.VatTaxRates t ON t.TaxRateId = j.TaxRateId
    WHERE poi.PoId = @PoId;

    UPDATE dbo.PurchaseOrderItems
    SET LineSubTotal  = ROUND(OrderedQty * UnitPrice, 2),
        LineTaxAmount = ROUND(OrderedQty * UnitPrice * VatRateSnapshot / 100.0, 2),
        LineTotal     = ROUND(OrderedQty * UnitPrice, 2) + ROUND(OrderedQty * UnitPrice * VatRateSnapshot / 100.0, 2)
    WHERE PoId = @PoId;

    DECLARE @SubTotal DECIMAL(18,2) = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId), 0);
    DECLARE @TaxAmount DECIMAL(18,2) = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId), 0);
    DECLARE @TotalAmount DECIMAL(18,2) = @SubTotal + @TaxAmount;

    UPDATE dbo.PurchaseOrders
    SET Status               = 'Quoted',
        QuotedAt             = SYSUTCDATETIME(),
        QuoteToken           = NULL, -- Vô hiệu hóa link dùng 1 lần ngay lập tức
        SupplierQuoteCode    = @SupplierQuoteCode,
        ExpectedDeliveryDate = COALESCE(@ExpectedDeliveryDate, ExpectedDeliveryDate),
        SupplierQuoteNote    = @SupplierQuoteNote,
        SubTotal             = @SubTotal,
        TaxAmount            = @TaxAmount,
        TotalAmount          = @TotalAmount
    WHERE PoId = @PoId;

    -- Cập nhật thông tin TK ngân hàng NCC nếu NCC cung cấp kèm báo giá
    IF NULLIF(LTRIM(RTRIM(@BankAccountNo)), '') IS NOT NULL
    BEGIN
        UPDATE dbo.Suppliers
        SET BankName          = COALESCE(NULLIF(LTRIM(RTRIM(@BankName)), N''), BankName),
            BankAccountNo     = LTRIM(RTRIM(@BankAccountNo)),
            BankAccountHolder = COALESCE(NULLIF(LTRIM(RTRIM(@BankAccountHolder)), N''), BankAccountHolder)
        WHERE SupplierId = @SupplierId;
    END

    COMMIT TRAN;

    SELECT @PoId AS PoId, @SubTotal AS SubTotal, @TaxAmount AS TaxAmount, @TotalAmount AS TotalAmount;
END;
GO

-- =============================================================================
-- 13. STORED PROCEDURES — NHÓM 4: THANH TOÁN CÔNG NỢ NCC (1 SP)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_RecordSupplierPayment
    @PoId           INT,
    @Amount         DECIMAL(18,2),
    @PaymentMethod  VARCHAR(20), -- 'Cash' | 'BankTransfer'
    @PaymentRefCode VARCHAR(80) = NULL,
    @Notes          NVARCHAR(300) = NULL,
    @CreatedBy      INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF ISNULL(@Amount, 0) <= 0
        THROW 51060, N'Số tiền thanh toán phải lớn hơn 0.', 1;

    BEGIN TRAN;

    DECLARE @SupplierId INT, @Status VARCHAR(30), @TotalAmount DECIMAL(18,2), @OldPaid DECIMAL(18,2);
    SELECT @SupplierId = SupplierId, @Status = Status, @TotalAmount = ISNULL(TotalAmount, 0), @OldPaid = ISNULL(PaidAmount, 0)
    FROM dbo.PurchaseOrders WITH (UPDLOCK, HOLDLOCK)
    WHERE PoId = @PoId;

    IF @SupplierId IS NULL
        THROW 51061, N'Không tìm thấy phiếu mua hàng.', 1;
    IF @Status = 'Cancelled'
        THROW 51062, N'Không thể thanh toán cho phiếu đã hủy.', 1;
    IF @OldPaid + @Amount > @TotalAmount AND @TotalAmount > 0
        THROW 51063, N'Số tiền thanh toán vượt quá tổng giá trị hóa đơn.', 1;

    DECLARE @RequiresNonCash BIT = dbo.fn_ERP_CheckPoRequiresNonCash(@PoId);

    INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, CreatedBy, Notes)
    VALUES (@PoId, @Amount, @PaymentMethod, NULLIF(LTRIM(RTRIM(@PaymentRefCode)), ''), @CreatedBy, @Notes);

    DECLARE @PaymentId INT = CAST(SCOPE_IDENTITY() AS INT);
    DECLARE @NewPaid DECIMAL(18,2) = @OldPaid + @Amount;
    DECLARE @NewPayStatus VARCHAR(30) = CASE
        WHEN @TotalAmount > 0 AND @NewPaid >= @TotalAmount THEN 'Paid'
        WHEN @NewPaid > 0 THEN 'Partial'
        ELSE 'Unpaid'
    END;

    UPDATE dbo.PurchaseOrders
    SET PaidAmount    = @NewPaid,
        PaymentStatus = @NewPayStatus
    WHERE PoId = @PoId;

    -- Nếu PO đã Received (đã ghi công nợ) thì trừ công nợ NCC tương ứng
    IF @Status = 'Received'
    BEGIN
        UPDATE dbo.Suppliers
        SET CurrentDebt = CASE WHEN ISNULL(CurrentDebt, 0) - @Amount < 0 THEN 0 ELSE ISNULL(CurrentDebt, 0) - @Amount END
        WHERE SupplierId = @SupplierId;
    END

    COMMIT TRAN;

    SELECT
        @PaymentId AS PaymentId,
        @PoId AS PoId,
        @NewPaid AS PaidAmount,
        @NewPayStatus AS PaymentStatus,
        @RequiresNonCash AS RequiresNonCashPayment,
        CASE WHEN @RequiresNonCash = 1 AND @PaymentMethod = 'Cash' THEN 1 ELSE 0 END AS NonCashTaxWarning;
END;
GO

-- =============================================================================
-- 14. STORED PROCEDURES — NHÓM 5: NHẬP ĐỊNH KỲ & BẢNG CHỜ PHÂN LOẠI KHO (5 SP)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetSupplierPeriodicRules
AS
BEGIN
    SET NOCOUNT ON;

    -- Result Set 1: Các lịch yêu cầu nhập hàng định kỳ theo NCC
    SELECT
        r.RuleId,
        r.SupplierId,
        s.SupplierCode,
        s.SupplierName,
        r.VariantId,
        COALESCE(p.ProductCode, '') AS VariantCode,
        COALESCE(
            CASE WHEN pv.VariantId IS NOT NULL
                 THEN p.ProductName + CASE WHEN pv.SizeName <> N'Tiêu chuẩn' THEN N' (' + pv.SizeName + N')' ELSE N'' END
                 ELSE NULL END,
            r.CustomItemName
        ) AS ItemName,
        COALESCE(p.Unit, r.CustomUnit, N'Cái') AS Unit,
        r.DefaultQty,
        r.CycleType,
        r.NextRunDate,
        r.IsActive,
        CASE WHEN r.IsActive = 1 AND r.NextRunDate <= CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END AS IsDue
    FROM dbo.SupplierPeriodicRules r
    JOIN dbo.Suppliers s ON s.SupplierId = r.SupplierId
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    ORDER BY IsDue DESC, r.NextRunDate ASC, r.RuleId DESC;

    -- Result Set 2: Gợi ý hàng sắp hết tồn kho (CurrentStock <= ReorderLevel)
    SELECT
        pv.VariantId,
        p.ProductCode,
        p.ProductName + CASE WHEN pv.SizeName <> N'Tiêu chuẩn' THEN N' (' + pv.SizeName + N')' ELSE N'' END AS ItemName,
        p.Unit,
        pv.CurrentStock,
        pv.ReorderLevel,
        CASE WHEN pv.ReorderLevel > pv.CurrentStock THEN (pv.ReorderLevel * 2 - pv.CurrentStock) ELSE pv.ReorderLevel END AS SuggestedOrderQty,
        pv.AverageCost
    FROM dbo.ProductVariants pv
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND p.TrackInventory = 1
      AND p.CanBePurchased = 1
      AND pv.CurrentStock <= pv.ReorderLevel
    ORDER BY (pv.ReorderLevel - pv.CurrentStock) DESC, p.ProductName;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveSupplierPeriodicRule
    @RuleId         INT = NULL,
    @SupplierId     INT,
    @VariantId      INT = NULL,
    @CustomItemName NVARCHAR(150) = NULL,
    @CustomUnit     NVARCHAR(40) = NULL,
    @DefaultQty     DECIMAL(18,3),
    @CycleType      VARCHAR(20) = 'Weekly',
    @NextRunDate    DATE,
    @IsActive       BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    IF @VariantId IS NULL AND NULLIF(LTRIM(RTRIM(@CustomItemName)), N'') IS NULL
        THROW 51070, N'Vui lòng chọn mặt hàng kho hoặc nhập tên hàng cần đặt định kỳ.', 1;

    IF @RuleId IS NULL OR @RuleId <= 0
    BEGIN
        INSERT INTO dbo.SupplierPeriodicRules
            (SupplierId, VariantId, CustomItemName, CustomUnit, DefaultQty, CycleType, NextRunDate, IsActive)
        VALUES
            (@SupplierId, CASE WHEN @VariantId > 0 THEN @VariantId ELSE NULL END,
             @CustomItemName, @CustomUnit, @DefaultQty, @CycleType, @NextRunDate, @IsActive);

        SELECT CAST(SCOPE_IDENTITY() AS INT) AS RuleId;
    END
    ELSE
    BEGIN
        UPDATE dbo.SupplierPeriodicRules
        SET SupplierId     = @SupplierId,
            VariantId      = CASE WHEN @VariantId > 0 THEN @VariantId ELSE NULL END,
            CustomItemName = @CustomItemName,
            CustomUnit     = @CustomUnit,
            DefaultQty     = @DefaultQty,
            CycleType      = @CycleType,
            NextRunDate    = @NextRunDate,
            IsActive       = @IsActive
        WHERE RuleId = @RuleId;

        SELECT @RuleId AS RuleId;
    END
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GeneratePeriodicRfqs
    @AsOfDate  DATE = NULL,
    @CreatedBy INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @D DATE = ISNULL(@AsOfDate, CAST(GETDATE() AS DATE));
    DECLARE @DefaultVatId INT = (SELECT TOP 1 TaxRateId FROM dbo.VatTaxRates WHERE TaxCode = 'VAT8' AND IsActive = 1);
    DECLARE @DefaultVatPct DECIMAL(5,2) = ISNULL((SELECT CASE WHEN IsTaxExempt = 1 THEN 0 ELSE RatePercent END FROM dbo.VatTaxRates WHERE TaxRateId = @DefaultVatId), 0);

    DECLARE @CreatedPos TABLE (PoId INT, PoCode VARCHAR(30), SupplierId INT, ItemCount INT);

    BEGIN TRAN;

    DECLARE @SupId INT;
    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT DISTINCT SupplierId
        FROM dbo.SupplierPeriodicRules
        WHERE IsActive = 1 AND NextRunDate <= @D;

    OPEN cur;
    FETCH NEXT FROM cur INTO @SupId;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        DECLARE @Seq INT = (SELECT COUNT(*) + 1 FROM dbo.PurchaseOrders WHERE PoCode LIKE 'RFQ-' + FORMAT(GETDATE(), 'yyyyMM') + '-%');
        DECLARE @PoCode VARCHAR(30) = 'RFQ-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
        WHILE EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @PoCode)
        BEGIN
            SET @Seq = @Seq + 1;
            SET @PoCode = 'RFQ-' + FORMAT(GETDATE(), 'yyyyMM') + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
        END

        INSERT INTO dbo.PurchaseOrders
            (PoCode, SupplierId, BranchId, Status, PaymentStatus, SubTotal, TaxAmount, TotalAmount, PaidAmount, Notes, CreatedBy)
        VALUES
            (@PoCode, @SupId, NULL, 'Draft', 'Unpaid', 0, 0, 0, 0, N'Sinh tự động từ Lịch nhập định kỳ ngày ' + CONVERT(NVARCHAR(10), @D, 103), @CreatedBy);

        DECLARE @NewPoId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.PurchaseOrderItems
            (PoId, VariantId, ItemName, Unit, Quantity, OrderedQty, ReceivedQty, UnitPrice, TaxRateId, VatRateSnapshot, LineSubTotal, LineTaxAmount, LineTotal)
        SELECT
            @NewPoId,
            r.VariantId,
            COALESCE(
                CASE WHEN pv.VariantId IS NOT NULL
                     THEN p.ProductName + CASE WHEN pv.SizeName <> N'Tiêu chuẩn' THEN N' (' + pv.SizeName + N')' ELSE N'' END
                     ELSE NULL END,
                r.CustomItemName, N'Hàng định kỳ'
            ),
            COALESCE(p.Unit, r.CustomUnit, N'Cái'),
            r.DefaultQty,
            r.DefaultQty,
            0,
            ISNULL(pv.AverageCost, 0),
            @DefaultVatId,
            @DefaultVatPct,
            ROUND(r.DefaultQty * ISNULL(pv.AverageCost, 0), 2),
            ROUND(r.DefaultQty * ISNULL(pv.AverageCost, 0) * @DefaultVatPct / 100.0, 2),
            ROUND(r.DefaultQty * ISNULL(pv.AverageCost, 0), 2) + ROUND(r.DefaultQty * ISNULL(pv.AverageCost, 0) * @DefaultVatPct / 100.0, 2)
        FROM dbo.SupplierPeriodicRules r
        LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
        LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE r.SupplierId = @SupId AND r.IsActive = 1 AND r.NextRunDate <= @D;

        DECLARE @Cnt INT = @@ROWCOUNT;

        UPDATE dbo.PurchaseOrders
        SET SubTotal    = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @NewPoId), 0),
            TaxAmount   = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @NewPoId), 0),
            TotalAmount = ISNULL((SELECT SUM(LineTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @NewPoId), 0)
        WHERE PoId = @NewPoId;

        -- Tịnh tiến NextRunDate cho các rule vừa sinh
        UPDATE dbo.SupplierPeriodicRules
        SET NextRunDate = CASE CycleType
                              WHEN 'Weekly'   THEN DATEADD(DAY, 7, @D)
                              WHEN 'BiWeekly' THEN DATEADD(DAY, 14, @D)
                              ELSE DATEADD(MONTH, 1, @D)
                          END
        WHERE SupplierId = @SupId AND IsActive = 1 AND NextRunDate <= @D;

        INSERT INTO @CreatedPos (PoId, PoCode, SupplierId, ItemCount)
        VALUES (@NewPoId, @PoCode, @SupId, @Cnt);

        FETCH NEXT FROM cur INTO @SupId;
    END
    CLOSE cur;
    DEALLOCATE cur;

    COMMIT TRAN;
    SELECT PoId, PoCode, SupplierId, ItemCount FROM @CreatedPos;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetIncomingStockQueue
    @Status VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        q.QueueId,
        q.PoItemId,
        po.PoId,
        po.PoCode,
        po.ReceiptCode,
        po.InvoiceNumber,
        po.ReceivedAt,
        s.SupplierId,
        s.SupplierName,
        poi.ItemName,
        poi.Unit,
        poi.ReceivedQty,
        poi.UnitPrice AS NetUnitCost,
        poi.VatRateSnapshot,
        poi.LineSubTotal,
        q.TargetVariantId,
        p.ProductCode AS TargetProductCode,
        p.ProductName AS TargetProductName,
        q.AssignedKind,
        q.AccountCode,
        q.CategoryId,
        c.CategoryName,
        q.SellPrice,
        q.ReorderLevel,
        q.Status,
        q.ClassifiedBy,
        q.ClassifiedAt,
        q.CreatedAt
    FROM dbo.IncomingStockQueue q
    JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
    JOIN dbo.PurchaseOrders po ON po.PoId = poi.PoId
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = q.TargetVariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.Categories c ON c.CategoryId = q.CategoryId
    WHERE (@Status IS NULL OR q.Status = @Status)
    ORDER BY CASE WHEN q.Status = 'PendingClassification' THEN 0 ELSE 1 END, q.QueueId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ClassifyAndStockIncomingItem
    @QueueId         INT,
    @AssignedKind    VARCHAR(20),  -- 'MATERIAL' | 'SUPPLY' | 'RETAIL_1_1'
    @TargetVariantId INT = NULL,
    @NewProductCode  VARCHAR(20) = NULL,
    @CategoryId      INT = NULL,
    @SellPrice       DECIMAL(18,2) = NULL,
    @ReorderLevel    DECIMAL(18,3) = 10,
    @ClassifiedBy    INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @AssignedKind NOT IN ('MATERIAL', 'SUPPLY', 'RETAIL_1_1')
        THROW 51080, N'Loại phân loại không hợp lệ (chọn MATERIAL, SUPPLY hoặc RETAIL_1_1).', 1;

    IF @AssignedKind = 'RETAIL_1_1' AND ISNULL(@SellPrice, 0) <= 0
        THROW 51081, N'Hàng bán thẳng 1-1 cần nhập Giá bán lớn hơn 0.', 1;

    BEGIN TRAN;

    DECLARE @Status VARCHAR(30), @PoItemId INT, @PoId INT, @ReceiptCode VARCHAR(30);
    DECLARE @ItemName NVARCHAR(150), @Unit NVARCHAR(40), @ReceivedQty DECIMAL(18,3), @NetUnitCost DECIMAL(18,2);
    DECLARE @ExistingVariantId INT;

    SELECT
        @Status            = q.Status,
        @PoItemId          = q.PoItemId,
        @ExistingVariantId = COALESCE(@TargetVariantId, q.TargetVariantId, poi.VariantId),
        @PoId              = po.PoId,
        @ReceiptCode       = po.ReceiptCode,
        @ItemName          = poi.ItemName,
        @Unit              = poi.Unit,
        @ReceivedQty       = poi.ReceivedQty,
        @NetUnitCost       = poi.UnitPrice
    FROM dbo.IncomingStockQueue q WITH (UPDLOCK, HOLDLOCK)
    JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
    JOIN dbo.PurchaseOrders po ON po.PoId = poi.PoId
    WHERE q.QueueId = @QueueId;

    IF @Status IS NULL
        THROW 51082, N'Không tìm thấy dòng hàng chờ phân loại.', 1;
    IF @Status = 'Stocked'
        THROW 51083, N'Dòng hàng này đã được nhập kho chính thức trước đó.', 1;

    DECLARE @AccountCode VARCHAR(10) = CASE @AssignedKind
        WHEN 'RETAIL_1_1' THEN '156'
        WHEN 'SUPPLY'     THEN '153'
        ELSE '152'
    END;
    DECLARE @CanBeSold BIT = CASE WHEN @AssignedKind = 'RETAIL_1_1' THEN 1 ELSE 0 END;
    DECLARE @InvGroup NVARCHAR(100) = CASE @AssignedKind
        WHEN 'RETAIL_1_1' THEN N'Hàng bán & Kho'
        WHEN 'SUPPLY'     THEN N'Vật tư & Bao bì'
        ELSE N'Nguyên liệu pha chế'
    END;

    DECLARE @FinalVariantId INT = @ExistingVariantId;

    -- Nếu là hàng mới chưa có mã trong Products/ProductVariants → tự tạo 1 bản ghi sạch
    IF @FinalVariantId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @FinalVariantId)
    BEGIN
        DECLARE @Code VARCHAR(20) = UPPER(LTRIM(RTRIM(ISNULL(@NewProductCode, ''))));
        IF @Code = ''
        BEGIN
            DECLARE @Prefix VARCHAR(6) = CASE @AssignedKind WHEN 'RETAIL_1_1' THEN 'SP' WHEN 'SUPPLY' THEN 'VT' ELSE 'NL' END;
            DECLARE @NextNum INT = (SELECT COUNT(*) + 1 FROM dbo.Products);
            SET @Code = @Prefix + '-' + RIGHT('0000' + CAST(@NextNum AS VARCHAR(10)), 4);
            WHILE EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @Code)
            BEGIN
                SET @NextNum = @NextNum + 1;
                SET @Code = @Prefix + '-' + RIGHT('0000' + CAST(@NextNum AS VARCHAR(10)), 4);
            END
        END
        ELSE IF EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @Code)
            THROW 51084, N'Mã sản phẩm/vật tư đã tồn tại trong hệ thống.', 1;

        INSERT INTO dbo.Products
            (ProductCode, ProductName, CategoryId, IsActive, CanBeSold, CanBePurchased, TrackInventory, Unit, InventoryGroup, ProductType, ShowOnWeb, ShowOnPos)
        VALUES
            (@Code, @ItemName, @CategoryId, 1, @CanBeSold, 1, 1, @Unit, @InvGroup, 'STANDARD', @CanBeSold, @CanBeSold);

        DECLARE @NewProdId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants
            (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES
            (@NewProdId, N'Tiêu chuẩn', CASE WHEN @CanBeSold = 1 THEN ISNULL(@SellPrice, 0) ELSE 0 END, 1, 0, ISNULL(@ReorderLevel, 10), @NetUnitCost);

        SET @FinalVariantId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        -- Cập nhật cờ bán & giá bán nếu phân loại sang Hàng bán thẳng 1-1
        UPDATE p
        SET p.TrackInventory = 1,
            p.CanBePurchased = 1,
            p.CanBeSold      = CASE WHEN @CanBeSold = 1 THEN 1 ELSE p.CanBeSold END,
            p.CategoryId     = COALESCE(@CategoryId, p.CategoryId),
            p.InventoryGroup = @InvGroup
        FROM dbo.Products p
        JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
        WHERE pv.VariantId = @FinalVariantId;

        IF @CanBeSold = 1
        BEGIN
            UPDATE dbo.ProductVariants
            SET BasePrice = ISNULL(@SellPrice, BasePrice),
                ReorderLevel = COALESCE(@ReorderLevel, ReorderLevel)
            WHERE VariantId = @FinalVariantId;
        END
    END

    -- Cộng tồn kho & tính lại Giá vốn bình quân gia quyền theo GIÁ CHƯA VAT
    DECLARE @OldStock DECIMAL(18,3), @OldCost DECIMAL(18,2);
    SELECT @OldStock = ISNULL(CurrentStock, 0), @OldCost = ISNULL(AverageCost, 0)
    FROM dbo.ProductVariants WITH (UPDLOCK, HOLDLOCK)
    WHERE VariantId = @FinalVariantId;

    DECLARE @NewAvgCost DECIMAL(18,2) = dbo.fn_ERP_CalcWeightedAvgCost(@OldStock, @OldCost, @ReceivedQty, @NetUnitCost);
    DECLARE @NewStock DECIMAL(18,3) = @OldStock + @ReceivedQty;

    UPDATE dbo.ProductVariants
    SET CurrentStock = @NewStock,
        AverageCost  = @NewAvgCost,
        ReorderLevel = COALESCE(@ReorderLevel, ReorderLevel)
    WHERE VariantId = @FinalVariantId;

    -- Cập nhật lại VariantId trên PurchaseOrderItems nếu là hàng mới lần đầu tạo mã
    UPDATE dbo.PurchaseOrderItems
    SET VariantId = @FinalVariantId
    WHERE PoItemId = @PoItemId AND VariantId IS NULL;

    -- Ghi sổ cái kho (InventoryTransactions — StockIn)
    INSERT INTO dbo.InventoryTransactions
        (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    VALUES
        (@FinalVariantId, 'StockIn', @ReceivedQty, @NewStock, NULL, ISNULL(@ClassifiedBy, 1),
         N'Nhập kho chính thức từ ' + ISNULL(@ReceiptCode, N'PO #' + CAST(@PoId AS NVARCHAR(10))) + N' (TK ' + @AccountCode + N' · Giá vốn chưa VAT: ' + FORMAT(@NetUnitCost, 'N0') + N'đ)',
         NULL);

    -- Chốt trạng thái Stocked trên bảng Staging
    UPDATE dbo.IncomingStockQueue
    SET TargetVariantId = @FinalVariantId,
        AssignedKind    = @AssignedKind,
        AccountCode     = @AccountCode,
        CategoryId      = @CategoryId,
        SellPrice       = CASE WHEN @CanBeSold = 1 THEN @SellPrice ELSE NULL END,
        ReorderLevel    = ISNULL(@ReorderLevel, ReorderLevel),
        Status          = 'Stocked',
        ClassifiedBy    = @ClassifiedBy,
        ClassifiedAt    = SYSUTCDATETIME()
    WHERE QueueId = @QueueId;

    COMMIT TRAN;

    SELECT
        @QueueId AS QueueId,
        @FinalVariantId AS VariantId,
        @AssignedKind AS AssignedKind,
        @AccountCode AS AccountCode,
        @NewStock AS CurrentStock,
        @NewAvgCost AS AverageCost;
END;
GO
