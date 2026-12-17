-- =============================================================================
-- Migration 89: ERP Supplier Catalog (ErpSupplierItems) & Legal RFQ Availability
-- Mục đích:
--   1. Tạo bảng dbo.ErpSupplierItems (Danh mục mặt hàng NCC chào bán, độc lập Kho tổng
--      để Day 0 kho rỗng vẫn chọn được hàng theo từng NCC, không phải gõ tay).
--   2. Bổ sung cột IsUnavailable & UnavailableReason trên dbo.PurchaseOrderItems
--      để NCC báo hết hàng/ngừng bán trên RFQ mà KHÔNG xóa dòng (Audit Trail — Luật Kế toán 2015).
--   3. Tự động đồng bộ VariantId khi phân loại kho & ẩn món trên ErpSupplierItems khi NCC báo hết.
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- =============================================================================
-- 1. NEW TABLE: dbo.ErpSupplierItems (Menu / Danh mục mặt hàng của từng NCC)
-- =============================================================================
IF OBJECT_ID('dbo.ErpSupplierItems', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ErpSupplierItems (
        SupplierItemId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ErpSupplierItems PRIMARY KEY,
        SupplierId     INT               NOT NULL CONSTRAINT FK_ErpSupplierItems_Suppliers FOREIGN KEY REFERENCES dbo.Suppliers(SupplierId),
        VariantId      INT               NULL     CONSTRAINT FK_ErpSupplierItems_Variants  FOREIGN KEY REFERENCES dbo.ProductVariants(VariantId),
        ItemName       NVARCHAR(200)     NOT NULL,
        Unit           NVARCHAR(50)      NOT NULL CONSTRAINT DF_ErpSupplierItems_Unit DEFAULT (N'Kg'),
        Notes          NVARCHAR(500)     NULL,
        IsActive       BIT               NOT NULL CONSTRAINT DF_ErpSupplierItems_Active DEFAULT (1),
        CreatedAt      DATETIME2         NOT NULL CONSTRAINT DF_ErpSupplierItems_Created DEFAULT (SYSUTCDATETIME()),
        UpdatedAt      DATETIME2         NOT NULL CONSTRAINT DF_ErpSupplierItems_Updated DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_ErpSupplierItems_Supplier_Name_Unit UNIQUE (SupplierId, ItemName, Unit)
    );

    CREATE INDEX IX_ErpSupplierItems_Supplier_Active
        ON dbo.ErpSupplierItems(SupplierId, IsActive, ItemName);
END;
GO

-- =============================================================================
-- 2. EXPAND: dbo.PurchaseOrderItems (Audit Trail khi NCC báo hết hàng trên RFQ)
-- =============================================================================
IF COL_LENGTH('dbo.PurchaseOrderItems', 'IsUnavailable') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD IsUnavailable BIT NOT NULL CONSTRAINT DF_POI_IsUnavailable DEFAULT (0);
IF COL_LENGTH('dbo.PurchaseOrderItems', 'UnavailableReason') IS NULL
    ALTER TABLE dbo.PurchaseOrderItems ADD UnavailableReason NVARCHAR(250) NULL;
GO

-- =============================================================================
-- 3. UPDATE: dbo.sp_ERP_GetSuppliers (Thêm ActiveItemCount & TotalItemCount)
-- =============================================================================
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
        (SELECT COUNT(*) FROM dbo.PurchaseOrders po WHERE po.SupplierId = s.SupplierId AND po.Status <> 'Cancelled') AS OrderCount,
        (SELECT COUNT(*) FROM dbo.ErpSupplierItems si WHERE si.SupplierId = s.SupplierId AND si.IsActive = 1) AS ActiveItemCount,
        (SELECT COUNT(*) FROM dbo.ErpSupplierItems si WHERE si.SupplierId = s.SupplierId) AS TotalItemCount
    FROM dbo.Suppliers s
    WHERE (@Search IS NULL
           OR s.SupplierCode LIKE N'%' + @Search + N'%'
           OR s.SupplierName LIKE N'%' + @Search + N'%'
           OR ISNULL(s.TaxCode, '') LIKE N'%' + @Search + N'%'
           OR ISNULL(s.Phone, '') LIKE N'%' + @Search + N'%')
    ORDER BY s.IsActive DESC, s.SupplierId DESC;
END;
GO

-- =============================================================================
-- 4. NEW SP: dbo.sp_ERP_GetSupplierItems (Lấy danh mục hàng của 1 NCC)
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetSupplierItems
    @SupplierId      INT,
    @IncludeInactive BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        si.SupplierItemId,
        si.SupplierId,
        si.VariantId,
        p.ProductCode AS VariantCode,
        si.ItemName,
        si.Unit,
        si.Notes,
        si.IsActive,
        si.CreatedAt,
        si.UpdatedAt
    FROM dbo.ErpSupplierItems si
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = si.VariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE si.SupplierId = @SupplierId
      AND (@IncludeInactive = 1 OR si.IsActive = 1)
    ORDER BY si.IsActive DESC, si.ItemName ASC, si.SupplierItemId DESC;
END;
GO

-- =============================================================================
-- 5. NEW SP: dbo.sp_ERP_SaveSupplierItem  [MIDDLE DRILL #1]
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveSupplierItem
    @SupplierItemId INT = NULL,
    @SupplierId     INT,
    @ItemName       NVARCHAR(200),
    @Unit           NVARCHAR(50),
    @Notes          NVARCHAR(500) = NULL,
    @IsActive       BIT = 1,
    @VariantId      INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Chuẩn hóa đầu vào & kiểm tra dữ liệu (Middle+ validation + chống IDOR)
    SET @ItemName  = LTRIM(RTRIM(ISNULL(@ItemName, N'')));
    SET @Unit      = LTRIM(RTRIM(ISNULL(@Unit, N'')));
    SET @Notes     = NULLIF(LTRIM(RTRIM(ISNULL(@Notes, N''))), N'');
    SET @VariantId = CASE WHEN @VariantId > 0 THEN @VariantId ELSE NULL END;

    IF @ItemName = N'' OR @Unit = N''
        THROW 51090, N'Vui lòng nhập đầy đủ Tên mặt hàng và ĐVT.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Suppliers WHERE SupplierId = @SupplierId)
        THROW 51091, N'Nhà cung cấp không tồn tại.', 1;

    IF @VariantId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @VariantId)
        THROW 51092, N'Mã biến thể kho không tồn tại.', 1;

    IF @SupplierItemId IS NULL OR @SupplierItemId <= 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM dbo.ErpSupplierItems
            WHERE SupplierId = @SupplierId AND ItemName = @ItemName AND Unit = @Unit
        )
            THROW 51093, N'Mặt hàng cùng ĐVT này đã tồn tại trong danh mục của nhà cung cấp.', 1;

        INSERT INTO dbo.ErpSupplierItems (SupplierId, VariantId, ItemName, Unit, Notes, IsActive)
        VALUES (@SupplierId, @VariantId, @ItemName, @Unit, @Notes, ISNULL(@IsActive, 1));

        SELECT CAST(SCOPE_IDENTITY() AS INT) AS SupplierItemId;
    END
    ELSE
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM dbo.ErpSupplierItems
            WHERE SupplierItemId = @SupplierItemId AND SupplierId = @SupplierId
        )
            THROW 51094, N'Không tìm thấy mặt hàng thuộc nhà cung cấp này.', 1;

        IF EXISTS (
            SELECT 1 FROM dbo.ErpSupplierItems
            WHERE SupplierId = @SupplierId
              AND ItemName = @ItemName
              AND Unit = @Unit
              AND SupplierItemId <> @SupplierItemId
        )
            THROW 51093, N'Mặt hàng cùng ĐVT này đã tồn tại trong danh mục của nhà cung cấp.', 1;

        UPDATE dbo.ErpSupplierItems
        SET ItemName  = @ItemName,
            Unit      = @Unit,
            Notes     = @Notes,
            IsActive  = ISNULL(@IsActive, IsActive),
            VariantId = COALESCE(@VariantId, VariantId),
            UpdatedAt = SYSUTCDATETIME()
        WHERE SupplierItemId = @SupplierItemId
          AND SupplierId = @SupplierId;

        SELECT @SupplierItemId AS SupplierItemId;
    END
END;
GO

-- =============================================================================
-- 6. UPDATE: dbo.sp_ERP_GetPurchaseOrderDetail (Thêm IsUnavailable & UnavailableReason)
-- =============================================================================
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

    -- Result Set 2: Line items (kèm Audit Trail IsUnavailable / UnavailableReason)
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
        poi.IsUnavailable,
        poi.UnavailableReason,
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

-- =============================================================================
-- 7. UPDATE: dbo.sp_PUBLIC_GetSupplierQuoteByToken (Trả thêm IsUnavailable)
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
        poi.Notes,
        poi.IsUnavailable,
        poi.UnavailableReason
    FROM dbo.PurchaseOrderItems poi
    WHERE poi.PoId = @PoId
    ORDER BY poi.PoItemId ASC;

    -- Result Set 3: Danh mục thuế suất GTGT hiệu lực
    EXEC dbo.sp_ERP_GetTaxRates;
END;
GO

-- =============================================================================
-- 8. UPDATE: dbo.sp_PUBLIC_SubmitSupplierQuote  [MIDDLE DRILL #2]
--    Hợp pháp Luật Kế toán 2015: Giữ nguyên dòng khi NCC báo hết hàng (không xóa),
--    tính tiền = 0 và tự động ẩn món đó trên dbo.ErpSupplierItems cho các phiếu mới.
-- =============================================================================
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

    -- Bước 1: Đọc JSON báo giá vào biến bảng tạm để kiểm tra và dùng lại
    DECLARE @Parsed TABLE (
        PoItemId          INT           NOT NULL,
        UnitPrice         DECIMAL(18,2) NULL,
        TaxRateId         INT           NULL,
        Notes             NVARCHAR(200) NULL,
        IsUnavailable     BIT           NOT NULL,
        UnavailableReason NVARCHAR(250) NULL
    );

    INSERT INTO @Parsed (PoItemId, UnitPrice, TaxRateId, Notes, IsUnavailable, UnavailableReason)
    SELECT
        j.PoItemId,
        j.UnitPrice,
        j.TaxRateId,
        NULLIF(LTRIM(RTRIM(j.Notes)), N''),
        ISNULL(j.IsUnavailable, 0),
        NULLIF(LTRIM(RTRIM(j.UnavailableReason)), N'')
    FROM OPENJSON(@ItemsJson) WITH (
        PoItemId          INT           '$.poItemId',
        UnitPrice         DECIMAL(18,2) '$.unitPrice',
        TaxRateId         INT           '$.taxRateId',
        Notes             NVARCHAR(200) '$.notes',
        IsUnavailable     BIT           '$.isUnavailable',
        UnavailableReason NVARCHAR(250) '$.unavailableReason'
    ) j;

    -- Bước 2: Validate nghiệp vụ (chỉ bắt buộc đơn giá > 0 với dòng NCC còn cung cấp)
    IF EXISTS (
        SELECT 1
        FROM @Parsed p
        JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = p.PoItemId AND poi.PoId = @PoId
        WHERE p.IsUnavailable = 0 AND ISNULL(p.UnitPrice, 0) <= 0
    )
        THROW 51053, N'Các dòng hàng còn cung cấp phải có đơn giá lớn hơn 0.', 1;

    -- Bước 3: Cập nhật PurchaseOrderItems — GIỮ NGUYÊN DÒNG HẾT HÀNG (Audit Trail Luật Kế toán 2015)
    UPDATE poi
    SET poi.IsUnavailable     = j.IsUnavailable,
        poi.UnavailableReason = CASE
                                    WHEN j.IsUnavailable = 1 THEN COALESCE(j.UnavailableReason, N'NCC báo hết hàng / ngừng cung cấp')
                                    ELSE NULL
                                END,
        poi.UnitPrice         = CASE WHEN j.IsUnavailable = 1 THEN 0 ELSE ISNULL(j.UnitPrice, 0) END,
        poi.TaxRateId         = CASE WHEN j.IsUnavailable = 1 THEN poi.TaxRateId ELSE COALESCE(t.TaxRateId, poi.TaxRateId) END,
        poi.VatRateSnapshot   = CASE
                                    WHEN j.IsUnavailable = 1 THEN poi.VatRateSnapshot
                                    WHEN t.TaxRateId IS NOT NULL THEN CASE WHEN t.IsTaxExempt = 1 THEN 0 ELSE t.RatePercent END
                                    ELSE poi.VatRateSnapshot
                                END,
        poi.Notes             = COALESCE(j.Notes, poi.Notes)
    FROM dbo.PurchaseOrderItems poi
    JOIN @Parsed j ON j.PoItemId = poi.PoItemId
    LEFT JOIN dbo.VatTaxRates t ON t.TaxRateId = j.TaxRateId
    WHERE poi.PoId = @PoId;

    UPDATE dbo.PurchaseOrderItems
    SET LineSubTotal  = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(OrderedQty * UnitPrice, 2) END,
        LineTaxAmount = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(OrderedQty * UnitPrice * VatRateSnapshot / 100.0, 2) END,
        LineTotal     = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(OrderedQty * UnitPrice, 2) + ROUND(OrderedQty * UnitPrice * VatRateSnapshot / 100.0, 2) END
    WHERE PoId = @PoId;

    -- Bước 4: Đồng bộ ngược sang Danh mục NCC (ErpSupplierItems)
    -- 4a. Dòng NCC báo hết hàng -> tự ẩn trên Catalog cho các phiếu tạo mới sau này
    UPDATE si
    SET si.IsActive  = 0,
        si.UpdatedAt = SYSUTCDATETIME()
    FROM dbo.ErpSupplierItems si
    JOIN dbo.PurchaseOrderItems poi
      ON poi.PoId = @PoId
     AND poi.IsUnavailable = 1
     AND si.SupplierId = @SupplierId
     AND si.ItemName = poi.ItemName
     AND si.Unit = poi.Unit;

    -- 4b. Dòng NCC xác nhận còn bán & báo giá -> tự thêm mới hoặc bật lại trên Catalog
    MERGE dbo.ErpSupplierItems AS target
    USING (
        SELECT
            LTRIM(RTRIM(poi.ItemName)) AS ItemName,
            LTRIM(RTRIM(poi.Unit)) AS Unit,
            MAX(poi.VariantId) AS VariantId
        FROM dbo.PurchaseOrderItems poi
        WHERE poi.PoId = @PoId
          AND poi.IsUnavailable = 0
          AND NULLIF(LTRIM(RTRIM(poi.ItemName)), N'') IS NOT NULL
          AND NULLIF(LTRIM(RTRIM(poi.Unit)), N'') IS NOT NULL
        GROUP BY LTRIM(RTRIM(poi.ItemName)), LTRIM(RTRIM(poi.Unit))
    ) AS src
    ON target.SupplierId = @SupplierId
       AND target.ItemName = src.ItemName
       AND target.Unit = src.Unit
    WHEN MATCHED THEN
        UPDATE SET
            target.IsActive  = 1,
            target.VariantId = COALESCE(target.VariantId, src.VariantId),
            target.UpdatedAt = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (SupplierId, VariantId, ItemName, Unit, IsActive)
        VALUES (@SupplierId, src.VariantId, src.ItemName, src.Unit, 1);

    -- Bước 5: Chốt tổng tiền (chỉ tính dòng còn cung cấp), khóa token dùng 1 lần & cập nhật TK ngân hàng NCC
    DECLARE @SubTotal DECIMAL(18,2) = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND IsUnavailable = 0), 0);
    DECLARE @TaxAmount DECIMAL(18,2) = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND IsUnavailable = 0), 0);
    DECLARE @TotalAmount DECIMAL(18,2) = @SubTotal + @TaxAmount;

    UPDATE dbo.PurchaseOrders
    SET Status               = 'Quoted',
        QuotedAt             = SYSUTCDATETIME(),
        QuoteToken           = NULL,
        SupplierQuoteCode    = @SupplierQuoteCode,
        ExpectedDeliveryDate = COALESCE(@ExpectedDeliveryDate, ExpectedDeliveryDate),
        SupplierQuoteNote    = @SupplierQuoteNote,
        SubTotal             = @SubTotal,
        TaxAmount            = @TaxAmount,
        TotalAmount          = @TotalAmount
    WHERE PoId = @PoId;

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
-- 9. UPDATE: dbo.sp_ERP_ReceivePurchaseOrder (Bỏ qua dòng IsUnavailable = 1)
-- =============================================================================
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

    IF @ItemsJson IS NOT NULL AND LEN(LTRIM(RTRIM(@ItemsJson))) > 2
    BEGIN
        UPDATE poi
        SET poi.ReceivedQty     = CASE
                                      WHEN poi.IsUnavailable = 1 THEN 0
                                      WHEN j.ReceivedQty >= 0 THEN j.ReceivedQty
                                      ELSE poi.OrderedQty
                                  END,
            poi.UnitPrice       = CASE WHEN poi.IsUnavailable = 1 THEN 0 ELSE COALESCE(j.UnitPrice, poi.UnitPrice) END,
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
        SET ReceivedQty = CASE WHEN IsUnavailable = 1 THEN 0 ELSE OrderedQty END
        WHERE PoId = @PoId AND ReceivedQty = 0;
    END

    UPDATE dbo.PurchaseOrderItems
    SET Quantity      = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ReceivedQty END,
        ReceivedQty   = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ReceivedQty END,
        LineSubTotal  = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(ReceivedQty * UnitPrice, 2) END,
        LineTaxAmount = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(ReceivedQty * UnitPrice * VatRateSnapshot / 100.0, 2) END,
        LineTotal     = CASE WHEN IsUnavailable = 1 THEN 0 ELSE ROUND(ReceivedQty * UnitPrice, 2) + ROUND(ReceivedQty * UnitPrice * VatRateSnapshot / 100.0, 2) END
    WHERE PoId = @PoId;

    DECLARE @SubTotal DECIMAL(18,2) = ISNULL((SELECT SUM(LineSubTotal) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND IsUnavailable = 0), 0);
    DECLARE @TaxAmount DECIMAL(18,2) = ISNULL((SELECT SUM(LineTaxAmount) FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND IsUnavailable = 0), 0);
    DECLARE @TotalAmount DECIMAL(18,2) = @SubTotal + @TaxAmount;

    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrderItems WHERE PoId = @PoId AND IsUnavailable = 0 AND ReceivedQty > 0)
        THROW 51043, N'Số lượng thực nhập của phiếu phải lớn hơn 0.', 1;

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

    DECLARE @DebtDelta DECIMAL(18,2) = CASE WHEN (@TotalAmount - @OldPaid) > 0 THEN (@TotalAmount - @OldPaid) ELSE 0 END;
    UPDATE dbo.Suppliers
    SET CurrentDebt = ISNULL(CurrentDebt, 0) + @DebtDelta
    WHERE SupplierId = @SupplierId;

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
      AND poi.IsUnavailable = 0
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
-- 10. UPDATE: dbo.sp_ERP_ClassifyAndStockIncomingItem
--     Tự động móc ngược VariantId vào dbo.ErpSupplierItems để các lần mua sau ăn khớp mã kho.
-- =============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ClassifyAndStockIncomingItem
    @QueueId         INT,
    @AssignedKind    VARCHAR(20),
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

    DECLARE @Status VARCHAR(30), @PoItemId INT, @PoId INT, @SupplierId INT, @ReceiptCode VARCHAR(30);
    DECLARE @ItemName NVARCHAR(150), @Unit NVARCHAR(40), @ReceivedQty DECIMAL(18,3), @NetUnitCost DECIMAL(18,2);
    DECLARE @ExistingVariantId INT;

    SELECT
        @Status            = q.Status,
        @PoItemId          = q.PoItemId,
        @ExistingVariantId = COALESCE(@TargetVariantId, q.TargetVariantId, poi.VariantId),
        @PoId              = po.PoId,
        @SupplierId        = po.SupplierId,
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

    UPDATE dbo.PurchaseOrderItems
    SET VariantId = @FinalVariantId
    WHERE PoItemId = @PoItemId AND VariantId IS NULL;

    -- Móc ngược VariantId vào Danh mục NCC (ErpSupplierItems) để các lần mua sau tự khớp mã kho
    UPDATE dbo.ErpSupplierItems
    SET VariantId = @FinalVariantId,
        UpdatedAt = SYSUTCDATETIME()
    WHERE SupplierId = @SupplierId
      AND ItemName = @ItemName
      AND Unit = @Unit
      AND VariantId IS NULL;

    INSERT INTO dbo.InventoryTransactions
        (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    VALUES
        (@FinalVariantId, 'StockIn', @ReceivedQty, @NewStock, NULL, ISNULL(@ClassifiedBy, 1),
         N'Nhập kho chính thức từ ' + ISNULL(@ReceiptCode, N'PO #' + CAST(@PoId AS NVARCHAR(10))) + N' (TK ' + @AccountCode + N' · Giá vốn chưa VAT: ' + FORMAT(@NetUnitCost, 'N0') + N'đ)',
         NULL);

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
