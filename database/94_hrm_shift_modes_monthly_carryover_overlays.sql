USE CoffeeShopDB;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 94_hrm_shift_modes_monthly_carryover_overlays.sql
-- MỤC ĐÍCH:
--   1. Mở rộng dbo.ShiftTemplates hỗ trợ đối tượng áp dụng (ShiftScope) &
--      quy định ca cố định hành chính (HC26: T2-T6, HC27: T2-T6 + Sáng T7 8:00-12:00).
--   2. Gắn cột FixedShiftCode trên dbo.Employees cho khối Quản lý (>=3) / Văn phòng / Admin.
--   3. Tạo bảng dbo.ShiftAutoCarryoverLogs + SP sp_HRM_AutoCarryoverWeeklyShifts
--      tự động kế thừa lịch tuần trước lúc 00:00 Thứ 2 (vào thẳng 'scheduled', không cần duyệt).
--   4. Tạo SP sp_HRM_ApplyWeekPatternToMonth (áp dụng mẫu 7 ngày tuần cho phần còn lại của tháng).
--   5. Tạo SP sp_HRM_GetFixedOfficeEmployees, sp_HRM_SetEmployeeFixedShift,
--      sp_HRM_SyncFixedOfficeSchedule & sp_HRM_GetWeekScheduleOverlays
--      (phủ lớp Nghỉ phép / Tăng ca / Bù công đã duyệt lên Lịch phân ca tuần).
-- ============================================================================

-- 1. MỞ RỘNG dbo.ShiftTemplates & SEED HC26, HC27
IF COL_LENGTH('dbo.ShiftTemplates', 'ShiftScope') IS NULL
    ALTER TABLE dbo.ShiftTemplates
        ADD ShiftScope VARCHAR(30) NOT NULL CONSTRAINT DF_ShiftTemplates_ShiftScope DEFAULT 'full_time_branch';

IF COL_LENGTH('dbo.ShiftTemplates', 'FixedDaysOfWeek') IS NULL
    ALTER TABLE dbo.ShiftTemplates ADD FixedDaysOfWeek VARCHAR(20) NULL;

IF COL_LENGTH('dbo.ShiftTemplates', 'SaturdayEndTime') IS NULL
    ALTER TABLE dbo.ShiftTemplates ADD SaturdayEndTime TIME(0) NULL;

IF COL_LENGTH('dbo.ShiftTemplates', 'SaturdayHours') IS NULL
    ALTER TABLE dbo.ShiftTemplates ADD SaturdayHours DECIMAL(4,2) NULL;
GO

-- Chuẩn hóa ShiftScope cho các ca xoay hiện có
UPDATE dbo.ShiftTemplates
SET ShiftScope = 'part_time'
WHERE ShiftCode LIKE 'CA-PT-%' OR ShiftCode LIKE '%PT%';

UPDATE dbo.ShiftTemplates
SET ShiftScope = 'full_time_branch'
WHERE ShiftCode IN ('CA-SANG', 'CA-CHIEU') AND ShiftScope <> 'fixed_office';

-- Seed / cập nhật 2 khung ca Hành chính cố định theo quy định công ty
IF NOT EXISTS (SELECT 1 FROM dbo.ShiftTemplates WHERE ShiftCode = 'HC26')
BEGIN
    INSERT INTO dbo.ShiftTemplates (
        ShiftCode, ShiftName, StartTime, EndTime, BreakMinutes, StandardHours,
        ColorCode, IsActive, ShiftScope, FixedDaysOfWeek, SaturdayEndTime, SaturdayHours, CreatedAt
    )
    VALUES (
        'HC26', N'Hành chính T2–T6 (08:00–17:30)', '08:00:00', '17:30:00', 90, 8.00,
        'sky', 1, 'fixed_office', '1,2,3,4,5', NULL, NULL, SYSDATETIME()
    );
END
ELSE
BEGIN
    UPDATE dbo.ShiftTemplates
    SET ShiftName = N'Hành chính T2–T6 (08:00–17:30)',
        StartTime = '08:00:00',
        EndTime = '17:30:00',
        BreakMinutes = 90,
        StandardHours = 8.00,
        ColorCode = 'sky',
        IsActive = 1,
        ShiftScope = 'fixed_office',
        FixedDaysOfWeek = '1,2,3,4,5',
        SaturdayEndTime = NULL,
        SaturdayHours = NULL
    WHERE ShiftCode = 'HC26';
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ShiftTemplates WHERE ShiftCode = 'HC27')
BEGIN
    INSERT INTO dbo.ShiftTemplates (
        ShiftCode, ShiftName, StartTime, EndTime, BreakMinutes, StandardHours,
        ColorCode, IsActive, ShiftScope, FixedDaysOfWeek, SaturdayEndTime, SaturdayHours, CreatedAt
    )
    VALUES (
        'HC27', N'Hành chính T2–Sáng T7 (T7 08:00–12:00)', '08:00:00', '17:30:00', 90, 8.00,
        'indigo', 1, 'fixed_office', '1,2,3,4,5,6', '12:00:00', 4.00, SYSDATETIME()
    );
END
ELSE
BEGIN
    UPDATE dbo.ShiftTemplates
    SET ShiftName = N'Hành chính T2–Sáng T7 (T7 08:00–12:00)',
        StartTime = '08:00:00',
        EndTime = '17:30:00',
        BreakMinutes = 90,
        StandardHours = 8.00,
        ColorCode = 'indigo',
        IsActive = 1,
        ShiftScope = 'fixed_office',
        FixedDaysOfWeek = '1,2,3,4,5,6',
        SaturdayEndTime = '12:00:00',
        SaturdayHours = 4.00
    WHERE ShiftCode = 'HC27';
END;
GO

-- 2. THÊM CỘT FixedShiftCode TRÊN dbo.Employees CHO KHỐI HÀNH CHÍNH / QUẢN LÝ / ADMIN
IF COL_LENGTH('dbo.Employees', 'FixedShiftCode') IS NULL
    ALTER TABLE dbo.Employees ADD FixedShiftCode VARCHAR(20) NULL;
GO

-- Gán mặc định HC26 cho khối Văn phòng / Admin (BranchId IS NULL hoặc Role Admin/Office/Custom)
-- và HC27 cho Quản lý chi nhánh (Role Branch) nếu chưa được gán
UPDATE e
SET e.FixedShiftCode = CASE
    WHEN EXISTS (
        SELECT 1
        FROM dbo.UserRoles ur
        INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
        WHERE ur.UserId = e.UserId AND r.RoleName = N'Branch'
    ) THEN 'HC27'
    ELSE 'HC26'
END
FROM dbo.Employees e
WHERE e.FixedShiftCode IS NULL
  AND (
      e.BranchId IS NULL
      OR EXISTS (
          SELECT 1
          FROM dbo.UserRoles ur
          INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
          WHERE ur.UserId = e.UserId
            AND r.RoleName IN (N'Admin', N'Office', N'Branch', N'Custom')
      )
  );
GO

-- 3. BẢNG LOG CHẠY TỰ ĐỘNG KẾ THỪA LỊCH TUẦN LÚC 00:00 THỨ 2 (CHỐNG CHẠY TRÙNG)
IF OBJECT_ID('dbo.ShiftAutoCarryoverLogs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ShiftAutoCarryoverLogs (
        RunId              INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        TargetWeekStart    DATE NOT NULL,
        CopiedAssignments  INT NOT NULL CONSTRAINT DF_ShiftCarryover_Copied DEFAULT 0,
        AffectedEmployees  INT NOT NULL CONSTRAINT DF_ShiftCarryover_Emps DEFAULT 0,
        TriggerSource      VARCHAR(30) NOT NULL CONSTRAINT DF_ShiftCarryover_Src DEFAULT 'worker',
        ExecutedAt         DATETIME2(0) NOT NULL CONSTRAINT DF_ShiftCarryover_At DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_ShiftAutoCarryoverLogs_Week UNIQUE (TargetWeekStart)
    );
END;
GO

-- 4. CẬP NHẬT sp_HRM_UpsertShiftTemplate (GIỮ NGUYÊN THAM SỐ CŨ + BỔ SUNG THAM SỐ MỚI OPTIONAL)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_UpsertShiftTemplate
    @TemplateId         INT             = NULL OUTPUT,
    @ShiftCode          VARCHAR(20),
    @ShiftName          NVARCHAR(100),
    @StartTime          TIME(0),
    @EndTime            TIME(0),
    @BreakMinutes       INT             = 0,
    @StandardHours      DECIMAL(4,2)    = NULL,
    @ColorCode          VARCHAR(20)     = 'emerald',
    @IsActive           BIT             = 1,
    @ShiftScope         VARCHAR(30)     = 'full_time_branch',
    @FixedDaysOfWeek    VARCHAR(20)     = NULL,
    @SaturdayEndTime    TIME(0)         = NULL,
    @SaturdayHours      DECIMAL(4,2)    = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SET @ShiftScope = LOWER(LTRIM(RTRIM(ISNULL(@ShiftScope, 'full_time_branch'))));
    IF @ShiftScope NOT IN ('part_time', 'full_time_branch', 'fixed_office')
        SET @ShiftScope = 'full_time_branch';

    IF @StandardHours IS NULL OR @StandardHours <= 0
    BEGIN
        DECLARE @TotalMins INT = DATEDIFF(MINUTE, @StartTime, @EndTime);
        IF @TotalMins <= 0
            SET @TotalMins = @TotalMins + 1440;

        SET @TotalMins = @TotalMins - ISNULL(@BreakMinutes, 0);
        SET @StandardHours = CAST(ROUND(@TotalMins / 60.0, 2) AS DECIMAL(4,2));
    END;

    IF @TemplateId IS NULL OR @TemplateId = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.ShiftTemplates WHERE ShiftCode = @ShiftCode)
        BEGIN
            RAISERROR(N'Mã ca làm việc %s đã tồn tại trên hệ thống.', 16, 1, @ShiftCode);
            RETURN;
        END;

        INSERT INTO dbo.ShiftTemplates (
            ShiftCode, ShiftName, StartTime, EndTime, BreakMinutes, StandardHours,
            ColorCode, IsActive, ShiftScope, FixedDaysOfWeek, SaturdayEndTime, SaturdayHours, CreatedAt
        )
        VALUES (
            @ShiftCode, @ShiftName, @StartTime, @EndTime, ISNULL(@BreakMinutes, 0), @StandardHours,
            @ColorCode, @IsActive, @ShiftScope, @FixedDaysOfWeek, @SaturdayEndTime, @SaturdayHours, SYSDATETIME()
        );

        SET @TemplateId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.ShiftTemplates WHERE TemplateId = @TemplateId)
        BEGIN
            RAISERROR(N'Không tìm thấy ca làm việc có TemplateId = %d.', 16, 1, @TemplateId);
            RETURN;
        END;

        IF EXISTS (SELECT 1 FROM dbo.ShiftTemplates WHERE ShiftCode = @ShiftCode AND TemplateId <> @TemplateId)
        BEGIN
            RAISERROR(N'Mã ca %s đang được sử dụng bởi một ca mẫu khác.', 16, 1, @ShiftCode);
            RETURN;
        END;

        UPDATE dbo.ShiftTemplates
        SET ShiftCode       = @ShiftCode,
            ShiftName       = @ShiftName,
            StartTime       = @StartTime,
            EndTime         = @EndTime,
            BreakMinutes    = ISNULL(@BreakMinutes, 0),
            StandardHours   = @StandardHours,
            ColorCode       = @ColorCode,
            IsActive        = @IsActive,
            ShiftScope      = @ShiftScope,
            FixedDaysOfWeek = @FixedDaysOfWeek,
            SaturdayEndTime = @SaturdayEndTime,
            SaturdayHours   = @SaturdayHours
        WHERE TemplateId = @TemplateId;
    END;
END;
GO

-- 5. CẬP NHẬT sp_HRM_SaveShiftAssignment: CHẶN XẾP/ĐĂNG KÝ CA ĐÈ LÊN NGÀY ĐÃ DUYỆT NGHỈ PHÉP
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveShiftAssignment
    @EmployeeId   INT,
    @WorkDate     DATE,
    @ShiftCode    VARCHAR(20)   = NULL,
    @TemplateId   INT           = NULL,
    @BranchId     INT           = NULL,
    @RegisteredBy VARCHAR(20)   = 'manager',
    @Status       VARCHAR(20)   = 'scheduled',
    @Note         NVARCHAR(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ResolvedBranchId INT = @BranchId;
    DECLARE @EmpFixedShift VARCHAR(20);
    SELECT
        @ResolvedBranchId = COALESCE(@ResolvedBranchId, e.BranchId, 1),
        @EmpFixedShift = e.FixedShiftCode
    FROM dbo.Employees e
    WHERE e.EmployeeId = @EmployeeId;

    IF @ResolvedBranchId IS NULL
    BEGIN
        RAISERROR(N'Không tìm thấy nhân sự tương ứng để phân ca.', 16, 1);
        RETURN;
    END;

    -- Nhân sự thuộc khối Hành chính cố định không tự đăng ký ca xoay
    IF @RegisteredBy = 'employee' AND @EmpFixedShift IS NOT NULL
    BEGIN
        RAISERROR(N'Nhân sự thuộc chế độ Ca Hành chính cố định (%s), không cần đăng ký ca xoay.', 16, 1, @EmpFixedShift);
        RETURN;
    END;

    -- Chặn xếp/đăng ký ca vào ngày đã có đơn Nghỉ phép được duyệt
    IF EXISTS (
        SELECT 1
        FROM dbo.EmployeeLeaves l
        WHERE l.EmployeeId = @EmployeeId
          AND l.ApprovalStatus = 'approved'
          AND @WorkDate BETWEEN l.FromDate AND l.ToDate
    )
    BEGIN
        RAISERROR(N'Nhân sự đã có đơn Nghỉ phép được duyệt trong ngày này, không thể xếp hoặc đăng ký ca.', 16, 1);
        RETURN;
    END;

    IF EXISTS (
        SELECT 1
        FROM dbo.ShiftScheduleWeeks w
        WHERE w.BranchId = @ResolvedBranchId
          AND @WorkDate BETWEEN w.StartDate AND w.EndDate
          AND w.IsLocked = 1
    )
    BEGIN
        RAISERROR(N'Lịch phân ca của tuần này đã bị khóa. Không thể điều chỉnh ca làm việc.', 16, 1);
        RETURN;
    END;

    DECLARE @ResolvedTemplateId INT = @TemplateId;
    IF @ResolvedTemplateId IS NULL AND @ShiftCode IS NOT NULL
    BEGIN
        SELECT TOP 1 @ResolvedTemplateId = TemplateId
        FROM dbo.ShiftTemplates
        WHERE ShiftCode = @ShiftCode AND IsActive = 1;
    END;

    IF @ResolvedTemplateId IS NULL
    BEGIN
        RAISERROR(N'Không tìm thấy mẫu ca làm việc hợp lệ.', 16, 1);
        RETURN;
    END;

    DECLARE @NormalizedStatus VARCHAR(20) = LOWER(LTRIM(RTRIM(ISNULL(@Status, 'scheduled'))));
    IF @NormalizedStatus NOT IN ('scheduled', 'swapped', 'cancelled', 'pending', 'rejected')
        SET @NormalizedStatus = 'scheduled';

    DECLARE @ExistingId INT;
    DECLARE @ExistingStatus VARCHAR(20);
    SELECT TOP 1
        @ExistingId = AssignmentId,
        @ExistingStatus = Status
    FROM dbo.ShiftAssignments
    WHERE EmployeeId = @EmployeeId AND WorkDate = @WorkDate AND Status <> 'cancelled'
    ORDER BY AssignmentId DESC;

    IF @RegisteredBy = 'employee' AND @ExistingId IS NOT NULL AND @ExistingStatus = 'scheduled'
    BEGIN
        RAISERROR(N'Ca làm ngày này đã được cấp trên phê duyệt chính thức. Vui lòng liên hệ quản lý nếu cần thay đổi.', 16, 1);
        RETURN;
    END;

    IF @ExistingId IS NOT NULL
    BEGIN
        UPDATE dbo.ShiftAssignments
        SET TemplateId   = @ResolvedTemplateId,
            BranchId     = @ResolvedBranchId,
            RegisteredBy = ISNULL(@RegisteredBy, RegisteredBy),
            Status       = @NormalizedStatus,
            Note         = @Note,
            ReviewedBy   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE ReviewedBy END,
            ReviewedAt   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE ReviewedAt END,
            ReviewNote   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE ReviewNote END
        WHERE AssignmentId = @ExistingId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.ShiftAssignments (
            EmployeeId, BranchId, TemplateId, WorkDate, RegisteredBy, Status, Note, CreatedAt
        )
        VALUES (
            @EmployeeId, @ResolvedBranchId, @ResolvedTemplateId, @WorkDate,
            ISNULL(@RegisteredBy, 'manager'), @NormalizedStatus, @Note, SYSDATETIME()
        );
        SET @ExistingId = CAST(SCOPE_IDENTITY() AS INT);
    END;

    SELECT
        sa.AssignmentId                                  AS Id,
        sa.EmployeeId                                    AS EmployeeId,
        e.EmployeeCode                                   AS EmployeeCode,
        e.FullName                                       AS EmployeeName,
        ISNULL(e.Position, N'Nhân viên')                 AS Position,
        sa.BranchId                                      AS BranchId,
        ISNULL(b.BranchName, N'Chi nhánh mặc định')      AS BranchName,
        CONVERT(VARCHAR(10), sa.WorkDate, 23)            AS [Date],
        sa.TemplateId                                    AS ShiftId,
        st.ShiftCode                                     AS ShiftCode,
        st.ShiftName                                     AS ShiftName,
        LEFT(CONVERT(VARCHAR(8), st.StartTime, 108), 5)  AS StartTime,
        LEFT(CONVERT(VARCHAR(8), st.EndTime, 108), 5)    AS EndTime,
        sa.RegisteredBy                                  AS RegisteredBy,
        sa.Status                                        AS Status,
        sa.Note                                          AS Note,
        sa.ReviewedBy                                    AS ReviewedBy,
        rev.FullName                                     AS ReviewedByName,
        sa.ReviewedAt                                    AS ReviewedAt,
        sa.ReviewNote                                    AS ReviewNote,
        sa.CreatedAt                                     AS CreatedAt
    FROM dbo.ShiftAssignments sa
    INNER JOIN dbo.Employees e ON e.EmployeeId = sa.EmployeeId
    LEFT JOIN dbo.Branches b ON b.BranchId = sa.BranchId
    INNER JOIN dbo.ShiftTemplates st ON st.TemplateId = sa.TemplateId
    LEFT JOIN dbo.Employees rev ON rev.EmployeeId = sa.ReviewedBy
    WHERE sa.AssignmentId = @ExistingId;
END;
GO

-- 6. SP ÁP DỤNG MẪU 7 NGÀY TUẦN ĐANG CHỌN CHO PHẦN CÒN LẠI CỦA THÁNG
CREATE OR ALTER PROCEDURE dbo.sp_HRM_ApplyWeekPatternToMonth
    @SourceWeekStart DATE,
    @EmployeeId      INT         = NULL,
    @BranchId        INT         = NULL,
    @RegisteredBy    VARCHAR(20) = 'manager',
    @Status          VARCHAR(20) = 'scheduled',
    @IsSelfOnly      BIT         = 0
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @SourceWeekEnd DATE = DATEADD(DAY, 6, @SourceWeekStart);
    -- Lấy tháng đích dựa theo Thứ 4 giữa tuần (tránh tuần chuyển giao cuối tháng)
    DECLARE @MidWeek DATE = DATEADD(DAY, 3, @SourceWeekStart);
    DECLARE @MonthEnd DATE = EOMONTH(@MidWeek);
    DECLARE @ApplyFrom DATE = DATEADD(DAY, 1, @SourceWeekEnd);

    IF @ApplyFrom > @MonthEnd
    BEGIN
        SELECT 0 AS AppliedCount, 0 AS SkippedCount, CONVERT(VARCHAR(10), @MonthEnd, 23) AS MonthEnd;
        RETURN;
    END;

    DECLARE @NormalizedStatus VARCHAR(20) = LOWER(LTRIM(RTRIM(ISNULL(@Status, 'scheduled'))));
    IF @IsSelfOnly = 1
    BEGIN
        SET @RegisteredBy = 'employee';
        SET @NormalizedStatus = 'pending';
    END;

    -- Danh sách ngày còn lại trong tháng
    ;WITH DatesCte AS (
        SELECT @ApplyFrom AS TargetDate
        UNION ALL
        SELECT DATEADD(DAY, 1, TargetDate)
        FROM DatesCte
        WHERE TargetDate < @MonthEnd
    ),
    SourcePattern AS (
        SELECT
            sa.EmployeeId,
            sa.BranchId,
            sa.TemplateId,
            DATEDIFF(DAY, @SourceWeekStart, sa.WorkDate) AS DayOffset
        FROM dbo.ShiftAssignments sa
        INNER JOIN dbo.Employees e ON e.EmployeeId = sa.EmployeeId
        WHERE sa.WorkDate BETWEEN @SourceWeekStart AND @SourceWeekEnd
          AND sa.Status IN ('scheduled', 'pending')
          AND e.Status = 'active'
          AND e.FixedShiftCode IS NULL
          AND (@EmployeeId IS NULL OR sa.EmployeeId = @EmployeeId)
          AND (@BranchId IS NULL OR @BranchId <= 0 OR sa.BranchId = @BranchId)
    ),
    Candidates AS (
        SELECT
            sp.EmployeeId,
            sp.BranchId,
            sp.TemplateId,
            d.TargetDate
        FROM SourcePattern sp
        INNER JOIN DatesCte d
            ON (DATEDIFF(DAY, @SourceWeekStart, d.TargetDate) % 7) = sp.DayOffset
    )
    SELECT
        c.EmployeeId,
        c.BranchId,
        c.TemplateId,
        c.TargetDate,
        CASE
            WHEN EXISTS (
                SELECT 1 FROM dbo.ShiftScheduleWeeks w
                WHERE w.BranchId = c.BranchId
                  AND c.TargetDate BETWEEN w.StartDate AND w.EndDate
                  AND w.IsLocked = 1
            ) THEN 1
            WHEN EXISTS (
                SELECT 1 FROM dbo.EmployeeLeaves l
                WHERE l.EmployeeId = c.EmployeeId
                  AND l.ApprovalStatus = 'approved'
                  AND c.TargetDate BETWEEN l.FromDate AND l.ToDate
            ) THEN 1
            WHEN @IsSelfOnly = 1 AND EXISTS (
                SELECT 1 FROM dbo.ShiftAssignments ex
                WHERE ex.EmployeeId = c.EmployeeId
                  AND ex.WorkDate = c.TargetDate
                  AND ex.Status = 'scheduled'
            ) THEN 1
            ELSE 0
        END AS ShouldSkip
    INTO #MonthApplyCandidates
    FROM Candidates c
    OPTION (MAXRECURSION 60);

    DECLARE @SkippedCount INT = (SELECT COUNT(*) FROM #MonthApplyCandidates WHERE ShouldSkip = 1);
    DECLARE @AppliedCount INT = 0;

    -- Cập nhật các bản ghi sẵn có chưa bị khóa / chưa bị bỏ qua
    UPDATE sa
    SET sa.TemplateId   = c.TemplateId,
        sa.BranchId     = c.BranchId,
        sa.RegisteredBy = @RegisteredBy,
        sa.Status       = @NormalizedStatus,
        sa.Note         = N'Áp dụng lịch mẫu cả tháng từ tuần ' + CONVERT(VARCHAR(10), @SourceWeekStart, 103),
        sa.ReviewedBy   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE sa.ReviewedBy END,
        sa.ReviewedAt   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE sa.ReviewedAt END,
        sa.ReviewNote   = CASE WHEN @NormalizedStatus = 'pending' THEN NULL ELSE sa.ReviewNote END
    FROM dbo.ShiftAssignments sa
    INNER JOIN #MonthApplyCandidates c
        ON c.EmployeeId = sa.EmployeeId
       AND c.TargetDate = sa.WorkDate
       AND c.ShouldSkip = 0
    WHERE sa.Status <> 'cancelled';

    SET @AppliedCount = @AppliedCount + @@ROWCOUNT;

    -- Chèn mới cho những ngày chưa có bản ghi
    INSERT INTO dbo.ShiftAssignments (
        EmployeeId, BranchId, TemplateId, WorkDate, RegisteredBy, Status, Note, CreatedAt
    )
    SELECT
        c.EmployeeId,
        c.BranchId,
        c.TemplateId,
        c.TargetDate,
        @RegisteredBy,
        @NormalizedStatus,
        N'Áp dụng lịch mẫu cả tháng từ tuần ' + CONVERT(VARCHAR(10), @SourceWeekStart, 103),
        SYSDATETIME()
    FROM #MonthApplyCandidates c
    WHERE c.ShouldSkip = 0
      AND NOT EXISTS (
          SELECT 1 FROM dbo.ShiftAssignments ex
          WHERE ex.EmployeeId = c.EmployeeId
            AND ex.WorkDate = c.TargetDate
            AND ex.Status <> 'cancelled'
      );

    SET @AppliedCount = @AppliedCount + @@ROWCOUNT;

    DROP TABLE #MonthApplyCandidates;

    SELECT
        @AppliedCount                        AS AppliedCount,
        @SkippedCount                        AS SkippedCount,
        CONVERT(VARCHAR(10), @MonthEnd, 23)  AS MonthEnd;
END;
GO

-- 7. SP TỰ ĐỘNG KẾ THỪA LỊCH TUẦN TRƯỚC LÚC 00:00 THỨ 2 (KHÔNG CẦN DUYỆT -> 'scheduled')
CREATE OR ALTER PROCEDURE dbo.sp_HRM_AutoCarryoverWeeklyShifts
    @TargetWeekStart DATE,
    @TriggerSource   VARCHAR(30) = 'worker',
    @Force           BIT         = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @Force = 0 AND EXISTS (
        SELECT 1 FROM dbo.ShiftAutoCarryoverLogs WHERE TargetWeekStart = @TargetWeekStart
    )
    BEGIN
        SELECT
            CONVERT(VARCHAR(10), TargetWeekStart, 23) AS TargetWeekStart,
            CopiedAssignments,
            AffectedEmployees,
            CAST(1 AS BIT) AS AlreadyRan,
            ExecutedAt
        FROM dbo.ShiftAutoCarryoverLogs
        WHERE TargetWeekStart = @TargetWeekStart;
        RETURN;
    END;

    DECLARE @TargetWeekEnd DATE = DATEADD(DAY, 6, @TargetWeekStart);
    DECLARE @PrevWeekStart DATE = DATEADD(DAY, -7, @TargetWeekStart);
    DECLARE @PrevWeekEnd   DATE = DATEADD(DAY, -1, @TargetWeekStart);

    -- Tìm các nhân viên ca xoay chi nhánh đang hoạt động nhưng CHƯA có bất kỳ ca nào trong tuần mới
    SELECT
        prev.EmployeeId,
        ISNULL(prev.BranchId, e.BranchId) AS BranchId,
        prev.TemplateId,
        DATEADD(DAY, 7, prev.WorkDate) AS NewWorkDate
    INTO #CarryoverRows
    FROM dbo.ShiftAssignments prev
    INNER JOIN dbo.Employees e ON e.EmployeeId = prev.EmployeeId
    WHERE prev.WorkDate BETWEEN @PrevWeekStart AND @PrevWeekEnd
      AND prev.Status = 'scheduled'
      AND e.Status = 'active'
      AND e.BranchId IS NOT NULL
      AND e.FixedShiftCode IS NULL
      -- Nhân viên quên đăng ký: chưa có ca nào (scheduled/pending/rejected) trong tuần mới
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.ShiftAssignments cur
          WHERE cur.EmployeeId = prev.EmployeeId
            AND cur.WorkDate BETWEEN @TargetWeekStart AND @TargetWeekEnd
            AND cur.Status <> 'cancelled'
      )
      -- Bỏ qua nếu tuần mới đã bị khóa
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.ShiftScheduleWeeks w
          WHERE w.BranchId = ISNULL(prev.BranchId, e.BranchId)
            AND DATEADD(DAY, 7, prev.WorkDate) BETWEEN w.StartDate AND w.EndDate
            AND w.IsLocked = 1
      )
      -- Bỏ qua nếu ngày mới nhân viên đã có đơn Nghỉ phép được duyệt
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.EmployeeLeaves l
          WHERE l.EmployeeId = prev.EmployeeId
            AND l.ApprovalStatus = 'approved'
            AND DATEADD(DAY, 7, prev.WorkDate) BETWEEN l.FromDate AND l.ToDate
      );

    INSERT INTO dbo.ShiftAssignments (
        EmployeeId, BranchId, TemplateId, WorkDate, RegisteredBy, Status, Note, CreatedAt
    )
    SELECT
        r.EmployeeId,
        r.BranchId,
        r.TemplateId,
        r.NewWorkDate,
        'system',
        'scheduled',
        N'Tự động kế thừa từ tuần trước lúc 00:00 Thứ 2',
        SYSDATETIME()
    FROM #CarryoverRows r;

    DECLARE @Copied INT = @@ROWCOUNT;
    DECLARE @Emps INT = (SELECT COUNT(DISTINCT EmployeeId) FROM #CarryoverRows);

    DROP TABLE #CarryoverRows;

    IF EXISTS (SELECT 1 FROM dbo.ShiftAutoCarryoverLogs WHERE TargetWeekStart = @TargetWeekStart)
    BEGIN
        UPDATE dbo.ShiftAutoCarryoverLogs
        SET CopiedAssignments = CopiedAssignments + @Copied,
            AffectedEmployees = AffectedEmployees + @Emps,
            TriggerSource = @TriggerSource,
            ExecutedAt = SYSDATETIME()
        WHERE TargetWeekStart = @TargetWeekStart;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.ShiftAutoCarryoverLogs (
            TargetWeekStart, CopiedAssignments, AffectedEmployees, TriggerSource, ExecutedAt
        )
        VALUES (
            @TargetWeekStart, @Copied, @Emps, @TriggerSource, SYSDATETIME()
        );
    END;

    SELECT
        CONVERT(VARCHAR(10), @TargetWeekStart, 23) AS TargetWeekStart,
        @Copied                                    AS CopiedAssignments,
        @Emps                                      AS AffectedEmployees,
        CAST(0 AS BIT)                             AS AlreadyRan,
        SYSDATETIME()                              AS ExecutedAt;
END;
GO

-- 8. SP DANH SÁCH NHÂN SỰ HÀNH CHÍNH CỐ ĐỊNH, CẬP NHẬT HC26/HC27 & ĐỒNG BỘ VÀO ShiftAssignments
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetFixedOfficeEmployees
    @BranchId   INT = NULL,
    @EmployeeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.EmployeeId                                        AS EmployeeId,
        e.EmployeeCode                                      AS EmployeeCode,
        e.FullName                                          AS FullName,
        ISNULL(e.Position, N'Nhân sự')                      AS Position,
        e.BranchId                                          AS BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống')              AS BranchName,
        ISNULL(e.FixedShiftCode, 'HC26')                    AS FixedShiftCode,
        st.ShiftName                                        AS ShiftName,
        LEFT(CONVERT(VARCHAR(8), st.StartTime, 108), 5)     AS StartTime,
        LEFT(CONVERT(VARCHAR(8), st.EndTime, 108), 5)       AS EndTime,
        ISNULL(st.StandardHours, 8.00)                      AS StandardHours,
        ISNULL(st.FixedDaysOfWeek, '1,2,3,4,5')             AS FixedDaysOfWeek,
        CASE WHEN st.SaturdayEndTime IS NOT NULL
             THEN LEFT(CONVERT(VARCHAR(8), st.SaturdayEndTime, 108), 5)
             ELSE NULL END                                  AS SaturdayEndTime,
        st.SaturdayHours                                    AS SaturdayHours,
        ISNULL((
            SELECT TOP 1 r.RoleName
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
            WHERE ur.UserId = e.UserId
            ORDER BY CASE r.RoleName WHEN N'Admin' THEN 1 WHEN N'Office' THEN 2 WHEN N'Branch' THEN 3 ELSE 4 END
        ), N'Office')                                       AS RoleName
    FROM dbo.Employees e
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    LEFT JOIN dbo.ShiftTemplates st
        ON st.ShiftCode = ISNULL(e.FixedShiftCode, 'HC26') AND st.IsActive = 1
    WHERE e.Status = 'active'
      AND e.FixedShiftCode IS NOT NULL
      AND (@EmployeeId IS NULL OR e.EmployeeId = @EmployeeId)
      AND (@BranchId IS NULL OR @BranchId <= 0 OR e.BranchId = @BranchId OR e.BranchId IS NULL)
    ORDER BY
        CASE WHEN e.BranchId IS NULL THEN 0 ELSE 1 END,
        e.EmployeeCode;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_SetEmployeeFixedShift
    @EmployeeId     INT,
    @FixedShiftCode VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    SET @FixedShiftCode = UPPER(LTRIM(RTRIM(ISNULL(@FixedShiftCode, ''))));

    IF NOT EXISTS (
        SELECT 1 FROM dbo.ShiftTemplates
        WHERE ShiftCode = @FixedShiftCode AND ShiftScope = 'fixed_office' AND IsActive = 1
    )
    BEGIN
        RAISERROR(N'Khung ca hành chính cố định (%s) không tồn tại hoặc đã ngưng sử dụng.', 16, 1, @FixedShiftCode);
        RETURN;
    END;

    UPDATE dbo.Employees
    SET FixedShiftCode = @FixedShiftCode
    WHERE EmployeeId = @EmployeeId;

    EXEC dbo.sp_HRM_GetFixedOfficeEmployees @EmployeeId = @EmployeeId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_SyncFixedOfficeSchedule
    @StartDate  DATE,
    @EndDate    DATE,
    @EmployeeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH DatesCte AS (
        SELECT @StartDate AS TargetDate
        UNION ALL
        SELECT DATEADD(DAY, 1, TargetDate)
        FROM DatesCte
        WHERE TargetDate < @EndDate
    ),
    DatesWithIsoDow AS (
        -- Tính thứ ISO không phụ thuộc DATEFIRST: 1=Thứ 2 .. 6=Thứ 7, 7=Chủ Nhật
        SELECT
            TargetDate,
            CAST(((DATEDIFF(DAY, '1900-01-01', TargetDate) % 7) + 7) % 7 + 1 AS VARCHAR(2)) AS IsoDow
        FROM DatesCte
    ),
    TargetRows AS (
        SELECT
            e.EmployeeId,
            ISNULL(e.BranchId, 1) AS BranchId,
            st.TemplateId,
            d.TargetDate
        FROM dbo.Employees e
        INNER JOIN dbo.ShiftTemplates st
            ON st.ShiftCode = e.FixedShiftCode AND st.IsActive = 1
        INNER JOIN DatesWithIsoDow d
            ON CHARINDEX(',' + d.IsoDow + ',', ',' + ISNULL(st.FixedDaysOfWeek, '1,2,3,4,5') + ',') > 0
        WHERE e.Status = 'active'
          AND e.FixedShiftCode IS NOT NULL
          AND (@EmployeeId IS NULL OR e.EmployeeId = @EmployeeId)
          AND NOT EXISTS (
              SELECT 1 FROM dbo.EmployeeLeaves l
              WHERE l.EmployeeId = e.EmployeeId
                AND l.ApprovalStatus = 'approved'
                AND d.TargetDate BETWEEN l.FromDate AND l.ToDate
          )
    )
    SELECT * INTO #FixedSyncRows FROM TargetRows OPTION (MAXRECURSION 60);

    DECLARE @Synced INT = 0;

    UPDATE sa
    SET sa.TemplateId   = r.TemplateId,
        sa.BranchId     = r.BranchId,
        sa.RegisteredBy = 'fixed-sync',
        sa.Status       = 'scheduled',
        sa.Note         = N'Đồng bộ ca Hành chính cố định theo quy định công ty'
    FROM dbo.ShiftAssignments sa
    INNER JOIN #FixedSyncRows r
        ON r.EmployeeId = sa.EmployeeId
       AND r.TargetDate = sa.WorkDate
    WHERE sa.Status <> 'cancelled';

    SET @Synced = @Synced + @@ROWCOUNT;

    INSERT INTO dbo.ShiftAssignments (
        EmployeeId, BranchId, TemplateId, WorkDate, RegisteredBy, Status, Note, CreatedAt
    )
    SELECT
        r.EmployeeId,
        r.BranchId,
        r.TemplateId,
        r.TargetDate,
        'fixed-sync',
        'scheduled',
        N'Đồng bộ ca Hành chính cố định theo quy định công ty',
        SYSDATETIME()
    FROM #FixedSyncRows r
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.ShiftAssignments ex
        WHERE ex.EmployeeId = r.EmployeeId
          AND ex.WorkDate = r.TargetDate
          AND ex.Status <> 'cancelled'
    );

    SET @Synced = @Synced + @@ROWCOUNT;

    DROP TABLE #FixedSyncRows;

    SELECT @Synced AS SyncedCount;
END;
GO

-- 9. SP LẤY LỚP PHỦ NGHỈ PHÉP / TĂNG CA / BÙ CÔNG ĐÃ DUYỆT TRONG TUẦN
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetWeekScheduleOverlays
    @StartDate  DATE,
    @EndDate    DATE,
    @BranchId   INT = NULL,
    @EmployeeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH DatesCte AS (
        SELECT @StartDate AS WorkDate
        UNION ALL
        SELECT DATEADD(DAY, 1, WorkDate)
        FROM DatesCte
        WHERE WorkDate < @EndDate
    )
    -- 1. Nghỉ phép đã duyệt (trải ra từng ngày trong tuần)
    SELECT
        'leave'                                 AS OverlayType,
        l.EmployeeId                            AS EmployeeId,
        CONVERT(VARCHAR(10), d.WorkDate, 23)    AS WorkDate,
        CASE l.LeaveType
            WHEN 'annual'       THEN N'Nghỉ phép năm'
            WHEN 'sick'         THEN N'Nghỉ ốm'
            WHEN 'unpaid'       THEN N'Nghỉ không lương'
            WHEN 'special_paid' THEN N'Nghỉ chế độ'
            WHEN 'maternity'    THEN N'Nghỉ thai sản'
            ELSE N'Nghỉ phép'
        END                                     AS Title,
        ISNULL(l.Reason, N'Đơn nghỉ phép đã duyệt') AS SubText,
        CAST(NULL AS DECIMAL(5,2))              AS [Hours],
        l.ApprovalStatus                        AS Status
    FROM dbo.EmployeeLeaves l
    INNER JOIN DatesCte d
        ON d.WorkDate BETWEEN l.FromDate AND l.ToDate
    WHERE l.ApprovalStatus = 'approved'
      AND (@EmployeeId IS NULL OR l.EmployeeId = @EmployeeId)
      AND (@BranchId IS NULL OR @BranchId <= 0 OR l.BranchId = @BranchId)

    UNION ALL

    -- 2. Tăng ca (OT) đã duyệt
    SELECT
        'overtime'                              AS OverlayType,
        ot.EmployeeId                           AS EmployeeId,
        CONVERT(VARCHAR(10), ot.WorkDate, 23)   AS WorkDate,
        N'+OT ' + FORMAT(ot.[Hours], '0.##') + N'h' AS Title,
        LEFT(CONVERT(VARCHAR(8), ot.StartTime, 108), 5) + N'–' +
        LEFT(CONVERT(VARCHAR(8), ot.EndTime, 108), 5) +
        N' (x' + FORMAT(ot.PayMultiplier, '0.##') + N')' +
        CASE WHEN NULLIF(LTRIM(RTRIM(ot.Reason)), N'') IS NOT NULL THEN N' · ' + ot.Reason ELSE N'' END AS SubText,
        CAST(ot.[Hours] AS DECIMAL(5,2))        AS [Hours],
        ot.ApprovalStatus                       AS Status
    FROM dbo.EmployeeOvertimes ot
    WHERE ot.ApprovalStatus = 'approved'
      AND ot.WorkDate BETWEEN @StartDate AND @EndDate
      AND (@EmployeeId IS NULL OR ot.EmployeeId = @EmployeeId)
      AND (@BranchId IS NULL OR @BranchId <= 0 OR ot.BranchId = @BranchId)

    UNION ALL

    -- 3. Bù công đã duyệt
    SELECT
        'correction'                            AS OverlayType,
        ac.EmployeeId                           AS EmployeeId,
        CONVERT(VARCHAR(10), ac.WorkDate, 23)   AS WorkDate,
        N'Bù công'                              AS Title,
        LEFT(CONVERT(VARCHAR(8), ac.RequestedCheckIn, 108), 5) + N'–' +
        LEFT(CONVERT(VARCHAR(8), ac.RequestedCheckOut, 108), 5) +
        CASE WHEN NULLIF(LTRIM(RTRIM(ac.Reason)), N'') IS NOT NULL THEN N' · ' + ac.Reason ELSE N'' END AS SubText,
        CAST(NULL AS DECIMAL(5,2))              AS [Hours],
        ac.ApprovalStatus                       AS Status
    FROM dbo.AttendanceCorrectionRequests ac
    WHERE ac.ApprovalStatus = 'approved'
      AND ac.WorkDate BETWEEN @StartDate AND @EndDate
      AND (@EmployeeId IS NULL OR ac.EmployeeId = @EmployeeId)
      AND (@BranchId IS NULL OR @BranchId <= 0 OR ac.BranchId = @BranchId)
    OPTION (MAXRECURSION 31);
END;
GO
