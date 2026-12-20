USE CoffeeShopDB;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 93_hrm_shift_registration_approval.sql
-- MỤC ĐÍCH:
--   1. Mở rộng dbo.ShiftAssignments hỗ trợ quy trình Nhân viên tự đăng ký ca
--      chờ cấp trên duyệt ('pending' -> 'scheduled' | 'rejected').
--   2. Bổ sung quyền RBAC HRM_REQ_SHIFT cho tab "Đơn đăng ký ca".
--   3. Cập nhật sp_HRM_GetWeekShiftAssignments, sp_HRM_SaveShiftAssignment,
--      sp_HRM_RemoveShiftAssignment và thêm sp_HRM_ReviewShiftAssignment.
-- ============================================================================

-- 1. CẬP NHẬT CHECK CONSTRAINT & CỘT AUDIT DUYỆT TRÊN dbo.ShiftAssignments
DECLARE @ckName NVARCHAR(200);
SELECT TOP 1 @ckName = cc.name
FROM sys.check_constraints cc
INNER JOIN sys.columns c
    ON cc.parent_object_id = c.object_id
   AND cc.parent_column_id = c.column_id
WHERE cc.parent_object_id = OBJECT_ID('dbo.ShiftAssignments')
  AND c.name = 'Status';

IF @ckName IS NOT NULL
BEGIN
    DECLARE @dropSql NVARCHAR(400) = N'ALTER TABLE dbo.ShiftAssignments DROP CONSTRAINT ' + QUOTENAME(@ckName) + N';';
    EXEC sp_executesql @dropSql;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID('dbo.ShiftAssignments')
      AND name = 'CK_ShiftAssignments_Status'
)
BEGIN
    ALTER TABLE dbo.ShiftAssignments
    ADD CONSTRAINT CK_ShiftAssignments_Status
        CHECK (Status IN ('scheduled', 'swapped', 'cancelled', 'pending', 'rejected'));
END;
GO

IF COL_LENGTH('dbo.ShiftAssignments', 'ReviewedBy') IS NULL
    ALTER TABLE dbo.ShiftAssignments ADD ReviewedBy INT NULL;
IF COL_LENGTH('dbo.ShiftAssignments', 'ReviewedAt') IS NULL
    ALTER TABLE dbo.ShiftAssignments ADD ReviewedAt DATETIME2(0) NULL;
IF COL_LENGTH('dbo.ShiftAssignments', 'ReviewNote') IS NULL
    ALTER TABLE dbo.ShiftAssignments ADD ReviewNote NVARCHAR(255) NULL;
GO

-- 2. BỔ SUNG QUYỀN RBAC HRM_REQ_SHIFT CHO TAB "ĐƠN ĐĂNG KÝ CA"
IF OBJECT_ID('dbo.Permissions', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'HRM_REQ_SHIFT')
    BEGIN
        INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, MenuGroup, PermissionName, Description, SortOrder)
        VALUES (
            'HRM_REQ_SHIFT',
            'HRM',
            N'HRM · Nhân sự',
            N'Đơn từ',
            N'Đơn đăng ký ca làm',
            N'Nhân viên đăng ký ca làm tuần và cấp quản lý duyệt ca đăng ký',
            321
        );
    END;

    DECLARE @ShiftReqPermId INT;
    SELECT @ShiftReqPermId = PermissionId FROM dbo.Permissions WHERE PermissionCode = 'HRM_REQ_SHIFT';

    IF @ShiftReqPermId IS NOT NULL AND OBJECT_ID('dbo.RolePermissions', 'U') IS NOT NULL
    BEGIN
        INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
        SELECT DISTINCT rp.RoleId, @ShiftReqPermId
        FROM dbo.RolePermissions rp
        INNER JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
        WHERE p.PermissionCode IN ('HRM_SHIFT_SCHEDULE', 'HRM_REQ_LEAVE')
          AND NOT EXISTS (
              SELECT 1 FROM dbo.RolePermissions x
              WHERE x.RoleId = rp.RoleId AND x.PermissionId = @ShiftReqPermId
          );
    END;
END;
GO

-- 3. LẤY DANH SÁCH PHÂN CA / ĐĂNG KÝ CA (HỖ TRỢ LỌC EMPLOYEE & STATUS)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetWeekShiftAssignments
    @BranchId   INT         = NULL,
    @StartDate  DATE,
    @EndDate    DATE,
    @EmployeeId INT         = NULL,
    @Status     VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @BranchId IS NOT NULL AND @BranchId <= 0 SET @BranchId = NULL;
    IF @EmployeeId IS NOT NULL AND @EmployeeId <= 0 SET @EmployeeId = NULL;
    IF @Status IS NOT NULL AND (LTRIM(RTRIM(@Status)) = '' OR LOWER(LTRIM(RTRIM(@Status))) = 'all')
        SET @Status = NULL;

    SELECT
        sa.AssignmentId                                         AS Id,
        sa.EmployeeId                                           AS EmployeeId,
        e.EmployeeCode                                          AS EmployeeCode,
        ISNULL(e.FullName, e.BankAccountName)                   AS EmployeeName,
        ISNULL(e.Position, N'Nhân viên')                        AS Position,
        sa.BranchId                                             AS BranchId,
        ISNULL(b.BranchName, N'Mặc định')                       AS BranchName,
        CONVERT(VARCHAR(10), sa.WorkDate, 23)                   AS [Date],
        sa.TemplateId                                           AS ShiftId,
        st.ShiftCode                                            AS ShiftCode,
        st.ShiftName                                            AS ShiftName,
        CONVERT(VARCHAR(5), st.StartTime, 108)                  AS StartTime,
        CONVERT(VARCHAR(5), st.EndTime, 108)                    AS EndTime,
        ISNULL(sa.RegisteredBy, 'manager')                      AS RegisteredBy,
        ISNULL(sa.Status, 'scheduled')                          AS Status,
        sa.Note                                                 AS Note,
        sa.ReviewedBy                                           AS ReviewedBy,
        ISNULL(rv.FullName, rv.BankAccountName)                 AS ReviewedByName,
        sa.ReviewedAt                                           AS ReviewedAt,
        sa.ReviewNote                                           AS ReviewNote,
        sa.CreatedAt                                            AS CreatedAt
    FROM dbo.ShiftAssignments sa
    INNER JOIN dbo.Employees e ON e.EmployeeId = sa.EmployeeId
    INNER JOIN dbo.ShiftTemplates st ON st.TemplateId = sa.TemplateId
    LEFT JOIN dbo.Branches b ON b.BranchId = sa.BranchId
    LEFT JOIN dbo.Employees rv ON rv.EmployeeId = sa.ReviewedBy
    WHERE sa.WorkDate >= @StartDate
      AND sa.WorkDate <= @EndDate
      AND ISNULL(sa.Status, 'scheduled') <> 'cancelled'
      AND (@BranchId IS NULL OR sa.BranchId = @BranchId)
      AND (@EmployeeId IS NULL OR sa.EmployeeId = @EmployeeId)
      AND (@Status IS NULL OR ISNULL(sa.Status, 'scheduled') = @Status)
    ORDER BY
        CASE WHEN ISNULL(sa.Status, 'scheduled') = 'pending' THEN 0 ELSE 1 END,
        sa.WorkDate ASC,
        sa.EmployeeId ASC;
END;
GO

-- 4. LƯU / CẬP NHẬT PHÂN CA HOẶC GỬI ĐĂNG KÝ CA CHỜ DUYỆT
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveShiftAssignment
    @EmployeeId   INT,
    @WorkDate     DATE,
    @ShiftCode    VARCHAR(30)   = NULL,
    @TemplateId   INT           = NULL,
    @BranchId     INT           = NULL,
    @RegisteredBy VARCHAR(30)   = 'manager',
    @Status       VARCHAR(20)   = 'scheduled',
    @Note         NVARCHAR(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @TemplateId IS NULL OR @TemplateId <= 0
    BEGIN
        SELECT TOP 1 @TemplateId = TemplateId
        FROM dbo.ShiftTemplates
        WHERE ShiftCode = @ShiftCode;
    END;

    IF @TemplateId IS NULL
    BEGIN
        THROW 50011, N'Không tìm thấy mẫu ca làm việc tương ứng trong hệ thống.', 1;
    END;

    IF @BranchId IS NULL OR @BranchId <= 0
    BEGIN
        SELECT @BranchId = BranchId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;
    END;

    IF @BranchId IS NULL SET @BranchId = 1;

    DECLARE @Year INT = DATEPART(YEAR, @WorkDate);
    DECLARE @WeekNumber INT = DATEPART(ISO_WEEK, @WorkDate);
    IF EXISTS (
        SELECT 1
        FROM dbo.ShiftScheduleWeeks
        WHERE BranchId = @BranchId
          AND [Year] = @Year
          AND WeekNumber = @WeekNumber
          AND IsLocked = 1
    )
    BEGIN
        THROW 50010, N'Lịch phân ca tuần này đã bị chốt khóa, không thể điều chỉnh.', 1;
    END;

    SET @RegisteredBy = ISNULL(NULLIF(LTRIM(RTRIM(@RegisteredBy)), ''), 'manager');
    SET @Status = ISNULL(NULLIF(LTRIM(RTRIM(@Status)), ''), 'scheduled');

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @TargetId INT;
        DECLARE @ExistingStatus VARCHAR(20);
        SELECT TOP 1 @TargetId = AssignmentId, @ExistingStatus = ISNULL(Status, 'scheduled')
        FROM dbo.ShiftAssignments
        WHERE EmployeeId = @EmployeeId
          AND WorkDate = @WorkDate
          AND ISNULL(Status, 'scheduled') <> 'cancelled';

        IF @TargetId IS NOT NULL
        BEGIN
            IF @RegisteredBy = 'employee' AND @ExistingStatus = 'scheduled'
            BEGIN
                THROW 50012, N'Ca ngày này đã được cấp trên duyệt chính thức, không thể tự thay đổi.', 1;
            END;

            UPDATE dbo.ShiftAssignments
            SET TemplateId   = @TemplateId,
                BranchId     = @BranchId,
                RegisteredBy = @RegisteredBy,
                Status       = @Status,
                Note         = @Note,
                ReviewedBy   = CASE WHEN @Status = 'pending' THEN NULL ELSE ReviewedBy END,
                ReviewedAt   = CASE WHEN @Status = 'pending' THEN NULL ELSE ReviewedAt END,
                ReviewNote   = CASE WHEN @Status = 'pending' THEN NULL ELSE ReviewNote END
            WHERE AssignmentId = @TargetId;
        END
        ELSE
        BEGIN
            INSERT INTO dbo.ShiftAssignments (
                EmployeeId, TemplateId, BranchId, WorkDate, RegisteredBy, Status, Note, CreatedAt
            )
            VALUES (
                @EmployeeId, @TemplateId, @BranchId, @WorkDate,
                @RegisteredBy,
                @Status,
                @Note,
                SYSDATETIME()
            );
            SET @TargetId = SCOPE_IDENTITY();
        END;

        COMMIT TRANSACTION;

        SELECT
            sa.AssignmentId                                         AS Id,
            sa.EmployeeId                                           AS EmployeeId,
            e.EmployeeCode                                          AS EmployeeCode,
            ISNULL(e.FullName, e.BankAccountName)                   AS EmployeeName,
            ISNULL(e.Position, N'Nhân viên')                        AS Position,
            sa.BranchId                                             AS BranchId,
            ISNULL(b.BranchName, N'Mặc định')                       AS BranchName,
            CONVERT(VARCHAR(10), sa.WorkDate, 23)                   AS [Date],
            sa.TemplateId                                           AS ShiftId,
            st.ShiftCode                                            AS ShiftCode,
            st.ShiftName                                            AS ShiftName,
            CONVERT(VARCHAR(5), st.StartTime, 108)                  AS StartTime,
            CONVERT(VARCHAR(5), st.EndTime, 108)                    AS EndTime,
            ISNULL(sa.RegisteredBy, 'manager')                      AS RegisteredBy,
            ISNULL(sa.Status, 'scheduled')                          AS Status,
            sa.Note                                                 AS Note,
            sa.ReviewedBy                                           AS ReviewedBy,
            ISNULL(rv.FullName, rv.BankAccountName)                 AS ReviewedByName,
            sa.ReviewedAt                                           AS ReviewedAt,
            sa.ReviewNote                                           AS ReviewNote,
            sa.CreatedAt                                            AS CreatedAt
        FROM dbo.ShiftAssignments sa
        INNER JOIN dbo.Employees e ON e.EmployeeId = sa.EmployeeId
        INNER JOIN dbo.ShiftTemplates st ON st.TemplateId = sa.TemplateId
        LEFT JOIN dbo.Branches b ON b.BranchId = sa.BranchId
        LEFT JOIN dbo.Employees rv ON rv.EmployeeId = sa.ReviewedBy
        WHERE sa.AssignmentId = @TargetId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

-- 5. HỦY / XÓA CA LÀM VIỆC (CHẶN NHÂN VIÊN TỰ XÓA CA ĐÃ DUYỆT HOẶC CA NGƯỜI KHÁC)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_RemoveShiftAssignment
    @AssignmentId     INT  = NULL,
    @EmployeeId       INT  = NULL,
    @WorkDate         DATE = NULL,
    @CallerEmployeeId INT  = NULL,
    @IsSelfOnly       BIT  = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @BranchId INT;
    DECLARE @TargetDate DATE;
    DECLARE @OwnerEmpId INT;
    DECLARE @CurrentStatus VARCHAR(20);

    IF @AssignmentId IS NOT NULL AND @AssignmentId > 0
    BEGIN
        SELECT
            @BranchId = BranchId,
            @TargetDate = WorkDate,
            @OwnerEmpId = EmployeeId,
            @CurrentStatus = ISNULL(Status, 'scheduled')
        FROM dbo.ShiftAssignments
        WHERE AssignmentId = @AssignmentId;
    END
    ELSE IF @EmployeeId IS NOT NULL AND @WorkDate IS NOT NULL
    BEGIN
        SELECT TOP 1
            @AssignmentId = AssignmentId,
            @BranchId = BranchId,
            @TargetDate = WorkDate,
            @OwnerEmpId = EmployeeId,
            @CurrentStatus = ISNULL(Status, 'scheduled')
        FROM dbo.ShiftAssignments
        WHERE EmployeeId = @EmployeeId
          AND WorkDate = @WorkDate
          AND ISNULL(Status, 'scheduled') <> 'cancelled';
    END;

    IF @AssignmentId IS NULL OR @TargetDate IS NULL
    BEGIN
        SELECT 0 AS Removed;
        RETURN;
    END;

    IF @IsSelfOnly = 1
    BEGIN
        IF @CallerEmployeeId IS NULL OR @OwnerEmpId <> @CallerEmployeeId
        BEGIN
            THROW 50013, N'Bạn chỉ được phép hủy ca đăng ký của chính mình.', 1;
        END;
        IF @CurrentStatus NOT IN ('pending', 'rejected')
        BEGIN
            THROW 50014, N'Ca làm việc đã được duyệt chính thức, không thể tự hủy. Vui lòng gửi đơn nghỉ phép hoặc liên hệ quản lý.', 1;
        END;
    END;

    DECLARE @Year INT = DATEPART(YEAR, @TargetDate);
    DECLARE @WeekNumber INT = DATEPART(ISO_WEEK, @TargetDate);
    IF EXISTS (
        SELECT 1
        FROM dbo.ShiftScheduleWeeks
        WHERE BranchId = @BranchId
          AND [Year] = @Year
          AND WeekNumber = @WeekNumber
          AND IsLocked = 1
    )
    BEGIN
        THROW 50010, N'Lịch phân ca tuần này đã bị chốt khóa, không thể hủy ca.', 1;
    END;

    DELETE FROM dbo.ShiftAssignments WHERE AssignmentId = @AssignmentId;
    SELECT 1 AS Removed;
END;
GO

-- 6. PHÊ DUYỆT / TỪ CHỐI ĐĂNG KÝ CA LÀM (CẤP QUẢN LÝ >= 3)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_ReviewShiftAssignment
    @AssignmentId       INT,
    @Decision           VARCHAR(20),
    @ReviewerEmployeeId INT           = NULL,
    @ReviewNote         NVARCHAR(255) = NULL,
    @ScopedBranchId     INT           = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @Decision = LOWER(LTRIM(RTRIM(ISNULL(@Decision, ''))));
    IF @Decision NOT IN ('approved', 'rejected')
    BEGIN
        THROW 50015, N'Quyết định duyệt không hợp lệ (chỉ chấp nhận approved hoặc rejected).', 1;
    END;

    DECLARE @BranchId INT;
    DECLARE @WorkDate DATE;
    DECLARE @CurrentStatus VARCHAR(20);

    SELECT
        @BranchId = BranchId,
        @WorkDate = WorkDate,
        @CurrentStatus = ISNULL(Status, 'scheduled')
    FROM dbo.ShiftAssignments
    WHERE AssignmentId = @AssignmentId;

    IF @WorkDate IS NULL
    BEGIN
        THROW 50016, N'Không tìm thấy đăng ký ca làm việc cần duyệt.', 1;
    END;

    IF @ScopedBranchId IS NOT NULL AND @ScopedBranchId > 0 AND @BranchId <> @ScopedBranchId
    BEGIN
        THROW 50017, N'Bạn chỉ có quyền duyệt đăng ký ca thuộc chi nhánh của mình.', 1;
    END;

    IF @CurrentStatus <> 'pending'
    BEGIN
        THROW 50018, N'Chỉ có thể duyệt hoặc từ chối ca đăng ký đang ở trạng thái Chờ duyệt.', 1;
    END;

    DECLARE @Year INT = DATEPART(YEAR, @WorkDate);
    DECLARE @WeekNumber INT = DATEPART(ISO_WEEK, @WorkDate);
    IF EXISTS (
        SELECT 1
        FROM dbo.ShiftScheduleWeeks
        WHERE BranchId = @BranchId
          AND [Year] = @Year
          AND WeekNumber = @WeekNumber
          AND IsLocked = 1
    )
    BEGIN
        THROW 50010, N'Lịch phân ca tuần này đã bị chốt khóa, không thể duyệt ca.', 1;
    END;

    DECLARE @NextStatus VARCHAR(20) = CASE WHEN @Decision = 'approved' THEN 'scheduled' ELSE 'rejected' END;

    UPDATE dbo.ShiftAssignments
    SET Status     = @NextStatus,
        ReviewedBy = @ReviewerEmployeeId,
        ReviewedAt = SYSDATETIME(),
        ReviewNote = NULLIF(LTRIM(RTRIM(@ReviewNote)), N'')
    WHERE AssignmentId = @AssignmentId;

    SELECT
        sa.AssignmentId                                         AS Id,
        sa.EmployeeId                                           AS EmployeeId,
        e.EmployeeCode                                          AS EmployeeCode,
        ISNULL(e.FullName, e.BankAccountName)                   AS EmployeeName,
        ISNULL(e.Position, N'Nhân viên')                        AS Position,
        sa.BranchId                                             AS BranchId,
        ISNULL(b.BranchName, N'Mặc định')                       AS BranchName,
        CONVERT(VARCHAR(10), sa.WorkDate, 23)                   AS [Date],
        sa.TemplateId                                           AS ShiftId,
        st.ShiftCode                                            AS ShiftCode,
        st.ShiftName                                            AS ShiftName,
        CONVERT(VARCHAR(5), st.StartTime, 108)                  AS StartTime,
        CONVERT(VARCHAR(5), st.EndTime, 108)                    AS EndTime,
        ISNULL(sa.RegisteredBy, 'manager')                      AS RegisteredBy,
        ISNULL(sa.Status, 'scheduled')                          AS Status,
        sa.Note                                                 AS Note,
        sa.ReviewedBy                                           AS ReviewedBy,
        ISNULL(rv.FullName, rv.BankAccountName)                 AS ReviewedByName,
        sa.ReviewedAt                                           AS ReviewedAt,
        sa.ReviewNote                                           AS ReviewNote,
        sa.CreatedAt                                            AS CreatedAt
    FROM dbo.ShiftAssignments sa
    INNER JOIN dbo.Employees e ON e.EmployeeId = sa.EmployeeId
    INNER JOIN dbo.ShiftTemplates st ON st.TemplateId = sa.TemplateId
    LEFT JOIN dbo.Branches b ON b.BranchId = sa.BranchId
    LEFT JOIN dbo.Employees rv ON rv.EmployeeId = sa.ReviewedBy
    WHERE sa.AssignmentId = @AssignmentId;
END;
GO

PRINT N'-> Đã áp dụng thành công 93_hrm_shift_registration_approval.sql.';
GO
