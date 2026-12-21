-- =======================================================================================
-- Script: 95_hrm_mobile_gps_webauthn_attendance.sql
-- Mục đích:
--   1. Thêm 2 cột WebAuthn (Face ID / Vân tay, 1 thiết bị/NV) vào dbo.Employees
--   2. Thêm cột log tọa độ & khoảng cách GPS vào dbo.Attendances
--   3. Cập nhật Trigger trg_Attendances_AutoCalculateAndAudit với mốc dung sai đi trễ / về sớm
--   4. Tạo 4 Stored Procedures cho tính năng Chấm công Mobile (GPS + WebAuthn) & Lịch sử
-- =======================================================================================
SET NOCOUNT ON;
GO

-- 1. THÊM 2 CỘT KHÓA THIẾT BỊ WEBAUTHN VÀO dbo.Employees (1 máy cá nhân / nhân viên)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'WebAuthnCredentialId')
BEGIN
    ALTER TABLE dbo.Employees ADD WebAuthnCredentialId NVARCHAR(512) NULL;
    PRINT N'-> Đã thêm cột WebAuthnCredentialId vào dbo.Employees.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'WebAuthnPublicKey')
BEGIN
    ALTER TABLE dbo.Employees ADD WebAuthnPublicKey NVARCHAR(MAX) NULL;
    PRINT N'-> Đã thêm cột WebAuthnPublicKey vào dbo.Employees.';
END
GO

-- 2. THÊM CỘT LOG GPS VÀO dbo.Attendances
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Attendances') AND name = 'CheckInLat')
BEGIN
    ALTER TABLE dbo.Attendances ADD
        CheckInLat DECIMAL(10,7) NULL,
        CheckInLng DECIMAL(10,7) NULL,
        CheckInDistanceMeters INT NULL,
        CheckOutLat DECIMAL(10,7) NULL,
        CheckOutLng DECIMAL(10,7) NULL,
        CheckOutDistanceMeters INT NULL;
    PRINT N'-> Đã thêm các cột log GPS vào dbo.Attendances.';
END
GO

-- 3. NÂNG CẤP TRIGGER TÍNH CÔNG: CẤU HÌNH MỐC DUNG SAI TRỰC TIẾP TRÊN TRIGGER
CREATE OR ALTER TRIGGER dbo.trg_Attendances_AutoCalculateAndAudit
ON dbo.Attendances
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF TRIGGER_NESTLEVEL() > 1 RETURN;

    -- =========================================================================
    -- MỐC THỜI GIAN DUNG SAI CHẤM CÔNG (Chỉnh trực tiếp tại đây)
    -- =========================================================================
    DECLARE @LateGraceMinutes       INT = 5;  -- Miễn phạt đi muộn <= 5 phút
    DECLARE @EarlyLeaveGraceMinutes INT = 5;  -- Miễn phạt về sớm <= 5 phút

    IF EXISTS (
        SELECT 1 FROM inserted
        WHERE CheckInTime IS NOT NULL
          AND CheckOutTime IS NOT NULL
          AND CheckOutTime < CheckInTime
    )
    BEGIN
        RAISERROR(N'Lỗi dữ liệu: Thời điểm Check-out không được sớm hơn thời điểm Check-in.', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END

    UPDATE att
    SET
        att.BranchId = ISNULL(att.BranchId, ISNULL(sa.BranchId, e.BranchId)),
        att.ScheduledStartTime = ISNULL(att.ScheduledStartTime, st.StartTime),
        att.ScheduledEndTime   = ISNULL(att.ScheduledEndTime, st.EndTime),

        att.WorkHours = CASE
            WHEN i.CheckInTime IS NOT NULL AND i.CheckOutTime IS NOT NULL THEN
                CAST(ROUND(DATEDIFF(MINUTE, i.CheckInTime, i.CheckOutTime) / 60.0, 2) AS DECIMAL(4,2))
            ELSE 0.00
        END,

        att.LateMinutes = CASE
            WHEN i.CheckInTime IS NOT NULL AND ISNULL(att.ScheduledStartTime, st.StartTime) IS NOT NULL THEN
                CASE
                    WHEN DATEDIFF(MINUTE, ISNULL(att.ScheduledStartTime, st.StartTime), CAST(i.CheckInTime AS TIME)) > @LateGraceMinutes THEN
                        DATEDIFF(MINUTE, ISNULL(att.ScheduledStartTime, st.StartTime), CAST(i.CheckInTime AS TIME))
                    ELSE 0
                END
            ELSE 0
        END,

        att.EarlyLeaveMinutes = CASE
            WHEN i.CheckOutTime IS NOT NULL AND ISNULL(att.ScheduledEndTime, st.EndTime) IS NOT NULL THEN
                CASE
                    WHEN DATEDIFF(MINUTE, CAST(i.CheckOutTime AS TIME), ISNULL(att.ScheduledEndTime, st.EndTime)) > @EarlyLeaveGraceMinutes THEN
                        DATEDIFF(MINUTE, CAST(i.CheckOutTime AS TIME), ISNULL(att.ScheduledEndTime, st.EndTime))
                    ELSE 0
                END
            ELSE 0
        END,

        att.IsMissingPunch = CASE
            WHEN (i.CheckInTime IS NOT NULL AND i.CheckOutTime IS NULL AND i.WorkDate < CAST(SYSDATETIME() AS DATE))
              OR (i.CheckInTime IS NULL AND i.CheckOutTime IS NOT NULL) THEN 1
            ELSE 0
        END,

        att.Status = CASE
            WHEN i.CheckInTime IS NULL AND i.CheckOutTime IS NULL THEN 'absent'
            WHEN (i.CheckInTime IS NOT NULL AND i.CheckOutTime IS NULL AND i.WorkDate < CAST(SYSDATETIME() AS DATE))
              OR (i.CheckInTime IS NULL AND i.CheckOutTime IS NOT NULL) THEN 'missing_punch'
            WHEN i.CheckInTime IS NOT NULL AND ISNULL(att.ScheduledStartTime, st.StartTime) IS NOT NULL
                 AND DATEDIFF(MINUTE, ISNULL(att.ScheduledStartTime, st.StartTime), CAST(i.CheckInTime AS TIME)) > @LateGraceMinutes THEN 'late'
            WHEN i.CheckOutTime IS NOT NULL AND ISNULL(att.ScheduledEndTime, st.EndTime) IS NOT NULL
                 AND DATEDIFF(MINUTE, CAST(i.CheckOutTime AS TIME), ISNULL(att.ScheduledEndTime, st.EndTime)) > @EarlyLeaveGraceMinutes THEN 'early_leave'
            ELSE 'on_time'
        END,

        att.AdjustedAt = CASE
            WHEN i.IsManualAdjusted = 1 AND i.AdjustedAt IS NULL THEN SYSDATETIME()
            ELSE att.AdjustedAt
        END
    FROM dbo.Attendances att
    INNER JOIN inserted i ON att.AttendanceId = i.AttendanceId
    LEFT JOIN dbo.ShiftAssignments sa ON att.ShiftAssignmentId = sa.AssignmentId
    LEFT JOIN dbo.ShiftTemplates st ON sa.TemplateId = st.TemplateId
    LEFT JOIN dbo.Employees e ON att.EmployeeId = e.EmployeeId;
END;
GO
PRINT N'-> Đã cập nhật Trigger: dbo.trg_Attendances_AutoCalculateAndAudit.';
GO

-- 4. SP LẤY TRẠNG THÁI CHẤM CÔNG HÔM NAY + LỊCH SỬ 30 NGÀY GẦN NHẤT CỦA NHÂN VIÊN
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetMobileAttendanceState
    @EmployeeId INT,
    @WorkDate   DATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EarlyCheckInMinutes     INT = 30;
    DECLARE @LateGraceMinutes        INT = 5;
    DECLARE @EarlyLeaveGraceMinutes  INT = 5;
    DECLARE @MaxCheckOutAfterMinutes INT = 120;
    DECLARE @MaxGpsAccuracyMeters    INT = 150;

    -- Xác định ca hôm nay (ưu tiên ca đang hiệu lực)
    DECLARE @ShiftAssignmentId INT = NULL;
    DECLARE @ShiftBranchId     INT = NULL;
    DECLARE @ShiftCode         VARCHAR(30) = NULL;
    DECLARE @ShiftName         NVARCHAR(100) = NULL;
    DECLARE @SchedStart        TIME(0) = NULL;
    DECLARE @SchedEnd          TIME(0) = NULL;

    SELECT TOP 1
        @ShiftAssignmentId = sa.AssignmentId,
        @ShiftBranchId     = sa.BranchId,
        @ShiftCode         = st.ShiftCode,
        @ShiftName         = st.ShiftName,
        @SchedStart        = st.StartTime,
        @SchedEnd          = st.EndTime
    FROM dbo.ShiftAssignments sa
    INNER JOIN dbo.ShiftTemplates st ON sa.TemplateId = st.TemplateId
    WHERE sa.EmployeeId = @EmployeeId
      AND sa.WorkDate = @WorkDate
      AND sa.Status <> 'cancelled'
    ORDER BY st.StartTime ASC;

    -- Chi nhánh mục tiêu (ưu tiên chi nhánh ca -> chi nhánh NV -> chi nhánh chính có tọa độ)
    DECLARE @TargetBranchId INT = @ShiftBranchId;
    IF @TargetBranchId IS NULL
        SELECT @TargetBranchId = e.BranchId FROM dbo.Employees e WHERE e.EmployeeId = @EmployeeId;
    IF @TargetBranchId IS NULL
        SELECT TOP 1 @TargetBranchId = b.BranchId
        FROM dbo.Branches b
        WHERE b.IsActive = 1 AND b.Latitude IS NOT NULL AND b.Longitude IS NOT NULL
        ORDER BY b.IsMainBranch DESC, b.BranchId ASC;

    -- Result 1: Thông tin nhân viên, chi nhánh GPS, ca hôm nay, chấm công hôm nay & mốc giờ
    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        e.FullName,
        e.Position,
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Latitude            AS BranchLatitude,
        b.Longitude           AS BranchLongitude,
        ISNULL(b.AllowedRadiusMeters, 150) AS AllowedRadiusMeters,
        CAST(CASE WHEN NULLIF(LTRIM(RTRIM(e.WebAuthnCredentialId)), '') IS NOT NULL
                   AND NULLIF(LTRIM(RTRIM(e.WebAuthnPublicKey)), '') IS NOT NULL
                  THEN 1 ELSE 0 END AS BIT) AS HasBiometricDevice,
        e.WebAuthnCredentialId,
        @ShiftAssignmentId    AS ShiftAssignmentId,
        @ShiftCode            AS ShiftCode,
        @ShiftName            AS ShiftName,
        @SchedStart           AS ScheduledStartTime,
        @SchedEnd             AS ScheduledEndTime,
        att.AttendanceId,
        att.CheckInTime,
        att.CheckOutTime,
        ISNULL(att.WorkHours, 0)         AS WorkHours,
        ISNULL(att.LateMinutes, 0)       AS LateMinutes,
        ISNULL(att.EarlyLeaveMinutes, 0) AS EarlyLeaveMinutes,
        ISNULL(att.Status, '')           AS AttendanceStatus,
        att.CheckInDistanceMeters,
        att.CheckOutDistanceMeters,
        @EarlyCheckInMinutes     AS EarlyCheckInMinutes,
        @LateGraceMinutes        AS LateGraceMinutes,
        @EarlyLeaveGraceMinutes  AS EarlyLeaveGraceMinutes,
        @MaxCheckOutAfterMinutes AS MaxCheckOutAfterMinutes,
        @MaxGpsAccuracyMeters    AS MaxGpsAccuracyMeters
    FROM dbo.Employees e
    LEFT JOIN dbo.Branches b ON b.BranchId = @TargetBranchId
    OUTER APPLY (
        SELECT TOP 1 a.*
        FROM dbo.Attendances a
        WHERE a.EmployeeId = e.EmployeeId
          AND a.WorkDate = @WorkDate
        ORDER BY a.AttendanceId DESC
    ) att
    WHERE e.EmployeeId = @EmployeeId;

    -- Result 2: Lịch sử 30 lần chấm công gần nhất của nhân viên
    SELECT TOP 30
        a.AttendanceId,
        a.WorkDate,
        ISNULL(st.ShiftCode, '')         AS ShiftCode,
        ISNULL(st.ShiftName, N'Tự do')   AS ShiftName,
        ISNULL(a.ScheduledStartTime, st.StartTime) AS ScheduledStartTime,
        ISNULL(a.ScheduledEndTime, st.EndTime)     AS ScheduledEndTime,
        a.CheckInTime,
        a.CheckOutTime,
        ISNULL(a.WorkHours, 0)           AS WorkHours,
        ISNULL(a.LateMinutes, 0)         AS LateMinutes,
        ISNULL(a.EarlyLeaveMinutes, 0)   AS EarlyLeaveMinutes,
        ISNULL(a.Status, 'on_time')      AS AttendanceStatus,
        a.AttendanceMethod,
        a.CheckInDistanceMeters,
        a.CheckOutDistanceMeters,
        ISNULL(b.BranchName, N'')        AS BranchName
    FROM dbo.Attendances a
    LEFT JOIN dbo.ShiftAssignments sa ON a.ShiftAssignmentId = sa.AssignmentId
    LEFT JOIN dbo.ShiftTemplates st ON sa.TemplateId = st.TemplateId
    LEFT JOIN dbo.Branches b ON b.BranchId = a.BranchId
    WHERE a.EmployeeId = @EmployeeId
    ORDER BY a.WorkDate DESC, a.AttendanceId DESC;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_GetMobileAttendanceState.';
GO

-- 5. SP LƯU HOẶC GỠ KHÓA WEBAUTHN (FACE ID / VÂN TAY) CỦA NHÂN VIÊN
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveEmployeeBiometric
    @EmployeeId   INT,
    @CredentialId NVARCHAR(512) = NULL,
    @PublicKey    NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @EmployeeId)
    BEGIN
        RAISERROR(N'Không tìm thấy hồ sơ nhân viên.', 16, 1);
        RETURN;
    END

    UPDATE dbo.Employees
    SET WebAuthnCredentialId = NULLIF(LTRIM(RTRIM(@CredentialId)), ''),
        WebAuthnPublicKey    = NULLIF(LTRIM(RTRIM(@PublicKey)), '')
    WHERE EmployeeId = @EmployeeId;

    SELECT CAST(1 AS BIT) AS Success;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_SaveEmployeeBiometric.';
GO

-- 6. SP LẤY THÔNG TIN XÁC THỰC WEBAUTHN + TỌA ĐỘ CHI NHÁNH TRƯỚC KHI CHẤM CÔNG
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetEmployeeBiometric
    @EmployeeId INT,
    @WorkDate   DATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @TargetBranchId INT = NULL;
    SELECT TOP 1 @TargetBranchId = sa.BranchId
    FROM dbo.ShiftAssignments sa
    WHERE sa.EmployeeId = @EmployeeId
      AND sa.WorkDate = @WorkDate
      AND sa.Status <> 'cancelled'
    ORDER BY sa.AssignmentId ASC;

    IF @TargetBranchId IS NULL
        SELECT @TargetBranchId = e.BranchId FROM dbo.Employees e WHERE e.EmployeeId = @EmployeeId;
    IF @TargetBranchId IS NULL
        SELECT TOP 1 @TargetBranchId = b.BranchId
        FROM dbo.Branches b
        WHERE b.IsActive = 1 AND b.Latitude IS NOT NULL AND b.Longitude IS NOT NULL
        ORDER BY b.IsMainBranch DESC, b.BranchId ASC;

    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        e.FullName,
        e.WebAuthnCredentialId,
        e.WebAuthnPublicKey,
        b.BranchId,
        b.BranchName,
        b.Latitude            AS BranchLatitude,
        b.Longitude           AS BranchLongitude,
        ISNULL(b.AllowedRadiusMeters, 150) AS AllowedRadiusMeters
    FROM dbo.Employees e
    LEFT JOIN dbo.Branches b ON b.BranchId = @TargetBranchId
    WHERE e.EmployeeId = @EmployeeId;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_GetEmployeeBiometric.';
GO

-- 7. SP GHI NHẬN CHẤM CÔNG VÀO / RA TỪ MOBILE (KIỂM TRA MỐC THỜI GIAN CA)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_MobilePunchAttendance
    @EmployeeId     INT,
    @PunchType      VARCHAR(10), -- 'check_in' | 'check_out'
    @WorkDate       DATE,
    @PunchTime      DATETIME2(0),
    @Latitude       DECIMAL(10,7),
    @Longitude      DECIMAL(10,7),
    @DistanceMeters INT
AS
BEGIN
    SET NOCOUNT ON;

    -- =========================================================================
    -- MỐC THỜI GIAN MỞ / KHÓA CHẤM CÔNG THEO CA (Chỉnh trực tiếp tại đây)
    -- =========================================================================
    DECLARE @EarlyCheckInMinutes     INT = 30;  -- Cho phép chấm vào sớm tối đa 30 phút trước giờ ca
    DECLARE @MaxCheckOutAfterMinutes INT = 120; -- Cho phép chấm ra tối đa 120 phút sau giờ hết ca

    IF @PunchType NOT IN ('check_in', 'check_out')
    BEGIN
        RAISERROR(N'Loại chấm công không hợp lệ.', 16, 1);
        RETURN;
    END

    -- Kiểm tra kỳ công tháng đã khóa chưa
    DECLARE @PeriodMonth CHAR(7) = CONVERT(CHAR(7), @WorkDate, 120);
    DECLARE @ShiftAssignmentId INT = NULL;
    DECLARE @BranchId          INT = NULL;
    DECLARE @SchedStart        TIME(0) = NULL;
    DECLARE @SchedEnd          TIME(0) = NULL;

    SELECT TOP 1
        @ShiftAssignmentId = sa.AssignmentId,
        @BranchId          = sa.BranchId,
        @SchedStart        = st.StartTime,
        @SchedEnd          = st.EndTime
    FROM dbo.ShiftAssignments sa
    INNER JOIN dbo.ShiftTemplates st ON sa.TemplateId = st.TemplateId
    WHERE sa.EmployeeId = @EmployeeId
      AND sa.WorkDate = @WorkDate
      AND sa.Status <> 'cancelled'
    ORDER BY st.StartTime ASC;

    IF @BranchId IS NULL
        SELECT @BranchId = BranchId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;

    IF EXISTS (
        SELECT 1
        FROM dbo.AttendancePeriods
        WHERE PeriodMonth = @PeriodMonth
          AND IsLocked = 1
          AND (BranchId = @BranchId OR BranchId IS NULL)
    )
    BEGIN
        RAISERROR(N'Kỳ công tháng này đã được chốt khóa, không thể chấm công.', 16, 1);
        RETURN;
    END

    DECLARE @ExistingId INT = NULL;
    DECLARE @ExistingIn DATETIME2(0) = NULL;
    DECLARE @ExistingOut DATETIME2(0) = NULL;

    SELECT TOP 1
        @ExistingId = AttendanceId,
        @ExistingIn = CheckInTime,
        @ExistingOut = CheckOutTime
    FROM dbo.Attendances
    WHERE EmployeeId = @EmployeeId
      AND WorkDate = @WorkDate
    ORDER BY AttendanceId DESC;

    DECLARE @PunchTimeOfDay TIME(0) = CAST(@PunchTime AS TIME(0));

    IF @PunchType = 'check_in'
    BEGIN
        IF @ExistingId IS NOT NULL AND @ExistingIn IS NOT NULL
        BEGIN
            RAISERROR(N'Bạn đã chấm công vào ca hôm nay rồi.', 16, 1);
            RETURN;
        END

        -- Kiểm tra mốc giờ vào sớm trước ca (nếu có phân ca)
        IF @SchedStart IS NOT NULL
        BEGIN
            DECLARE @MinsBeforeStart INT = DATEDIFF(MINUTE, @PunchTimeOfDay, @SchedStart);
            IF @MinsBeforeStart > @EarlyCheckInMinutes
            BEGIN
                DECLARE @ErrEarly NVARCHAR(200) =
                    N'Chưa đến giờ chấm công. Chỉ được chấm vào trước giờ ca tối đa ' + CAST(@EarlyCheckInMinutes AS NVARCHAR(10)) + N' phút.';
                RAISERROR(@ErrEarly, 16, 1);
                RETURN;
            END
        END

        INSERT INTO dbo.Attendances (
            EmployeeId,
            BranchId,
            ShiftAssignmentId,
            WorkDate,
            ScheduledStartTime,
            ScheduledEndTime,
            CheckInTime,
            AttendanceMethod,
            CheckInLat,
            CheckInLng,
            CheckInDistanceMeters,
            Notes
        )
        VALUES (
            @EmployeeId,
            @BranchId,
            @ShiftAssignmentId,
            @WorkDate,
            @SchedStart,
            @SchedEnd,
            @PunchTime,
            'MobileGpsWebAuthn',
            @Latitude,
            @Longitude,
            @DistanceMeters,
            N'Chấm công vào bằng GPS + Sinh trắc học (' + CAST(@DistanceMeters AS NVARCHAR(10)) + N'm)'
        );

        SET @ExistingId = SCOPE_IDENTITY();
    END
    ELSE -- check_out
    BEGIN
        IF @ExistingId IS NULL OR @ExistingIn IS NULL
        BEGIN
            RAISERROR(N'Bạn chưa chấm công vào ca hôm nay.', 16, 1);
            RETURN;
        END

        IF @ExistingOut IS NOT NULL
        BEGIN
            RAISERROR(N'Bạn đã chấm công ra ca hôm nay rồi.', 16, 1);
            RETURN;
        END

        IF @PunchTime < @ExistingIn
        BEGIN
            RAISERROR(N'Thời điểm chấm ra không hợp lệ.', 16, 1);
            RETURN;
        END

        IF @SchedEnd IS NOT NULL
        BEGIN
            DECLARE @MinsAfterEnd INT = DATEDIFF(MINUTE, @SchedEnd, @PunchTimeOfDay);
            IF @MinsAfterEnd > @MaxCheckOutAfterMinutes
            BEGIN
                DECLARE @ErrLateOut NVARCHAR(200) =
                    N'Đã quá hạn chấm công ra ca (' + CAST(@MaxCheckOutAfterMinutes AS NVARCHAR(10)) + N' phút sau giờ hết ca). Vui lòng tạo đơn bù công.';
                RAISERROR(@ErrLateOut, 16, 1);
                RETURN;
            END
        END

        UPDATE dbo.Attendances
        SET CheckOutTime           = @PunchTime,
            CheckOutLat            = @Latitude,
            CheckOutLng            = @Longitude,
            CheckOutDistanceMeters = @DistanceMeters,
            Notes = CASE
                WHEN NULLIF(LTRIM(RTRIM(Notes)), '') IS NULL
                    THEN N'Chấm công ra bằng GPS + Sinh trắc học (' + CAST(@DistanceMeters AS NVARCHAR(10)) + N'm)'
                ELSE LEFT(Notes + N' | Ra (' + CAST(@DistanceMeters AS NVARCHAR(10)) + N'm)', 255)
            END
        WHERE AttendanceId = @ExistingId;
    END

    SELECT
        AttendanceId,
        WorkDate,
        CheckInTime,
        CheckOutTime,
        WorkHours,
        LateMinutes,
        EarlyLeaveMinutes,
        Status AS AttendanceStatus,
        CheckInDistanceMeters,
        CheckOutDistanceMeters
    FROM dbo.Attendances
    WHERE AttendanceId = @ExistingId;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_MobilePunchAttendance.';
GO

-- 8. BỔ SUNG TỌA ĐỘ GPS MẪU TP.HCM CHO CÁC CHI NHÁNH CHƯA CÓ TỌA ĐỘ (NULL)
UPDATE dbo.Branches
SET Latitude  = CASE
                    WHEN BranchCode = 'CN-Q1' OR BranchName LIKE N'%Quận 1%'     THEN 10.774500
                    WHEN BranchName LIKE N'%Quận 3%'                             THEN 10.784300
                    WHEN BranchName LIKE N'%Bình Thạnh%'                         THEN 10.803800
                    WHEN BranchName LIKE N'%Phú Nhuận%'                          THEN 10.799200
                    WHEN BranchName LIKE N'%Thủ Đức%'                            THEN 10.849400
                    ELSE 10.774500
                END,
    Longitude = CASE
                    WHEN BranchCode = 'CN-Q1' OR BranchName LIKE N'%Quận 1%'     THEN 106.696800
                    WHEN BranchName LIKE N'%Quận 3%'                             THEN 106.684400
                    WHEN BranchName LIKE N'%Bình Thạnh%'                         THEN 106.714700
                    WHEN BranchName LIKE N'%Phú Nhuận%'                          THEN 106.680300
                    WHEN BranchName LIKE N'%Thủ Đức%'                            THEN 106.753700
                    ELSE 106.696800
                END,
    AllowedRadiusMeters = CASE
                    WHEN ISNULL(AllowedRadiusMeters, 0) < 20 THEN 150
                    ELSE AllowedRadiusMeters
                END
WHERE Latitude IS NULL OR Longitude IS NULL OR ISNULL(AllowedRadiusMeters, 0) < 20;
GO
PRINT N'-> Đã bổ sung tọa độ GPS mặc định cho các chi nhánh chưa có tọa độ.';
GO
