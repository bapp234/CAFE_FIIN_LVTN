using System.Security.Cryptography;
using System.Text;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace FiinCoffee.Api.Controllers;

public partial class AuthController
{
    /// <summary>
    /// Đăng ký tài khoản Khách hàng mới và gửi liên kết xác thực qua Gmail
    /// </summary>
    [HttpPost("register")]
    [AllowAnonymous]
    public async Task<IActionResult> RegisterCustomer([FromBody] CustomerRegisterRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
            return BadRequest(ApiResponse.Fail("Thông tin đăng ký chưa hợp lệ.", errors));
        }

        try
        {
            var email = request.Email.Trim().ToLowerInvariant();
            var passwordHash = _passwordHasher.HashPassword(request.Password);
            var (userId, customerId) = await _authRepository.RegisterCustomerAsync(
                email,
                passwordHash,
                request.FullName,
                request.PhoneNumber,
                email);

            var (actionLink, sentViaSmtp) = await IssueAndSendTokenEmailAsync(
                email,
                "EmailVerify",
                expireMinutes: 1440,
                modeQuery: "verify-email",
                subject: "[Cà Phê Fiin] Xác thực tài khoản thành viên",
                heading: "Xác thực tài khoản Cà Phê Fiin",
                description: "Cảm ơn bạn đã đăng ký thành viên. Vui lòng bấm vào nút bên dưới để xác thực địa chỉ Gmail (liên kết có hiệu lực trong 24 giờ):",
                buttonText: "Xác thực tài khoản ngay");

            return Ok(ApiResponse<object>.Ok(
                new
                {
                    userId,
                    customerId,
                    sentViaSmtp,
                    devActionLink = _environment.IsDevelopment() && !sentViaSmtp ? actionLink : null,
                },
                sentViaSmtp
                    ? "Đăng ký thành công! Vui lòng kiểm tra hộp thư Gmail để xác thực tài khoản."
                    : "Đăng ký thành công! (Chưa cấu hình SMTP Gmail, hãy dùng liên kết xác thực hiển thị bên dưới để kích hoạt)."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Gửi lại liên kết xác thực Gmail cho tài khoản chưa kích hoạt
    /// </summary>
    [HttpPost("resend-verification")]
    [AllowAnonymous]
    public async Task<IActionResult> ResendVerification([FromBody] ForgotPasswordRequestDto request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ApiResponse.Fail("Email không hợp lệ."));

        try
        {
            var email = request.Email.Trim().ToLowerInvariant();
            var record = await _authRepository.GetUserForLoginAsync(email);
            if (record == null)
                return BadRequest(ApiResponse.Fail("Không tìm thấy tài khoản gắn với email này."));

            if (record.IsEmailVerified)
                return Ok(ApiResponse<object>.Ok(new { alreadyVerified = true }, "Tài khoản này đã được xác thực trước đó."));

            var (actionLink, sentViaSmtp) = await IssueAndSendTokenEmailAsync(
                email,
                "EmailVerify",
                expireMinutes: 1440,
                modeQuery: "verify-email",
                subject: "[Cà Phê Fiin] Gửi lại liên kết xác thực tài khoản",
                heading: "Xác thực tài khoản Cà Phê Fiin",
                description: "Vui lòng bấm vào nút bên dưới để hoàn tất xác thực địa chỉ Gmail của bạn:",
                buttonText: "Xác thực tài khoản");

            return Ok(ApiResponse<object>.Ok(
                new
                {
                    sentViaSmtp,
                    devActionLink = _environment.IsDevelopment() && !sentViaSmtp ? actionLink : null,
                },
                sentViaSmtp
                    ? "Đã gửi lại liên kết xác thực tới Gmail của bạn."
                    : "Đã tạo liên kết xác thực mới (chưa cấu hình SMTP Gmail)."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    /// <summary>
    /// Xác thực tài khoản từ token trong link Gmail
    /// </summary>
    [HttpPost("verify-email")]
    [AllowAnonymous]
    public async Task<IActionResult> VerifyEmail([FromBody] VerifyEmailRequestDto request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ApiResponse.Fail("Liên kết xác thực không hợp lệ."));

        try
        {
            var tokenHash = HashToken(request.Token);
            await _authRepository.VerifyEmailTokenAsync(tokenHash);
            return Ok(ApiResponse<bool>.Ok(true, "Xác thực tài khoản thành công! Bạn có thể đăng nhập ngay."));
        }
        catch (Exception ex)
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    private async Task<(string ActionLink, bool SentViaSmtp)> IssueAndSendTokenEmailAsync(
        string email,
        string tokenType,
        int expireMinutes,
        string modeQuery,
        string subject,
        string heading,
        string description,
        string buttonText)
    {
        var rawToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var tokenHash = HashToken(rawToken);
        var issued = await _authRepository.CreateAuthTokenAsync(email, tokenType, tokenHash, expireMinutes);
        var actionLink = $"{_emailSender.FrontendBaseUrl}/auth?mode={modeQuery}&token={Uri.EscapeDataString(rawToken)}";

        var htmlBody = $@"
<div style=""font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e6dcc8;border-radius:8px;background:#faf7f0;color:#2b1e16"">
  <h2 style=""margin-top:0;color:#2f5d58"">{heading}</h2>
  <p>Xin chào <strong>{System.Net.WebUtility.HtmlEncode(issued.FullName)}</strong>,</p>
  <p>{description}</p>
  <p style=""margin:24px 0"">
    <a href=""{actionLink}"" style=""display:inline-block;padding:12px 20px;background:#2f5d58;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold"">{buttonText}</a>
  </p>
  <p style=""font-size:12px;color:#6d5c4d"">Nếu nút không hoạt động, bạn có thể dán đường dẫn sau vào trình duyệt:<br/>{actionLink}</p>
</div>";

        var sentViaSmtp = await _emailSender.SendAsync(email, subject, htmlBody);
        return (actionLink, sentViaSmtp);
    }

    private static string HashToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken.Trim()));
        return Convert.ToHexString(bytes);
    }
}
