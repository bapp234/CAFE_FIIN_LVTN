/* ==========================================================================
   105_pos_shift_cash_and_waste_procs.sql
   Luu that phieu Thu/Chi ket (CashDrawerTransactions) va Huy hang nhanh
   (PosWasteLogs) tu man hinh /pos/shift xuong SQL Server (co idempotency).
   ========================================================================== */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_POS_AddCashDrawerTx
    @BranchId            INT,
    @ShiftId             INT,
    @TxType              VARCHAR(20), -- 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN'
    @Amount              DECIMAL(18,0),
    @Reason              NVARCHAR(300),
    @CreatedByUserId     INT,
    @ApprovedByManagerId INT = NULL,
    @ClientTxId          UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @TxType NOT IN ('CASH_IN', 'CASH_OUT', 'NO_SALE_OPEN')
        THROW 52201, N'Loại phiếu két không hợp lệ (CASH_IN | CASH_OUT | NO_SALE_OPEN).', 1;

    IF ISNULL(@Amount, 0) < 0
        THROW 52202, N'Số tiền phiếu két không được âm.', 1;

    IF NULLIF(LTRIM(RTRIM(ISNULL(@Reason, N''))), N'') IS NULL
        THROW 52203, N'Vui lòng nhập lý do phiếu quỹ két.', 1;

    IF @ClientTxId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.CashDrawerTransactions WHERE ClientTxId = @ClientTxId)
    BEGIN
        SELECT CashTxId, ShiftId, TxType, Amount, Reason, CreatedAt
        FROM dbo.CashDrawerTransactions
        WHERE ClientTxId = @ClientTxId;
        RETURN;
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.Shifts WHERE ShiftId = @ShiftId AND BranchId = @BranchId AND ShiftStatus = 'Open')
        THROW 52204, N'Ca làm việc không tồn tại hoặc đã đóng.', 1;

    DECLARE @SafeAmount DECIMAL(18,0) = CASE WHEN @TxType = 'NO_SALE_OPEN' THEN 0 ELSE ISNULL(@Amount, 0) END;

    BEGIN TRAN;

    INSERT INTO dbo.CashDrawerTransactions (
        ClientTxId, ShiftId, BranchId, TxType, Amount, Reason,
        CreatedByUserId, ApprovedByManagerId, CreatedAt
    )
    VALUES (
        ISNULL(@ClientTxId, NEWID()), @ShiftId, @BranchId, @TxType, @SafeAmount, LTRIM(RTRIM(@Reason)),
        @CreatedByUserId, @ApprovedByManagerId, SYSDATETIME()
    );

    DECLARE @NewId INT = CAST(SCOPE_IDENTITY() AS INT);

    IF @TxType = 'CASH_IN'
    BEGIN
        UPDATE dbo.Shifts
        SET TotalCashIn  = ISNULL(TotalCashIn, 0) + @SafeAmount,
            ExpectedCash = ISNULL(ExpectedCash, StartingCash) + @SafeAmount
        WHERE ShiftId = @ShiftId;
    END
    ELSE IF @TxType = 'CASH_OUT'
    BEGIN
        UPDATE dbo.Shifts
        SET TotalCashOut = ISNULL(TotalCashOut, 0) + @SafeAmount,
            ExpectedCash = ISNULL(ExpectedCash, StartingCash) - @SafeAmount
        WHERE ShiftId = @ShiftId;
    END;

    COMMIT TRAN;

    SELECT CashTxId, ShiftId, TxType, Amount, Reason, CreatedAt
    FROM dbo.CashDrawerTransactions
    WHERE CashTxId = @NewId;
END;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_POS_RecordWaste
    @BranchId         INT,
    @ShiftId          INT = NULL,
    @ProductId        INT = NULL,
    @VariantId        INT = NULL,
    @Quantity         DECIMAL(18,3),
    @Reason           NVARCHAR(300),
    @RecordedByUserId INT,
    @ClientWasteId    UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF ISNULL(@Quantity, 0) <= 0
        THROW 52211, N'Số lượng hủy hàng phải lớn hơn 0.', 1;

    IF NULLIF(LTRIM(RTRIM(ISNULL(@Reason, N''))), N'') IS NULL
        THROW 52212, N'Vui lòng nhập lý do hủy hàng.', 1;

    IF @ClientWasteId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.PosWasteLogs WHERE ClientWasteId = @ClientWasteId)
    BEGIN
        SELECT WasteId, ShiftId, ProductId, VariantId, Quantity, Reason, CreatedAt
        FROM dbo.PosWasteLogs
        WHERE ClientWasteId = @ClientWasteId;
        RETURN;
    END;

    INSERT INTO dbo.PosWasteLogs (
        ClientWasteId, BranchId, ShiftId, ProductId, VariantId,
        Quantity, Reason, RecordedByUserId, CreatedAt
    )
    VALUES (
        ISNULL(@ClientWasteId, NEWID()), @BranchId, @ShiftId, @ProductId, @VariantId,
        @Quantity, LTRIM(RTRIM(@Reason)), @RecordedByUserId, SYSDATETIME()
    );

    DECLARE @NewWasteId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT WasteId, ShiftId, ProductId, VariantId, Quantity, Reason, CreatedAt
    FROM dbo.PosWasteLogs
    WHERE WasteId = @NewWasteId;
END;
GO

PRINT N'=== 105_pos_shift_cash_and_waste_procs.sql APPLIED SUCCESSFULLY ===';
GO
