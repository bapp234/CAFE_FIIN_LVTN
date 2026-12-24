using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.HRM;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

/// <summary>
/// Kho dữ liệu Chấm công, Khóa kỳ công, Nghỉ phép, Tăng ca & Bù công (HRM)
/// </summary>
public class AttendanceRepository : BaseRepository, IAttendanceRepository
{
    public AttendanceRepository(IDbConnectionFactory connectionFactory)
        : base(connectionFactory) { }

    public async Task<DailyAttendanceMonitorResponse> GetDailyAttendanceMonitorAsync(
        DateTime? workDate = null,
        int? branchId = null,
        string? status = null,
        string? search = null,
        string? currentUsername = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@WorkDate", workDate?.Date);
        parameters.Add("@BranchId", branchId);
        parameters.Add("@Status", NormalizeFilter(status));
        parameters.Add("@Search", NormalizeSearch(search));
        parameters.Add("@CurrentUsername", NormalizeSearch(currentUsername));

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetDailyAttendanceMonitor",
            parameters,
            commandType: CommandType.StoredProcedure);

        var items = (await multi.ReadAsync<DailyAttendanceItemDto>()).ToList();
        var summary = await multi.ReadSingleOrDefaultAsync<AttendanceKpiSummaryDto>() ?? new AttendanceKpiSummaryDto
        {
            WorkDate = workDate ?? DateTime.Today
        };

        return new DailyAttendanceMonitorResponse
        {
            WorkDate = workDate ?? DateTime.Today,
            Summary = summary,
            Items = items
        };
    }

    public async Task<IEnumerable<AttendanceReportItemDto>> ExportAttendanceReportAsync(
        DateTime fromDate,
        DateTime toDate,
        int? branchId = null,
        string? currentUsername = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@FromDate", fromDate.Date);
        parameters.Add("@ToDate", toDate.Date);
        parameters.Add("@BranchId", branchId);
        parameters.Add("@CurrentUsername", NormalizeSearch(currentUsername));

        return await connection.QueryAsync<AttendanceReportItemDto>(
            "dbo.sp_HRM_ExportAttendanceReport",
            parameters,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<AttendancePeriodStatusDto?> GetAttendancePeriodStatusAsync(int? branchId, string periodMonth)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@PeriodMonth", periodMonth);

        return await connection.QuerySingleOrDefaultAsync<AttendancePeriodStatusDto>(
            "dbo.sp_HRM_GetAttendancePeriodStatus",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<AttendanceMonthlySummaryItemDto>> GetAttendanceMonthlySummaryAsync(
        string periodMonth,
        int? branchId = null,
        string? search = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@PeriodMonth", periodMonth);
        param.Add("@BranchId", branchId);
        param.Add("@Search", search);

        return await connection.QueryAsync<AttendanceMonthlySummaryItemDto>(
            "dbo.sp_HRM_GetAttendanceMonthlySummary",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> LockAttendancePeriodAsync(int branchId, string periodMonth, string lockedBy)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@PeriodMonth", periodMonth);
        param.Add("@LockedBy", lockedBy);

        await connection.ExecuteAsync(
            "dbo.sp_HRM_LockAttendancePeriod",
            param,
            commandType: CommandType.StoredProcedure);
        return true;
    }

    public async Task<bool> UnlockAttendancePeriodAsync(
        int branchId,
        string periodMonth,
        string unlockPassword,
        string unlockReason,
        string unlockedBy,
        string? clientIp = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@PeriodMonth", periodMonth);
        param.Add("@UnlockPassword", unlockPassword);
        param.Add("@UnlockReason", unlockReason);
        param.Add("@UnlockedBy", unlockedBy);
        param.Add("@ClientIp", clientIp);

        await connection.ExecuteAsync(
            "dbo.sp_HRM_UnlockAttendancePeriod",
            param,
            commandType: CommandType.StoredProcedure);
        return true;
    }

    public async Task<decimal> AdjustAttendanceByEmployeeDateAsync(AdjustAttendanceManualByDateRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@WorkDate", request.WorkDate.Date);
        param.Add("@CheckInTime", request.CheckInTime);
        param.Add("@CheckOutTime", request.CheckOutTime);
        param.Add("@AdjustedBy", request.AdjustedBy);
        param.Add("@AdjustedReason", request.AdjustedReason);

        var res = await connection.QuerySingleAsync<dynamic>(
            "dbo.sp_HRM_AdjustAttendanceByEmployeeDate",
            param,
            commandType: CommandType.StoredProcedure);
        return (decimal)(res.WorkHours ?? 0m);
    }

    public Task<IEnumerable<OvertimeTypeDto>> GetOvertimeTypesAsync(string? scope = null, string? search = null)
        => QueryScopedTypesAsync<OvertimeTypeDto>("dbo.sp_HRM_GetOvertimeTypes", scope, search);

    public async Task<int> SaveOvertimeTypeAsync(SaveOvertimeTypeRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@OvertimeTypeId", request.OvertimeTypeId);
        param.Add("@OTCode", request.OTCode);
        param.Add("@OTName", request.OTName);
        param.Add("@OTCategory", request.OTCategory);
        param.Add("@Scope", request.Scope);
        param.Add("@PayMultiplier", request.PayMultiplier);
        param.Add("@NightExtraRate", request.NightExtraRate);
        param.Add("@MaxHoursPerDay", request.MaxHoursPerDay);
        param.Add("@MaxHoursPerMonth", request.MaxHoursPerMonth);
        param.Add("@RoundingMinutes", request.RoundingMinutes);
        param.Add("@RequireApproval", request.RequireApproval);
        param.Add("@AllowCompensatoryLeave", request.AllowCompensatoryLeave);
        param.Add("@Description", request.Description);
        param.Add("@IsActive", request.IsActive);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_SaveOvertimeType",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<bool> DeleteOvertimeTypeAsync(int overtimeTypeId)
        => DeleteByIdAsync("dbo.sp_HRM_DeleteOvertimeType", "@OvertimeTypeId", overtimeTypeId);

    public Task<IEnumerable<LeaveTypeDto>> GetLeaveTypesAsync(string? scope = null, string? search = null)
        => QueryScopedTypesAsync<LeaveTypeDto>("dbo.sp_HRM_GetLeaveTypes", scope, search);

    public async Task<int> SaveLeaveTypeAsync(SaveLeaveTypeRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@LeaveTypeId", request.LeaveTypeId);
        param.Add("@LeaveCode", request.LeaveCode);
        param.Add("@LeaveName", request.LeaveName);
        param.Add("@Scope", request.Scope);
        param.Add("@IsPaid", request.IsPaid);
        param.Add("@PaidPercent", request.PaidPercent);
        param.Add("@DeductAnnualLeave", request.DeductAnnualLeave);
        param.Add("@StandardDaysPerYear", request.StandardDaysPerYear);
        param.Add("@MinNoticeDays", request.MinNoticeDays);
        param.Add("@MonthlyAccrual", request.MonthlyAccrual);
        param.Add("@ProbationEligible", request.ProbationEligible);
        param.Add("@AllowNegativeBalance", request.AllowNegativeBalance);
        param.Add("@Description", request.Description);
        param.Add("@IsActive", request.IsActive);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_SaveLeaveType",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<bool> DeleteLeaveTypeAsync(int leaveTypeId)
        => DeleteByIdAsync("dbo.sp_HRM_DeleteLeaveType", "@LeaveTypeId", leaveTypeId);

    public async Task<IEnumerable<HolidayItemDto>> GetHolidaysByYearAsync(int? year = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@Year", year);
        return await connection.QueryAsync<HolidayItemDto>(
            "dbo.sp_HRM_GetHolidaysByYear",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<IEnumerable<OvertimeRequestItemDto>> GetOvertimeRequestsAsync(
        string? periodMonth = null,
        int? branchId = null,
        string? status = null,
        string? search = null)
        => QueryPeriodRequestsAsync<OvertimeRequestItemDto>("dbo.sp_HRM_GetOvertimeRequests", periodMonth, branchId, status, search);

    public async Task<int> CreateOvertimeRequestAsync(CreateOvertimeRequestDto request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@WorkDate", request.WorkDate.Date);
        param.Add("@StartTime", TimeSpan.Parse(request.StartTime));
        param.Add("@EndTime", TimeSpan.Parse(request.EndTime));
        param.Add("@OTCode", request.OTCode);
        param.Add("@Reason", request.Reason);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_CreateOvertimeRequest",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<bool> ProcessOvertimeRequestAsync(int overtimeId, ProcessHrmRequestDto request)
        => ExecuteProcessRequestAsync("dbo.sp_HRM_ProcessOvertimeRequest", "@OvertimeId", overtimeId, request);

    public Task<IEnumerable<AttendanceCorrectionRequestItemDto>> GetAttendanceCorrectionRequestsAsync(
        string? periodMonth = null,
        int? branchId = null,
        string? status = null,
        string? search = null)
        => QueryPeriodRequestsAsync<AttendanceCorrectionRequestItemDto>("dbo.sp_HRM_GetAttendanceCorrectionRequests", periodMonth, branchId, status, search);

    public async Task<int> CreateAttendanceCorrectionRequestAsync(CreateAttendanceCorrectionRequestDto request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@WorkDate", request.WorkDate.Date);
        param.Add("@RequestedCheckIn", TimeSpan.Parse(request.RequestedCheckIn));
        param.Add("@RequestedCheckOut", TimeSpan.Parse(request.RequestedCheckOut));
        param.Add("@Reason", request.Reason);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_CreateAttendanceCorrectionRequest",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<bool> ProcessAttendanceCorrectionRequestAsync(int requestId, ProcessHrmRequestDto request)
        => ExecuteProcessRequestAsync("dbo.sp_HRM_ProcessAttendanceCorrectionRequest", "@RequestId", requestId, request);

    public Task<IEnumerable<LeaveRequestItemDto>> GetLeaveRequestsAsync(
        string? periodMonth = null,
        int? branchId = null,
        string? status = null,
        string? search = null)
        => QueryPeriodRequestsAsync<LeaveRequestItemDto>("dbo.sp_HRM_GetLeaveRequests", periodMonth, branchId, status, search);

    public async Task<int> CreateLeaveRequestAsync(CreateLeaveRequestDto request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@FromDate", request.FromDate.Date);
        param.Add("@ToDate", request.ToDate.Date);
        param.Add("@LeaveCode", request.LeaveCode);
        param.Add("@Reason", request.Reason);

        return await connection.QuerySingleAsync<int>(
            "dbo.sp_HRM_CreateLeaveRequest",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public Task<bool> ProcessLeaveRequestAsync(int leaveId, ProcessHrmRequestDto request)
        => ExecuteProcessRequestAsync("dbo.sp_HRM_ProcessLeaveRequest", "@LeaveId", leaveId, request);

    private async Task<IEnumerable<T>> QueryScopedTypesAsync<T>(string spName, string? scope, string? search)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@Scope", scope);
        param.Add("@Search", search);
        return await connection.QueryAsync<T>(spName, param, commandType: CommandType.StoredProcedure);
    }

    private async Task<IEnumerable<T>> QueryPeriodRequestsAsync<T>(
        string spName,
        string? periodMonth,
        int? branchId,
        string? status,
        string? search)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@PeriodMonth", periodMonth);
        param.Add("@BranchId", branchId);
        param.Add("@Status", status);
        param.Add("@Search", search);
        return await connection.QueryAsync<T>(spName, param, commandType: CommandType.StoredProcedure);
    }

    private async Task<bool> ExecuteProcessRequestAsync(string spName, string idParamName, int id, ProcessHrmRequestDto request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add(idParamName, id);
        param.Add("@Action", request.Action);
        param.Add("@ApproverName", string.IsNullOrWhiteSpace(request.ApproverName) ? "Quản lý" : request.ApproverName);
        param.Add("@Note", request.Note);

        var affected = await connection.QuerySingleAsync<int>(spName, param, commandType: CommandType.StoredProcedure);
        return affected > 0;
    }

    private async Task<bool> DeleteByIdAsync(string spName, string idParamName, int id)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add(idParamName, id);
        var affected = await connection.QuerySingleAsync<int>(spName, param, commandType: CommandType.StoredProcedure);
        return affected > 0;
    }

    public async Task<MobileAttendanceStateResponse> GetMobileAttendanceStateAsync(int employeeId, DateTime workDate)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@WorkDate", workDate.Date);

        using var multi = await connection.QueryMultipleAsync(
            "dbo.sp_HRM_GetMobileAttendanceState",
            param,
            commandType: CommandType.StoredProcedure);

        var summary = await multi.ReadSingleOrDefaultAsync<MobileAttendanceSummaryDto>();
        var history = (await multi.ReadAsync<MobileAttendanceHistoryItemDto>()).ToList();

        return new MobileAttendanceStateResponse
        {
            ServerNow = workDate,
            Summary = summary,
            History = history
        };
    }

    public async Task<bool> SaveEmployeeBiometricAsync(int employeeId, string? credentialId, string? publicKey)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@CredentialId", credentialId);
        param.Add("@PublicKey", publicKey);
        return await connection.QuerySingleAsync<bool>(
            "dbo.sp_HRM_SaveEmployeeBiometric",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> SaveEmployeeFaceAsync(int employeeId, string? faceDescriptorJson)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@FaceDescriptorJson", faceDescriptorJson);
        return await connection.QuerySingleAsync<bool>(
            "dbo.sp_HRM_SaveEmployeeFace",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<EmployeeFaceEntryDto>> GetOtherEmployeeFaceDescriptorsAsync(int excludeEmployeeId)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@ExcludeEmployeeId", excludeEmployeeId);
        return await connection.QueryAsync<EmployeeFaceEntryDto>(
            "dbo.sp_HRM_GetOtherEmployeeFaceDescriptors",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<EmployeeBiometricRecordDto?> GetEmployeeBiometricAsync(int employeeId, DateTime workDate)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@WorkDate", workDate.Date);
        return await connection.QuerySingleOrDefaultAsync<EmployeeBiometricRecordDto>(
            "dbo.sp_HRM_GetEmployeeBiometric",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<MobilePunchResultDto> MobilePunchAttendanceAsync(
        int employeeId,
        string punchType,
        DateTime workDate,
        DateTime punchTime,
        decimal? latitude,
        decimal? longitude,
        int? distanceMeters,
        string attendanceMethod = "MobileGpsFaceAi",
        string? noteSuffix = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@PunchType", punchType);
        param.Add("@WorkDate", workDate.Date);
        param.Add("@PunchTime", punchTime);
        param.Add("@Latitude", latitude);
        param.Add("@Longitude", longitude);
        param.Add("@DistanceMeters", distanceMeters);
        param.Add("@AttendanceMethod", attendanceMethod);
        param.Add("@NoteSuffix", noteSuffix);

        return await connection.QuerySingleAsync<MobilePunchResultDto>(
            "dbo.sp_HRM_MobilePunchAttendance",
            param,
            commandType: CommandType.StoredProcedure);
    }
}
