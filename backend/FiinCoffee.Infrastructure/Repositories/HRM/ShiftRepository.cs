using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.HRM;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

/// <summary>
/// Kho dữ liệu Mẫu ca, Lịch phân ca tuần & Phân ca thực tế (HRM)
/// </summary>
public class ShiftRepository : BaseRepository, IShiftRepository
{
    public ShiftRepository(IDbConnectionFactory connectionFactory)
        : base(connectionFactory) { }

    public async Task<int> UpsertShiftTemplateAsync(UpsertShiftTemplateRequest request)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@TemplateId", request.TemplateId, dbType: DbType.Int32, direction: ParameterDirection.InputOutput);
        parameters.Add("@ShiftCode", request.ShiftCode.Trim());
        parameters.Add("@ShiftName", request.ShiftName.Trim());
        parameters.Add("@StartTime", request.StartTime);
        parameters.Add("@EndTime", request.EndTime);
        parameters.Add("@BreakMinutes", request.BreakMinutes);
        parameters.Add("@StandardHours", request.StandardHours);
        parameters.Add("@ColorCode", request.ColorCode);
        parameters.Add("@IsActive", request.IsActive);
        parameters.Add("@ShiftScope", string.IsNullOrWhiteSpace(request.ShiftScope) ? "full_time_branch" : request.ShiftScope.Trim());
        parameters.Add("@FixedDaysOfWeek", string.IsNullOrWhiteSpace(request.FixedDaysOfWeek) ? null : request.FixedDaysOfWeek.Trim());
        parameters.Add("@SaturdayEndTime", request.SaturdayEndTime);
        parameters.Add("@SaturdayHours", request.SaturdayHours);

        await connection.ExecuteAsync(
            "dbo.sp_HRM_UpsertShiftTemplate",
            parameters,
            commandType: CommandType.StoredProcedure);

        return parameters.Get<int>("@TemplateId");
    }

    public async Task<IEnumerable<ShiftTemplateDto>> GetShiftTemplatesAsync()
    {
        using var connection = CreateConnection();
        const string sql = @"
            SELECT 
                TemplateId, ShiftCode, ShiftName, StartTime, EndTime, 
                BreakMinutes, StandardHours, ColorCode, IsActive,
                ISNULL(ShiftScope, 'full_time_branch') AS ShiftScope,
                FixedDaysOfWeek, SaturdayEndTime, SaturdayHours, CreatedAt
            FROM dbo.ShiftTemplates
            WHERE IsActive = 1
            ORDER BY
                CASE ISNULL(ShiftScope, 'full_time_branch')
                    WHEN 'full_time_branch' THEN 1
                    WHEN 'part_time' THEN 2
                    ELSE 3
                END,
                StartTime,
                ShiftCode";

        return await connection.QueryAsync<ShiftTemplateDto>(sql);
    }

    public async Task<bool> DeleteShiftTemplateAsync(int templateId)
    {
        using var connection = CreateConnection();
        var affected = await connection.ExecuteAsync(
            "UPDATE dbo.ShiftTemplates SET IsActive = 0 WHERE TemplateId = @TemplateId",
            new { TemplateId = templateId });
        return affected > 0;
    }

    public async Task<IEnumerable<WeeklyScheduleMatrixRowDto>> ExportWeeklyScheduleAsync(
        int branchId,
        DateTime startDate,
        DateTime endDate,
        string? currentUsername = null)
    {
        using var connection = CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("@BranchId", branchId);
        parameters.Add("@StartDate", startDate.Date);
        parameters.Add("@EndDate", endDate.Date);
        parameters.Add("@CurrentUsername", NormalizeSearch(currentUsername));

        return await connection.QueryAsync<WeeklyScheduleMatrixRowDto>(
            "dbo.sp_HRM_ExportWeeklySchedule",
            parameters,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<ShiftScheduleWeekStatusDto?> GetShiftScheduleWeekStatusAsync(int branchId, DateTime startDate)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@StartDate", ClampSqlDate(startDate));

        return await connection.QuerySingleOrDefaultAsync<ShiftScheduleWeekStatusDto>(
            "dbo.sp_HRM_GetShiftScheduleWeekStatus",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> LockShiftScheduleAsync(int branchId, DateTime startDate, string lockedBy)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@StartDate", ClampSqlDate(startDate));
        param.Add("@LockedBy", lockedBy);

        await connection.ExecuteAsync(
            "dbo.sp_HRM_LockShiftSchedule",
            param,
            commandType: CommandType.StoredProcedure);
        return true;
    }

    public async Task<bool> UnlockShiftScheduleAsync(int branchId, DateTime startDate)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId);
        param.Add("@StartDate", ClampSqlDate(startDate));

        await connection.ExecuteAsync(
            "dbo.sp_HRM_UnlockShiftSchedule",
            param,
            commandType: CommandType.StoredProcedure);
        return true;
    }

    public async Task<IEnumerable<ShiftAssignmentDto>> GetWeekShiftAssignmentsAsync(
        int? branchId,
        DateTime startDate,
        DateTime endDate,
        int? employeeId = null,
        string? status = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@StartDate", startDate.Date);
        param.Add("@EndDate", endDate.Date);
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);
        param.Add("@Status", string.IsNullOrWhiteSpace(status) || status == "all" ? null : status.Trim().ToLowerInvariant());

        return await connection.QueryAsync<ShiftAssignmentDto>(
            "dbo.sp_HRM_GetWeekShiftAssignments",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<ShiftAssignmentDto> SaveShiftAssignmentAsync(SaveShiftAssignmentRequest request)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", request.EmployeeId);
        param.Add("@WorkDate", request.WorkDate.Date);
        param.Add("@ShiftCode", request.ShiftCode);
        param.Add("@TemplateId", request.TemplateId);
        param.Add("@BranchId", request.BranchId <= 0 ? null : request.BranchId);
        param.Add("@RegisteredBy", request.RegisteredBy ?? "manager");
        param.Add("@Status", request.Status ?? "scheduled");
        param.Add("@Note", request.Note);

        return await connection.QuerySingleAsync<ShiftAssignmentDto>(
            "dbo.sp_HRM_SaveShiftAssignment",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> RemoveShiftAssignmentAsync(
        int assignmentId,
        int? callerEmployeeId = null,
        bool isSelfOnly = false)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@AssignmentId", assignmentId);
        param.Add("@CallerEmployeeId", callerEmployeeId <= 0 ? null : callerEmployeeId);
        param.Add("@IsSelfOnly", isSelfOnly);

        var removed = await connection.QuerySingleOrDefaultAsync<int>(
            "dbo.sp_HRM_RemoveShiftAssignment",
            param,
            commandType: CommandType.StoredProcedure);
        return removed > 0;
    }

    public async Task<ShiftAssignmentDto> ReviewShiftAssignmentAsync(
        int assignmentId,
        string decision,
        int? reviewerEmployeeId,
        string? reviewNote,
        int? scopedBranchId = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@AssignmentId", assignmentId);
        param.Add("@Decision", decision);
        param.Add("@ReviewerEmployeeId", reviewerEmployeeId <= 0 ? null : reviewerEmployeeId);
        param.Add("@ReviewNote", reviewNote);
        param.Add("@ScopedBranchId", scopedBranchId <= 0 ? null : scopedBranchId);

        return await connection.QuerySingleAsync<ShiftAssignmentDto>(
            "dbo.sp_HRM_ReviewShiftAssignment",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<ApplyWeekToMonthResultDto> ApplyWeekPatternToMonthAsync(
        DateTime sourceWeekStart,
        int? employeeId,
        int? branchId,
        string registeredBy,
        string status,
        bool isSelfOnly)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@SourceWeekStart", ClampSqlDate(sourceWeekStart));
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@RegisteredBy", registeredBy);
        param.Add("@Status", status);
        param.Add("@IsSelfOnly", isSelfOnly);

        return await connection.QuerySingleAsync<ApplyWeekToMonthResultDto>(
            "dbo.sp_HRM_ApplyWeekPatternToMonth",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<AutoCarryoverResultDto> AutoCarryoverWeeklyShiftsAsync(
        DateTime targetWeekStart,
        string triggerSource = "worker",
        bool force = false)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@TargetWeekStart", ClampSqlDate(targetWeekStart));
        param.Add("@TriggerSource", triggerSource);
        param.Add("@Force", force);

        return await connection.QuerySingleAsync<AutoCarryoverResultDto>(
            "dbo.sp_HRM_AutoCarryoverWeeklyShifts",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<FixedOfficeEmployeeDto>> GetFixedOfficeEmployeesAsync(
        int? branchId = null,
        int? employeeId = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);

        return await connection.QueryAsync<FixedOfficeEmployeeDto>(
            "dbo.sp_HRM_GetFixedOfficeEmployees",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<FixedOfficeEmployeeDto?> SetEmployeeFixedShiftAsync(int employeeId, string fixedShiftCode)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@EmployeeId", employeeId);
        param.Add("@FixedShiftCode", fixedShiftCode);

        return await connection.QuerySingleOrDefaultAsync<FixedOfficeEmployeeDto>(
            "dbo.sp_HRM_SetEmployeeFixedShift",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<int> SyncFixedOfficeScheduleAsync(DateTime startDate, DateTime endDate, int? employeeId = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@StartDate", ClampSqlDate(startDate));
        param.Add("@EndDate", ClampSqlDate(endDate));
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);

        return await connection.QuerySingleOrDefaultAsync<int>(
            "dbo.sp_HRM_SyncFixedOfficeSchedule",
            param,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<ScheduleOverlayDto>> GetWeekScheduleOverlaysAsync(
        DateTime startDate,
        DateTime endDate,
        int? branchId = null,
        int? employeeId = null)
    {
        using var connection = CreateConnection();
        var param = new DynamicParameters();
        param.Add("@StartDate", ClampSqlDate(startDate));
        param.Add("@EndDate", ClampSqlDate(endDate));
        param.Add("@BranchId", branchId <= 0 ? null : branchId);
        param.Add("@EmployeeId", employeeId <= 0 ? null : employeeId);

        return await connection.QueryAsync<ScheduleOverlayDto>(
            "dbo.sp_HRM_GetWeekScheduleOverlays",
            param,
            commandType: CommandType.StoredProcedure);
    }

    private static DateTime ClampSqlDate(DateTime date)
        => date < new DateTime(1753, 1, 1) ? DateTime.Today : date.Date;
}
