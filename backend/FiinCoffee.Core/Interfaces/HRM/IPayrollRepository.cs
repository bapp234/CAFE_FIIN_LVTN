using FiinCoffee.Core.DTOs.HRM;

namespace FiinCoffee.Core.Interfaces;

/// <summary>
/// Giao diện kho dữ liệu Bảng lương, Khoản mục lương, Tạm ứng & Hạn mức tháng (HRM)
/// </summary>
public interface IPayrollRepository
{
    Task<PayrollPeriodDetailsResponse> GetPayrollPeriodDetailsAsync(
        string periodMonth,
        int? branchId = null,
        string? status = null,
        string? search = null,
        string? currentUsername = null);

    Task<int> CalculatePayrollAsync(string periodMonth, int? branchId = null, string calculatedBy = "Hệ thống");
    Task<bool> LockPayrollPeriodAsync(int periodId, string approverName);
    Task<bool> UnlockPayrollPeriodAsync(int periodId, string unlockedBy, string? reason = null);

    Task<IEnumerable<PayrollSettingItemDto>> GetPayrollSettingsAsync(string? category = null, string? calcType = null, string? search = null);
    Task<int> SavePayrollSettingAsync(SavePayrollSettingRequest request);
    Task<bool> DeletePayrollSettingAsync(int settingId);

    Task<IEnumerable<SalaryAdvanceItemDto>> GetSalaryAdvancesAsync(
        string? periodMonth = null,
        int? branchId = null,
        string? status = null,
        string? search = null);

    Task<CreateSalaryAdvanceResultDto> CreateSalaryAdvanceAsync(CreateSalaryAdvanceRequest request);
    Task<bool> ProcessSalaryAdvanceAsync(int advanceId, ProcessSalaryAdvanceRequest request);

    Task<IEnumerable<EmployeeMonthlyQuotaItemDto>> GetEmployeeMonthlyQuotasAsync(
        string periodMonth,
        int? branchId = null,
        int? employeeId = null,
        string? search = null);
}
