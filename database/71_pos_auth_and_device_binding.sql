/* ============================================================================
   71_pos_auth_and_device_binding.sql
   Mục tiêu:
     1) Cấp quyền POS theo RBAC (POS_SELL, POS_CA_SHIFT, POS_KDS, POS_OVERRIDE)
     2) Đăng nhập POS nhanh bằng PIN (Users.PosPinHash) có khóa tạm chống dò mã
     3) Kích hoạt & khóa thiết bị máy POS đa nền tảng Web + WPF (PosTerminals.DeviceTokenHash)
     4) ERP Quản lý Máy POS, Cấu hình quầy theo Chi nhánh & Kết nối thiết bị ngoài
   ============================================================================ */
SET NOCOUNT ON;
GO

-- 1. Mở rộng dbo.Users cho POS PIN (tách bạch ManagerPinHash duyệt hủy đơn)
IF COL_LENGTH('dbo.Users', 'PosPinHash') IS NULL
    ALTER TABLE dbo.Users ADD PosPinHash NVARCHAR(255) NULL;
GO
IF COL_LENGTH('dbo.Users', 'PosPinFailedAttempts') IS NULL
    ALTER TABLE dbo.Users ADD PosPinFailedAttempts INT NOT NULL CONSTRAINT DF_Users_PosPinFailedAttempts DEFAULT 0;
GO
IF COL_LENGTH('dbo.Users', 'PosPinLockedUntil') IS NULL
    ALTER TABLE dbo.Users ADD PosPinLockedUntil DATETIME2 NULL;
GO

-- 2. Mở rộng dbo.PosTerminals cho Device Binding (Web + WPF) & Thiết bị ngoại vi
IF COL_LENGTH('dbo.PosTerminals', 'DeviceTokenHash') IS NULL
    ALTER TABLE dbo.PosTerminals ADD DeviceTokenHash NVARCHAR(255) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'ActivationCode') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ActivationCode NVARCHAR(32) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'ActivationExpiresAt') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ActivationExpiresAt DATETIME2 NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'ActivatedAt') IS NULL
    ALTER TABLE dbo.PosTerminals ADD ActivatedAt DATETIME2 NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'DeviceLabel') IS NULL
    ALTER TABLE dbo.PosTerminals ADD DeviceLabel NVARCHAR(120) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'PrinterMode') IS NULL
    ALTER TABLE dbo.PosTerminals ADD PrinterMode NVARCHAR(30) NOT NULL CONSTRAINT DF_PosTerminals_PrinterMode DEFAULT 'Browser';
GO
IF COL_LENGTH('dbo.PosTerminals', 'PrinterAddress') IS NULL
    ALTER TABLE dbo.PosTerminals ADD PrinterAddress NVARCHAR(120) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'VietQrBankBin') IS NULL
    ALTER TABLE dbo.PosTerminals ADD VietQrBankBin NVARCHAR(20) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'VietQrAccountNo') IS NULL
    ALTER TABLE dbo.PosTerminals ADD VietQrAccountNo NVARCHAR(40) NULL;
GO
IF COL_LENGTH('dbo.PosTerminals', 'VietQrAccountName') IS NULL
    ALTER TABLE dbo.PosTerminals ADD VietQrAccountName NVARCHAR(120) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_PosTerminals_DeviceTokenHash' AND object_id = OBJECT_ID('dbo.PosTerminals'))
    CREATE UNIQUE INDEX UX_PosTerminals_DeviceTokenHash
    ON dbo.PosTerminals (DeviceTokenHash)
    WHERE DeviceTokenHash IS NOT NULL;
GO

-- 3. Bổ sung 2 mã quyền POS chi tiết vào RBAC (POS_KDS, POS_OVERRIDE)
IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'POS_KDS')
BEGIN
    INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, PermissionName, Description, SortOrder)
    VALUES ('POS_KDS', 'POS', N'Bán hàng POS', N'Màn hình pha chế KDS', N'Xem và xác nhận pha chế món trên màn hình KDS', 30);
END
IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'POS_OVERRIDE')
BEGIN
    INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, PermissionName, Description, SortOrder)
    VALUES ('POS_OVERRIDE', 'POS', N'Bán hàng POS', N'Duyệt hủy/hoàn đơn & Quản lý quầy', N'Duyệt hoàn tiền, hủy hóa đơn, thiết lập máy POS', 40);
END
GO

-- Gán quyền POS mặc định cho các Role chuẩn (idempotent)
;WITH DesiredRolePerms AS (
    SELECT r.RoleId, p.PermissionId
    FROM dbo.Roles r
    INNER JOIN dbo.Permissions p ON (
        (r.RoleName = 'Admin' AND p.PermissionCode IN ('POS_SELL','POS_CA_SHIFT','POS_KDS','POS_OVERRIDE'))
        OR (r.RoleName = 'StoreManager' AND p.PermissionCode IN ('POS_SELL','POS_CA_SHIFT','POS_KDS','POS_OVERRIDE'))
        OR (r.RoleName = 'ShiftLeader' AND p.PermissionCode IN ('POS_SELL','POS_CA_SHIFT','POS_KDS'))
        OR (r.RoleName = 'Cashier' AND p.PermissionCode IN ('POS_SELL','POS_CA_SHIFT'))
        OR (r.RoleName = 'Barista' AND p.PermissionCode IN ('POS_KDS'))
        OR (r.RoleName = 'ServiceStaff' AND p.PermissionCode IN ('POS_SELL'))
    )
)
INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT d.RoleId, d.PermissionId
FROM DesiredRolePerms d
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.RolePermissions rp
    WHERE rp.RoleId = d.RoleId AND rp.PermissionId = d.PermissionId
);
GO

-- ============================================================================
-- SP 1: ERP lấy danh sách máy POS & trạng thái kết nối thiết bị
-- ============================================================================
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
        CASE WHEN t.ActivationExpiresAt IS NOT NULL AND t.ActivationExpiresAt > SYSDATETIME()
             THEN t.ActivationCode ELSE NULL END AS ActivationCode,
        CASE WHEN t.ActivationExpiresAt IS NOT NULL AND t.ActivationExpiresAt > SYSDATETIME()
             THEN t.ActivationExpiresAt ELSE NULL END AS ActivationExpiresAt,
        t.PrinterMode,
        t.PrinterAddress,
        t.VietQrBankBin,
        t.VietQrAccountNo,
        t.VietQrAccountName,
        t.CreatedAt
    FROM dbo.PosTerminals t
    INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE (@BranchId IS NULL OR t.BranchId = @BranchId)
    ORDER BY b.BranchId, t.TerminalCode;
END
GO

-- ============================================================================
-- SP 2: ERP tạo / cập nhật máy POS & thiết lập thiết bị ngoại vi
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_UpsertTerminal
    @TerminalId        INT = NULL,
    @BranchId          INT,
    @TerminalCode      NVARCHAR(30),
    @TerminalName      NVARCHAR(100),
    @TerminalType      NVARCHAR(20) = 'Counter',
    @PrinterMode       NVARCHAR(30) = 'Browser',
    @PrinterAddress    NVARCHAR(120) = NULL,
    @VietQrBankBin     NVARCHAR(20) = NULL,
    @VietQrAccountNo   NVARCHAR(40) = NULL,
    @VietQrAccountName NVARCHAR(120) = NULL,
    @IsActive          BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @BranchId)
        THROW 51020, N'Chi nhánh không tồn tại.', 1;

    SET @TerminalCode = UPPER(LTRIM(RTRIM(@TerminalCode)));
    SET @TerminalName = LTRIM(RTRIM(@TerminalName));

    IF @TerminalId IS NULL OR @TerminalId <= 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE TerminalCode = @TerminalCode)
            THROW 51021, N'Mã máy POS đã tồn tại trong hệ thống.', 1;

        INSERT INTO dbo.PosTerminals
            (BranchId, TerminalCode, TerminalName, TerminalType, PrinterMode, PrinterAddress,
             VietQrBankBin, VietQrAccountNo, VietQrAccountName, IsActive)
        VALUES
            (@BranchId, @TerminalCode, @TerminalName, @TerminalType, @PrinterMode, @PrinterAddress,
             @VietQrBankBin, @VietQrAccountNo, @VietQrAccountName, @IsActive);

        SET @TerminalId = SCOPE_IDENTITY();

        -- Tự động tạo dòng PosStoreConfigs mặc định cho chi nhánh nếu chưa có
        IF NOT EXISTS (SELECT 1 FROM dbo.PosStoreConfigs WHERE BranchId = @BranchId)
        BEGIN
            INSERT INTO dbo.PosStoreConfigs (BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds)
            VALUES (@BranchId, 1, 1, 1);
        END
    END
    ELSE
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE TerminalCode = @TerminalCode AND TerminalId <> @TerminalId)
            THROW 51021, N'Mã máy POS đã trùng với máy khác.', 1;

        UPDATE dbo.PosTerminals
        SET BranchId          = @BranchId,
            TerminalCode      = @TerminalCode,
            TerminalName      = @TerminalName,
            TerminalType      = @TerminalType,
            PrinterMode       = @PrinterMode,
            PrinterAddress    = @PrinterAddress,
            VietQrBankBin     = @VietQrBankBin,
            VietQrAccountNo   = @VietQrAccountNo,
            VietQrAccountName = @VietQrAccountName,
            IsActive          = @IsActive
        WHERE TerminalId = @TerminalId;
    END

    EXEC dbo.sp_POS_GetTerminals @BranchId = NULL;
END
GO

-- ============================================================================
-- SP 3: ERP sinh mã kích hoạt một lần (Web / WPF) cho máy POS
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GenerateActivationCode
    @TerminalId     INT,
    @ActivationCode NVARCHAR(32),
    @ExpiresAt      DATETIME2,
    @RevokeExisting BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE TerminalId = @TerminalId)
        THROW 51022, N'Không tìm thấy máy POS.', 1;

    UPDATE dbo.PosTerminals
    SET ActivationCode      = @ActivationCode,
        ActivationExpiresAt = @ExpiresAt,
        DeviceTokenHash     = CASE WHEN @RevokeExisting = 1 THEN NULL ELSE DeviceTokenHash END,
        ActivatedAt         = CASE WHEN @RevokeExisting = 1 THEN NULL ELSE ActivatedAt END,
        DeviceLabel         = CASE WHEN @RevokeExisting = 1 THEN NULL ELSE DeviceLabel END
    WHERE TerminalId = @TerminalId;

    SELECT
        TerminalId,
        TerminalCode,
        TerminalName,
        ActivationCode,
        ActivationExpiresAt
    FROM dbo.PosTerminals
    WHERE TerminalId = @TerminalId;
END
GO

-- ============================================================================
-- SP 4: ERP thu hồi kích hoạt thiết bị (khóa máy POS từ xa)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_RevokeTerminalDevice
    @TerminalId INT
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.PosTerminals
    SET DeviceTokenHash     = NULL,
        ActivationCode      = NULL,
        ActivationExpiresAt = NULL,
        ActivatedAt         = NULL,
        DeviceLabel         = NULL
    WHERE TerminalId = @TerminalId;

    SELECT @TerminalId AS TerminalId, CAST(1 AS BIT) AS Revoked;
END
GO

-- ============================================================================
-- SP 5: Máy POS (Web / WPF) kích hoạt thiết bị bằng mã kích hoạt 1 lần
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_ActivateDevice
    @ActivationCode  NVARCHAR(32),
    @DeviceTokenHash NVARCHAR(255),
    @DeviceLabel     NVARCHAR(120) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @TerminalId INT;
    SELECT TOP 1 @TerminalId = TerminalId
    FROM dbo.PosTerminals
    WHERE ActivationCode = UPPER(LTRIM(RTRIM(@ActivationCode)))
      AND IsActive = 1
      AND ActivationExpiresAt IS NOT NULL
      AND ActivationExpiresAt >= SYSDATETIME();

    IF @TerminalId IS NULL
        THROW 51023, N'Mã kích hoạt không hợp lệ hoặc đã hết hạn.', 1;

    UPDATE dbo.PosTerminals
    SET DeviceTokenHash     = @DeviceTokenHash,
        ActivatedAt         = SYSDATETIME(),
        DeviceLabel         = COALESCE(NULLIF(LTRIM(RTRIM(@DeviceLabel)), N''), N'Thiết bị POS'),
        ActivationCode      = NULL,
        ActivationExpiresAt = NULL
    WHERE TerminalId = @TerminalId;

    SELECT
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
        t.ActivatedAt
    FROM dbo.PosTerminals t
    INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE t.TerminalId = @TerminalId;
END
GO

-- ============================================================================
-- SP 6: Tra cứu máy POS đang gắn với DeviceTokenHash (Web Cookie / WPF Header)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_ResolveTerminalByDeviceToken
    @DeviceTokenHash NVARCHAR(255)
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
        t.ActivatedAt
    FROM dbo.PosTerminals t
    INNER JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE t.DeviceTokenHash = @DeviceTokenHash
      AND t.IsActive = 1;
END
GO

-- ============================================================================
-- SP 7: Lấy ứng viên đăng nhập PIN POS hợp lệ cho đúng Chi nhánh / Terminal
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetPinAuthCandidates
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.UserId,
        u.Username,
        u.FullName,
        u.PosPinHash,
        u.PosPinFailedAttempts,
        u.PosPinLockedUntil,
        ISNULL(e.BranchId, @BranchId) AS EmployeeBranchId,
        (
            SELECT STRING_AGG(r.RoleName, ',')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
            WHERE ur.UserId = u.UserId
        ) AS RoleNames,
        (
            SELECT STRING_AGG(dp.PermissionCode, ',')
            FROM (
                SELECT DISTINCT p.PermissionCode
                FROM dbo.UserRoles ur
                INNER JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
                INNER JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
                WHERE ur.UserId = u.UserId
                  AND p.ModuleCode = 'POS'
            ) dp
        ) AS PosPermissions
    FROM dbo.Users u
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    WHERE u.IsActive = 1
      AND u.PosPinHash IS NOT NULL
      AND (
            -- Admin toàn hệ thống có thể đăng nhập bất kỳ chi nhánh nào
            EXISTS (
                SELECT 1
                FROM dbo.UserRoles ur
                INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
                WHERE ur.UserId = u.UserId AND r.RoleName = 'Admin'
            )
            -- Nhân viên phải đang làm việc và thuộc đúng Chi nhánh của máy POS
            OR (e.EmployeeId IS NOT NULL AND e.Status = 'Active' AND e.BranchId = @BranchId)
      )
      AND EXISTS (
            SELECT 1
            FROM dbo.UserRoles ur
            INNER JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
            INNER JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
            WHERE ur.UserId = u.UserId AND p.ModuleCode = 'POS'
      );
END
GO

-- ============================================================================
-- SP 8: Ghi nhận kết quả nhập PIN (khóa tạm 5 phút nếu sai 5 lần liên tiếp)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_RecordPinAuthAttempt
    @UserId    INT,
    @IsSuccess BIT
AS
BEGIN
    SET NOCOUNT ON;

    IF @IsSuccess = 1
    BEGIN
        UPDATE dbo.Users
        SET PosPinFailedAttempts = 0,
            PosPinLockedUntil    = NULL
        WHERE UserId = @UserId;
    END
    ELSE
    BEGIN
        UPDATE dbo.Users
        SET PosPinFailedAttempts = PosPinFailedAttempts + 1,
            PosPinLockedUntil = CASE
                WHEN PosPinFailedAttempts + 1 >= 5 THEN DATEADD(MINUTE, 5, SYSDATETIME())
                ELSE PosPinLockedUntil
            END
        WHERE UserId = @UserId;
    END
END
GO

-- ============================================================================
-- SP 9: HRM / Admin cấp hoặc xóa mã PIN POS cho nhân viên
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_SetStaffPin
    @UserId     INT,
    @PosPinHash NVARCHAR(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE UserId = @UserId AND IsActive = 1)
        THROW 51024, N'Tài khoản nhân viên không tồn tại hoặc đã bị khóa.', 1;

    UPDATE dbo.Users
    SET PosPinHash           = @PosPinHash,
        PosPinFailedAttempts = 0,
        PosPinLockedUntil    = NULL
    WHERE UserId = @UserId;

    SELECT
        u.UserId,
        u.Username,
        u.FullName,
        CAST(CASE WHEN u.PosPinHash IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS HasPosPin
    FROM dbo.Users u
    WHERE u.UserId = @UserId;
END
GO

-- ============================================================================
-- SP 10: ERP lấy danh sách Cấu hình quầy POS cho toàn bộ Chi nhánh
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetStoreConfigs
    @BranchId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address AS BranchAddress,
        ISNULL(c.EnableFloorMap, 1)          AS EnableFloorMap,
        ISNULL(c.AllowMultiOrderPerTable, 1) AS AllowMultiOrderPerTable,
        ISNULL(c.EnableKds, 1)               AS EnableKds,
        ISNULL(c.StoreTaxCode, '0316891975') AS StoreTaxCode,
        ISNULL(c.InvoiceSeries, '1C26TFC')   AS InvoiceSeries
    FROM dbo.Branches b
    LEFT JOIN dbo.PosStoreConfigs c ON c.BranchId = b.BranchId
    WHERE (@BranchId IS NULL OR b.BranchId = @BranchId)
    ORDER BY b.BranchId;
END
GO

-- ============================================================================
-- SP 11: Lấy danh sách tài khoản nhân viên & trạng thái quyền/PIN POS
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetStaffPinList
    @BranchId INT = NULL,
    @Search   NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.UserId,
        u.Username,
        u.FullName,
        e.EmployeeId,
        e.EmployeeCode,
        e.BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        ISNULL(e.Status, N'Active') AS EmployeeStatus,
        CAST(CASE WHEN u.PosPinHash IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS HasPosPin,
        u.PosPinLockedUntil,
        ISNULL((
            SELECT STRING_AGG(r.RoleName, ', ')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
            WHERE ur.UserId = u.UserId
        ), N'') AS RoleNames,
        ISNULL((
            SELECT STRING_AGG(dp.PermissionCode, ',')
            FROM (
                SELECT DISTINCT p.PermissionCode
                FROM dbo.UserRoles ur
                INNER JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
                INNER JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
                WHERE ur.UserId = u.UserId AND p.ModuleCode = 'POS'
            ) dp
        ), N'') AS PosPermissions
    FROM dbo.Users u
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE u.IsActive = 1
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.UserRoles ur
          INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
          WHERE ur.UserId = u.UserId AND r.RoleName = 'Customer'
          AND NOT EXISTS (
              SELECT 1 FROM dbo.UserRoles ur2
              INNER JOIN dbo.Roles r2 ON r2.RoleId = ur2.RoleId
              WHERE ur2.UserId = u.UserId AND r2.RoleName <> 'Customer'
          )
      )
      AND (@BranchId IS NULL OR e.BranchId = @BranchId OR EXISTS (
          SELECT 1 FROM dbo.UserRoles ur
          INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
          WHERE ur.UserId = u.UserId AND r.RoleName = 'Admin'
      ))
      AND (
          @Search IS NULL OR LTRIM(RTRIM(@Search)) = N''
          OR u.FullName LIKE N'%' + @Search + N'%'
          OR u.Username LIKE N'%' + @Search + N'%'
          OR e.EmployeeCode LIKE N'%' + @Search + N'%'
      )
    ORDER BY CASE WHEN u.Username = 'admin' THEN 0 ELSE 1 END, u.FullName;
END
GO
