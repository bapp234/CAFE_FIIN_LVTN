using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.HRM;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

/// <summary>
/// Kho dữ liệu Bảng lương, Khoản mục lương, Tạm ứng & Hạn mức tháng (HRM)
/// </summary>
public class PayrollRepository : BaseRepository, IPayrollRepository
{
    public PayrollRepository(IDbConnectionFactory connectionFactory)
        : base(connectionFactory) { }

    public async Task<PayrollPeriodDetailsResponse> GetPayrollPeriodDetailsAsync(
        string periodMonth,
        int? branchId = null,
        string? status = null,
        string? search = null,
        string? currentUsername = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@PeriodMonth", periodMonth.Trim());
        parameters.Add("@BranchId", branchId);
        parameters.Add("@Status", NormalizeFilter(status));
        parameters.Add("@Search", NormalizeSearch(search));
        parameters.Add("@CurrentUsername", NormalizeSearch(currentUsername));

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetPayrollPeriodDetails",
            parameters,
            commandType: CommandType.StoredProcedure);

        var header = await multi.ReadSingleOrDefaultAsync<PayrollPeriodHeaderDto>();
        var slips = (await multi.ReadAsync<PayrollSlipDetailDto>()).ToList();

        return new PayrollPeriodDetailsResponse
        {
            Period = header,
            Slips = slips
        };
    }

    public async Task<int> CalculatePayrollAsync(string periodMonth, int? branchId = null, string calculatedBy = "Hệ thống")
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@PeriodMonth", periodMonth.Trim());
        parameters.Add("@BranchId", branchId);
        parameters.Add("@CalculatedBy", calculatedBy);
        parameters.Add("@PeriodId", dbType: DbType.Int32, direction: ParameterDirection.Output);

        await connection.ExecuteAsync(
            "dbo.sp_HRM_CalculatePayroll",
            parameters,
            commandType: CommandType.StoredProcedure);

        return parameters.Get<int>("@PeriodId");
    }

    public async Task<bool> LockPayrollPeriodAsync(int periodId, string approverName)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@PeriodId", periodId);
        parameters.Add("@ApproverName", approverName.Trim());

        await connection.ExecuteAsync(
            "dbo.sp_HRM_LockPayrollPeriod",
            parameters,
            commandType: CommandType.StoredProcedure);

        return true;
    }

    public async Task<bool> UnlockPayrollPeriodAsync(int periodId, string unlockedBy, string? reason = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@PeriodId", periodId);
        parameters.Add("@UnlockedBy", unlockedBy.Trim());
        parameters.Add("@Reason", reason?.Trim());

        await connection.ExecuteAsync(
            "dbo.sp_HRM_UnlockPayrollPeriod",
            parameters,
            commandType: CommandType.StoredProcedure);

        return true;
    }

    public async Task<IEnumerable<PayrollSettingItemDto>> GetPayrollSettingsAsync(
        string? category = null,
        string? calcType = null,
        string? search = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@Category", category);
        param.Add("@CalcType", calcType);
        param.Add("@Search", search);
        return await connection.QueryAsync<PayrollSettingItemDto>(
            "dbo.sp_HRM_GetPayrollSettings",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<int> SavePayrollSettingAsync(SavePayrollSettingRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@SettingId", request.SettingId);
        param.Add("@Code", request.Code);
        param.Add("@Name", request.Name);
        param.Add("@Category", request.Category);
        param.Add("@CalcType", request.CalcType);
        param.Add("@RawValue", request.RawValue);
        param.Add("@Impact", request.Impact);
        param.Add("@ApplyScope", request.ApplyScope);
        param.Add("@Note", request.Note);
        param.Add("@IsActive", request.IsActive);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_SavePayrollSetting",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> DeletePayrollSettingAsync(int settingId)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@SettingId", settingId);
        var affected = await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_DeletePayrollSetting",
            param,
            commandType: CommandType.StoredProcedure);
        return affected > 0;
    }

    public async Task<IEnumerable<SalaryAdvanceItemDto>> GetSalaryAdvancesAsync(
        string? periodMonth = null,
        int? branchId = null,
        string? status = null,
        string? search = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@PeriodMonth", periodMonth);
        param.Add("@BranchId", branchId);
        param.Add("@Status", status);
        param.Add("@Search", search);
        return await connection.QueryAsync<SalaryAdvanceItemDto>(
            "dbo.sp_HRM_GetSalaryAdvances",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<CreateSalaryAdvanceResultDto> CreateSalaryAdvanceAsync(CreateSalaryAdvanceRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@PeriodMonth", request.PeriodMonth?.Trim());
        param.Add("@RequestDate", request.RequestDate.Date);
        param.Add("@Amount", request.Amount);
        param.Add("@PaymentMethod", string.IsNullOrWhiteSpace(request.PaymentMethod) ? "Chuyển khoản" : request.PaymentMethod.Trim());
        param.Add("@Reason", request.Reason?.Trim());
        param.Add("@CreatedBy", NormalizeSearch(request.CreatedBy));
        return await connection.QuerySingleAsync<CreateSalaryAdvanceResultDto>(
            "dbo.sp_HRM_CreateSalaryAdvance",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> ProcessSalaryAdvanceAsync(int advanceId, ProcessSalaryAdvanceRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@AdvanceId", advanceId);
        param.Add("@Action", request.Action?.Trim().ToLowerInvariant());
        param.Add("@ApproverName", string.IsNullOrWhiteSpace(request.ApproverName) ? "Quản lý" : request.ApproverName.Trim());
        param.Add("@Note", NormalizeSearch(request.Note));
        var affected = await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_ProcessSalaryAdvance",
            param,
            commandType: CommandType.StoredProcedure);
        return affected > 0;
    }

    public async Task<IEnumerable<EmployeeMonthlyQuotaItemDto>> GetEmployeeMonthlyQuotasAsync(
        string periodMonth,
        int? branchId = null,
        int? employeeId = null,
        string? search = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@PeriodMonth", periodMonth?.Trim());
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);
        param.Add("@Search", NormalizeSearch(search));
        return await connection.QueryAsync<EmployeeMonthlyQuotaItemDto>(
            "dbo.sp_HRM_GetEmployeeMonthlyQuotas",
            param,
            commandType: CommandType.StoredProcedure);
    }
}
