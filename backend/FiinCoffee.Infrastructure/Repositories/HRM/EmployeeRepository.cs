using System.Data;
using System.Text.Json;
using Dapper;
using FiinCoffee.Core.DTOs.HRM;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;
using FiinCoffee.Infrastructure.Security;

namespace FiinCoffee.Infrastructure.Repositories;

/// <summary>
/// Kho dữ liệu Hồ sơ Nhân sự, Phân cấp, Lưới động, Import/Export & Thống kê HRM
/// </summary>
public class EmployeeRepository : BaseRepository, IEmployeeRepository
{
    private readonly IPasswordHasher _passwordHasher;

    public EmployeeRepository(IDbConnectionFactory connectionFactory, IPasswordHasher hasher)
        : base(connectionFactory)
    {
        _passwordHasher = hasher;
    }

    public async Task<IEnumerable<EmployeeDto>> GetAllAsync(int? branchId = null, string? status = null, string? searchTerm = null)
    {
        using var connection = CreateConnection();

        const string sql = @"
            SELECT 
                EmployeeId, EmployeeCode, UserId, Username, FullName, 
                PhoneNumber, Email, CitizenId, BankName, BankAccountNumber, BankAccountName,
                BranchId, BranchCode, BranchName, Position, 
                ContractTypeId, ContractCode, ContractName, HourlyRate, Allowance, BenefitsDescription, 
                Status, HireDate, DateOfBirth, Gender, Note, UpdatedAt
            FROM dbo.v_EmployeeDetails
            WHERE (@BranchId IS NULL OR BranchId = @BranchId)
              AND (@Status IS NULL OR Status = @Status)
              AND (
                  @SearchTerm IS NULL 
                  OR FullName LIKE '%' + @SearchTerm + '%'
                  OR EmployeeCode LIKE '%' + @SearchTerm + '%'
                  OR PhoneNumber LIKE '%' + @SearchTerm + '%'
                  OR Email LIKE '%' + @SearchTerm + '%'
                  OR CitizenId LIKE '%' + @SearchTerm + '%'
              )
            ORDER BY EmployeeId DESC";

        return await connection.QueryAsync<EmployeeDto>(sql, new
        {
            BranchId = branchId,
            Status = status,
            SearchTerm = NormalizeSearch(searchTerm)
        });
    }

    public async Task<EmployeeDto?> GetByIdAsync(int employeeId)
    {
        using var connection = CreateConnection();

        const string sql = @"
            SELECT 
                EmployeeId, EmployeeCode, UserId, Username, FullName, 
                PhoneNumber, Email, CitizenId, BankName, BankAccountNumber, BankAccountName,
                BranchId, BranchCode, BranchName, Position, 
                ContractTypeId, ContractCode, ContractName, HourlyRate, Allowance, BenefitsDescription, 
                Status, HireDate, DateOfBirth, Gender, Note, UpdatedAt
            FROM dbo.v_EmployeeDetails
            WHERE EmployeeId = @EmployeeId";

        return await connection.QuerySingleOrDefaultAsync<EmployeeDto>(sql, new { EmployeeId = employeeId });
    }

    public async Task<EmployeeDto> CreateEmployeeAsync(CreateEmployeeRequest request)
    {
        using var connection = CreateConnection();

        var normalizedUsername = NormalizeSearch(request.Username);
        var passwordHash = !string.IsNullOrWhiteSpace(normalizedUsername) && !string.IsNullOrWhiteSpace(request.Password)
            ? _passwordHasher.HashPassword(request.Password)
            : null;

        var parameters = new DynamicParameters();
        parameters.Add("@Username", normalizedUsername);
        parameters.Add("@PasswordHash", passwordHash);
        parameters.Add("@FullName", request.FullName.Trim());
        parameters.Add("@PhoneNumber", NormalizeSearch(request.PhoneNumber));
        parameters.Add("@Email", NormalizeSearch(request.Email));
        parameters.Add("@DateOfBirth", request.DateOfBirth);
        parameters.Add("@Gender", NormalizeSearch(request.Gender));
        parameters.Add("@CitizenId", NormalizeSearch(request.CitizenId));
        parameters.Add("@BankName", NormalizeSearch(request.BankName));
        parameters.Add("@BankAccountNumber", NormalizeSearch(request.BankAccountNumber));
        parameters.Add("@BankAccountName", NormalizeSearch(request.BankAccountName)?.ToUpper());
        parameters.Add("@BranchId", request.BranchId > 0 ? request.BranchId : null);
        parameters.Add("@Position", NormalizeSearch(request.Position));
        parameters.Add("@ContractTypeId", request.ContractTypeId > 0 ? request.ContractTypeId : null);
        parameters.Add("@HourlyRate", request.HourlyRate);
        parameters.Add("@Note", NormalizeSearch(request.Note));
        parameters.Add("@RoleId", request.RoleId > 0 ? request.RoleId : null);
        parameters.Add("@NewEmployeeId", dbType: DbType.Int32, direction: ParameterDirection.Output);
        parameters.Add("@NewEmployeeCode", dbType: DbType.String, size: 20, direction: ParameterDirection.Output);

        return await connection.QuerySingleAsync<EmployeeDto>(
            "dbo.sp_HRM_CreateEmployee",
            parameters,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<ContractTypeDto>> GetContractTypesAsync()
    {
        using var connection = CreateConnection();
        const string sql = @"
            SELECT 
                ContractTypeId, ContractCode, ContractName, 
                StandardHourlyRate, Allowance, SalaryPercentage, 
                DurationMonths, BenefitsDescription, IsActive
            FROM dbo.ContractTypes
            WHERE IsActive = 1
            ORDER BY ContractTypeId";

        return await connection.QueryAsync<ContractTypeDto>(sql);
    }

    public async Task<IEnumerable<BranchDto>> GetBranchesAsync()
    {
        using var connection = CreateConnection();
        const string sql = @"
            SELECT 
                BranchId, BranchCode, BranchName, Address, 
                PhoneNumber, IsActive
            FROM dbo.Branches
            WHERE IsActive = 1
            ORDER BY BranchId";

        return await connection.QueryAsync<BranchDto>(sql);
    }

    public async Task<(IEnumerable<HierarchyEmployeeDto> Items, int TotalCount)> GetEmployeesByHierarchyAsync(
        int? currentUserId = null,
        string? currentUsername = null,
        int? currentEmployeeId = null,
        int? branchId = null,
        string? status = null,
        string? searchText = null,
        int pageIndex = 1,
        int pageSize = 50)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@CurrentUserId", currentUserId);
        parameters.Add("@CurrentUsername", NormalizeSearch(currentUsername));
        parameters.Add("@CurrentEmployeeId", currentEmployeeId);
        parameters.Add("@BranchId", branchId);
        parameters.Add("@Status", NormalizeFilter(status));
        parameters.Add("@SearchText", NormalizeSearch(searchText));
        parameters.Add("@PageIndex", pageIndex < 1 ? 1 : pageIndex);
        parameters.Add("@PageSize", pageSize < 1 ? 50 : pageSize);

        var items = (await connection.QueryAsync<HierarchyEmployeeDto>(
            "dbo.sp_HRM_GetEmployeesByHierarchy",
            parameters,
            commandType: CommandType.StoredProcedure)).ToList();

        return (items, items.FirstOrDefault()?.TotalCount ?? 0);
    }

    public async Task<EmployeeFullProfileDto?> GetFullProfileAsync(int employeeId, DateTime? targetDate = null)
    {
        using var connection = CreateConnection();
        var parameters = new DynamicParameters();
        parameters.Add("@EmployeeId", employeeId);
        parameters.Add("@TargetDate", targetDate?.Date);

        return await connection.QuerySingleOrDefaultAsync<EmployeeFullProfileDto>(
            "dbo.sp_HRM_GetEmployeeFullProfile",
            parameters,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> UpdateEmployeeProfileAsync(int employeeId, UpdateEmployeeProfileRequest request, string? updatedByUsername = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@EmployeeId", employeeId);
        parameters.Add("@FullName", NormalizeSearch(request.FullName));
        parameters.Add("@PhoneNumber", NormalizeSearch(request.PhoneNumber));
        parameters.Add("@Email", NormalizeSearch(request.Email));
        parameters.Add("@DateOfBirth", request.DateOfBirth?.Date);
        parameters.Add("@Gender", NormalizeSearch(request.Gender));
        parameters.Add("@CitizenId", NormalizeSearch(request.CitizenId));
        parameters.Add("@BankName", NormalizeSearch(request.BankName));
        parameters.Add("@BankAccountNumber", NormalizeSearch(request.BankAccountNumber));
        parameters.Add("@BankAccountName", NormalizeSearch(request.BankAccountName)?.ToUpper());
        parameters.Add("@ContractTypeId", request.ContractTypeId);
        parameters.Add("@HourlyRate", request.HourlyRate);
        parameters.Add("@Allowance", request.Allowance);
        parameters.Add("@Note", NormalizeSearch(request.Note));
        parameters.Add("@Status", NormalizeSearch(request.Status));
        parameters.Add("@Position", NormalizeSearch(request.Position));
        parameters.Add("@BranchId", request.BranchId);
        parameters.Add("@UpdatedByUsername", NormalizeSearch(updatedByUsername));

        await connection.ExecuteAsync(
            "dbo.sp_HRM_UpdateEmployeeProfile",
            parameters,
            commandType: CommandType.StoredProcedure);

        return true;
    }

    public async Task<bool> AssignApprovalAuthorityAsync(int employeeId, AssignApprovalAuthorityRequest request, string grantedByUsername)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@EmployeeId", employeeId);
        parameters.Add("@ApprovalLevel", request.ApprovalLevel);
        parameters.Add("@BranchId", request.BranchId);
        parameters.Add("@ParentApproverEmployeeId", request.ParentApproverEmployeeId);
        parameters.Add("@WorkflowCode", NormalizeSearch(request.WorkflowCode));
        parameters.Add("@GrantedByUsername", grantedByUsername.Trim());
        parameters.Add("@Note", NormalizeSearch(request.Note));

        await connection.ExecuteAsync(
            "dbo.sp_HRM_AssignApprovalAuthority",
            parameters,
            commandType: CommandType.StoredProcedure);

        return true;
    }

    public async Task<GridDatasetDto> GetEmployeesGridDatasetAsync(
        string? currentUsername = null,
        int? branchId = null,
        string? position = null,
        string? status = null,
        DateTime? targetDate = null,
        string? search = null,
        int pageIndex = 1,
        int pageSize = 50)
    {
        using var connection = CreateConnection();

        var param = new DynamicParameters();
        param.Add("@CurrentUsername", NormalizeSearch(currentUsername));
        param.Add("@BranchId", branchId);
        param.Add("@Position", NormalizeFilter(position));
        param.Add("@Status", NormalizeFilter(status));
        param.Add("@TargetDate", targetDate?.Date);
        param.Add("@SearchText", NormalizeSearch(search));
        param.Add("@PageIndex", pageIndex < 1 ? 1 : pageIndex);
        param.Add("@PageSize", pageSize < 1 ? 50 : pageSize);

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetEmployees_GridDataset",
            param,
            commandType: CommandType.StoredProcedure);

        var columns = (await multi.ReadAsync<GridColumnDto>()).ToList();
        var rows = (await multi.ReadAsync<dynamic>()).ToList();

        int totalCount = 0;
        if (rows.Any())
        {
            var firstRow = (IDictionary<string, object>)rows.First();
            totalCount = firstRow.TryGetValue("TotalCount", out var tc) && tc != null
                ? Convert.ToInt32(tc)
                : rows.Count;
        }

        return new GridDatasetDto
        {
            Columns = columns,
            Rows = rows,
            TotalCount = totalCount
        };
    }

    public async Task<DataSet> GetEmployeesExportDataSetAsync(
        string? currentUsername = null,
        int? branchId = null,
        string? position = null,
        string? status = null,
        string? searchText = null,
        string? employeeCodes = null,
        int accountStatus = -1)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@CurrentUsername", currentUsername);
        parameters.Add("@BranchId", branchId);
        parameters.Add("@Position", position);
        parameters.Add("@Status", status);
        parameters.Add("@SearchText", searchText);
        parameters.Add("@EmployeeCodes", employeeCodes);
        parameters.Add("@AccountStatus", accountStatus);

        using var reader = await connection.ExecuteReaderAsync(
            "dbo.sp_HRM_ExportEmployees_Excel",
            parameters,
            commandType: CommandType.StoredProcedure);

        var dataSet = new DataSet();
        dataSet.Load(reader, LoadOption.OverwriteChanges, "Employees", "ExportConfig");
        return dataSet;
    }

    public async Task<EmployeeFilterOptionsDto> GetEmployeesFilterOptionsAsync()
    {
        using var connection = CreateConnection();
        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetEmployees_FilterOptions",
            commandType: CommandType.StoredProcedure);

        return new EmployeeFilterOptionsDto
        {
            Branches = (await multi.ReadAsync<ComboOptionDto>()).ToList(),
            Positions = (await multi.ReadAsync<ComboOptionDto>()).ToList(),
            Statuses = (await multi.ReadAsync<ComboOptionDto>()).ToList(),
            ContractTypes = (await multi.ReadAsync<ComboOptionDto>()).ToList()
        };
    }

    public async Task<HashSet<string>> GetExistingCitizenIdsAsync()
    {
        using var connection = CreateConnection();
        var citizenIds = await connection.QueryAsync<string>(
            "SELECT CitizenId FROM dbo.Employees WHERE CitizenId IS NOT NULL");

        return new HashSet<string>(
            citizenIds.Where(c => !string.IsNullOrWhiteSpace(c)),
            StringComparer.OrdinalIgnoreCase);
    }

    public async Task<EmployeeImportSaveResultDto> ImportEmployeesBatchAsync(
        EmployeeImportSaveRequestDto request,
        string? currentUsername = null)
    {
        using var connection = CreateConnection();

        string? defaultPasswordHash = null;
        if (request.CreateAccounts)
        {
            var passToHash = string.IsNullOrWhiteSpace(request.DefaultPassword)
                ? "Fiin@123"
                : request.DefaultPassword.Trim();
            defaultPasswordHash = _passwordHasher.HashPassword(passToHash);
        }

        var jsonOptions = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
        var employeesJson = JsonSerializer.Serialize(request.Employees, jsonOptions);

        var parameters = new DynamicParameters();
        parameters.Add("@EmployeesJson", employeesJson);
        parameters.Add("@CreateAccounts", request.CreateAccounts);
        parameters.Add("@DefaultPasswordHash", defaultPasswordHash);
        parameters.Add("@ImportedByUsername", currentUsername);

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_ImportEmployees_Batch",
            parameters,
            commandType: CommandType.StoredProcedure);

        var summary = await multi.ReadSingleOrDefaultAsync<EmployeeImportSaveResultDto>()
                      ?? new EmployeeImportSaveResultDto();
        summary.ImportedEmployees = (await multi.ReadAsync<EmployeeImportedItemDto>()).ToList();
        return summary;
    }

    public async Task<IEnumerable<EmployeeSimpleDto>> GetEmployeesSimpleAsync(
        int accountStatus = -1,
        DateTime? viewDate = null,
        int? branchId = null,
        string? searchText = null,
        int loginId = -1,
        int pageIndex = 1,
        int pageSize = 50)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@AccountStatus", accountStatus);
        param.Add("@ViewDate", viewDate?.Date);
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@SearchText", NormalizeSearch(searchText));
        param.Add("@LoginID", loginId);
        param.Add("@PageIndex", pageIndex < 1 ? 1 : pageIndex);
        param.Add("@PageSize", pageSize);

        return await connection.QueryAsync<EmployeeSimpleDto>(
            "dbo.sp_HRM_GetEmployees_Simple",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<HrmDashboardSummaryDto> GetDashboardSummaryAsync(
        int? branchId = null,
        int? year = null,
        int? month = null,
        int loginId = -1)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@Year", year);
        param.Add("@Month", month);
        param.Add("@LoginID", loginId);

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetDashboardSummary",
            param,
            commandType: CommandType.StoredProcedure);

        var summary = await multi.ReadFirstOrDefaultAsync<HrmDashboardSummaryDto>()
                      ?? new HrmDashboardSummaryDto();

        summary.PositionBreakdown = (await multi.ReadAsync<DashboardPositionItemDto>()).ToList();
        summary.MonthlyStats = (await multi.ReadAsync<DashboardMonthlyStatDto>()).ToList();
        summary.AttendanceSummary = await multi.ReadFirstOrDefaultAsync<DashboardAttendanceSummaryDto>()
                                    ?? new DashboardAttendanceSummaryDto();

        return summary;
    }
}
