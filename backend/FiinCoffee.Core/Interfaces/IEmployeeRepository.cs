using System.Data;
using FiinCoffee.Core.DTOs.HRM;

namespace FiinCoffee.Core.Interfaces;

/// <summary>
/// Giao diện kho dữ liệu Hồ sơ Nhân sự, Phân cấp, Lưới nhân sự & Thống kê HRM
/// </summary>
public interface IEmployeeRepository
{
    Task<IEnumerable<EmployeeDto>> GetAllAsync(int? branchId = null, string? status = null, string? searchTerm = null);
    Task<EmployeeDto?> GetByIdAsync(int employeeId);
    Task<EmployeeDto> CreateEmployeeAsync(CreateEmployeeRequest request);
    Task<IEnumerable<ContractTypeDto>> GetContractTypesAsync();
    Task<IEnumerable<BranchDto>> GetBranchesAsync();

    Task<(IEnumerable<HierarchyEmployeeDto> Items, int TotalCount)> GetEmployeesByHierarchyAsync(
        int? currentUserId = null,
        string? currentUsername = null,
        int? currentEmployeeId = null,
        int? branchId = null,
        string? status = null,
        string? searchText = null,
        int pageIndex = 1,
        int pageSize = 50);

    Task<EmployeeFullProfileDto?> GetFullProfileAsync(int employeeId, DateTime? targetDate = null);
    Task<bool> UpdateEmployeeProfileAsync(int employeeId, UpdateEmployeeProfileRequest request, string? updatedByUsername = null);
    Task<bool> AssignApprovalAuthorityAsync(int employeeId, AssignApprovalAuthorityRequest request, string grantedByUsername);

    Task<GridDatasetDto> GetEmployeesGridDatasetAsync(
        string? currentUsername = null,
        int? branchId = null,
        string? position = null,
        string? status = null,
        DateTime? targetDate = null,
        string? search = null,
        int pageIndex = 1,
        int pageSize = 50);

    Task<DataSet> GetEmployeesExportDataSetAsync(
        string? currentUsername = null,
        int? branchId = null,
        string? position = null,
        string? status = null,
        string? searchText = null,
        string? employeeCodes = null,
        int accountStatus = -1);

    Task<EmployeeFilterOptionsDto> GetEmployeesFilterOptionsAsync();
    Task<HashSet<string>> GetExistingCitizenIdsAsync();
    Task<EmployeeImportSaveResultDto> ImportEmployeesBatchAsync(EmployeeImportSaveRequestDto request, string? currentUsername = null);

    Task<IEnumerable<EmployeeSimpleDto>> GetEmployeesSimpleAsync(
        int accountStatus = -1,
        DateTime? viewDate = null,
        int? branchId = null,
        string? searchText = null,
        int loginId = -1,
        int pageIndex = 1,
        int pageSize = 50);

    Task<HrmDashboardSummaryDto> GetDashboardSummaryAsync(
        int? branchId = null,
        int? year = null,
        int? month = null,
        int loginId = -1);
}
