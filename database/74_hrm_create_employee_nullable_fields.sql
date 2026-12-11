/* ============================================================================
   74_hrm_create_employee_nullable_fields.sql
   Mục tiêu:
     Đồng nhất hóa nghiệp vụ tạo mới nhân sự (dbo.sp_HRM_CreateEmployee):
       - BẮT BUỘC: @FullName, @DateOfBirth, @Gender, @CitizenId (12 số, duy nhất)
       - TÙY CHỌN (NULL hợp lệ): @Position, @PhoneNumber, @Email, @BranchId (NULL = Toàn hệ thống),
                                 @ContractTypeId, @HourlyRate, @Bank*, @Note,
                                 @Username, @PasswordHash, @RoleId.
   ============================================================================ */
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'Employees' AND COLUMN_NAME = 'Position' AND IS_NULLABLE = 'NO'
)
    ALTER TABLE dbo.Employees ALTER COLUMN Position NVARCHAR(100) NULL;
GO

IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'EmployeeContracts' AND COLUMN_NAME = 'Position' AND IS_NULLABLE = 'NO'
)
    ALTER TABLE dbo.EmployeeContracts ALTER COLUMN Position NVARCHAR(100) NULL;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_CreateEmployee
    @Username           VARCHAR(50)   = NULL,
    @PasswordHash       VARCHAR(255)  = NULL,
    @FullName           NVARCHAR(100),
    @PhoneNumber        VARCHAR(20)   = NULL,
    @Email              VARCHAR(100)  = NULL,
    @DateOfBirth        DATE,
    @Gender             VARCHAR(10),
    @CitizenId          VARCHAR(20),
    @BankName           NVARCHAR(100) = NULL,
    @BankAccountNumber  VARCHAR(30)   = NULL,
    @BankAccountName    NVARCHAR(100) = NULL,
    @BranchId           INT           = NULL,
    @Position           NVARCHAR(100) = NULL,
    @ContractTypeId     INT           = NULL,
    @HourlyRate         DECIMAL(18,2) = NULL,
    @Note               NVARCHAR(500) = NULL,
    @RoleId             INT           = NULL,
    @NewEmployeeId      INT           = NULL OUTPUT,
    @NewEmployeeCode    VARCHAR(20)   = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @Username          = NULLIF(LTRIM(RTRIM(@Username)), '');
    SET @PasswordHash      = NULLIF(LTRIM(RTRIM(@PasswordHash)), '');
    SET @FullName          = NULLIF(LTRIM(RTRIM(@FullName)), N'');
    SET @PhoneNumber       = NULLIF(LTRIM(RTRIM(@PhoneNumber)), '');
    SET @Email             = NULLIF(LTRIM(RTRIM(@Email)), '');
    SET @Gender            = NULLIF(LTRIM(RTRIM(@Gender)), '');
    SET @CitizenId         = NULLIF(LTRIM(RTRIM(@CitizenId)), '');
    SET @BankName          = NULLIF(LTRIM(RTRIM(@BankName)), '');
    SET @BankAccountNumber = NULLIF(LTRIM(RTRIM(@BankAccountNumber)), '');
    SET @BankAccountName   = NULLIF(LTRIM(RTRIM(@BankAccountName)), '');
    SET @Position          = NULLIF(LTRIM(RTRIM(@Position)), N'');
    SET @Note              = NULLIF(LTRIM(RTRIM(@Note)), N'');

    IF @BranchId IS NOT NULL AND @BranchId <= 0 SET @BranchId = NULL;
    IF @ContractTypeId IS NOT NULL AND @ContractTypeId <= 0 SET @ContractTypeId = NULL;
    IF @RoleId IS NOT NULL AND @RoleId <= 0 SET @RoleId = NULL;

    IF @FullName IS NULL
        THROW 50005, N'Họ và tên nhân viên là bắt buộc.', 1;
    IF @DateOfBirth IS NULL
        THROW 50006, N'Ngày tháng năm sinh là bắt buộc.', 1;
    IF @Gender IS NULL
        THROW 50007, N'Giới tính là bắt buộc.', 1;
    IF @CitizenId IS NULL
        THROW 50008, N'Số CCCD là bắt buộc.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @BranchId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @BranchId)
            THROW 50003, N'Chi nhánh làm việc không tồn tại.', 1;

        IF EXISTS (SELECT 1 FROM dbo.Employees WHERE CitizenId = @CitizenId)
            THROW 50001, N'Số CCCD này đã tồn tại trong hệ thống hồ sơ nhân viên.', 1;

        DECLARE @UserId INT = NULL;
        IF @Username IS NOT NULL
        BEGIN
            IF @PasswordHash IS NULL
                THROW 50004, N'Vui lòng nhập mật khẩu khởi tạo khi cấp tên đăng nhập.', 1;

            IF EXISTS (SELECT 1 FROM dbo.Users WHERE Username = @Username)
                THROW 50002, N'Tên đăng nhập (Username) này đã được sử dụng.', 1;

            INSERT INTO dbo.Users (
                Username, PasswordHash, FullName, Email, PhoneNumber,
                IsActive, MustChangePassword, CreatedAt
            )
            VALUES (
                @Username, @PasswordHash, @FullName, @Email, @PhoneNumber,
                1, 1, SYSDATETIME()
            );

            SET @UserId = SCOPE_IDENTITY();

            IF @RoleId IS NOT NULL
                INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@UserId, @RoleId);
        END

        DECLARE @NextNum INT;
        SELECT @NextNum = ISNULL(MAX(
            CASE
                WHEN EmployeeCode LIKE 'NV%' AND ISNUMERIC(SUBSTRING(EmployeeCode, 3, 10)) = 1
                THEN CAST(SUBSTRING(EmployeeCode, 3, 10) AS INT)
                ELSE 0
            END
        ), 0) + 1
        FROM dbo.Employees;

        SET @NewEmployeeCode = 'NV' + RIGHT('000' + CAST(@NextNum AS VARCHAR(10)), 3);

        IF @HourlyRate IS NULL AND @ContractTypeId IS NOT NULL
        BEGIN
            SELECT @HourlyRate = StandardHourlyRate
            FROM dbo.ContractTypes
            WHERE ContractTypeId = @ContractTypeId;
        END
        SET @HourlyRate = ISNULL(@HourlyRate, 0);

        INSERT INTO dbo.Employees (
            UserId, EmployeeCode, FullName, PhoneNumber, DateOfBirth, Gender,
            CitizenId, BankName, BankAccountNumber, BankAccountName,
            BranchId, Position, ContractTypeId, HourlyRate, Status, HireDate, Note, UpdatedAt
        )
        VALUES (
            @UserId, @NewEmployeeCode, @FullName, @PhoneNumber, @DateOfBirth, @Gender,
            @CitizenId, @BankName, @BankAccountNumber,
            CASE WHEN @BankAccountNumber IS NOT NULL THEN ISNULL(@BankAccountName, UPPER(@FullName)) ELSE NULL END,
            @BranchId, @Position, @ContractTypeId, @HourlyRate, 'active', CAST(SYSDATETIME() AS DATE), @Note, SYSDATETIME()
        );

        SET @NewEmployeeId = SCOPE_IDENTITY();

        IF @ContractTypeId IS NOT NULL
        BEGIN
            DECLARE @ContractCode VARCHAR(30) = 'HD-' + @NewEmployeeCode + '-01';
            DECLARE @DefaultAllowance DECIMAL(18,2) = ISNULL(
                (SELECT Allowance FROM dbo.ContractTypes WHERE ContractTypeId = @ContractTypeId), 0
            );

            INSERT INTO dbo.EmployeeContracts (
                EmployeeId, ContractCode, ContractTypeId, Position,
                HourlyRate, Allowance, StartDate, EndDate, SignDate, Status, Note, CreatedAt
            )
            VALUES (
                @NewEmployeeId, @ContractCode,
                @ContractTypeId, @Position, @HourlyRate, @DefaultAllowance,
                CAST(SYSDATETIME() AS DATE), NULL, CAST(SYSDATETIME() AS DATE),
                'active', N'Hợp đồng khởi tạo', SYSDATETIME()
            );
        END

        COMMIT TRANSACTION;

        SELECT TOP 1
            e.EmployeeId,
            e.EmployeeCode,
            ISNULL(e.UserId, 0) AS UserId,
            ISNULL(u.Username, '') AS Username,
            e.FullName,
            e.PhoneNumber,
            u.Email,
            e.CitizenId,
            e.BankName,
            e.BankAccountNumber,
            e.BankAccountName,
            e.BranchId,
            ISNULL(b.BranchCode, 'HQ') AS BranchCode,
            ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
            ISNULL(e.Position, N'') AS Position,
            e.ContractTypeId,
            ct.ContractCode,
            ct.ContractName,
            e.HourlyRate,
            ISNULL(ct.Allowance, 0) AS Allowance,
            ct.BenefitsDescription,
            e.Status,
            e.HireDate,
            e.DateOfBirth,
            e.Gender,
            e.Note,
            CAST(e.UpdatedAt AS DATETIME) AS UpdatedAt
        FROM dbo.Employees e
        LEFT JOIN dbo.Users u ON e.UserId = u.UserId
        LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
        LEFT JOIN dbo.ContractTypes ct ON e.ContractTypeId = ct.ContractTypeId
        WHERE e.EmployeeId = @NewEmployeeId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO
