-- =============================================================================
-- Migration 91: Nâng cấp Thanh toán Công nợ NCC (Phiếu chi 02-TT / UNC + Biên lai)
--   1. Mở rộng dbo.SupplierPayments: thêm VoucherCode (PC-/UNC-) và ProofUrl (ảnh/PDF biên lai).
--   2. Cập nhật sp_ERP_GetPurchaseOrderDetail trả thêm VoucherCode & ProofUrl.
--   3. Cập nhật sp_ERP_RecordSupplierPayment: hỗ trợ đặt cọc từ trạng thái Ordered,
--      tự cấp mã PC-YYYYMM-xxxx (Tiền mặt) / UNC-YYYYMM-xxxx (Chuyển khoản) và lưu ProofUrl.
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF COL_LENGTH('dbo.SupplierPayments', 'VoucherCode') IS NULL
    ALTER TABLE dbo.SupplierPayments ADD VoucherCode VARCHAR(30) NULL;
IF COL_LENGTH('dbo.SupplierPayments', 'ProofUrl') IS NULL
    ALTER TABLE dbo.SupplierPayments ADD ProofUrl NVARCHAR(500) NULL;
GO

-- Backfill mã chứng từ cho các bản ghi thanh toán cũ (nếu có)
UPDATE dbo.SupplierPayments
SET VoucherCode = CASE WHEN PaymentMethod = 'BankTransfer' THEN 'UNC-' ELSE 'PC-' END
                  + FORMAT(PaidAt, 'yyyyMM') + '-'
                  + RIGHT('0000' + CAST(PaymentId AS VARCHAR(10)), 4)
WHERE VoucherCode IS NULL;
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

    -- Result Set 3: Supplier Payments (kèm VoucherCode & ProofUrl)
    SELECT
        sp.PaymentId,
        sp.PoId,
        sp.VoucherCode,
        sp.Amount,
        sp.PaymentMethod,
        sp.PaymentRefCode,
        sp.ProofUrl,
        sp.PaidAt,
        sp.CreatedBy,
        sp.Notes
    FROM dbo.SupplierPayments sp
    WHERE sp.PoId = @PoId
    ORDER BY sp.PaidAt DESC, sp.PaymentId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_RecordSupplierPayment
    @PoId           INT,
    @Amount         DECIMAL(18,2),
    @PaymentMethod  VARCHAR(20), -- 'Cash' | 'BankTransfer'
    @PaymentRefCode VARCHAR(80) = NULL,
    @ProofUrl       NVARCHAR(500) = NULL,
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
    IF @Status NOT IN ('Ordered', 'Received')
        THROW 51062, N'Chỉ được thanh toán hoặc đặt cọc sau khi đã Xác nhận Đặt hàng (Ordered) hoặc Kiểm nhận (Received).', 1;
    IF @TotalAmount <= 0
        THROW 51064, N'Giá trị phiếu chưa được xác định để thanh toán.', 1;
    IF @OldPaid + @Amount > @TotalAmount
        THROW 51063, N'Số tiền thanh toán vượt quá công nợ còn lại của phiếu.', 1;

    DECLARE @RequiresNonCash BIT = dbo.fn_ERP_CheckPoRequiresNonCash(@PoId);

    -- Tự cấp số chứng từ kế toán: UNC-YYYYMM-xxxx (Chuyển khoản) | PC-YYYYMM-xxxx (Phiếu chi 02-TT)
    DECLARE @Prefix VARCHAR(6) = CASE WHEN @PaymentMethod = 'BankTransfer' THEN 'UNC-' ELSE 'PC-' END;
    DECLARE @Ym VARCHAR(6) = FORMAT(GETDATE(), 'yyyyMM');
    DECLARE @Seq INT = (SELECT COUNT(*) + 1 FROM dbo.SupplierPayments WHERE VoucherCode LIKE @Prefix + @Ym + '-%');
    DECLARE @VoucherCode VARCHAR(30) = @Prefix + @Ym + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    WHILE EXISTS (SELECT 1 FROM dbo.SupplierPayments WHERE VoucherCode = @VoucherCode)
    BEGIN
        SET @Seq = @Seq + 1;
        SET @VoucherCode = @Prefix + @Ym + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    END

    INSERT INTO dbo.SupplierPayments
        (PoId, VoucherCode, Amount, PaymentMethod, PaymentRefCode, ProofUrl, CreatedBy, Notes)
    VALUES
        (@PoId, @VoucherCode, @Amount, @PaymentMethod,
         NULLIF(LTRIM(RTRIM(@PaymentRefCode)), ''),
         NULLIF(LTRIM(RTRIM(@ProofUrl)), N''),
         @CreatedBy,
         NULLIF(LTRIM(RTRIM(@Notes)), N''));

    DECLARE @PaymentId INT = CAST(SCOPE_IDENTITY() AS INT);
    DECLARE @NewPaid DECIMAL(18,2) = @OldPaid + @Amount;
    DECLARE @NewPayStatus VARCHAR(30) = CASE
        WHEN @NewPaid >= @TotalAmount THEN 'Paid'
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
        @VoucherCode AS VoucherCode,
        NULLIF(LTRIM(RTRIM(@ProofUrl)), N'') AS ProofUrl,
        @PoId AS PoId,
        @NewPaid AS PaidAmount,
        @NewPayStatus AS PaymentStatus,
        @RequiresNonCash AS RequiresNonCashPayment,
        CASE WHEN @RequiresNonCash = 1 AND @PaymentMethod = 'Cash' THEN 1 ELSE 0 END AS NonCashTaxWarning;
END;
GO
