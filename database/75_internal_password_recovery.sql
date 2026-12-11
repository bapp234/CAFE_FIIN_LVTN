/* ============================================================================
   75_internal_password_recovery.sql
   Mục tiêu: Luồng Quên mật khẩu nội bộ Hybrid 2 nhánh (Hướng C):
     - Nhánh 1 (EmailToken): Tài khoản có Email -> xác minh 6 số cuối CCCD (nếu có) ->
       cấp Token ngẫu nhiên 1 lần (lưu SHA-256 hash, hiệu lực 15 phút), KHÔNG gửi mật khẩu qua email.
     - Nhánh 2 (ManagerApproval): Nhân viên chưa có Email / chọn gửi Quản lý ->
       tạo yêu cầu duyệt -> Quản lý duyệt sinh Mã khôi phục 1 lần (8 ký tự, hiệu lực 15 phút).
     - Khi đặt lại mật khẩu xong: hủy token ngay lập tức & xóa ActiveSessionToken (đá phiên cũ).
   ============================================================================ */
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.InternalPasswordRecoveryRequests', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.InternalPasswordRecoveryRequests (
        RecoveryId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_InternalPasswordRecoveryRequests PRIMARY KEY,
        UserId            INT               NOT NULL CONSTRAINT FK_InternalRecovery_Users FOREIGN KEY REFERENCES dbo.Users(UserId),
        Channel           VARCHAR(20)       NOT NULL, -- 'EmailToken' | 'ManagerApproval'
        TokenHash         NVARCHAR(255)     NULL,
        Status            VARCHAR(20)       NOT NULL, -- 'PendingApproval' | 'TokenIssued' | 'Completed' | 'Rejected' | 'Expired'
        Reason            NVARCHAR(255)     NULL,
        ApprovedByUserId  INT               NULL     CONSTRAINT FK_InternalRecovery_Approver FOREIGN KEY REFERENCES dbo.Users(UserId),
        ApprovedAt        DATETIME2         NULL,
        ExpiresAt         DATETIME2         NULL,
        CompletedAt       DATETIME2         NULL,
        CreatedAt         DATETIME2         NOT NULL CONSTRAINT DF_InternalRecovery_CreatedAt DEFAULT SYSDATETIME()
    );

    CREATE INDEX IX_InternalRecovery_TokenHash
        ON dbo.InternalPasswordRecoveryRequests (TokenHash)
        WHERE TokenHash IS NOT NULL;

    CREATE INDEX IX_InternalRecovery_User_Created
        ON dbo.InternalPasswordRecoveryRequests (UserId, CreatedAt DESC);
END
GO

-- SP 1: Xác minh tài khoản nội bộ + 6 số cuối CCCD (nếu có) + Rate limit 3 lần / 15 phút
CREATE OR ALTER PROCEDURE dbo.sp_Auth_VerifyInternalRecoveryTarget
    @Identifier     NVARCHAR(100),
    @CitizenIdLast6 VARCHAR(12) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Key NVARCHAR(100) = LTRIM(RTRIM(@Identifier));
    DECLARE @Cid NVARCHAR(12) = NULLIF(LTRIM(RTRIM(@CitizenIdLast6)), '');

    SELECT TOP 1
        u.UserId,
        u.Username,
        u.FullName,
        u.Email,
        e.EmployeeCode,
        e.BranchId,
        e.CitizenId,
        (
            SELECT COUNT(*)
            FROM dbo.InternalPasswordRecoveryRequests r
            WHERE r.UserId = u.UserId
              AND r.CreatedAt >= DATEADD(MINUTE, -15, SYSDATETIME())
        ) AS RecentRequestCount
    FROM dbo.Users u
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    WHERE u.IsActive = 1
      AND ISNULL(e.Status, 'active') <> 'resigned'
      AND (
          LOWER(u.Username) = LOWER(@Key)
          OR LOWER(ISNULL(u.Email, '')) = LOWER(@Key)
          OR LOWER(ISNULL(e.EmployeeCode, '')) = LOWER(@Key)
      )
      -- Chỉ cho tài khoản nội bộ (có ít nhất 1 vai trò khác Customer)
      AND EXISTS (
          SELECT 1
          FROM dbo.UserRoles ur
          INNER JOIN dbo.Roles ro ON ro.RoleId = ur.RoleId
          WHERE ur.UserId = u.UserId AND ro.RoleName <> 'Customer'
      )
      -- Nếu hồ sơ có CCCD -> bắt buộc khớp 6 số cuối (hoặc đủ 12 số)
      AND (
          NULLIF(LTRIM(RTRIM(e.CitizenId)), '') IS NULL
          OR (
              @Cid IS NOT NULL
              AND (
                  RIGHT(LTRIM(RTRIM(e.CitizenId)), 6) = RIGHT(@Cid, 6)
                  OR LTRIM(RTRIM(e.CitizenId)) = @Cid
              )
          )
      );
END
GO

-- SP 2: Ghi nhận yêu cầu khôi phục (EmailToken hoặc ManagerApproval)
CREATE OR ALTER PROCEDURE dbo.sp_Auth_CreateInternalRecoveryRequest
    @UserId        INT,
    @Channel       VARCHAR(20),
    @TokenHash     NVARCHAR(255) = NULL,
    @Reason        NVARCHAR(255) = NULL,
    @ExpireMinutes INT = 15
AS
BEGIN
    SET NOCOUNT ON;

    -- Hết hạn các yêu cầu mở cũ của cùng user
    UPDATE dbo.InternalPasswordRecoveryRequests
    SET Status = 'Expired'
    WHERE UserId = @UserId
      AND Status IN ('PendingApproval', 'TokenIssued');

    DECLARE @Status VARCHAR(20) = CASE WHEN @Channel = 'EmailToken' THEN 'TokenIssued' ELSE 'PendingApproval' END;
    DECLARE @ExpiresAt DATETIME2 = CASE WHEN @Channel = 'EmailToken' THEN DATEADD(MINUTE, @ExpireMinutes, SYSDATETIME()) ELSE NULL END;

    INSERT INTO dbo.InternalPasswordRecoveryRequests (UserId, Channel, TokenHash, Status, Reason, ExpiresAt)
    VALUES (@UserId, @Channel, @TokenHash, @Status, NULLIF(LTRIM(RTRIM(@Reason)), N''), @ExpiresAt);

    SELECT SCOPE_IDENTITY() AS RecoveryId;
END
GO

-- SP 3: Danh sách yêu cầu khôi phục chờ Quản lý / Admin duyệt
CREATE OR ALTER PROCEDURE dbo.sp_Auth_GetPendingRecoveryRequests
    @BranchId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Đánh dấu hết hạn các mã đã quá hạn
    UPDATE dbo.InternalPasswordRecoveryRequests
    SET Status = 'Expired'
    WHERE Status = 'TokenIssued'
      AND ExpiresAt IS NOT NULL
      AND ExpiresAt < SYSDATETIME();

    SELECT
        r.RecoveryId,
        r.UserId,
        u.Username,
        u.FullName,
        u.Email,
        e.EmployeeCode,
        e.BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        r.Channel,
        r.Status,
        r.Reason,
        r.ExpiresAt,
        r.CreatedAt
    FROM dbo.InternalPasswordRecoveryRequests r
    INNER JOIN dbo.Users u ON u.UserId = r.UserId
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE r.Channel = 'ManagerApproval'
      AND r.Status IN ('PendingApproval', 'TokenIssued')
      AND (@BranchId IS NULL OR e.BranchId = @BranchId)
    ORDER BY CASE WHEN r.Status = 'PendingApproval' THEN 0 ELSE 1 END, r.CreatedAt DESC;
END
GO

-- SP 4: Quản lý duyệt (gắn mã khôi phục 1 lần 15 phút) hoặc từ chối
CREATE OR ALTER PROCEDURE dbo.sp_Auth_ResolveRecoveryRequest
    @RecoveryId     INT,
    @ApproverUserId INT,
    @IsApprove      BIT,
    @TokenHash      NVARCHAR(255) = NULL,
    @ExpireMinutes  INT = 15
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.InternalPasswordRecoveryRequests
        WHERE RecoveryId = @RecoveryId AND Status = 'PendingApproval'
    )
        THROW 51060, N'Yêu cầu khôi phục không tồn tại hoặc đã được xử lý.', 1;

    IF @IsApprove = 1
    BEGIN
        UPDATE dbo.InternalPasswordRecoveryRequests
        SET Status           = 'TokenIssued',
            TokenHash        = @TokenHash,
            ApprovedByUserId = @ApproverUserId,
            ApprovedAt       = SYSDATETIME(),
            ExpiresAt        = DATEADD(MINUTE, @ExpireMinutes, SYSDATETIME())
        WHERE RecoveryId = @RecoveryId;
    END
    ELSE
    BEGIN
        UPDATE dbo.InternalPasswordRecoveryRequests
        SET Status           = 'Rejected',
            ApprovedByUserId = @ApproverUserId,
            ApprovedAt       = SYSDATETIME()
        WHERE RecoveryId = @RecoveryId;
    END

    SELECT
        r.RecoveryId,
        r.UserId,
        u.Username,
        u.FullName,
        u.Email,
        CAST(@IsApprove AS BIT) AS Approved
    FROM dbo.InternalPasswordRecoveryRequests r
    INNER JOIN dbo.Users u ON u.UserId = r.UserId
    WHERE r.RecoveryId = @RecoveryId;
END
GO

-- SP 5: Hoàn tất đặt lại mật khẩu từ Token Email hoặc Mã khôi phục của Quản lý (+ đá phiên cũ)
CREATE OR ALTER PROCEDURE dbo.sp_Auth_CompleteInternalRecovery
    @TokenHash       NVARCHAR(255),
    @NewPasswordHash NVARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @RecoveryId INT, @UserId INT;
        SELECT TOP 1
            @RecoveryId = RecoveryId,
            @UserId     = UserId
        FROM dbo.InternalPasswordRecoveryRequests
        WHERE TokenHash = @TokenHash
          AND Status = 'TokenIssued'
          AND ExpiresAt IS NOT NULL
          AND ExpiresAt >= SYSDATETIME();

        IF @RecoveryId IS NULL
            THROW 51061, N'Mã hoặc liên kết khôi phục không hợp lệ hoặc đã hết hạn (15 phút).', 1;

        UPDATE dbo.Users
        SET PasswordHash       = @NewPasswordHash,
            MustChangePassword = 0,
            ActiveSessionToken = NULL
        WHERE UserId = @UserId;

        UPDATE dbo.InternalPasswordRecoveryRequests
        SET Status      = 'Completed',
            CompletedAt = SYSDATETIME(),
            TokenHash   = NULL
        WHERE RecoveryId = @RecoveryId;

        COMMIT TRANSACTION;

        SELECT @UserId AS UserId, CAST(1 AS BIT) AS Completed;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END
GO
