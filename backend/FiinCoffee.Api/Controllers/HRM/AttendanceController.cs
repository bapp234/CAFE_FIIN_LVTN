using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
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
public class AttendanceController : ControllerBase
{
    private readonly IAttendanceRepository _attendanceRepository;
    private readonly ILockPasswordVerifier _lockPasswordVerifier;
    private readonly PosAttendanceTokenStore _posTokenStore;
    private readonly ILogger<AttendanceController> _logger;

    private const int FaceDescriptorLength = 128;
    private const double FaceMatchThreshold = 0.50;
    private const double FaceDuplicateThreshold = 0.48;

    // Anti-replay challenge ngắn hạn (3 phút) cho WebAuthn Face ID / Vân tay
    private static readonly ConcurrentDictionary<int, (string Challenge, DateTime ExpiresUtc)> _webAuthnChallenges = new();

    public AttendanceController(
        IAttendanceRepository attendanceRepository,
        ILockPasswordVerifier lockPasswordVerifier,
        PosAttendanceTokenStore posTokenStore,
        ILogger<AttendanceController> logger)
    {
        _attendanceRepository = attendanceRepository;
        _lockPasswordVerifier = lockPasswordVerifier;
        _posTokenStore = posTokenStore;
        _logger = logger;
    }

    /// <summary>
    /// Lấy danh sách đối soát chấm công ngày và 4 thẻ thống kê KPI chuẩn DevExtreme
    /// </summary>
    [HttpGet("monitor")]
    [ProducesResponseType(typeof(ApiResponse<DailyAttendanceMonitorResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetDailyMonitor(
        [FromQuery] DateTime? workDate = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        [FromQuery] string? currentUsername = null)
    {
        var result = await _attendanceRepository.GetDailyAttendanceMonitorAsync(workDate, branchId, status, search, currentUsername);
        return Ok(ApiResponse<DailyAttendanceMonitorResponse>.Ok(result, "Lấy dữ liệu chấm công ngày thành công"));
    }

    /// <summary>
    /// Xuất dữ liệu báo cáo chấm công tổng hợp theo khoảng thời gian
    /// </summary>
    [HttpGet("report")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<AttendanceReportItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ExportReport(
        [FromQuery] DateTime fromDate,
        [FromQuery] DateTime toDate,
        [FromQuery] int? branchId = null,
        [FromQuery] string? currentUsername = null)
    {
        if (toDate < fromDate)
        {
            return BadRequest(ApiResponse.Fail("Ngày kết thúc không được nhỏ hơn ngày bắt đầu."));
        }

        var report = await _attendanceRepository.ExportAttendanceReportAsync(fromDate, toDate, branchId, currentUsername);
        return Ok(ApiResponse<IEnumerable<AttendanceReportItemDto>>.Ok(report, "Xuất báo cáo chấm công thành công"));
    }

    /// <summary>
    /// Lấy bảng tổng hợp công tháng theo quy tắc chuẩn hóa giờ ca + OT duyệt + nghỉ phép duyệt
    /// </summary>
    [HttpGet("monthly-summary")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<AttendanceMonthlySummaryItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMonthlySummary(
        [FromQuery] string periodMonth,
        [FromQuery] int? branchId = null,
        [FromQuery] string? search = null)
    {
        if (string.IsNullOrWhiteSpace(periodMonth) ||
            !System.Text.RegularExpressions.Regex.IsMatch(periodMonth.Trim(), @"^\d{4}-\d{2}$"))
        {
            return BadRequest(ApiResponse.Fail("Kỳ tháng (periodMonth) phải có định dạng YYYY-MM."));
        }

        var items = await _attendanceRepository.GetAttendanceMonthlySummaryAsync(periodMonth.Trim(), branchId, search);
        return Ok(ApiResponse<IEnumerable<AttendanceMonthlySummaryItemDto>>.Ok(items, "Lấy bảng tổng hợp công tháng thành công"));
    }

    /// <summary>
    /// Lấy trạng thái chốt khóa bảng công tháng của chi nhánh
    /// </summary>
    [HttpGet("period-status")]
    [ProducesResponseType(typeof(ApiResponse<AttendancePeriodStatusDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPeriodStatus(
        [FromQuery] int? branchId,
        [FromQuery] string periodMonth)
    {
        if (string.IsNullOrWhiteSpace(periodMonth))
        {
            return BadRequest(ApiResponse.Fail("Kỳ tháng (periodMonth) không được để trống."));
        }

        var status = await _attendanceRepository.GetAttendancePeriodStatusAsync(branchId, periodMonth.Trim());
        return Ok(ApiResponse<AttendancePeriodStatusDto?>.Ok(status, "Lấy trạng thái kỳ công thành công"));
    }

    /// <summary>
    /// Chốt và khóa bảng công tháng
    /// </summary>
    [HttpPost("lock-period")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> LockPeriod([FromBody] LockAttendancePeriodRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.PeriodMonth))
        {
            return BadRequest(ApiResponse.Fail("Kỳ tháng (periodMonth) không được để trống."));
        }

        var (isValid, pwdError) = await _lockPasswordVerifier.VerifyAsync(User, request.Password, request.LockedBy);
        if (!isValid)
        {
            return BadRequest(ApiResponse.Fail(pwdError ?? "Mật khẩu xác nhận không chính xác."));
        }

        string lockedBy = string.IsNullOrWhiteSpace(request.LockedBy) 
            ? (User.Identity?.Name ?? "hr_admin") 
            : request.LockedBy.Trim();

        try
        {
            var success = await _attendanceRepository.LockAttendancePeriodAsync(request.BranchId, request.PeriodMonth.Trim(), lockedBy);
            return Ok(ApiResponse<bool>.Ok(success, $"Đã chốt và khóa bảng công tháng {request.PeriodMonth} thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Mở khóa bảng công tháng (xác thực mật khẩu và lý do mở khóa)
    /// </summary>
    [HttpPost("unlock-period")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> UnlockPeriod([FromBody] UnlockAttendancePeriodRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.PeriodMonth))
        {
            return BadRequest(ApiResponse.Fail("Kỳ tháng (periodMonth) không được để trống."));
        }
        var (isValid, pwdError) = await _lockPasswordVerifier.VerifyAsync(User, request.UnlockPassword, request.UnlockedBy);
        if (!isValid)
        {
            return BadRequest(ApiResponse.Fail(pwdError ?? "Mật khẩu xác nhận không chính xác."));
        }
        if (string.IsNullOrWhiteSpace(request.UnlockReason) || request.UnlockReason.Trim().Length < 5)
        {
            return BadRequest(ApiResponse.Fail("Vui lòng nhập lý do mở khóa (tối thiểu 5 ký tự)."));
        }

        string unlockedBy = string.IsNullOrWhiteSpace(request.UnlockedBy)
            ? (User.Identity?.Name ?? "hr_admin")
            : request.UnlockedBy.Trim();

        string? clientIp = HttpContext.Connection.RemoteIpAddress?.ToString();

        try
        {
            var success = await _attendanceRepository.UnlockAttendancePeriodAsync(
                request.BranchId,
                request.PeriodMonth.Trim(),
                "__VERIFIED_BY_API__",
                request.UnlockReason.Trim(),
                unlockedBy,
                clientIp
            );
            return Ok(ApiResponse<bool>.Ok(success, $"Đã mở khóa bảng công tháng {request.PeriodMonth} thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("overtime-types")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<OvertimeTypeDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetOvertimeTypes([FromQuery] string? scope = null, [FromQuery] string? search = null)
    {
        var items = await _attendanceRepository.GetOvertimeTypesAsync(scope, search);
        return Ok(ApiResponse<IEnumerable<OvertimeTypeDto>>.Ok(items, "Lấy danh mục mã tăng ca thành công"));
    }

    [HttpPost("overtime-types")]
    [ProducesResponseType(typeof(ApiResponse<int>), StatusCodes.Status200OK)]
    public async Task<IActionResult> SaveOvertimeType([FromBody] SaveOvertimeTypeRequest request)
    {
        try
        {
            var id = await _attendanceRepository.SaveOvertimeTypeAsync(request);
            return Ok(ApiResponse<int>.Ok(id, "Lưu mã tăng ca thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("overtime-types/{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> DeleteOvertimeType(int id)
    {
        var deleted = await _attendanceRepository.DeleteOvertimeTypeAsync(id);
        return deleted
            ? Ok(ApiResponse<bool>.Ok(true, "Đã xóa mã tăng ca"))
            : NotFound(ApiResponse.Fail("Không tìm thấy mã tăng ca cần xóa."));
    }

    [HttpGet("leave-types")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<LeaveTypeDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetLeaveTypes([FromQuery] string? scope = null, [FromQuery] string? search = null)
    {
        var items = await _attendanceRepository.GetLeaveTypesAsync(scope, search);
        return Ok(ApiResponse<IEnumerable<LeaveTypeDto>>.Ok(items, "Lấy danh mục mã nghỉ phép thành công"));
    }

    [HttpPost("leave-types")]
    [ProducesResponseType(typeof(ApiResponse<int>), StatusCodes.Status200OK)]
    public async Task<IActionResult> SaveLeaveType([FromBody] SaveLeaveTypeRequest request)
    {
        try
        {
            var id = await _attendanceRepository.SaveLeaveTypeAsync(request);
            return Ok(ApiResponse<int>.Ok(id, "Lưu mã nghỉ phép thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("leave-types/{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> DeleteLeaveType(int id)
    {
        var deleted = await _attendanceRepository.DeleteLeaveTypeAsync(id);
        return deleted
            ? Ok(ApiResponse<bool>.Ok(true, "Đã xóa mã nghỉ phép"))
            : NotFound(ApiResponse.Fail("Không tìm thấy mã nghỉ phép cần xóa."));
    }

    [HttpGet("holidays")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<HolidayItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetHolidays([FromQuery] int? year = null)
    {
        var items = await _attendanceRepository.GetHolidaysByYearAsync(year);
        return Ok(ApiResponse<IEnumerable<HolidayItemDto>>.Ok(items, "Lấy danh sách ngày lễ thành công"));
    }

    // =========================================================================
    // PHÂN HỆ ĐƠN TỪ (TĂNG CA | BÙ CÔNG | NGHỈ PHÉP)
    // =========================================================================

    [HttpGet("overtime-requests")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<OvertimeRequestItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetOvertimeRequests(
        [FromQuery] string? periodMonth = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null)
    {
        var items = await _attendanceRepository.GetOvertimeRequestsAsync(periodMonth, branchId, status, search);
        return Ok(ApiResponse<IEnumerable<OvertimeRequestItemDto>>.Ok(items, "Lấy danh sách đơn xin tăng ca thành công"));
    }

    [HttpPost("overtime-requests")]
    [ProducesResponseType(typeof(ApiResponse<int>), StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateOvertimeRequest([FromBody] CreateOvertimeRequestDto request)
    {
        try
        {
            var id = await _attendanceRepository.CreateOvertimeRequestAsync(request);
            return Ok(ApiResponse<int>.Ok(id, "Tạo đơn xin tăng ca thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("overtime-requests/{id:int}/process")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ProcessOvertimeRequest(int id, [FromBody] ProcessHrmRequestDto request)
    {
        try
        {
            var ok = await _attendanceRepository.ProcessOvertimeRequestAsync(id, request);
            return Ok(ApiResponse<bool>.Ok(ok, "Cập nhật trạng thái đơn tăng ca thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("correction-requests")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<AttendanceCorrectionRequestItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCorrectionRequests(
        [FromQuery] string? periodMonth = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null)
    {
        var items = await _attendanceRepository.GetAttendanceCorrectionRequestsAsync(periodMonth, branchId, status, search);
        return Ok(ApiResponse<IEnumerable<AttendanceCorrectionRequestItemDto>>.Ok(items, "Lấy danh sách đơn bù công thành công"));
    }

    [HttpPost("correction-requests")]
    [ProducesResponseType(typeof(ApiResponse<int>), StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateCorrectionRequest([FromBody] CreateAttendanceCorrectionRequestDto request)
    {
        try
        {
            var id = await _attendanceRepository.CreateAttendanceCorrectionRequestAsync(request);
            return Ok(ApiResponse<int>.Ok(id, "Tạo đơn bù công thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("correction-requests/{id:int}/process")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ProcessCorrectionRequest(int id, [FromBody] ProcessHrmRequestDto request)
    {
        try
        {
            var ok = await _attendanceRepository.ProcessAttendanceCorrectionRequestAsync(id, request);
            return Ok(ApiResponse<bool>.Ok(ok, "Cập nhật trạng thái đơn bù công thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("leave-requests")]
    [ProducesResponseType(typeof(ApiResponse<IEnumerable<LeaveRequestItemDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetLeaveRequests(
        [FromQuery] string? periodMonth = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null)
    {
        var items = await _attendanceRepository.GetLeaveRequestsAsync(periodMonth, branchId, status, search);
        return Ok(ApiResponse<IEnumerable<LeaveRequestItemDto>>.Ok(items, "Lấy danh sách đơn xin nghỉ phép thành công"));
    }

    [HttpPost("leave-requests")]
    [ProducesResponseType(typeof(ApiResponse<int>), StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateLeaveRequest([FromBody] CreateLeaveRequestDto request)
    {
        try
        {
            var id = await _attendanceRepository.CreateLeaveRequestAsync(request);
            return Ok(ApiResponse<int>.Ok(id, "Tạo đơn xin nghỉ phép thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("leave-requests/{id:int}/process")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ProcessLeaveRequest(int id, [FromBody] ProcessHrmRequestDto request)
    {
        try
        {
            var ok = await _attendanceRepository.ProcessLeaveRequestAsync(id, request);
            return Ok(ApiResponse<bool>.Ok(ok, "Cập nhật trạng thái đơn nghỉ phép thành công"));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("adjust-manual")]
    [ProducesResponseType(typeof(ApiResponse<decimal>), StatusCodes.Status200OK)]
    public async Task<IActionResult> AdjustManual([FromBody] AdjustAttendanceManualByDateRequest request)
    {
        try
        {
            var workHours = await _attendanceRepository.AdjustAttendanceByEmployeeDateAsync(request);
            return Ok(ApiResponse<decimal>.Ok(workHours, "Đã điều chỉnh giờ công và lưu Audit Trail thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    // =========================================================================
    // CHẤM CÔNG DI ĐỘNG (GPS TRONG BÁN KÍNH CHI NHÁNH + FACE ID / VÂN TAY)
    // =========================================================================

    [HttpGet("mobile-state")]
    [ProducesResponseType(typeof(ApiResponse<MobileAttendanceStateResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMobileState()
    {
        if (!TryGetCurrentEmployeeId(out var employeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        var vnNow = GetVietnamNow();
        var state = await _attendanceRepository.GetMobileAttendanceStateAsync(employeeId, vnNow);
        if (state.Summary is null)
            return NotFound(ApiResponse.Fail("Không tìm thấy hồ sơ nhân viên."));

        state.ServerNow = vnNow;
        state.Challenge = IssueChallenge(employeeId);
        return Ok(ApiResponse<MobileAttendanceStateResponse>.Ok(state, "Lấy trạng thái chấm công di động thành công."));
    }

    [HttpPost("biometric-register")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> RegisterBiometric([FromBody] RegisterBiometricRequest request)
    {
        if (!TryGetCurrentEmployeeId(out var employeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        if (string.IsNullOrWhiteSpace(request.CredentialId) ||
            string.IsNullOrWhiteSpace(request.PublicKeySpki) ||
            string.IsNullOrWhiteSpace(request.ClientDataJson))
        {
            return BadRequest(ApiResponse.Fail("Thiếu thông tin xác thực sinh trắc học."));
        }

        if (!TryValidateClientData(employeeId, request.ClientDataJson, "webauthn.create", out var clientErr))
            return BadRequest(ApiResponse.Fail(clientErr));

        byte[] publicKeyBytes;
        try
        {
            publicKeyBytes = DecodeBase64Flexible(request.PublicKeySpki);
            using var ecdsa = ECDsa.Create();
            ecdsa.ImportSubjectPublicKeyInfo(publicKeyBytes, out _);
        }
        catch
        {
            return BadRequest(ApiResponse.Fail("Khóa công khai thiết bị không hợp lệ (yêu cầu ECDSA P-256)."));
        }

        try
        {
            await _attendanceRepository.SaveEmployeeBiometricAsync(
                employeeId,
                request.CredentialId.Trim(),
                Convert.ToBase64String(publicKeyBytes));

            _webAuthnChallenges.TryRemove(employeeId, out _);
            return Ok(ApiResponse<bool>.Ok(true, "Đã đăng ký Face ID / Vân tay cho thiết bị này."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("biometric-register/{targetEmployeeId:int?}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ResetBiometric(int? targetEmployeeId = null)
    {
        if (!TryGetCurrentEmployeeId(out var callerEmployeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        var employeeId = targetEmployeeId ?? callerEmployeeId;
        if (employeeId != callerEmployeeId)
        {
            byte.TryParse(User.FindFirstValue("hierarchy_level"), out var level);
            if (level < 3)
                return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Chỉ quản lý mới được gỡ thiết bị chấm công của nhân viên khác."));
        }

        try
        {
            await _attendanceRepository.SaveEmployeeBiometricAsync(employeeId, null, null);
            _webAuthnChallenges.TryRemove(employeeId, out _);
            return Ok(ApiResponse<bool>.Ok(true, "Đã gỡ liên kết thiết bị sinh trắc học."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("face-register")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> RegisterFace([FromBody] RegisterFaceRequest request)
    {
        if (!TryGetCurrentEmployeeId(out var employeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        if (request.Descriptor is null || request.Descriptor.Length != FaceDescriptorLength)
            return BadRequest(ApiResponse.Fail($"Vector khuôn mặt phải có đúng {FaceDescriptorLength} phần tử."));

        if (request.Descriptor.Any(v => float.IsNaN(v) || float.IsInfinity(v)))
            return BadRequest(ApiResponse.Fail("Dữ liệu vector khuôn mặt không hợp lệ."));

        try
        {
            // Kiểm tra chéo: 1 khuôn mặt chỉ được gắn với duy nhất 1 tài khoản nhân viên
            var existingFaces = await _attendanceRepository.GetOtherEmployeeFaceDescriptorsAsync(employeeId);
            foreach (var other in existingFaces)
            {
                if (TryComputeFaceDistance(other.FaceDescriptorJson, request.Descriptor, out var dist)
                    && dist <= FaceDuplicateThreshold)
                {
                    return BadRequest(ApiResponse.Fail(
                        $"Khuôn mặt này đã được đăng ký cho nhân viên khác ({other.EmployeeCode} · {other.FullName}). Mỗi khuôn mặt chỉ được gắn với 1 tài khoản duy nhất."));
                }
            }

            var json = JsonSerializer.Serialize(request.Descriptor);
            await _attendanceRepository.SaveEmployeeFaceAsync(employeeId, json);
            return Ok(ApiResponse<bool>.Ok(true, "Đã đăng ký khuôn mặt chấm công thành công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("face-register/{targetEmployeeId:int?}")]
    [ProducesResponseType(typeof(ApiResponse<bool>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ResetFace(int? targetEmployeeId = null)
    {
        if (!TryGetCurrentEmployeeId(out var callerEmployeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        var employeeId = targetEmployeeId ?? callerEmployeeId;
        if (employeeId != callerEmployeeId)
        {
            byte.TryParse(User.FindFirstValue("hierarchy_level"), out var level);
            if (level < 3)
                return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Chỉ quản lý mới được gỡ dữ liệu khuôn mặt của nhân viên khác."));
        }

        try
        {
            await _attendanceRepository.SaveEmployeeFaceAsync(employeeId, null);
            return Ok(ApiResponse<bool>.Ok(true, "Đã gỡ dữ liệu khuôn mặt chấm công."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("mobile-punch")]
    [ProducesResponseType(typeof(ApiResponse<MobilePunchResultDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> MobilePunch([FromBody] MobilePunchRequest request)
    {
        if (!TryGetCurrentEmployeeId(out var employeeId))
            return BadRequest(ApiResponse.Fail("Tài khoản hiện tại chưa gắn hồ sơ nhân viên."));

        var punchType = (request.PunchType ?? string.Empty).Trim().ToLowerInvariant();
        if (punchType != "check_in" && punchType != "check_out")
            return BadRequest(ApiResponse.Fail("Loại chấm công phải là check_in hoặc check_out."));

        var mode = (request.Mode ?? "gps").Trim().ToLowerInvariant();
        if (mode != "gps" && mode != "pos_qr")
            return BadRequest(ApiResponse.Fail("Chế độ chấm công phải là gps hoặc pos_qr."));

        var vnNow = GetVietnamNow();
        var record = await _attendanceRepository.GetEmployeeBiometricAsync(employeeId, vnNow);
        if (record is null)
            return NotFound(ApiResponse.Fail("Không tìm thấy hồ sơ nhân viên."));

        decimal? verifiedLat = null;
        decimal? verifiedLng = null;
        int? verifiedDistance = null;
        string attendanceMethod;
        string? noteSuffix = null;

        if (mode == "pos_qr")
        {
            if (!_posTokenStore.TryValidateCode(request.PosCode, out var posToken) || posToken is null)
                return BadRequest(ApiResponse.Fail("Mã QR/POS không hợp lệ hoặc đã hết hạn (60 giây). Vui lòng quét lại mã mới trên POS."));

            if (record.BranchId.HasValue && posToken.BranchId != record.BranchId.Value)
                return BadRequest(ApiResponse.Fail(
                    $"Mã POS thuộc {posToken.BranchName}, không khớp chi nhánh làm việc hôm nay của bạn ({record.BranchName ?? "khác"})."));

            attendanceMethod = "PosQrFaceAi";
            noteSuffix = $"POS {posToken.TerminalCode}";
        }
        else
        {
            if (!request.Latitude.HasValue || !request.Longitude.HasValue ||
                request.Latitude.Value is < -90 or > 90 || request.Longitude.Value is < -180 or > 180 ||
                (request.Latitude.Value == 0 && request.Longitude.Value == 0))
                return BadRequest(ApiResponse.Fail("Tọa độ GPS không hợp lệ."));

            if (!request.AccuracyMeters.HasValue || request.AccuracyMeters.Value <= 0 || request.AccuracyMeters.Value > 150)
                return BadRequest(ApiResponse.Fail($"Tín hiệu GPS chưa đủ chính xác ({Math.Round(request.AccuracyMeters ?? 0)}m > 150m)."));

            if (!record.BranchLatitude.HasValue || !record.BranchLongitude.HasValue)
                return BadRequest(ApiResponse.Fail("Chi nhánh chưa được cấu hình tọa độ GPS để chấm công."));

            var dist = (int)Math.Round(CalculateHaversineMeters(
                (double)request.Latitude.Value,
                (double)request.Longitude.Value,
                (double)record.BranchLatitude.Value,
                (double)record.BranchLongitude.Value));

            var allowedRadius = record.AllowedRadiusMeters > 0 ? record.AllowedRadiusMeters : 150;
            if (dist > allowedRadius)
                return BadRequest(ApiResponse.Fail($"Bạn đang cách {record.BranchName ?? "chi nhánh"} {dist}m, vượt bán kính cho phép ({allowedRadius}m)."));

            verifiedLat = request.Latitude.Value;
            verifiedLng = request.Longitude.Value;
            verifiedDistance = dist;
            attendanceMethod = "MobileGpsFaceAi";
        }

        // Xác thực khuôn mặt AI bằng vector 128 chiều ở Backend (chống giả mạo từ Frontend)
        if (string.IsNullOrWhiteSpace(record.FaceDescriptorJson))
            return BadRequest(ApiResponse.Fail("Bạn chưa đăng ký khuôn mặt chấm công."));

        if (request.FaceDescriptor is null || request.FaceDescriptor.Length != FaceDescriptorLength)
            return BadRequest(ApiResponse.Fail("Chưa nhận diện được khuôn mặt từ camera. Vui lòng thử lại."));

        if (!VerifyFaceDescriptor(record.FaceDescriptorJson, request.FaceDescriptor, out var faceDistance, out var faceErr))
            return BadRequest(ApiResponse.Fail(faceErr));

        try
        {
            var result = await _attendanceRepository.MobilePunchAttendanceAsync(
                employeeId,
                punchType,
                vnNow.Date,
                vnNow,
                verifiedLat,
                verifiedLng,
                verifiedDistance,
                attendanceMethod,
                noteSuffix);

            var label = punchType == "check_in" ? "Chấm công vào ca" : "Chấm công ra ca";
            var detail = mode == "pos_qr" ? (noteSuffix ?? "POS") : $"{verifiedDistance}m";
            return Ok(ApiResponse<MobilePunchResultDto>.Ok(
                result,
                $"{label} thành công ({detail} · khớp mặt {Math.Round((1.0 - faceDistance) * 100)}%)."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    private static bool TryComputeFaceDistance(string storedJson, float[] probe, out double distance)
    {
        distance = double.MaxValue;
        float[]? stored;
        try
        {
            stored = JsonSerializer.Deserialize<float[]>(storedJson);
        }
        catch
        {
            return false;
        }

        if (stored is null || stored.Length != FaceDescriptorLength || probe.Length != FaceDescriptorLength)
            return false;

        if (probe.Any(v => float.IsNaN(v) || float.IsInfinity(v)))
            return false;

        double sum = 0;
        for (var i = 0; i < FaceDescriptorLength; i++)
        {
            var diff = (double)stored[i] - probe[i];
            sum += diff * diff;
        }

        var d = Math.Sqrt(sum);
        if (double.IsNaN(d)) return false;
        distance = d;
        return true;
    }

    private static bool VerifyFaceDescriptor(
        string storedJson,
        float[] probe,
        out double distance,
        out string error)
    {
        distance = 1.0;
        error = string.Empty;

        if (!TryComputeFaceDistance(storedJson, probe, out distance))
        {
            error = "Dữ liệu khuôn mặt không hợp lệ. Vui lòng thử lại hoặc đăng ký lại khuôn mặt.";
            return false;
        }

        if (distance > FaceMatchThreshold)
        {
            error = $"Khuôn mặt không khớp (độ lệch {distance:0.00} > {FaceMatchThreshold:0.00}). Vui lòng thử lại ở nơi đủ sáng.";
            return false;
        }

        return true;
    }

    private bool TryGetCurrentEmployeeId(out int employeeId)
        => int.TryParse(User.FindFirstValue("employee_id"), out employeeId) && employeeId > 0;

    private static DateTime GetVietnamNow() => DateTime.UtcNow.AddHours(7);

    private static string IssueChallenge(int employeeId)
    {
        var challenge = ToBase64Url(RandomNumberGenerator.GetBytes(32));
        _webAuthnChallenges[employeeId] = (challenge, DateTime.UtcNow.AddMinutes(3));
        return challenge;
    }

    private static bool TryValidateClientData(int employeeId, string clientDataB64, string expectedType, out string error)
    {
        error = string.Empty;
        if (!_webAuthnChallenges.TryGetValue(employeeId, out var entry) || entry.ExpiresUtc < DateTime.UtcNow)
        {
            error = "Phiên xác thực Face ID đã hết hạn. Vui lòng bấm Làm mới và thử lại.";
            return false;
        }

        try
        {
            var bytes = DecodeBase64Flexible(clientDataB64);
            using var doc = JsonDocument.Parse(bytes);
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var tEl) ? tEl.GetString() : null;
            var challenge = root.TryGetProperty("challenge", out var cEl) ? cEl.GetString() : null;

            if (!string.Equals(type, expectedType, StringComparison.Ordinal))
            {
                error = "Dữ liệu xác thực sinh trắc học không đúng loại.";
                return false;
            }
            if (!string.Equals(challenge, entry.Challenge, StringComparison.Ordinal))
            {
                error = "Mã thử thách xác thực không khớp. Vui lòng thử lại.";
                return false;
            }
            return true;
        }
        catch
        {
            error = "Không đọc được dữ liệu xác thực WebAuthn.";
            return false;
        }
    }

    private static bool VerifyWebAuthnAssertion(
        string storedPublicKeyBase64,
        string clientDataB64,
        string authenticatorDataB64,
        string signatureB64,
        out string error)
    {
        error = string.Empty;
        try
        {
            var clientDataBytes = DecodeBase64Flexible(clientDataB64);
            var authDataBytes = DecodeBase64Flexible(authenticatorDataB64);
            var sigBytes = DecodeBase64Flexible(signatureB64);
            var pubKeyBytes = Convert.FromBase64String(storedPublicKeyBase64);

            // Bit 2 (0x04) của flags byte [32] xác nhận người dùng đã quét Face ID / Vân tay (User Verified)
            if (authDataBytes.Length < 37 || (authDataBytes[32] & 0x04) == 0)
            {
                error = "Thiết bị chưa xác thực sinh trắc học (Face ID / Vân tay).";
                return false;
            }

            var clientHash = SHA256.HashData(clientDataBytes);
            var signedPayload = new byte[authDataBytes.Length + clientHash.Length];
            Buffer.BlockCopy(authDataBytes, 0, signedPayload, 0, authDataBytes.Length);
            Buffer.BlockCopy(clientHash, 0, signedPayload, authDataBytes.Length, clientHash.Length);

            using var ecdsa = ECDsa.Create();
            ecdsa.ImportSubjectPublicKeyInfo(pubKeyBytes, out _);
            var ok = ecdsa.VerifyData(signedPayload, sigBytes, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
            if (!ok)
            {
                error = "Chữ ký sinh trắc học không hợp lệ.";
                return false;
            }
            return true;
        }
        catch
        {
            error = "Xác thực chữ ký Face ID / Vân tay thất bại.";
            return false;
        }
    }

    private static double CalculateHaversineMeters(double lat1, double lon1, double lat2, double lon2)
    {
        const double R = 6371000.0;
        var dLat = (lat2 - lat1) * Math.PI / 180.0;
        var dLon = (lon2 - lon1) * Math.PI / 180.0;
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0) *
                Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return R * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }

    private static string ToBase64Url(byte[] bytes)
        => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DecodeBase64Flexible(string input)
    {
        var s = input.Trim().Replace('-', '+').Replace('_', '/');
        switch (s.Length % 4)
        {
            case 2: s += "=="; break;
            case 3: s += "="; break;
        }
        return Convert.FromBase64String(s);
    }
}
