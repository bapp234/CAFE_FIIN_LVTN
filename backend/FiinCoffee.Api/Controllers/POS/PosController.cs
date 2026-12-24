using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.POS;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Security;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/pos")]
[Authorize(AuthenticationSchemes = "PosOrStaffCookie")]
public sealed partial class PosController(
    IPosRepository repo,
    IAuthRepository authRepo,
    IPasswordHasher passwordHasher,
    PosAttendanceTokenStore attendanceTokenStore) : ControllerBase
{
    private const string DeviceCookieName = "FiinPosDevice";
    private const string DeviceHeaderName = "X-Pos-Device-Token";
    private const string HardwareHeaderName = "X-Pos-Hardware-Id";
    private const string AppVersionHeaderName = "X-Pos-App-Version";

    [GeneratedRegex(@"^\d{4,6}$")]
    private static partial Regex PinFormatRegex();

    private int GetCurrentUserId()
        => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    private string? ReadRawDeviceToken()
    {
        if (Request.Headers.TryGetValue(DeviceHeaderName, out var headerVal))
        {
            var token = headerVal.FirstOrDefault()?.Trim();
            if (!string.IsNullOrWhiteSpace(token)) return token;
        }

        if (Request.Cookies.TryGetValue(DeviceCookieName, out var cookieVal) && !string.IsNullOrWhiteSpace(cookieVal))
            return cookieVal.Trim();

        return null;
    }

    private static string HashDeviceToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)));

    private static string GenerateActivationCodeString()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var bytes = RandomNumberGenerator.GetBytes(8);
        var chars = new char[8];
        for (var i = 0; i < 8; i++)
            chars[i] = alphabet[bytes[i] % alphabet.Length];
        return $"{new string(chars, 0, 4)}-{new string(chars, 4, 4)}";
    }

    private string? ReadHardwareId()
        => Request.Headers.TryGetValue(HardwareHeaderName, out var h)
            ? h.FirstOrDefault()?.Trim()
            : null;

    private string? ReadAppVersion()
        => Request.Headers.TryGetValue(AppVersionHeaderName, out var v)
            ? v.FirstOrDefault()?.Trim()
            : null;

    private static string GeneratePairingCodeString()
    {
        const string alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
        var bytes = RandomNumberGenerator.GetBytes(6);
        var chars = new char[6];
        for (var i = 0; i < 6; i++)
            chars[i] = alphabet[bytes[i] % alphabet.Length];
        return new string(chars);
    }

    private async Task<PosBoundTerminalDto?> ResolveBoundTerminalAsync()
    {
        var rawToken = ReadRawDeviceToken();
        if (string.IsNullOrWhiteSpace(rawToken)) return null;
        return await repo.ResolveTerminalByDeviceTokenAsync(HashDeviceToken(rawToken), ReadHardwareId());
    }

    private bool CanManagePosInfrastructure()
        => User.IsInRole("Admin")
           || User.IsInRole("StoreManager")
           || User.IsInRole("HRManager")
           || User.HasClaim("permission", "POS_OVERRIDE");

    /// <summary>
    /// Lấy BranchId an toàn theo thứ tự ưu tiên:
    /// 1) Thiết bị POS đã kích hoạt (Web Cookie / WPF Header)
    /// 2) Claim branch_id trong phiên đăng nhập
    /// </summary>
    private async Task<(int BranchId, string? TerminalCode)> ResolvePosScopeAsync(string? requestedTerminalCode = null)
    {
        var bound = await ResolveBoundTerminalAsync();
        if (bound != null)
            return (bound.BranchId, bound.TerminalCode);

        var branchId = int.TryParse(User.FindFirstValue("branch_id"), out var claimBranch) && claimBranch > 0
            ? claimBranch
            : 0;
        var terminalCode = !string.IsNullOrWhiteSpace(requestedTerminalCode)
            ? requestedTerminalCode
            : User.FindFirstValue("terminal_code");

        return (branchId, terminalCode);
    }

    // ========================================================================
    // 1. KÍCH HOẠT THIẾT BỊ & ĐĂNG NHẬP PIN ĐA NỀN TẢNG (WEB + WPF)
    // ========================================================================

    [HttpGet("device/status")]
    [AllowAnonymous]
    public async Task<IActionResult> GetDeviceStatus()
    {
        var bound = await ResolveBoundTerminalAsync();
        return Ok(ApiResponse<PosDeviceStatusDto>.Ok(
            new PosDeviceStatusDto
            {
                IsActivated = bound != null,
                Terminal = bound
            },
            bound != null ? "Thiết bị POS đã được kích hoạt." : "Thiết bị chưa được kích hoạt vào quầy nào."));
    }

    /// <summary>
    /// Cấp mã QR động / mã 6 ký tự chấm công cho máy POS đã ghép nối (xoay mỗi 60 giây).
    /// Cho phép gọi từ màn hình khóa PIN mà không cần nhân viên đăng nhập thu ngân.
    /// </summary>
    [HttpGet("attendance-token")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<PosAttendanceTokenDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAttendanceToken()
    {
        var bound = await ResolveBoundTerminalAsync();
        if (bound is null)
            return Unauthorized(ApiResponse.Fail("Thiết bị POS chưa được kích hoạt."));

        if (bound.BranchId <= 0)
            return BadRequest(ApiResponse.Fail("Thiết bị POS chưa gắn chi nhánh hợp lệ."));

        var entry = attendanceTokenStore.IssueToken(
            bound.BranchId,
            bound.BranchName ?? string.Empty,
            string.IsNullOrWhiteSpace(bound.TerminalCode) ? "POS" : bound.TerminalCode);

        var dto = new PosAttendanceTokenDto
        {
            Code = entry.Code,
            QrPayload = entry.QrPayload,
            BranchId = entry.BranchId,
            BranchName = entry.BranchName,
            TerminalCode = entry.TerminalCode,
            ExpiresInSeconds = PosAttendanceTokenStore.TokenTtlSeconds
        };

        return Ok(ApiResponse<PosAttendanceTokenDto>.Ok(dto, "Đã tạo mã QR chấm công."));
    }

    [HttpPost("device/activate")]
    [AllowAnonymous]
    public async Task<IActionResult> ActivateDevice([FromBody] PosActivateDeviceRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.ActivationCode))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã kích hoạt thiết bị do ERP cấp."));

        var rawDeviceToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var tokenHash = HashDeviceToken(rawDeviceToken);

        var bound = await repo.ActivateDeviceAsync(request.ActivationCode, tokenHash, request.DeviceLabel);

        // Web & WPF WebView2: lưu HttpOnly Cookie dài hạn
        Response.Cookies.Append(DeviceCookieName, rawDeviceToken, new CookieOptions
        {
            HttpOnly = true,
            SameSite = Request.IsHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Secure = Request.IsHttps,
            Expires = DateTimeOffset.UtcNow.AddDays(365),
            Path = "/"
        });

        // WPF Native: đồng thời nhận rawDeviceToken 1 lần duy nhất để lưu DPAPI & gửi header X-Pos-Device-Token
        return Ok(ApiResponse<PosActivateDeviceResponseDto>.Ok(
            new PosActivateDeviceResponseDto
            {
                Terminal = bound,
                DeviceToken = rawDeviceToken
            },
            $"Kích hoạt máy {bound.TerminalCode} ({bound.BranchName}) thành công."));
    }

    [HttpPost("auth/pin")]
    [AllowAnonymous]
    public async Task<IActionResult> LoginByPin([FromBody] PosPinLoginRequest request)
    {
        var pin = request.Pin?.Trim() ?? string.Empty;
        if (!PinFormatRegex().IsMatch(pin))
            return BadRequest(ApiResponse.Fail("Mã PIN phải gồm 4 đến 6 chữ số."));

        var bound = await ResolveBoundTerminalAsync();
        if (bound == null)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                success = false,
                code = "DEVICE_NOT_ACTIVATED",
                message = "Thiết bị chưa được ghép nối. Vui lòng ghép nối thiết bị từ ERP · Thiết lập POS."
            });
        }

        var candidates = await repo.GetPinAuthCandidatesAsync(bound.BranchId);
        PosPinCandidateRecord? matched = null;

        foreach (var candidate in candidates)
        {
            if (passwordHasher.VerifyPassword(pin, candidate.PosPinHash))
            {
                matched = candidate;
                break;
            }
        }

        if (matched == null)
            return Unauthorized(ApiResponse.Fail("Mã PIN không chính xác hoặc bạn không có quyền POS tại chi nhánh này."));

        if (matched.PosPinLockedUntil.HasValue && matched.PosPinLockedUntil.Value > DateTime.Now)
        {
            var remainMinutes = Math.Max(1, (int)Math.Ceiling((matched.PosPinLockedUntil.Value - DateTime.Now).TotalMinutes));
            return StatusCode(StatusCodes.Status429TooManyRequests,
                ApiResponse.Fail($"Mã PIN đang tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau {remainMinutes} phút."));
        }

        await repo.RecordPinAuthAttemptAsync(matched.UserId, true);

        var sessionToken = Guid.NewGuid().ToString("N");
        await authRepo.UpdateActiveSessionTokenAsync(matched.UserId, sessionToken);

        var roles = (matched.RoleNames ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var permissions = (matched.PosPermissions ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, matched.UserId.ToString()),
            new(ClaimTypes.Name, matched.Username),
            new(ClaimTypes.GivenName, matched.FullName),
            new("branch_id", bound.BranchId.ToString()),
            new("terminal_id", bound.TerminalId.ToString()),
            new("terminal_code", bound.TerminalCode),
            new("portal", "pos"),
            new("session_token", sessionToken),
        };

        foreach (var role in roles)
            claims.Add(new Claim(ClaimTypes.Role, role));
        foreach (var perm in permissions)
            claims.Add(new Claim("permission", perm));

        var identity = new ClaimsIdentity(claims, "PosCookie");
        await HttpContext.SignInAsync(
            "PosCookie",
            new ClaimsPrincipal(identity),
            new AuthenticationProperties
            {
                IsPersistent = true,
                ExpiresUtc = DateTimeOffset.UtcNow.AddHours(12),
                AllowRefresh = true
            });

        var hasSell = permissions.Contains("POS_SELL", StringComparer.OrdinalIgnoreCase)
                      || permissions.Contains("POS_CA_SHIFT", StringComparer.OrdinalIgnoreCase)
                      || roles.Contains("Admin", StringComparer.OrdinalIgnoreCase);
        var defaultRoute = hasSell ? "/pos/counter" : "/pos/kds";

        return Ok(ApiResponse<PosPinLoginResponseDto>.Ok(
            new PosPinLoginResponseDto
            {
                UserId = matched.UserId,
                Username = matched.Username,
                FullName = matched.FullName,
                BranchId = bound.BranchId,
                BranchName = bound.BranchName,
                TerminalId = bound.TerminalId,
                TerminalCode = bound.TerminalCode,
                TerminalName = bound.TerminalName,
                Roles = roles,
                Permissions = permissions,
                DefaultRoute = defaultRoute
            },
            $"Xin chào {matched.FullName} — đăng nhập quầy {bound.TerminalCode} thành công."));
    }

    [HttpPost("auth/logout")]
    [AllowAnonymous]
    public async Task<IActionResult> LogoutPos()
    {
        await HttpContext.SignOutAsync("PosCookie");
        return Ok(ApiResponse.Ok("Đã khóa phiên nhân viên trên máy POS."));
    }

    // ========================================================================
    // 2. VẬN HÀNH QUẦY POS (BOOTSTRAP, THANH TOÁN, BÀN, CA)
    // ========================================================================

    [HttpGet("bootstrap")]
    public async Task<IActionResult> GetBootstrap([FromQuery] string? terminalCode = null)
    {
        var bound = await ResolveBoundTerminalAsync();
        if (bound != null)
        {
            await repo.TouchLastSyncedAsync(
                bound.TerminalId,
                HttpContext.Connection.RemoteIpAddress?.ToString(),
                ReadAppVersion());
        }

        var (branchId, resolvedTerminalCode) = await ResolvePosScopeAsync(terminalCode);
        if (branchId <= 0)
            return BadRequest(ApiResponse.Fail("Chưa xác định chi nhánh cho máy POS. Vui lòng tạo chi nhánh & kích hoạt máy trong ERP."));

        var data = await repo.GetBootstrapAsync(branchId, resolvedTerminalCode);
        return Ok(ApiResponse<PosBootstrapDto>.Ok(data, "Tải dữ liệu trạm POS thành công."));
    }

    [HttpPut("store-config")]
    public async Task<IActionResult> UpdateStoreConfig([FromBody] PosUpdateStoreConfigRequest request)
    {
        var (branchId, _) = await ResolvePosScopeAsync();
        if (branchId <= 0)
            return BadRequest(ApiResponse.Fail("Chưa xác định chi nhánh để cập nhật cấu hình quầy."));

        var updated = await repo.UpdateStoreConfigAsync(branchId, request);
        return Ok(ApiResponse<PosTerminalConfigDto?>.Ok(updated, "Cập nhật cấu hình quầy POS thành công."));
    }

    [HttpPost("orders/checkout")]
    public async Task<IActionResult> CheckoutOrder([FromBody] PosCheckoutRequest request)
    {
        var cashierId = GetCurrentUserId();
        if (cashierId <= 0)
            return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập thu ngân không hợp lệ."));

        var (branchId, _) = await ResolvePosScopeAsync();
        if (branchId <= 0)
            return BadRequest(ApiResponse<object>.Fail("Chưa xác định chi nhánh cho máy POS."));

        if (request.ShiftId <= 0)
            return BadRequest(ApiResponse<object>.Fail("Vui lòng mở ca trước khi thanh toán."));

        if (request.Items == null || request.Items.Count == 0)
            return BadRequest(ApiResponse<object>.Fail("Đơn hàng phải có ít nhất 1 món."));

        if (request.TotalAmount < 0 || (request.CashAmount + request.VietQrAmount) < request.TotalAmount)
            return BadRequest(ApiResponse<object>.Fail("Số tiền thanh toán không đủ cho tổng hóa đơn."));

        var result = await repo.CheckoutOrderAsync(branchId, cashierId, request);
        return Ok(ApiResponse<PosCheckoutResultDto>.Ok(result, "Thanh toán & xuất hóa đơn thành công."));
    }

    [HttpPost("orders/{orderId:int}/handoff")]
    public async Task<IActionResult> CompleteHandoff(int orderId)
    {
        if (orderId <= 0)
            return BadRequest(ApiResponse<object>.Fail("Mã đơn hàng không hợp lệ."));

        var (branchId, _) = await ResolvePosScopeAsync();
        var result = await repo.CompleteHandoffAsync(branchId, orderId);
        return Ok(ApiResponse<PosOrderActionResultDto?>.Ok(result, "Xác nhận giao món & trả thẻ bàn thành công."));
    }

    [HttpGet("kds/queue")]
    public async Task<IActionResult> GetKdsQueue()
    {
        var (branchId, _) = await ResolvePosScopeAsync();
        if (branchId <= 0)
            return BadRequest(ApiResponse.Fail("Chưa xác định chi nhánh cho màn hình KDS."));

        var queue = await repo.GetKdsQueueAsync(branchId);
        return Ok(ApiResponse<List<PosKdsQueueOrderDto>>.Ok(queue));
    }

    [HttpPut("kds/orders/{orderId:int}/status")]
    public async Task<IActionResult> UpdateKdsStatus(int orderId, [FromBody] PosUpdateKdsStatusRequest request)
    {
        if (orderId <= 0)
            return BadRequest(ApiResponse.Fail("Mã đơn hàng không hợp lệ."));

        var nextStatus = (request?.NextStatus ?? string.Empty).Trim();
        if (nextStatus is not ("Sent" or "Preparing" or "Ready"))
            return BadRequest(ApiResponse.Fail("Trạng thái KDS chỉ chấp nhận Sent, Preparing hoặc Ready."));

        var (branchId, _) = await ResolvePosScopeAsync();
        if (branchId <= 0)
            return BadRequest(ApiResponse.Fail("Chưa xác định chi nhánh cho màn hình KDS."));

        var updated = await repo.UpdateKdsStatusAsync(branchId, orderId, request?.OrderItemId, nextStatus);
        return Ok(ApiResponse<PosKdsStatusResultDto>.Ok(updated, "Đã cập nhật trạng thái pha chế KDS."));
    }

    [HttpGet("online-orders")]
    public async Task<IActionResult> GetOnlineOrders()
    {
        var (branchId, _) = await ResolvePosScopeAsync();
        var list = await repo.GetOnlineOrdersAsync(branchId > 0 ? branchId : null);
        return Ok(ApiResponse<object>.Ok(list));
    }

    [HttpPost("online-orders/{orderId:int}/respond")]
    public async Task<IActionResult> RespondOnlineOrder(int orderId, [FromBody] PosRespondOnlineOrderDto req)
    {
        if (orderId <= 0)
            return BadRequest(ApiResponse.Fail("Mã đơn Online không hợp lệ."));
        try
        {
            var actorId = GetCurrentUserId();
            var result = await repo.RespondOnlineOrderAsync(orderId, req.Action, req.Reason, actorId > 0 ? actorId : 1);
            var msg = req.Action switch
            {
                "Approve" => "Đã duyệt đơn Online và đẩy sang pha chế (KDS).",
                "PayAndComplete" => "Đã xác nhận thanh toán và hoàn tất giao đơn Online.",
                "Reject" => "Đã từ chối đơn Online và tự động hoàn kho nguyên vật liệu.",
                _ => "Đã cập nhật đơn Online."
            };
            return Ok(ApiResponse<object>.Ok(result, msg));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    public sealed record PosRespondOnlineOrderDto(string Action, string? Reason = null);

    [HttpPut("orders/{orderId:int}/table")]
    public async Task<IActionResult> MoveOrderToTable(int orderId, [FromBody] PosMoveTableRequest request)
    {
        if (orderId <= 0 || request.TargetTableId <= 0)
            return BadRequest(ApiResponse<object>.Fail("Mã đơn hàng hoặc thẻ bàn đích không hợp lệ."));

        var (branchId, _) = await ResolvePosScopeAsync();
        var result = await repo.MoveOrderToTableAsync(branchId, orderId, request.TargetTableId);
        return Ok(ApiResponse<PosOrderActionResultDto?>.Ok(result, "Chuyển thẻ bàn thành công."));
    }

    [HttpPost("shifts/close-blind")]
    public async Task<IActionResult> CloseShiftBlind([FromBody] PosCloseShiftRequest request)
    {
        if (request.ShiftId <= 0 || request.CountedCash < 0)
            return BadRequest(ApiResponse<object>.Fail("Thông tin đóng ca không hợp lệ."));

        var (branchId, _) = await ResolvePosScopeAsync();
        var result = await repo.CloseShiftBlindAsync(branchId, request);
        return Ok(ApiResponse<PosCloseShiftResultDto>.Ok(result, "Chốt ca mù thành công."));
    }

    // ========================================================================
    // 3. ERP: QUẢN LÝ MÁY POS, CẤU HÌNH QUẦY & KẾT NỐI THIẾT BỊ NGOÀI
    // ========================================================================

    [HttpGet("terminals")]
    public async Task<IActionResult> GetTerminals([FromQuery] int? branchId = null)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền quản lý thiết bị POS."));

        var list = await repo.GetTerminalsAsync(branchId);
        return Ok(ApiResponse<List<PosTerminalManageDto>>.Ok(list, "Tải danh sách máy POS thành công."));
    }

    [HttpPost("terminals")]
    public async Task<IActionResult> UpsertTerminal([FromBody] PosUpsertTerminalRequest request)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền thiết lập máy POS."));

        if (request.BranchId <= 0 || string.IsNullOrWhiteSpace(request.TerminalCode) || string.IsNullOrWhiteSpace(request.TerminalName))
            return BadRequest(ApiResponse.Fail("Vui lòng chọn chi nhánh, nhập mã máy và tên máy POS."));

        var updatedList = await repo.UpsertTerminalAsync(request);
        return Ok(ApiResponse<List<PosTerminalManageDto>>.Ok(updatedList, "Lưu cấu hình máy POS thành công."));
    }

    [HttpDelete("terminals/{terminalId:int}")]
    public async Task<IActionResult> DeleteTerminal(int terminalId)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền xóa máy POS."));

        try
        {
            await repo.DeleteTerminalAsync(terminalId);
            return Ok(ApiResponse.Ok("Đã xóa máy POS thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("terminals/{terminalId:int}/activation-code")]
    public async Task<IActionResult> GenerateActivationCode(int terminalId, [FromQuery] bool revokeExisting = true)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền cấp mã kết nối máy POS."));

        var code = GenerateActivationCodeString();
        var expiresAt = DateTime.Now.AddMinutes(15);
        var result = await repo.GenerateActivationCodeAsync(terminalId, code, expiresAt, revokeExisting);
        return Ok(ApiResponse<PosActivationCodeResultDto>.Ok(result, "Đã tạo mã kết nối máy POS (hiệu lực 15 phút)."));
    }

    [HttpPost("terminals/{terminalId:int}/revoke")]
    public async Task<IActionResult> RevokeTerminalDevice(int terminalId)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền thu hồi thiết bị POS."));

        await repo.RevokeTerminalDeviceAsync(terminalId);
        return Ok(ApiResponse.Ok("Đã ngắt kết nối thiết bị. Ở lần đồng bộ kế tiếp máy POS sẽ tự khóa và yêu cầu ghép nối lại."));
    }

    // ---- GHÉP NỐI 2 CHIỀU KHÓA PHẦN CỨNG (OFFLINE-FIRST: WPF <-> WEB ADMIN) ----

    [HttpPost("pairing/request")]
    [AllowAnonymous]
    public async Task<IActionResult> CreatePairingRequest([FromBody] PosCreatePairingRequestDto request)
    {
        if (string.IsNullOrWhiteSpace(request.HardwareId) || string.IsNullOrWhiteSpace(request.MachineName))
            return BadRequest(ApiResponse.Fail("Thiếu định danh phần cứng hoặc tên máy POS."));

        var code = GeneratePairingCodeString();
        var expiresAt = DateTime.Now.AddMinutes(10);
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();

        var created = await repo.CreatePairingRequestAsync(
            code,
            request.HardwareId.Trim(),
            request.MachineName.Trim(),
            request.AppVersion,
            ip,
            expiresAt);

        NormalizePairingTimestamps(created);
        return Ok(ApiResponse<PosPairingRequestDto>.Ok(created, "Đã gửi yêu cầu ghép nối. Vui lòng chờ Quản trị viên phê duyệt trên Web Admin."));
    }

    private static void NormalizePairingTimestamps(PosPairingRequestDto item)
    {
        var nowServer = DateTime.Now;
        item.ExpiresInSeconds = Math.Max(0, (int)Math.Round((item.ExpiresAt - nowServer).TotalSeconds));
        if (item.ExpiresAt.Kind == DateTimeKind.Unspecified)
            item.ExpiresAt = DateTime.SpecifyKind(item.ExpiresAt, DateTimeKind.Local).ToUniversalTime();
        else if (item.ExpiresAt.Kind == DateTimeKind.Local)
            item.ExpiresAt = item.ExpiresAt.ToUniversalTime();

        if (item.CreatedAt.Kind == DateTimeKind.Unspecified)
            item.CreatedAt = DateTime.SpecifyKind(item.CreatedAt, DateTimeKind.Local).ToUniversalTime();
        else if (item.CreatedAt.Kind == DateTimeKind.Local)
            item.CreatedAt = item.CreatedAt.ToUniversalTime();
    }

    [HttpPost("verify-admin")]
    [AllowAnonymous]
    public async Task<IActionResult> VerifyPosAdmin([FromBody] PosVerifyAdminRequest request)
    {
        var identifier = request?.Identifier?.Trim();
        var password = request?.Password;
        if (string.IsNullOrWhiteSpace(identifier) || string.IsNullOrWhiteSpace(password))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập đầy đủ tài khoản và mật khẩu quản trị."));

        var user = await authRepo.GetUserForLoginAsync(identifier);
        if (user is null || !user.IsActive || !passwordHasher.VerifyPassword(password, user.PasswordHash))
            return Unauthorized(ApiResponse.Fail("Tài khoản hoặc mật khẩu quản trị không đúng."));

        var hasPrivilege = user.Roles.Any(r =>
                string.Equals(r, "Admin", StringComparison.OrdinalIgnoreCase)
                || string.Equals(r, "StoreManager", StringComparison.OrdinalIgnoreCase)
                || string.Equals(r, "HRManager", StringComparison.OrdinalIgnoreCase))
            || user.Permissions.Any(p => string.Equals(p, "POS_OVERRIDE", StringComparison.OrdinalIgnoreCase))
            || user.HierarchyLevel >= 3;

        if (!hasPrivilege)
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Tài khoản này không có quyền quản trị hệ thống POS."));

        return Ok(ApiResponse<PosVerifyAdminResponse>.Ok(new PosVerifyAdminResponse
        {
            Verified = true,
            FullName = string.IsNullOrWhiteSpace(user.FullName) ? user.Username : user.FullName,
            RoleName = user.Roles.FirstOrDefault() ?? "Quản trị"
        }, "Xác thực quyền quản trị POS thành công."));
    }

    [HttpGet("pairing/poll")]
    [AllowAnonymous]
    public async Task<IActionResult> PollPairingResult([FromQuery] string pairingCode, [FromQuery] string hardwareId)
    {
        if (string.IsNullOrWhiteSpace(pairingCode) || string.IsNullOrWhiteSpace(hardwareId))
            return BadRequest(ApiResponse.Fail("Thiếu mã ghép nối hoặc định danh phần cứng."));

        var result = await repo.ClaimPairingResultAsync(pairingCode.Trim(), hardwareId.Trim());
        if (string.Equals(result.Status, "Approved", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(result.DeviceToken))
        {
            Response.Cookies.Append(DeviceCookieName, result.DeviceToken, new CookieOptions
            {
                HttpOnly = true,
                SameSite = Request.IsHttps ? SameSiteMode.None : SameSiteMode.Lax,
                Secure = Request.IsHttps,
                Expires = DateTimeOffset.UtcNow.AddDays(365),
                Path = "/"
            });
        }
        return Ok(ApiResponse<PosPairingClaimResultDto>.Ok(result));
    }

    [HttpGet("pairing/pending")]
    public async Task<IActionResult> GetPendingPairingRequests()
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền xem yêu cầu ghép nối POS."));

        var list = await repo.GetPendingPairingRequestsAsync();
        foreach (var item in list)
            NormalizePairingTimestamps(item);
        return Ok(ApiResponse<List<PosPairingRequestDto>>.Ok(list));
    }

    [HttpPost("pairing/{pairingRequestId:int}/approve")]
    public async Task<IActionResult> ApprovePairingRequest(int pairingRequestId, [FromBody] PosApprovePairingRequestDto request)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền phê duyệt ghép nối POS."));

        if (request.TerminalId <= 0)
            return BadRequest(ApiResponse.Fail("Vui lòng chọn máy POS đích cần gắn thiết bị."));

        var rawDeviceToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var tokenHash = HashDeviceToken(rawDeviceToken);
        var actorId = GetCurrentUserId();

        await repo.ApprovePairingRequestAsync(
            pairingRequestId,
            request.TerminalId,
            tokenHash,
            rawDeviceToken,
            actorId > 0 ? actorId : null);

        return Ok(ApiResponse.Ok("Đã phê duyệt ghép nối và khóa phần cứng thiết bị thành công."));
    }

    [HttpPost("pairing/{pairingRequestId:int}/reject")]
    public async Task<IActionResult> RejectPairingRequest(int pairingRequestId)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền từ chối yêu cầu ghép nối POS."));

        var actorId = GetCurrentUserId();
        await repo.RejectPairingRequestAsync(pairingRequestId, actorId > 0 ? actorId : null);
        return Ok(ApiResponse.Ok("Đã từ chối yêu cầu ghép nối thiết bị."));
    }

    [HttpGet("store-configs")]
    public async Task<IActionResult> GetStoreConfigs([FromQuery] int? branchId = null)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền xem cấu hình quầy POS."));

        var list = await repo.GetStoreConfigsAsync(branchId);
        return Ok(ApiResponse<List<PosStoreConfigRowDto>>.Ok(list, "Tải cấu hình vận hành quầy thành công."));
    }

    [HttpPut("store-configs/{branchId:int}")]
    public async Task<IActionResult> UpdateBranchStoreConfig(int branchId, [FromBody] PosUpdateStoreConfigRequest request)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền cập nhật cấu hình quầy POS."));

        if (branchId <= 0)
            return BadRequest(ApiResponse.Fail("Mã chi nhánh không hợp lệ."));

        var updated = await repo.UpdateStoreConfigAsync(branchId, request);
        return Ok(ApiResponse<PosTerminalConfigDto?>.Ok(updated, "Cập nhật cấu hình quầy theo chi nhánh thành công."));
    }

    // ========================================================================
    // 4. CẤP MÃ PIN POS CHO NHÂN VIÊN (DÙNG TỪ ERP & HRM)
    // ========================================================================

    [HttpGet("staff-pins")]
    public async Task<IActionResult> GetStaffPinList([FromQuery] int? branchId = null, [FromQuery] string? search = null)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền xem danh sách PIN POS."));

        var list = await repo.GetStaffPinListAsync(branchId, search);
        return Ok(ApiResponse<List<PosStaffPinItemDto>>.Ok(list, "Tải danh sách quyền & PIN POS thành công."));
    }

    [HttpPut("staff/{userId:int}/pin")]
    public async Task<IActionResult> SetStaffPin(int userId, [FromBody] PosSetStaffPinRequest request)
    {
        if (!CanManagePosInfrastructure())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền cấp mã PIN POS."));

        if (userId <= 0)
            return BadRequest(ApiResponse.Fail("Mã tài khoản nhân viên không hợp lệ."));

        var rawPin = request.Pin?.Trim();
        if (string.IsNullOrEmpty(rawPin))
        {
            await repo.SetStaffPinAsync(userId, null);
            return Ok(ApiResponse.Ok("Đã thu hồi mã PIN đăng nhập POS của nhân viên."));
        }

        if (!PinFormatRegex().IsMatch(rawPin))
            return BadRequest(ApiResponse.Fail("Mã PIN POS phải gồm 4 đến 6 chữ số (0–9)."));

        // Kiểm tra tránh trùng PIN giữa các tài khoản có quyền POS
        var allStaff = await repo.GetStaffPinListAsync(null, null);
        var target = allStaff.FirstOrDefault(s => s.UserId == userId);
        var checkBranchId = target?.BranchId ?? 0;
        if (checkBranchId > 0)
        {
            var sameBranchCandidates = await repo.GetPinAuthCandidatesAsync(checkBranchId);
            if (sameBranchCandidates.Any(c => c.UserId != userId && passwordHasher.VerifyPassword(rawPin, c.PosPinHash)))
                return Conflict(ApiResponse.Fail("Mã PIN này đã được một nhân viên khác trong cùng chi nhánh sử dụng. Vui lòng chọn PIN khác."));
        }

        var pinHash = passwordHasher.HashPassword(rawPin);
        await repo.SetStaffPinAsync(userId, pinHash);
        return Ok(ApiResponse.Ok("Đã cấp / cập nhật mã PIN POS thành công."));
    }
}
