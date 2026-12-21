using FiinCoffee.Core.DTOs.HRM;

namespace FiinCoffee.Core.Interfaces;

/// <summary>
/// Giao diện kho dữ liệu Mẫu ca, Lịch phân ca tuần & Phân ca thực tế (HRM)
/// </summary>
public interface IShiftRepository
{
    Task<int> UpsertShiftTemplateAsync(UpsertShiftTemplateRequest request);
    Task<IEnumerable<ShiftTemplateDto>> GetShiftTemplatesAsync();
    Task<bool> DeleteShiftTemplateAsync(int templateId);

    Task<IEnumerable<WeeklyScheduleMatrixRowDto>> ExportWeeklyScheduleAsync(
        int branchId,
        DateTime startDate,
        DateTime endDate,
        string? currentUsername = null);

    Task<ShiftScheduleWeekStatusDto?> GetShiftScheduleWeekStatusAsync(int branchId, DateTime startDate);
    Task<bool> LockShiftScheduleAsync(int branchId, DateTime startDate, string lockedBy);
    Task<bool> UnlockShiftScheduleAsync(int branchId, DateTime startDate);

    Task<IEnumerable<ShiftAssignmentDto>> GetWeekShiftAssignmentsAsync(
        int? branchId,
        DateTime startDate,
        DateTime endDate,
        int? employeeId = null,
        string? status = null);
    Task<ShiftAssignmentDto> SaveShiftAssignmentAsync(SaveShiftAssignmentRequest request);
    Task<bool> RemoveShiftAssignmentAsync(int assignmentId, int? callerEmployeeId = null, bool isSelfOnly = false);
    Task<ShiftAssignmentDto> ReviewShiftAssignmentAsync(
        int assignmentId,
        string decision,
        int? reviewerEmployeeId,
        string? reviewNote,
        int? scopedBranchId = null);

    Task<ApplyWeekToMonthResultDto> ApplyWeekPatternToMonthAsync(
        DateTime sourceWeekStart,
        int? employeeId,
        int? branchId,
        string registeredBy,
        string status,
        bool isSelfOnly);

    Task<AutoCarryoverResultDto> AutoCarryoverWeeklyShiftsAsync(
        DateTime targetWeekStart,
        string triggerSource = "worker",
        bool force = false);

    Task<IEnumerable<FixedOfficeEmployeeDto>> GetFixedOfficeEmployeesAsync(
        int? branchId = null,
        int? employeeId = null);

    Task<FixedOfficeEmployeeDto?> SetEmployeeFixedShiftAsync(int employeeId, string fixedShiftCode);

    Task<int> SyncFixedOfficeScheduleAsync(DateTime startDate, DateTime endDate, int? employeeId = null);

    Task<IEnumerable<ScheduleOverlayDto>> GetWeekScheduleOverlaysAsync(
        DateTime startDate,
        DateTime endDate,
        int? branchId = null,
        int? employeeId = null);
}
