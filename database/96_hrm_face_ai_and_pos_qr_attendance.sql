-- =======================================================================================
-- Script: 96_hrm_face_ai_and_pos_qr_attendance.sql
-- Mục đích:
--   1. Thêm cột FaceDescriptorJson (vector 128 chiều) & FaceRegisteredAt vào dbo.Employees
--   2. Cập nhật sp_HRM_GetMobileAttendanceState & sp_HRM_GetEmployeeBiometric trả thêm Face AI
--   3. Tạo sp_HRM_SaveEmployeeFace lưu/xóa vector khuôn mặt của nhân viên
--   4. Nâng cấp sp_HRM_MobilePunchAttendance hỗ trợ chấm công kép:
--      - 'MobileGpsFaceAi' (GPS trong bán kính chi nhánh + Face AI)
--      - 'PosQrFaceAi'     (QR động / Mã 6 ký tự tại quầy POS + Face AI, GPS có thể NULL)
-- =======================================================================================
SET NOCOUNT ON;
GO

-- 1. THÊM CỘT LƯU VECTOR KHUÔN MẶT (128 SỐ THỰC) VÀO dbo.Employees
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'FaceDescriptorJson')
BEGIN
    ALTER TABLE dbo.Employees ADD FaceDescriptorJson NVARCHAR(MAX) NULL;
    PRINT N'-> Đã thêm cột FaceDescriptorJson vào dbo.Employees.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Employees') AND name = 'FaceRegisteredAt')
BEGIN
    ALTER TABLE dbo.Employees ADD FaceRegisteredAt DATETIME2(0) NULL;
    PRINT N'-> Đã thêm cột FaceRegisteredAt vào dbo.Employees.';
END
GO

-- 2. CẬP NHẬT SP LẤY TRẠNG THÁI CHẤM CÔNG MOBILE (TRẢ THÊM HasFaceProfile & FaceRegisteredAt)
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

    DECLARE @TargetBranchId INT = @ShiftBranchId;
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
        CAST(CASE WHEN NULLIF(LTRIM(RTRIM(e.FaceDescriptorJson)), '') IS NOT NULL
                  THEN 1 ELSE 0 END AS BIT) AS HasFaceProfile,
        e.FaceRegisteredAt,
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
PRINT N'-> Đã cập nhật SP: dbo.sp_HRM_GetMobileAttendanceState.';
GO

-- 3. SP LƯU HOẶC GỠ VECTOR KHUÔN MẶT AI CỦA NHÂN VIÊN
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveEmployeeFace
    @EmployeeId         INT,
    @FaceDescriptorJson NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @EmployeeId)
    BEGIN
        RAISERROR(N'Không tìm thấy hồ sơ nhân viên.', 16, 1);
        RETURN;
    END

    DECLARE @Normalized NVARCHAR(MAX) = NULLIF(LTRIM(RTRIM(@FaceDescriptorJson)), '');

    UPDATE dbo.Employees
    SET FaceDescriptorJson = @Normalized,
        FaceRegisteredAt   = CASE WHEN @Normalized IS NOT NULL THEN SYSDATETIME() ELSE NULL END
    WHERE EmployeeId = @EmployeeId;

    SELECT CAST(1 AS BIT) AS Success;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_SaveEmployeeFace.';
GO

-- 4. CẬP NHẬT SP LẤY THÔNG TIN XÁC THỰC (TRẢ THÊM FaceDescriptorJson)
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
        e.FaceDescriptorJson,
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
PRINT N'-> Đã cập nhật SP: dbo.sp_HRM_GetEmployeeBiometric.';
GO

-- 5. NÂNG CẤP SP GHI NHẬN CHẤM CÔNG KÉP (GPS + FACE AI | POS QR + FACE AI)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_MobilePunchAttendance
    @EmployeeId       INT,
    @PunchType        VARCHAR(10),              -- 'check_in' | 'check_out'
    @WorkDate         DATE,
    @PunchTime        DATETIME2(0),
    @Latitude         DECIMAL(10,7) = NULL,
    @Longitude        DECIMAL(10,7) = NULL,
    @DistanceMeters   INT           = NULL,
    @AttendanceMethod VARCHAR(30)   = 'MobileGpsFaceAi', -- 'MobileGpsFaceAi' | 'PosQrFaceAi'
    @NoteSuffix       NVARCHAR(120) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EarlyCheckInMinutes     INT = 30;
    DECLARE @MaxCheckOutAfterMinutes INT = 120;

    IF @PunchType NOT IN ('check_in', 'check_out')
    BEGIN
        RAISERROR(N'Loại chấm công không hợp lệ.', 16, 1);
        RETURN;
    END

    IF @AttendanceMethod NOT IN ('MobileGpsFaceAi', 'PosQrFaceAi', 'MobileGpsWebAuthn')
    BEGIN
        RAISERROR(N'Phương thức chấm công không hợp lệ.', 16, 1);
        RETURN;
    END

    DECLARE @PeriodMonth       CHAR(7) = CONVERT(CHAR(7), @WorkDate, 120);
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

    DECLARE @ExistingId  INT = NULL;
    DECLARE @ExistingIn  DATETIME2(0) = NULL;
    DECLARE @ExistingOut DATETIME2(0) = NULL;

    SELECT TOP 1
        @ExistingId  = AttendanceId,
        @ExistingIn  = CheckInTime,
        @ExistingOut = CheckOutTime
    FROM dbo.Attendances
    WHERE EmployeeId = @EmployeeId
      AND WorkDate = @WorkDate
    ORDER BY AttendanceId DESC;

    DECLARE @PunchTimeOfDay TIME(0) = CAST(@PunchTime AS TIME(0));
    DECLARE @ResolvedNote   NVARCHAR(255) = N'';

    IF @AttendanceMethod = 'PosQrFaceAi'
    BEGIN
        SET @Latitude = NULL;
        SET @Longitude = NULL;
        SET @DistanceMeters = NULL;
        SET @ResolvedNote = CASE
            WHEN NULLIF(LTRIM(RTRIM(@NoteSuffix)), '') IS NOT NULL
                THEN N'Chấm công qua QR POS + Face AI (' + LTRIM(RTRIM(@NoteSuffix)) + N')'
            ELSE N'Chấm công qua QR POS + Face AI'
        END;
    END
    ELSE
    BEGIN
        IF @Latitude IS NULL OR @Longitude IS NULL
        BEGIN
            RAISERROR(N'Thiếu tọa độ GPS.', 16, 1);
            RETURN;
        END

        SET @ResolvedNote = N'Chấm công GPS + Face AI (' + CAST(ISNULL(@DistanceMeters, 0) AS NVARCHAR(10)) + N'm)';
    END

    IF @PunchType = 'check_in'
    BEGIN
        IF @ExistingId IS NOT NULL AND @ExistingIn IS NOT NULL
        BEGIN
            RAISERROR(N'Bạn đã chấm công vào ca hôm nay rồi.', 16, 1);
            RETURN;
        END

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
            @AttendanceMethod,
            @Latitude,
            @Longitude,
            @DistanceMeters,
            @ResolvedNote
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
                WHEN NULLIF(LTRIM(RTRIM(Notes)), '') IS NULL THEN @ResolvedNote
                ELSE LEFT(Notes + N' | Ra: ' + @ResolvedNote, 255)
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
PRINT N'-> Đã cập nhật SP: dbo.sp_HRM_MobilePunchAttendance.';
GO
