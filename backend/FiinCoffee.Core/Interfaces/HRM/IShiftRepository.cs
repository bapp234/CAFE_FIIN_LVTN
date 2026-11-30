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

    Task<IEnumerable<ShiftAssignmentDto>> GetWeekShiftAssignmentsAsync(int? branchId, DateTime startDate, DateTime endDate);
    Task<ShiftAssignmentDto> SaveShiftAssignmentAsync(SaveShiftAssignmentRequest request);
    Task<bool> RemoveShiftAssignmentAsync(int assignmentId);
}
