using System.Security.Claims;
using System.Security.Cryptography;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.Auth;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace FiinCoffee.Api.Controllers;

public partial class AuthController
{
    private bool CanApproveRecovery()
        => User.IsInRole("Admin")
           || User.HasClaim("permission", "HRM_RBAC_RECOVERY")
           || User.HasClaim("permission", "HRM_EMP_LIST")
           || User.HasClaim("permission", "HRM_EMPLOYEE");

    /// <summary>
    /// Nhân viên gửi yêu cầu khôi phục mật khẩu (Email / Mã NV + 6 số cuối CCCD + Lý do)
    /// -> Đẩy vào hàng đợi Quản trị viên xác nhận và gửi link đặt lại mật khẩu qua Email.
    /// </summary>
    [HttpPost("internal-recovery/request")]
    [AllowAnonymous]
    public async Task<IActionResult> RequestInternalRecovery([FromBody] InternalRecoveryRequestDto request)
    {
        if (string.IsNullOrWhiteSpace(request.Identifier))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập Email hoặc mã nhân viên."));

        var target = await _authRepository.VerifyInternalRecoveryTargetAsync(request.Identifier, request.CitizenIdLast6);

        // Chống dò tài khoản: luôn trả phản hồi trung tính nếu không khớp
        if (target == null)
        {
            return Ok(ApiResponse<object>.Ok(
                new { submitted = true },
                "Yêu cầu đã được gửi tới quản trị viên. Vui lòng chờ email xác nhận."));
        }

        if (target.RecentRequestCount >= 3)
        {
            return StatusCode(StatusCodes.Status429TooManyRequests,
                ApiResponse.Fail("Bạn đã gửi quá 3 yêu cầu trong 15 phút. Vui lòng thử lại sau."));
        }

        await _authRepository.CreateInternalRecoveryRequestAsync(
            target.UserId,
            "ManagerApproval",
            null,
            request.Reason,
            15);

        return Ok(ApiResponse<object>.Ok(
            new { submitted = true },
            "Yêu cầu đã được gửi tới quản trị viên. Vui lòng chờ email xác nhận."));
    }

    /// <summary>
    /// Hoàn tất đặt lại mật khẩu từ liên kết 1 lần trong Email do Admin duyệt gửi.
    /// Tự động hủy token & đăng xuất toàn bộ phiên cũ.
    /// </summary>
    [HttpPost("internal-recovery/complete")]
    [AllowAnonymous]
    public async Task<IActionResult> CompleteInternalRecovery([FromBody] InternalRecoveryCompleteDto request)
    {
        var raw = request.TokenOrCode?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(raw))
            return BadRequest(ApiResponse.Fail("Liên kết đặt lại mật khẩu không hợp lệ."));

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            return BadRequest(ApiResponse.Fail("Mật khẩu mới tối thiểu 6 ký tự."));

        var tokenHash = HashToken(raw);
        var newHash = _passwordHasher.HashPassword(request.NewPassword);

        await _authRepository.CompleteInternalRecoveryAsync(tokenHash, newHash);
        return Ok(ApiResponse.Ok("Đặt lại mật khẩu thành công. Các phiên đăng nhập cũ đã được đăng xuất."));
    }

    [HttpGet("internal-recovery/pending")]
    [Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme)]
    public async Task<IActionResult> GetPendingInternalRecoveries()
    {
        if (!CanApproveRecovery())
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền duyệt yêu cầu khôi phục mật khẩu."));

        int? branchFilter = null;
        if (!User.IsInRole("Admin") && !User.IsInRole("HRManager")
            && int.TryParse(User.FindFirstValue("branch_id"), out var bid) && bid > 0)
        {
            branchFilter = bid;
        }

        var list = await _authRepository.GetPendingRecoveryRequestsAsync(branchFilter);
        return Ok(ApiResponse<List<PendingRecoveryRequestItemDto>>.Ok(list, "Tải danh sách yêu cầu khôi phục thành công."));
    }

    /// <summary>
    /// Quản trị viên xác nhận yêu cầu -> sinh Token 1 lần (15 phút, lưu SHA-256) và gửi link qua Email cho nhân viên.
    /// </summary>
    [HttpPost("internal-recovery/{recoveryId:int}/approve")]
    [Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme)]
    public async Task<IActionResult> ApproveInternalRecovery(int recoveryId)
    {
        if (!CanApproveRecovery() || !TryGetCurrentUserId(out var approverId))
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền duyệt yêu cầu này."));

        var rawToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var tokenHash = HashToken(rawToken);
        var resolved = await _authRepository.ResolveRecoveryRequestAsync(recoveryId, approverId, true, tokenHash, 15);

        var resetLink = $"{_emailSender.FrontendBaseUrl.TrimEnd('/')}/admin/login?recoveryToken={Uri.EscapeDataString(rawToken)}";
        var sentViaSmtp = false;

        if (!string.IsNullOrWhiteSpace(resolved.Email) && resolved.Email.Contains('@'))
        {
            var htmlBody = $@"
<div style=""font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #d8ceba;background:#faf7f0;color:#2b1e16"">
  <h2 style=""margin-top:0;color:#8c2d19"">Đặt lại mật khẩu · Cà Phê Fiin</h2>
  <p>Xin chào <strong>{System.Net.WebUtility.HtmlEncode(resolved.FullName)}</strong>,</p>
  <p>Quản trị viên đã xác nhận yêu cầu khôi phục mật khẩu của bạn. Bấm liên kết dưới đây để tự đặt mật khẩu mới (dùng <strong>1 lần</strong>, hiệu lực <strong>15 phút</strong>):</p>
  <p style=""margin:20px 0"">
    <a href=""{resetLink}"" style=""display:inline-block;padding:11px 20px;background:#8c2d19;color:#ffffff;text-decoration:none;font-weight:bold"">Đặt lại mật khẩu</a>
  </p>
</div>";

            sentViaSmtp = await _emailSender.SendAsync(resolved.Email, "[Cà Phê Fiin] Đặt lại mật khẩu tài khoản", htmlBody);
        }

        return Ok(ApiResponse<object>.Ok(
            new
            {
                recoveryId,
                email = resolved.Email,
                sentViaSmtp,
                devResetLink = _environment.IsDevelopment() && !sentViaSmtp ? resetLink : null,
                expireMinutes = 15
            },
            sentViaSmtp
                ? $"Đã duyệt và gửi liên kết đặt lại mật khẩu tới {resolved.Email}."
                : string.IsNullOrWhiteSpace(resolved.Email)
                    ? "Đã duyệt yêu cầu (tài khoản chưa có Email — dùng liên kết tạm bên dưới)."
                    : $"Đã duyệt yêu cầu cho {resolved.Email} (chưa cấu hình SMTP — dùng liên kết Dev bên dưới)."));
    }

    [HttpPost("internal-recovery/{recoveryId:int}/reject")]
    [Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme)]
    public async Task<IActionResult> RejectInternalRecovery(int recoveryId)
    {
        if (!CanApproveRecovery() || !TryGetCurrentUserId(out var approverId))
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Bạn không có quyền từ chối yêu cầu này."));

        await _authRepository.ResolveRecoveryRequestAsync(recoveryId, approverId, false, null, 15);
        return Ok(ApiResponse.Ok("Đã từ chối yêu cầu khôi phục mật khẩu."));
    }
}
