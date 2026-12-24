using FiinCoffee.Core.DTOs.HRM;

namespace FiinCoffee.Core.Interfaces;

/// <summary>
/// Giao diện kho dữ liệu Chấm công, Khóa kỳ công, Nghỉ phép, Tăng ca & Bù công (HRM)
/// </summary>
public interface IAttendanceRepository
{
    Task<DailyAttendanceMonitorResponse> GetDailyAttendanceMonitorAsync(
        DateTime? workDate = null,
        int? branchId = null,
        string? status = null,
        string? search = null,
        string? currentUsername = null);

    Task<IEnumerable<AttendanceReportItemDto>> ExportAttendanceReportAsync(
        DateTime fromDate,
        DateTime toDate,
        int? branchId = null,
        string? currentUsername = null);

    Task<AttendancePeriodStatusDto?> GetAttendancePeriodStatusAsync(int? branchId, string periodMonth);
    Task<IEnumerable<AttendanceMonthlySummaryItemDto>> GetAttendanceMonthlySummaryAsync(string periodMonth, int? branchId = null, string? search = null);
    Task<bool> LockAttendancePeriodAsync(int branchId, string periodMonth, string lockedBy);
    Task<bool> UnlockAttendancePeriodAsync(int branchId, string periodMonth, string unlockPassword, string unlockReason, string unlockedBy, string? clientIp = null);
    Task<decimal> AdjustAttendanceByEmployeeDateAsync(AdjustAttendanceManualByDateRequest request);

    Task<IEnumerable<OvertimeTypeDto>> GetOvertimeTypesAsync(string? scope = null, string? search = null);
    Task<int> SaveOvertimeTypeAsync(SaveOvertimeTypeRequest request);
    Task<bool> DeleteOvertimeTypeAsync(int overtimeTypeId);

    Task<IEnumerable<LeaveTypeDto>> GetLeaveTypesAsync(string? scope = null, string? search = null);
    Task<int> SaveLeaveTypeAsync(SaveLeaveTypeRequest request);
    Task<bool> DeleteLeaveTypeAsync(int leaveTypeId);

    Task<IEnumerable<HolidayItemDto>> GetHolidaysByYearAsync(int? year = null);

    Task<IEnumerable<OvertimeRequestItemDto>> GetOvertimeRequestsAsync(string? periodMonth = null, int? branchId = null, string? status = null, string? search = null);
    Task<int> CreateOvertimeRequestAsync(CreateOvertimeRequestDto request);
    Task<bool> ProcessOvertimeRequestAsync(int overtimeId, ProcessHrmRequestDto request);

    Task<IEnumerable<AttendanceCorrectionRequestItemDto>> GetAttendanceCorrectionRequestsAsync(string? periodMonth = null, int? branchId = null, string? status = null, string? search = null);
    Task<int> CreateAttendanceCorrectionRequestAsync(CreateAttendanceCorrectionRequestDto request);
    Task<bool> ProcessAttendanceCorrectionRequestAsync(int requestId, ProcessHrmRequestDto request);

    Task<IEnumerable<LeaveRequestItemDto>> GetLeaveRequestsAsync(string? periodMonth = null, int? branchId = null, string? status = null, string? search = null);
    Task<int> CreateLeaveRequestAsync(CreateLeaveRequestDto request);
    Task<bool> ProcessLeaveRequestAsync(int leaveId, ProcessHrmRequestDto request);

    Task<MobileAttendanceStateResponse> GetMobileAttendanceStateAsync(int employeeId, DateTime workDate);
    Task<bool> SaveEmployeeBiometricAsync(int employeeId, string? credentialId, string? publicKey);
    Task<bool> SaveEmployeeFaceAsync(int employeeId, string? faceDescriptorJson);
    Task<IEnumerable<EmployeeFaceEntryDto>> GetOtherEmployeeFaceDescriptorsAsync(int excludeEmployeeId);
    Task<EmployeeBiometricRecordDto?> GetEmployeeBiometricAsync(int employeeId, DateTime workDate);
    Task<MobilePunchResultDto> MobilePunchAttendanceAsync(
        int employeeId,
        string punchType,
        DateTime workDate,
        DateTime punchTime,
        decimal? latitude,
        decimal? longitude,
        int? distanceMeters,
        string attendanceMethod = "MobileGpsFaceAi",
        string? noteSuffix = null);
}
