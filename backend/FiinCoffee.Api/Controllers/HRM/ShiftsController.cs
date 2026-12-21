using System.Security.Claims;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.HRM;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme)]
[Route("api/v1/[controller]")]
[Produces("application/json")]
public class ShiftsController : ControllerBase
{
    private readonly IShiftRepository _shiftRepository;
    private readonly ILockPasswordVerifier _lockPasswordVerifier;
    private readonly ILogger<ShiftsController> _logger;

    public ShiftsController(
        IShiftRepository shiftRepository,
        ILockPasswordVerifier lockPasswordVerifier,
        ILogger<ShiftsController> logger)
    {
        _shiftRepository = shiftRepository;
        _lockPasswordVerifier = lockPasswordVerifier;
        _logger = logger;
    }

    /// <summary>
    /// Lấy danh mục các mẫu ca làm việc đang hoạt động
    /// </summary>
    [HttpGet("templates")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<ShiftTemplateDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetTemplates()
    {
        var templates = await _shiftRepository.GetShiftTemplatesAsync();
        return Ok(ApiResponse<IEnumerable<ShiftTemplateDto>>.Ok(templates, "Lấy danh mục ca mẫu thành công"));
    }

    /// <summary>
    /// Thêm mới hoặc cập nhật một mẫu ca làm việc
    /// </summary>
    [HttpPost("templates")]
    [ProducesResponseType(typeof(ApiResponse<object>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> UpsertTemplate([FromBody] UpsertShiftTemplateRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.ShiftCode) || string.IsNullOrWhiteSpace(request.ShiftName))
        {
            return BadRequest(ApiResponse.Fail("Mã ca và tên ca không được để trống."));
        }

        try
        {
            var templateId = await _shiftRepository.UpsertShiftTemplateAsync(request);
            return Ok(ApiResponse<object>.Ok(new { templateId, request.ShiftCode }, "Lưu mẫu ca làm việc thành công"));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi lưu mẫu ca {ShiftCode}: {Message}", request.ShiftCode, ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Xóa mềm một mẫu ca làm việc (IsActive = 0)
    /// </summary>
    [HttpDelete("templates/{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> DeleteTemplate(int id)
    {
        var ok = await _shiftRepository.DeleteShiftTemplateAsync(id);
        return ok
            ? Ok(ApiResponse<bool>.Ok(true, "Đã xóa mẫu ca làm việc thành công"))
            : NotFound(ApiResponse.Fail("Không tìm thấy mẫu ca làm việc."));
    }

    /// <summary>
    /// Xuất ma trận lịch phân ca 7 ngày trong tuần phục vụ hiển thị & tải Excel
    /// </summary>
    [HttpGet("weekly-schedule")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<WeeklyScheduleMatrixRowDto>>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ExportWeeklySchedule(
        [FromQuery] int branchId,
        [FromQuery] DateTime startDate,
        [FromQuery] DateTime endDate,
        [FromQuery] string? currentUsername = null)
    {
        if (branchId <= 0)
        {
            return BadRequest(ApiResponse.Fail("Vui lòng chọn chi nhánh hợp lệ."));
        }

        if (endDate < startDate)
        {
            return BadRequest(ApiResponse.Fail("Ngày kết thúc không được nhỏ hơn ngày bắt đầu."));
        }

        var schedule = await _shiftRepository.ExportWeeklyScheduleAsync(branchId, startDate, endDate, currentUsername);
        return Ok(ApiResponse<IEnumerable<WeeklyScheduleMatrixRowDto>>.Ok(schedule, "Xuất lịch phân ca tuần thành công"));
    }

    /// <summary>
    /// Lấy trạng thái khóa lịch ca tuần của chi nhánh
    /// </summary>
    [HttpGet("week-status")]
    [ProducesResponseType(typeof(ApiResponse<ShiftScheduleWeekStatusDto?>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetWeekStatus(
        [FromQuery] int branchId,
        [FromQuery] DateTime? startDate)
    {
        if (branchId <= 0)
        {
            branchId = 1;
        }

        DateTime queryDate = (startDate.HasValue && startDate.Value >= new DateTime(1753, 1, 1))
            ? startDate.Value
            : DateTime.Today;

        var status = await _shiftRepository.GetShiftScheduleWeekStatusAsync(branchId, queryDate);
        return Ok(ApiResponse<ShiftScheduleWeekStatusDto?>.Ok(status, "Lấy trạng thái lịch ca tuần thành công"));
    }

    /// <summary>
    /// Chốt và khóa lịch phân ca tuần của chi nhánh
    /// </summary>
    [HttpPost("lock-week")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> LockWeek([FromBody] LockShiftScheduleRequest request)
    {
        var (isValid, pwdError) = await _lockPasswordVerifier.VerifyAsync(User, request.Password, request.LockedBy);
        if (!isValid)
        {
            return BadRequest(ApiResponse.Fail(pwdError ?? "Mật khẩu xác nhận không chính xác."));
        }

        if (request.BranchId <= 0) request.BranchId = 1;
        string lockedBy = string.IsNullOrWhiteSpace(request.LockedBy)
            ? (User.Identity?.Name ?? "manager")
            : request.LockedBy.Trim();

        try
        {
            var success = await _shiftRepository.LockShiftScheduleAsync(request.BranchId, request.StartDate, lockedBy);
            return Ok(ApiResponse<bool>.Ok(success, $"Đã khóa lịch phân ca tuần bắt đầu {request.StartDate:dd/MM/yyyy} thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Mở khóa lịch phân ca tuần của chi nhánh
    /// </summary>
    [HttpPost("unlock-week")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> UnlockWeek([FromBody] UnlockShiftScheduleRequest request)
    {
        var (isValid, pwdError) = await _lockPasswordVerifier.VerifyAsync(User, request.Password, request.UnlockedBy);
        if (!isValid)
        {
            return BadRequest(ApiResponse.Fail(pwdError ?? "Mật khẩu xác nhận không chính xác."));
        }

        if (string.IsNullOrWhiteSpace(request.UnlockReason) || request.UnlockReason.Trim().Length < 5)
        {
            return BadRequest(ApiResponse.Fail("Vui lòng nhập lý do mở khóa (tối thiểu 5 ký tự)."));
        }

        if (request.BranchId <= 0) request.BranchId = 1;

        try
        {
            var success = await _shiftRepository.UnlockShiftScheduleAsync(request.BranchId, request.StartDate);
            return Ok(ApiResponse<bool>.Ok(success, $"Đã mở khóa lịch phân ca tuần bắt đầu {request.StartDate:dd/MM/yyyy} thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Lấy danh sách phân ca thực tế theo tuần từ dbo.ShiftAssignments (tự động khóa phạm vi theo cấp duyệt)
    /// </summary>
    [HttpGet("assignments")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<ShiftAssignmentDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAssignments(
        [FromQuery] int? branchId,
        [FromQuery] DateTime startDate,
        [FromQuery] DateTime endDate,
        [FromQuery] int? employeeId = null,
        [FromQuery] string? status = null)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();
        int? scopedBranchId = myLevel <= 3 && myBranchId.HasValue ? myBranchId.Value : branchId;
        int? scopedEmployeeId = myLevel <= 2 && myEmpId.HasValue ? myEmpId.Value : employeeId;

        var list = await _shiftRepository.GetWeekShiftAssignmentsAsync(
            scopedBranchId, startDate, endDate, scopedEmployeeId, status);
        return Ok(ApiResponse<IEnumerable<ShiftAssignmentDto>>.Ok(list, "Lấy danh sách phân ca tuần thành công"));
    }

    /// <summary>
    /// Lưu hoặc cập nhật phân ca làm việc cho nhân viên theo ngày vào dbo.ShiftAssignments.
    /// Nhân viên cấp &lt;= 2 chỉ được tự đăng ký cho chính mình ở trạng thái 'pending' chờ duyệt.
    /// </summary>
    [HttpPost("assignments")]
    [ProducesResponseType(typeof(ApiResponse<ShiftAssignmentDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> SaveAssignment([FromBody] SaveShiftAssignmentRequest request)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();

        if (myLevel <= 2)
        {
            if (!myEmpId.HasValue || myEmpId.Value <= 0)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    ApiResponse.Fail("Tài khoản chưa liên kết hồ sơ nhân sự nên không thể đăng ký ca làm."));
            }

            request.EmployeeId = myEmpId.Value;
            request.BranchId = myBranchId ?? request.BranchId;
            request.RegisteredBy = "employee";
            request.Status = "pending";
        }
        else
        {
            if (request.EmployeeId <= 0)
            {
                return BadRequest(ApiResponse.Fail("EmployeeId không hợp lệ."));
            }

            if (myLevel == 3 && myBranchId.HasValue)
            {
                request.BranchId = myBranchId.Value;
            }

            request.RegisteredBy = string.IsNullOrWhiteSpace(request.RegisteredBy) ? "manager" : request.RegisteredBy;
            request.Status = string.IsNullOrWhiteSpace(request.Status) ? "scheduled" : request.Status;
        }

        try
        {
            var saved = await _shiftRepository.SaveShiftAssignmentAsync(request);
            string msg = saved.Status == "pending"
                ? "Đã gửi đăng ký ca làm việc (chờ cấp trên duyệt)."
                : "Lưu phân ca làm việc thành công";
            return Ok(ApiResponse<ShiftAssignmentDto>.Ok(saved, msg));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi lưu phân ca: {Message}", ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Hủy/xóa phân ca làm việc khỏi dbo.ShiftAssignments
    /// </summary>
    [HttpDelete("assignments/{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> RemoveAssignment([FromRoute] int id)
    {
        var (myLevel, myEmpId, _) = GetCallerScope();
        bool isSelfOnly = myLevel <= 2;

        try
        {
            var removed = await _shiftRepository.RemoveShiftAssignmentAsync(id, myEmpId, isSelfOnly);
            return Ok(ApiResponse<bool>.Ok(removed, "Đã hủy phân ca thành công"));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi hủy phân ca {Id}: {Message}", id, ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Cấp quản lý (&gt;= 3) phê duyệt hoặc từ chối đơn đăng ký ca làm của nhân viên
    /// </summary>
    [HttpPost("assignments/{id:int}/review")]
    [ProducesResponseType(typeof(ApiResponse<ShiftAssignmentDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ReviewAssignment(
        [FromRoute] int id,
        [FromBody] ReviewShiftAssignmentRequest request)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();
        if (myLevel < 3)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                ApiResponse.Fail("Chỉ quản lý cửa hàng trở lên (Cấp >= 3) mới có quyền duyệt đăng ký ca làm."));
        }

        int? scopedBranchId = myLevel == 3 ? myBranchId : null;

        try
        {
            var reviewed = await _shiftRepository.ReviewShiftAssignmentAsync(
                id,
                request.Decision,
                myEmpId,
                request.ReviewNote,
                scopedBranchId);

            string msg = reviewed.Status == "scheduled"
                ? "Đã phê duyệt ca làm việc và đưa vào lịch chính thức."
                : "Đã từ chối đăng ký ca làm việc.";
            return Ok(ApiResponse<ShiftAssignmentDto>.Ok(reviewed, msg));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi duyệt phân ca {Id}: {Message}", id, ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Áp dụng mẫu lịch 7 ngày của tuần đang chọn cho toàn bộ các tuần còn lại trong tháng
    /// </summary>
    [HttpPost("apply-month")]
    [ProducesResponseType(typeof(ApiResponse<ApplyWeekToMonthResultDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ApplyWeekToMonth([FromBody] ApplyWeekToMonthRequest request)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();
        bool isSelfOnly = myLevel <= 2;

        if (isSelfOnly && (!myEmpId.HasValue || myEmpId.Value <= 0))
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                ApiResponse.Fail("Tài khoản chưa liên kết hồ sơ nhân sự nên không thể áp dụng lịch cả tháng."));
        }

        int? targetEmpId = isSelfOnly ? myEmpId : request.EmployeeId;
        int? targetBranchId = myLevel <= 3 && myBranchId.HasValue ? myBranchId : request.BranchId;
        string registeredBy = isSelfOnly ? "employee" : "manager";
        string status = isSelfOnly ? "pending" : "scheduled";

        try
        {
            var result = await _shiftRepository.ApplyWeekPatternToMonthAsync(
                request.SourceWeekStart,
                targetEmpId,
                targetBranchId,
                registeredBy,
                status,
                isSelfOnly);

            string msg = result.AppliedCount > 0
                ? (isSelfOnly
                    ? $"Đã áp dụng mẫu lịch sang {result.AppliedCount} ngày còn lại trong tháng (chờ quản lý duyệt)."
                    : $"Đã áp dụng lịch cả tháng cho {result.AppliedCount} lượt ca (bỏ qua {result.SkippedCount} ngày đã khóa/nghỉ phép).")
                : "Không có ngày mới nào cần áp dụng trong phần còn lại của tháng.";

            return Ok(ApiResponse<ApplyWeekToMonthResultDto>.Ok(result, msg));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi áp dụng lịch cả tháng: {Message}", ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Kích hoạt hoặc kiểm tra kế thừa lịch tuần trước cho nhân viên quên đăng ký (không cần duyệt)
    /// </summary>
    [HttpPost("auto-carryover")]
    [ProducesResponseType(typeof(ApiResponse<AutoCarryoverResultDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> TriggerAutoCarryover(
        [FromQuery] DateTime? targetWeekStart = null,
        [FromQuery] bool force = false)
    {
        var (myLevel, _, _) = GetCallerScope();
        if (myLevel < 3)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                ApiResponse.Fail("Chỉ quản lý trở lên (Cấp >= 3) mới có quyền kích hoạt kế thừa lịch tuần."));
        }

        var monday = targetWeekStart.HasValue
            ? targetWeekStart.Value.Date
            : ShiftAutoCarryoverWorker.GetCurrentVietnamMonday();

        try
        {
            var res = await _shiftRepository.AutoCarryoverWeeklyShiftsAsync(monday, "manual", force);
            string msg = res.AlreadyRan && !force
                ? $"Tuần {res.TargetWeekStart} đã chạy kế thừa tự động trước đó ({res.CopiedAssignments} ca / {res.AffectedEmployees} nhân sự)."
                : $"Đã kế thừa {res.CopiedAssignments} ca tự động cho {res.AffectedEmployees} nhân sự quên đăng ký tuần {res.TargetWeekStart}.";
            return Ok(ApiResponse<AutoCarryoverResultDto>.Ok(res, msg));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi chạy kế thừa lịch tuần: {Message}", ex.Message);
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Lấy danh sách nhân sự áp dụng ca Hành chính cố định (HC26 / HC27)
    /// </summary>
    [HttpGet("fixed-office")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<FixedOfficeEmployeeDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetFixedOfficeEmployees([FromQuery] int? branchId = null)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();
        int? scopedEmp = myLevel <= 2 ? myEmpId : null;
        int? scopedBranch = myLevel == 3 ? myBranchId : branchId;

        var list = await _shiftRepository.GetFixedOfficeEmployeesAsync(scopedBranch, scopedEmp);
        return Ok(ApiResponse<IEnumerable<FixedOfficeEmployeeDto>>.Ok(list, "Lấy danh sách nhân sự ca hành chính cố định thành công"));
    }

    /// <summary>
    /// Đổi khung ca Hành chính cố định (HC26 / HC27) cho nhân sự khối Quản lý / Văn phòng / Admin
    /// </summary>
    [HttpPut("fixed-office/{employeeId:int}")]
    [ProducesResponseType(typeof(ApiResponse<FixedOfficeEmployeeDto?>), StatusCodes.Status200OK)]
    public async Task<IActionResult> SetEmployeeFixedShift(
        [FromRoute] int employeeId,
        [FromBody] SetEmployeeFixedShiftRequest request)
    {
        var (myLevel, _, _) = GetCallerScope();
        if (myLevel < 3)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                ApiResponse.Fail("Chỉ quản lý/HR trở lên mới có quyền cập nhật chế độ ca hành chính cố định."));
        }

        try
        {
            var updated = await _shiftRepository.SetEmployeeFixedShiftAsync(employeeId, request.FixedShiftCode);
            return Ok(ApiResponse<FixedOfficeEmployeeDto?>.Ok(updated, $"Đã cập nhật chế độ ca cố định sang {request.FixedShiftCode}."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Đồng bộ ca Hành chính cố định (HC26 / HC27) vào ShiftAssignments cho kỳ Chấm công / Bảng lương
    /// </summary>
    [HttpPost("fixed-office/sync")]
    [ProducesResponseType(typeof(ApiResponse<object>), StatusCodes.Status200OK)]
    public async Task<IActionResult> SyncFixedOfficeSchedule([FromBody] SyncFixedOfficeRequest request)
    {
        var (myLevel, _, _) = GetCallerScope();
        if (myLevel < 3)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                ApiResponse.Fail("Chỉ quản lý/HR trở lên mới có quyền đồng bộ lịch hành chính cố định."));
        }

        if (request.EndDate < request.StartDate)
        {
            return BadRequest(ApiResponse.Fail("Ngày kết thúc không được nhỏ hơn ngày bắt đầu."));
        }

        try
        {
            var synced = await _shiftRepository.SyncFixedOfficeScheduleAsync(request.StartDate, request.EndDate, request.EmployeeId);
            return Ok(ApiResponse<object>.Ok(new { syncedCount = synced }, $"Đã đồng bộ {synced} lượt ca Hành chính cố định vào lịch công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Lấy lớp phủ Nghỉ phép, Tăng ca (OT), Bù công đã duyệt trong tuần để hiển thị trực tiếp lên Lịch phân ca
    /// </summary>
    [HttpGet("week-overlays")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<ScheduleOverlayDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetWeekOverlays(
        [FromQuery] DateTime startDate,
        [FromQuery] DateTime endDate,
        [FromQuery] int? branchId = null,
        [FromQuery] int? employeeId = null)
    {
        var (myLevel, myEmpId, myBranchId) = GetCallerScope();
        int? scopedBranchId = myLevel <= 3 && myBranchId.HasValue ? myBranchId.Value : branchId;
        int? scopedEmployeeId = myLevel <= 2 && myEmpId.HasValue ? myEmpId.Value : employeeId;

        var list = await _shiftRepository.GetWeekScheduleOverlaysAsync(startDate, endDate, scopedBranchId, scopedEmployeeId);
        return Ok(ApiResponse<IEnumerable<ScheduleOverlayDto>>.Ok(list, "Lấy lớp phủ nghỉ phép, tăng ca, bù công thành công"));
    }

    private (byte Level, int? EmployeeId, int? BranchId) GetCallerScope()
    {
        byte.TryParse(User.FindFirstValue("hierarchy_level"), out var lvl);

        if (User.IsInRole("Admin") || User.IsInRole("SuperAdmin"))
        {
            if (lvl < 5) lvl = 5;
        }
        else if (User.IsInRole("HRManager"))
        {
            if (lvl < 4) lvl = 4;
        }
        else if (lvl <= 0)
        {
            lvl = 1;
        }

        int? empId = int.TryParse(User.FindFirstValue("employee_id"), out var eid) ? eid : null;
        int? branchId = int.TryParse(User.FindFirstValue("branch_id"), out var bid) ? bid : null;
        return (lvl, empId, branchId);
    }
}
