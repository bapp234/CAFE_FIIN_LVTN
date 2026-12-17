-- =============================================================================
-- Migration: 20261216_pos_offline_pairing_and_config.sql
-- Mục tiêu:
--   1. Bổ sung cấu hình in ấn & hóa đơn thực tế trên dbo.PosTerminals
--      (khổ giấy K80/K58, tự in bill, in tem ly, Wi-Fi & chân hóa đơn).
--   2. Bổ sung khóa cứng phần cứng & dấu vết đồng bộ Offline-First
--      (HardwareId, MachineName, AppVersion, LastIpAddress, LastSyncedAt).
--   3. Tạo bảng dbo.PosPairingRequests + bộ Stored Procedure ghép nối 2 chiều
--      (App WPF gửi yêu cầu -> Web Admin phê duyệt đích danh -> WPF nhận Token 1 lần).
-- =============================================================================

SET NOCOUNT ON;
GO

-- 1. Mở rộng bảng dbo.PosTerminals (an toàn, chạy lại nhiều lần không lỗi)
IF COL_LENGTH('dbo.PosTerminals', 'PaperSize') IS NULL
    ALTER TABLE dbo.PosTerminals ADD PaperSize VARCHAR(10) NOT NULL CONSTRAINT DF_PosTerminals_PaperSize DEFAULT ('K80');
IF COL_LENGTH('dbo.PosTerminals', 'AutoPrintReceipt') IS NULL
    ALTER TABLE dbo.PosTerminals ADD AutoPrintReceipt BIT NOT NULL CONSTRAINT DF_PosTerminals_AutoPrintReceipt DEFAULT (1);
IF COL_LENGTH('dbo.PosTerminals', 'AutoPrintSticker') IS NULL
    ALTER TABLE dbo.PosTerminals ADD AutoPrintSticker BIT NOT NULL CONSTRAINT DF_PosTerminals_AutoPrintSticker DEFAULT (0);
IF COL_LENGTH('dbo.PosTerminals', 'ReceiptWifiName') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ReceiptWifiName NVARCHAR(80) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'ReceiptWifiPassword') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ReceiptWifiPassword NVARCHAR(80) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'ReceiptFooterNote') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ReceiptFooterNote NVARCHAR(250) NULL;

IF COL_LENGTH('dbo.PosTerminals', 'HardwareId') IS NULL
    ALTER TABLE dbo.PosTerminals ADD HardwareId NVARCHAR(128) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'MachineName') IS NULL
    ALTER TABLE dbo.PosTerminals ADD MachineName NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'AppVersion') IS NULL
    ALTER TABLE dbo.PosTerminals ADD AppVersion VARCHAR(30) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'LastIpAddress') IS NULL
    ALTER TABLE dbo.PosTerminals ADD LastIpAddress VARCHAR(45) NULL;
IF COL_LENGTH('dbo.PosTerminals', 'LastSyncedAt') IS NULL
    ALTER TABLE dbo.PosTerminals ADD LastSyncedAt DATETIME2 NULL;
GO

-- 2. Bảng hàng đợi yêu cầu ghép nối thiết bị 2 chiều (WPF -> Web Admin duyệt)
IF OBJECT_ID('dbo.PosPairingRequests', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PosPairingRequests (
        PairingRequestId   INT IDENTITY(1,1) PRIMARY KEY,
        PairingCode        VARCHAR(12)    NOT NULL,
        HardwareId         NVARCHAR(128)  NOT NULL,
        MachineName        NVARCHAR(100)  NOT NULL,
        AppVersion         VARCHAR(30)    NULL,
        IpAddress          VARCHAR(45)    NULL,
        [Status]           VARCHAR(20)    NOT NULL CONSTRAINT DF_PosPairingRequests_Status DEFAULT ('Pending'),
        ApprovedTerminalId INT            NULL CONSTRAINT FK_PosPairingRequests_Terminal REFERENCES dbo.PosTerminals(TerminalId),
        IssuedDeviceToken  NVARCHAR(200)  NULL,
        ExpiresAt          DATETIME2      NOT NULL,
        CreatedAt          DATETIME2      NOT NULL CONSTRAINT DF_PosPairingRequests_CreatedAt DEFAULT (SYSDATETIME()),
        ResolvedAt         DATETIME2      NULL,
        ResolvedBy         INT            NULL
    );

    CREATE INDEX IX_PosPairingRequests_Status_Expires ON dbo.PosPairingRequests([Status], ExpiresAt);
    CREATE INDEX IX_PosPairingRequests_Code_Hw ON dbo.PosPairingRequests(PairingCode, HardwareId);
END;
GO

-- 3. Cập nhật sp_POS_GetTerminals trả đủ cấu hình in ấn, VietQR, phần cứng & đồng bộ
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetTerminals
    @BranchId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        t.TerminalId,
        t.BranchId,
        b.BranchCode,
        b.BranchName,
        t.TerminalCode,
        t.TerminalName,
        t.TerminalType,
        t.IsActive,
        CAST(CASE WHEN t.DeviceTokenHash IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS IsActivated,
        t.DeviceLabel,
        t.ActivatedAt,
        t.ActivationCode,
        t.ActivationExpiresAt,
        t.PrinterMode,
        t.PrinterAddress,
        t.PaperSize,
        t.AutoPrintReceipt,
        t.AutoPrintSticker,
        t.ReceiptWifiName,
        t.ReceiptWifiPassword,
        t.ReceiptFooterNote,
        t.VietQrBankBin,
        t.VietQrAccountNo,
        t.VietQrAccountName,
        t.HardwareId,
        t.MachineName,
        t.AppVersion,
        t.LastIpAddress,
        t.LastSyncedAt,
        t.CreatedAt
    FROM dbo.PosTerminals t
    INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE (@BranchId IS NULL OR @BranchId <= 0 OR t.BranchId = @BranchId)
    ORDER BY b.BranchId ASC, t.TerminalCode ASC;
END;
GO

-- 4. Cập nhật sp_POS_UpsertTerminal lưu trọn bộ cấu hình máy in & hóa đơn
CREATE OR ALTER PROCEDURE dbo.sp_POS_UpsertTerminal
    @TerminalId          INT           = NULL,
    @BranchId            INT,
    @TerminalCode        VARCHAR(30),
    @TerminalName        NVARCHAR(120),
    @TerminalType        VARCHAR(20)   = 'Counter',
    @PrinterMode         NVARCHAR(30)  = N'Browser',
    @PrinterAddress      NVARCHAR(120) = NULL,
    @PaperSize           VARCHAR(10)   = 'K80',
    @AutoPrintReceipt    BIT           = 1,
    @AutoPrintSticker    BIT           = 0,
    @ReceiptWifiName     NVARCHAR(80)  = NULL,
    @ReceiptWifiPassword NVARCHAR(80)  = NULL,
    @ReceiptFooterNote   NVARCHAR(250) = NULL,
    @VietQrBankBin       NVARCHAR(20)  = NULL,
    @VietQrAccountNo     NVARCHAR(50)  = NULL,
    @VietQrAccountName   NVARCHAR(120) = NULL,
    @IsActive            BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(30)   = UPPER(LTRIM(RTRIM(ISNULL(@TerminalCode, ''))));
    DECLARE @CleanName NVARCHAR(120) = LTRIM(RTRIM(ISNULL(@TerminalName, N'')));
    DECLARE @CleanPaper VARCHAR(10)  = CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(@PaperSize, 'K80')))) = 'K58' THEN 'K58' ELSE 'K80' END;

    IF @BranchId <= 0 OR NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @BranchId)
        THROW 50201, N'Chi nhánh không tồn tại.', 1;
    IF LEN(@CleanCode) = 0 OR LEN(@CleanName) = 0
        THROW 50202, N'Vui lòng nhập đầy đủ mã máy và tên quầy POS.', 1;

    DECLARE @TargetId INT = ISNULL(@TerminalId, 0);
    IF EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE UPPER(TerminalCode) = @CleanCode AND TerminalId <> @TargetId)
        THROW 50203, N'Mã máy POS này đã tồn tại trong hệ thống.', 1;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.PosTerminals (
            BranchId, TerminalCode, TerminalName, TerminalType,
            PrinterMode, PrinterAddress, PaperSize, AutoPrintReceipt, AutoPrintSticker,
            ReceiptWifiName, ReceiptWifiPassword, ReceiptFooterNote,
            VietQrBankBin, VietQrAccountNo, VietQrAccountName, IsActive
        )
        VALUES (
            @BranchId, @CleanCode, @CleanName, @TerminalType,
            @PrinterMode, @PrinterAddress, @CleanPaper, @AutoPrintReceipt, @AutoPrintSticker,
            @ReceiptWifiName, @ReceiptWifiPassword, @ReceiptFooterNote,
            @VietQrBankBin, @VietQrAccountNo, @VietQrAccountName, @IsActive
        );
    END
    ELSE
    BEGIN
        UPDATE dbo.PosTerminals
        SET BranchId            = @BranchId,
            TerminalCode        = @CleanCode,
            TerminalName        = @CleanName,
            TerminalType        = @TerminalType,
            PrinterMode         = @PrinterMode,
            PrinterAddress      = @PrinterAddress,
            PaperSize           = @CleanPaper,
            AutoPrintReceipt    = @AutoPrintReceipt,
            AutoPrintSticker    = @AutoPrintSticker,
            ReceiptWifiName     = @ReceiptWifiName,
            ReceiptWifiPassword = @ReceiptWifiPassword,
            ReceiptFooterNote   = @ReceiptFooterNote,
            VietQrBankBin       = @VietQrBankBin,
            VietQrAccountNo     = @VietQrAccountNo,
            VietQrAccountName   = @VietQrAccountName,
            IsActive            = @IsActive
        WHERE TerminalId = @TargetId;
    END;

    EXEC dbo.sp_POS_GetTerminals @BranchId = NULL;
END;
GO

-- 5. Thu hồi thiết bị (gỡ khóa cứng phần cứng & token)
CREATE OR ALTER PROCEDURE dbo.sp_POS_RevokeTerminalDevice
    @TerminalId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    UPDATE dbo.PosTerminals
    SET DeviceTokenHash     = NULL,
        ActivationCode      = NULL,
        ActivationExpiresAt = NULL,
        ActivatedAt         = NULL,
        DeviceLabel         = NULL,
        HardwareId          = NULL,
        MachineName         = NULL,
        AppVersion          = NULL,
        LastIpAddress       = NULL
    WHERE TerminalId = @TerminalId;

    UPDATE dbo.PosPairingRequests
    SET [Status]          = 'Expired',
        IssuedDeviceToken = NULL,
        ResolvedAt        = ISNULL(ResolvedAt, SYSDATETIME())
    WHERE ApprovedTerminalId = @TerminalId
      AND [Status] IN ('Pending', 'Approved');
END;
GO

-- 6. Giải mã DeviceToken kèm kiểm tra HardwareId (khóa cứng phần cứng)
CREATE OR ALTER PROCEDURE dbo.sp_POS_ResolveTerminalByDeviceToken
    @DeviceTokenHash NVARCHAR(128),
    @HardwareId      NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP 1
        t.TerminalId,
        t.BranchId,
        b.BranchCode,
        b.BranchName,
        t.TerminalCode,
        t.TerminalName,
        t.TerminalType,
        t.DeviceLabel,
        t.PrinterMode,
        t.PrinterAddress,
        t.PaperSize,
        t.AutoPrintReceipt,
        t.AutoPrintSticker,
        t.ReceiptWifiName,
        t.ReceiptWifiPassword,
        t.ReceiptFooterNote,
        t.VietQrBankBin,
        t.VietQrAccountNo,
        t.VietQrAccountName,
        t.HardwareId,
        t.MachineName,
        t.LastSyncedAt,
        t.ActivatedAt
    FROM dbo.PosTerminals t
    INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE t.DeviceTokenHash = @DeviceTokenHash
      AND t.IsActive = 1
      AND b.IsActive = 1
      AND (
          t.HardwareId IS NULL
          OR @HardwareId IS NULL
          OR t.HardwareId = @HardwareId
      );
END;
GO

-- 7. Ghi nhận dấu vết đồng bộ Offline-First (gọi khi POS kéo snapshot hoặc đẩy đơn)
CREATE OR ALTER PROCEDURE dbo.sp_POS_TouchLastSynced
    @TerminalId    INT,
    @LastIpAddress VARCHAR(45) = NULL,
    @AppVersion    VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.PosTerminals
    SET LastSyncedAt  = SYSDATETIME(),
        LastIpAddress = COALESCE(NULLIF(@LastIpAddress, ''), LastIpAddress),
        AppVersion    = COALESCE(NULLIF(@AppVersion, ''), AppVersion)
    WHERE TerminalId = @TerminalId;
END;
GO

-- 8. Danh sách thiết bị WPF đang chờ Admin phê duyệt ghép nối
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetPendingPairingRequests
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.PosPairingRequests
    SET [Status]          = 'Expired',
        IssuedDeviceToken = NULL
    WHERE [Status] = 'Pending'
      AND ExpiresAt < SYSDATETIME();

    SELECT
        PairingRequestId,
        PairingCode,
        HardwareId,
        MachineName,
        AppVersion,
        IpAddress,
        [Status],
        ExpiresAt,
        CreatedAt
    FROM dbo.PosPairingRequests
    WHERE [Status] = 'Pending'
      AND ExpiresAt >= SYSDATETIME()
    ORDER BY CreatedAt DESC;
END;
GO

-- 9. App WPF gửi yêu cầu ghép nối lần đầu (khóa theo HardwareId)
CREATE OR ALTER PROCEDURE dbo.sp_POS_CreatePairingRequest
    @PairingCode VARCHAR(12),
    @HardwareId  NVARCHAR(128),
    @MachineName NVARCHAR(100),
    @AppVersion  VARCHAR(30) = NULL,
    @IpAddress   VARCHAR(45) = NULL,
    @ExpiresAt   DATETIME2
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanHw   NVARCHAR(128) = LTRIM(RTRIM(ISNULL(@HardwareId, N'')));
    DECLARE @CleanName NVARCHAR(100) = LTRIM(RTRIM(ISNULL(@MachineName, N'')));
    IF LEN(@CleanHw) < 6 OR LEN(@CleanName) = 0
        THROW 50210, N'Thiếu thông tin định danh phần cứng máy POS.', 1;

    BEGIN TRAN;

    -- Hủy các yêu cầu Pending cũ của cùng 1 máy vật lý để tránh trùng lặp
    UPDATE dbo.PosPairingRequests
    SET [Status]          = 'Expired',
        IssuedDeviceToken = NULL,
        ResolvedAt        = SYSDATETIME()
    WHERE HardwareId = @CleanHw
      AND [Status] = 'Pending';

    INSERT INTO dbo.PosPairingRequests (
        PairingCode, HardwareId, MachineName, AppVersion, IpAddress, [Status], ExpiresAt
    )
    VALUES (
        UPPER(LTRIM(RTRIM(@PairingCode))), @CleanHw, @CleanName,
        NULLIF(LTRIM(RTRIM(ISNULL(@AppVersion, ''))), ''),
        NULLIF(LTRIM(RTRIM(ISNULL(@IpAddress, ''))), ''),
        'Pending', @ExpiresAt
    );

    DECLARE @NewId INT = CAST(SCOPE_IDENTITY() AS INT);
    COMMIT TRAN;

    SELECT
        PairingRequestId, PairingCode, HardwareId, MachineName, AppVersion, IpAddress, [Status], ExpiresAt, CreatedAt
    FROM dbo.PosPairingRequests
    WHERE PairingRequestId = @NewId;
END;
GO

-- 10. Web Admin phê duyệt ghép nối thiết bị vào 1 máy POS đích danh
CREATE OR ALTER PROCEDURE dbo.sp_POS_ApprovePairingRequest
    @PairingRequestId  INT,
    @TerminalId        INT,
    @DeviceTokenHash   NVARCHAR(128),
    @IssuedDeviceToken NVARCHAR(200),
    @ApprovedBy        INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Hw NVARCHAR(128), @Machine NVARCHAR(100), @Ver VARCHAR(30), @Ip VARCHAR(45), @St VARCHAR(20), @Exp DATETIME2;
    SELECT
        @Hw = HardwareId,
        @Machine = MachineName,
        @Ver = AppVersion,
        @Ip = IpAddress,
        @St = [Status],
        @Exp = ExpiresAt
    FROM dbo.PosPairingRequests
    WHERE PairingRequestId = @PairingRequestId;

    IF @St IS NULL
        THROW 50211, N'Không tìm thấy yêu cầu ghép nối thiết bị.', 1;
    IF @St <> 'Pending' OR @Exp < SYSDATETIME()
        THROW 50212, N'Yêu cầu ghép nối đã hết hạn hoặc đã được xử lý.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE TerminalId = @TerminalId AND IsActive = 1)
        THROW 50213, N'Máy POS đích không tồn tại hoặc đang ngưng sử dụng.', 1;

    BEGIN TRAN;

    -- Gỡ HardwareId này khỏi máy POS khác nếu máy tính vật lý được điều chuyển quầy
    UPDATE dbo.PosTerminals
    SET DeviceTokenHash = NULL,
        HardwareId      = NULL,
        MachineName     = NULL,
        ActivatedAt     = NULL
    WHERE HardwareId = @Hw
      AND TerminalId <> @TerminalId;

    UPDATE dbo.PosTerminals
    SET DeviceTokenHash     = @DeviceTokenHash,
        HardwareId          = @Hw,
        MachineName         = @Machine,
        DeviceLabel         = @Machine,
        AppVersion          = @Ver,
        LastIpAddress       = @Ip,
        ActivatedAt         = SYSDATETIME(),
        ActivationCode      = NULL,
        ActivationExpiresAt = NULL
    WHERE TerminalId = @TerminalId;

    UPDATE dbo.PosPairingRequests
    SET [Status]           = 'Approved',
        ApprovedTerminalId = @TerminalId,
        IssuedDeviceToken  = @IssuedDeviceToken,
        ResolvedAt         = SYSDATETIME(),
        ResolvedBy         = @ApprovedBy
    WHERE PairingRequestId = @PairingRequestId;

    COMMIT TRAN;
END;
GO

-- 11. Web Admin từ chối yêu cầu ghép nối không tin cậy
CREATE OR ALTER PROCEDURE dbo.sp_POS_RejectPairingRequest
    @PairingRequestId INT,
    @RejectedBy       INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.PosPairingRequests
    SET [Status]          = 'Rejected',
        IssuedDeviceToken = NULL,
        ResolvedAt        = SYSDATETIME(),
        ResolvedBy        = @RejectedBy
    WHERE PairingRequestId = @PairingRequestId
      AND [Status] = 'Pending';
END;
GO

-- 12. App WPF kiểm tra kết quả duyệt ghép nối (nhận DeviceToken đúng 1 lần rồi xóa khỏi bảng tạm)
CREATE OR ALTER PROCEDURE dbo.sp_POS_ClaimPairingResult
    @PairingCode VARCHAR(12),
    @HardwareId  NVARCHAR(128)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ReqId INT, @St VARCHAR(20), @Exp DATETIME2, @TermId INT, @Token NVARCHAR(200);

    SELECT TOP 1
        @ReqId  = PairingRequestId,
        @St     = [Status],
        @Exp    = ExpiresAt,
        @TermId = ApprovedTerminalId,
        @Token  = IssuedDeviceToken
    FROM dbo.PosPairingRequests
    WHERE PairingCode = UPPER(LTRIM(RTRIM(@PairingCode)))
      AND HardwareId  = LTRIM(RTRIM(@HardwareId))
    ORDER BY PairingRequestId DESC;

    IF @ReqId IS NULL
    BEGIN
        SELECT 'NotFound' AS [Status], CAST(NULL AS NVARCHAR(200)) AS DeviceToken, CAST(NULL AS INT) AS TerminalId;
        RETURN;
    END;

    IF @St = 'Pending' AND @Exp < SYSDATETIME()
    BEGIN
        UPDATE dbo.PosPairingRequests SET [Status] = 'Expired' WHERE PairingRequestId = @ReqId;
        SELECT 'Expired' AS [Status], CAST(NULL AS NVARCHAR(200)) AS DeviceToken, CAST(NULL AS INT) AS TerminalId;
        RETURN;
    END;

    IF @St = 'Approved' AND @Token IS NOT NULL
    BEGIN
        BEGIN TRAN;
        UPDATE dbo.PosPairingRequests
        SET [Status]          = 'Claimed',
            IssuedDeviceToken = NULL
        WHERE PairingRequestId = @ReqId;

        UPDATE dbo.PosTerminals
        SET LastSyncedAt = SYSDATETIME()
        WHERE TerminalId = @TermId;
        COMMIT TRAN;

        SELECT
            'Approved'        AS [Status],
            @Token            AS DeviceToken,
            t.TerminalId,
            t.BranchId,
            b.BranchCode,
            b.BranchName,
            t.TerminalCode,
            t.TerminalName,
            t.TerminalType,
            t.PrinterMode,
            t.PrinterAddress,
            t.PaperSize,
            t.AutoPrintReceipt,
            t.AutoPrintSticker,
            t.ReceiptWifiName,
            t.ReceiptWifiPassword,
            t.ReceiptFooterNote,
            t.VietQrBankBin,
            t.VietQrAccountNo,
            t.VietQrAccountName
        FROM dbo.PosTerminals t
        INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
        WHERE t.TerminalId = @TermId;
        RETURN;
    END;

    SELECT @St AS [Status], CAST(NULL AS NVARCHAR(200)) AS DeviceToken, @TermId AS TerminalId;
END;
GO

-- 13. Xóa máy POS (chặn xóa nếu đã phát sinh lịch sử ca bán hàng trong dbo.Shifts)
CREATE OR ALTER PROCEDURE dbo.sp_POS_DeleteTerminal
    @TerminalId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE TerminalId = @TerminalId)
        THROW 50204, N'Không tìm thấy máy POS cần xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Shifts WHERE TerminalId = @TerminalId)
        THROW 50205, N'Máy POS này đã phát sinh lịch sử ca bán hàng — chỉ được Ẩn (ngưng sử dụng), không được xóa.', 1;

    BEGIN TRAN;
    DELETE FROM dbo.PosPairingRequests WHERE ApprovedTerminalId = @TerminalId;
    DELETE FROM dbo.PosTerminals       WHERE TerminalId = @TerminalId;
    COMMIT TRAN;
END;
GO

PRINT N'=== ĐÃ CẬP NHẬT HẠ TẦNG GHÉP NỐI OFFLINE-FIRST & CẤU HÌNH IN ẤN/HÓA ĐƠN POS ===';
GO
