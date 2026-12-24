using System.Security.Cryptography;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.Auth;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;

namespace FiinCoffee.Api.Controllers;

public partial class AuthController
{
    /// <summary>
    /// Đổi mật khẩu của người dùng đang đăng nhập
    /// </summary>
    [HttpPost("change-password")]
    [Authorize(AuthenticationSchemes = $"{CookieAuthenticationDefaults.AuthenticationScheme},CustomerCookie")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
            return BadRequest(ApiResponse.Fail("Dữ liệu đổi mật khẩu không hợp lệ.", errors));
        }

        if (!TryGetCurrentUserId(out var userId))
        {
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập không hợp lệ."));
        }

        var record = await _authRepository.GetUserByIdAsync(userId);
        if (record == null)
        {
            return Unauthorized(ApiResponse.Fail("Không tìm thấy tài khoản."));
        }

        if (!_passwordHasher.VerifyPassword(request.CurrentPassword, record.PasswordHash))
        {
            return BadRequest(ApiResponse.Fail("Mật khẩu hiện tại không chính xác."));
        }

        var newHash = _passwordHasher.HashPassword(request.NewPassword);
        await _authRepository.ChangePasswordAsync(userId, newHash);

        return Ok(ApiResponse<bool>.Ok(true, "Đổi mật khẩu thành công."));
    }

    /// <summary>
    /// Gửi liên kết đặt lại mật khẩu tới Gmail
    /// </summary>
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequestDto request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ApiResponse.Fail("Email không hợp lệ."));

        try
        {
            var email = request.Email.Trim().ToLowerInvariant();
            var (actionLink, sentViaSmtp) = await IssueAndSendTokenEmailAsync(
                email,
                "PasswordReset",
                expireMinutes: 30,
                modeQuery: "reset-password",
                subject: "[Cà Phê Fiin] Đặt lại mật khẩu tài khoản",
                heading: "Yêu cầu đặt lại mật khẩu",
                description: "Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản Cà Phê Fiin. Liên kết dưới đây có hiệu lực trong 30 phút:",
                buttonText: "Đặt lại mật khẩu");

            return Ok(ApiResponse<object>.Ok(
                new
                {
                    sentViaSmtp,
                    devActionLink = _environment.IsDevelopment() && !sentViaSmtp ? actionLink : null,
                },
                sentViaSmtp
                    ? $"Đã gửi liên kết đặt lại mật khẩu tới {email}. Vui lòng kiểm tra hộp thư."
                    : $"Đã tạo liên kết đặt lại mật khẩu cho {email} (chưa cấu hình SMTP Gmail)."));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi gửi liên kết quên mật khẩu.");
            return BadRequest(ApiResponse.Fail("Không thể gửi liên kết đặt lại mật khẩu lúc này. Vui lòng thử lại sau."));
        }
    }

    /// <summary>
    /// Đặt lại mật khẩu mới từ token trong link Gmail
    /// </summary>
    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordByTokenRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
            return BadRequest(ApiResponse.Fail("Dữ liệu đặt lại mật khẩu chưa hợp lệ.", errors));
        }

        try
        {
            var tokenHash = HashToken(request.Token);
            var newHash = _passwordHasher.HashPassword(request.NewPassword);
            await _authRepository.ResetPasswordByTokenAsync(tokenHash, newHash);
            return Ok(ApiResponse<bool>.Ok(true, "Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới."));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi đặt lại mật khẩu bằng token.");
            return BadRequest(ApiResponse.Fail("Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."));
        }
    }

    [HttpPost("change-password/request")]
    [Authorize(AuthenticationSchemes = $"{CookieAuthenticationDefaults.AuthenticationScheme},CustomerCookie")]
    public async Task<IActionResult> RequestPasswordChange([FromBody] ChangePasswordRequestDto request)
    {
        if (string.IsNullOrWhiteSpace(request.CurrentPassword) || string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            return BadRequest(ApiResponse.Fail("Mật khẩu mới phải có ít nhất 6 ký tự."));

        if (!TryGetCurrentUserId(out var userId))
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập không hợp lệ."));

        var record = await _authRepository.GetUserByIdAsync(userId);
        if (record == null || string.IsNullOrWhiteSpace(record.Email))
            return NotFound(ApiResponse.Fail("Không tìm thấy tài khoản hoặc email."));

        if (!_passwordHasher.VerifyPassword(request.CurrentPassword, record.PasswordHash))
            return BadRequest(ApiResponse.Fail("Mật khẩu hiện tại không chính xác."));

        var newHash = _passwordHasher.HashPassword(request.NewPassword);
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

        await _authRepository.CreatePasswordChangeRequestAsync(userId, newHash, token);

        var confirmUrl = $"{_emailSender.FrontendBaseUrl.TrimEnd('/')}/profile?pwToken={Uri.EscapeDataString(token)}";
        var html = $"<p>Nhấn vào liên kết sau để xác nhận đổi mật khẩu:</p><p><a href=\"{confirmUrl}\">Xác nhận đổi mật khẩu</a></p>";

        await _emailSender.SendAsync(record.Email, "Xác nhận đổi mật khẩu - Cà Phê Fiin", html);
        return Ok(ApiResponse.Ok("Đã gửi email xác nhận đổi mật khẩu. Vui lòng kiểm tra hộp thư."));
    }

    [HttpGet("change-password/confirm")]
    [AllowAnonymous]
    public async Task<IActionResult> ConfirmPasswordChange([FromQuery] string token)
    {
        if (string.IsNullOrWhiteSpace(token))
            return BadRequest(ApiResponse.Fail("Thiếu mã xác nhận."));

        var affected = await _authRepository.ConfirmPasswordChangeAsync(token);

        if (affected <= 0)
            return BadRequest(ApiResponse.Fail("Liên kết xác nhận không hợp lệ hoặc đã hết hạn."));

        return Ok(ApiResponse.Ok("Đổi mật khẩu thành công!"));
    }

    private static AuthUserDto MapToDto(AuthUserRecord record, string activePortal, string sessionToken)
    {
        var perms = new HashSet<string>(record.Permissions, StringComparer.OrdinalIgnoreCase);
        var isAdminRole = record.Roles.Contains("Admin", StringComparer.OrdinalIgnoreCase);

        var modules = new List<string>();
        if (activePortal == "admin")
        {
            if (isAdminRole || perms.Any(p => p.StartsWith("CMS_", StringComparison.OrdinalIgnoreCase)))
                modules.Add("cms");
            if (isAdminRole || perms.Any(p => p.StartsWith("CRM_", StringComparison.OrdinalIgnoreCase)))
                modules.Add("crm");
            if (isAdminRole || perms.Any(p => p.StartsWith("HRM_", StringComparison.OrdinalIgnoreCase) || p.Equals("PAYROLL_MANAGE", StringComparison.OrdinalIgnoreCase) || p.Equals("SYSTEM_RBAC", StringComparison.OrdinalIgnoreCase)))
                modules.Add("hrm");
            if (isAdminRole || perms.Any(p => p.StartsWith("ERP_", StringComparison.OrdinalIgnoreCase) || p.Equals("REPORT_VIEW", StringComparison.OrdinalIgnoreCase)))
                modules.Add("erp");
        }
        else if (activePortal == "customer")
        {
            modules.Add("customer");
        }
        else
        {
            // Cổng Nhân viên (/staff): chỉ phục vụ phân hệ HRM cá nhân / trưởng ca
            modules.Add("hrm");
        }

        var roleDisplay = activePortal == "customer"
            ? "Khách hàng thành viên"
            : (!string.IsNullOrWhiteSpace(record.Position)
                ? record.Position
                : (record.RoleDescriptions.FirstOrDefault() ?? record.Roles.FirstOrDefault() ?? "Nhân viên"));

        return new AuthUserDto
        {
            UserId = record.UserId,
            Username = record.Username,
            FullName = record.FullName,
            Email = record.Email ?? string.Empty,
            PhoneNumber = record.PhoneNumber,
            MustChangePassword = record.MustChangePassword,
            IsEmailVerified = record.IsEmailVerified,
            CustomerId = record.CustomerId,
            EmployeeId = record.EmployeeId,
            EmployeeCode = record.EmployeeCode,
            Position = record.Position ?? string.Empty,
            BranchId = record.BranchId,
            BranchCode = record.BranchCode,
            BranchName = record.BranchName,
            HierarchyLevel = record.HierarchyLevel,
            ApprovalLevel = record.ApprovalLevel,
            Portal = activePortal,
            SessionToken = sessionToken,
            RoleDisplay = roleDisplay,
            Roles = record.Roles,
            Permissions = record.Permissions,
            Modules = modules,
        };
    }
}
