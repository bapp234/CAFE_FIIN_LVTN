using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.Auth;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Security;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
[Produces("application/json")]
public partial class AuthController : ControllerBase
{
    private readonly IAuthRepository _authRepository;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IEmailSender _emailSender;
    private readonly IWebHostEnvironment _environment;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        IAuthRepository authRepository,
        IPasswordHasher passwordHasher,
        IEmailSender emailSender,
        IWebHostEnvironment environment,
        ILogger<AuthController> logger)
    {
        _authRepository = authRepository;
        _passwordHasher = passwordHasher;
        _emailSender = emailSender;
        _environment = environment;
        _logger = logger;
    }

    /// <summary>
    /// Đăng nhập thật bằng Username / Email / Mã NV với kiểm tra cổng (Admin Portal vs Staff Portal) và cấp HttpOnly Cookie
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
            return BadRequest(ApiResponse.Fail("Vui lòng nhập đầy đủ thông tin đăng nhập.", errors));
        }

        var record = await _authRepository.GetUserForLoginAsync(request.Identifier);
        if (record == null)
        {
            return Unauthorized(ApiResponse.Fail("Tài khoản hoặc mật khẩu không chính xác."));
        }

        if (!record.IsActive)
        {
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên."));
        }

        if (string.Equals(record.EmployeeStatus, "resigned", StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Nhân sự này đã nghỉ việc và không còn quyền truy cập hệ thống."));
        }

        if (!_passwordHasher.VerifyPassword(request.Password, record.PasswordHash))
        {
            return Unauthorized(ApiResponse.Fail("Tài khoản hoặc mật khẩu không chính xác."));
        }

        var requestedPortal = (request.Portal ?? "admin").Trim().ToLowerInvariant();
        if (requestedPortal == "customer")
        {
            if (record.CustomerId == null && !record.Roles.Contains("Customer", StringComparer.OrdinalIgnoreCase))
            {
                return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Tài khoản này là tài khoản nội bộ, không phải tài khoản khách hàng."));
            }

            if (!record.IsEmailVerified)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    success = false,
                    code = "EMAIL_NOT_VERIFIED",
                    email = record.Email,
                    message = "Tài khoản chưa xác thực Gmail. Vui lòng kiểm tra hộp thư hoặc bấm gửi lại liên kết xác thực."
                });
            }
        }
        else
        {
            var isAdminEligible = record.HierarchyLevel >= 3 || record.Roles.Contains("Admin", StringComparer.OrdinalIgnoreCase);

            // Chặn chéo cổng: Nhân viên cấp 1-2 không thể đăng nhập qua Cổng Quản trị (/admin/login)
            if (requestedPortal == "admin" && !isAdminEligible)
            {
                _logger.LogWarning("Chặn đăng nhập chéo cổng: User {Username} (Cấp {Level}) cố đăng nhập vào Admin Portal.", record.Username, record.HierarchyLevel);
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    success = false,
                    code = "WRONG_PORTAL",
                    expectedPortal = "staff",
                    redirectUrl = "/staff/login",
                    message = "Tài khoản nhân viên (Cấp 1–2) không được đăng nhập tại Cổng Quản trị. Vui lòng chuyển sang Cổng Nhân viên (/staff/login)."
                });
            }
        }

        var activePortal = requestedPortal switch
        {
            "staff" => "staff",
            "customer" => "customer",
            _ => "admin",
        };

        var authScheme = activePortal == "customer"
            ? "CustomerCookie"
            : CookieAuthenticationDefaults.AuthenticationScheme;

        var sessionToken = string.Empty;
        if (activePortal != "customer")
        {
            sessionToken = Guid.NewGuid().ToString("N");
            await _authRepository.UpdateActiveSessionTokenAsync(record.UserId, sessionToken);
        }

        var userDto = MapToDto(record, activePortal, sessionToken);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, record.UserId.ToString()),
            new(ClaimTypes.Name, record.Username),
            new(ClaimTypes.GivenName, record.FullName),
            new("hierarchy_level", record.HierarchyLevel.ToString()),
            new("approval_level", record.ApprovalLevel.ToString()),
            new("portal", activePortal),
            new("session_token", sessionToken),
        };

        if (!string.IsNullOrWhiteSpace(record.Email))
            claims.Add(new Claim(ClaimTypes.Email, record.Email));
        if (record.CustomerId.HasValue)
            claims.Add(new Claim("customer_id", record.CustomerId.Value.ToString()));
        if (record.EmployeeId.HasValue)
            claims.Add(new Claim("employee_id", record.EmployeeId.Value.ToString()));
        if (!string.IsNullOrWhiteSpace(record.EmployeeCode))
            claims.Add(new Claim("employee_code", record.EmployeeCode));
        if (record.BranchId.HasValue)
            claims.Add(new Claim("branch_id", record.BranchId.Value.ToString()));

        foreach (var role in record.Roles)
            claims.Add(new Claim(ClaimTypes.Role, role));
        foreach (var perm in record.Permissions)
            claims.Add(new Claim("permission", perm));

        var identity = new ClaimsIdentity(claims, authScheme);
        var principal = new ClaimsPrincipal(identity);

        await HttpContext.SignInAsync(
            authScheme,
            principal,
            new AuthenticationProperties
            {
                IsPersistent = true,
                ExpiresUtc = DateTimeOffset.UtcNow.AddHours(12),
                AllowRefresh = true,
            });

        _logger.LogInformation("User {Username} (Cấp {Level}) đăng nhập thành công vào cổng {Portal}.", record.Username, record.HierarchyLevel, activePortal);

        return Ok(ApiResponse<AuthUserDto>.Ok(userDto, "Đăng nhập thành công."));
    }

    /// <summary>
    /// Lấy thông tin phiên đăng nhập hiện tại từ HttpOnly Cookie (truy vấn lại quyền mới nhất từ CSDL)
    /// </summary>
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var staffAuth = await HttpContext.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        var customerAuth = await HttpContext.AuthenticateAsync("CustomerCookie");

        var activePrincipal = staffAuth.Succeeded
            ? staffAuth.Principal
            : (customerAuth.Succeeded ? customerAuth.Principal : null);

        var isCustomerScheme = !staffAuth.Succeeded && customerAuth.Succeeded;

        if (activePrincipal == null)
        {
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập chưa được xác thực hoặc đã hết hạn."));
        }

        var userIdClaim = activePrincipal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập không hợp lệ."));
        }

        var record = await _authRepository.GetUserByIdAsync(userId);
        if (record == null || !record.IsActive || (!isCustomerScheme && string.Equals(record.EmployeeStatus, "resigned", StringComparison.OrdinalIgnoreCase)))
        {
            await HttpContext.SignOutAsync(isCustomerScheme ? "CustomerCookie" : CookieAuthenticationDefaults.AuthenticationScheme);
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập đã hết hiệu lực."));
        }

        if (!isCustomerScheme)
        {
            var tabToken = Request.Headers["X-Tab-Session-Id"].FirstOrDefault();
            var cookieToken = activePrincipal.FindFirstValue("session_token");
            var presentedToken = !string.IsNullOrWhiteSpace(tabToken) ? tabToken : cookieToken;

            if (string.IsNullOrWhiteSpace(record.ActiveSessionToken) ||
                !string.Equals(record.ActiveSessionToken, presentedToken, StringComparison.Ordinal))
            {
                return Unauthorized(new
                {
                    success = false,
                    code = "SESSION_REPLACED",
                    message = "Tài khoản đã được đăng nhập ở một cửa sổ khác hoặc phiên đã kết thúc."
                });
            }
        }

        var portal = isCustomerScheme
            ? "customer"
            : (activePrincipal.FindFirstValue("portal") ?? (record.HierarchyLevel >= 3 ? "admin" : "staff"));

        var userDto = MapToDto(record, portal, record.ActiveSessionToken ?? string.Empty);
        return Ok(ApiResponse<AuthUserDto>.Ok(userDto, "Lấy thông tin phiên đăng nhập thành công."));
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout([FromQuery] string? portal = null)
    {
        if (string.Equals(portal, "customer", StringComparison.OrdinalIgnoreCase))
        {
            await HttpContext.SignOutAsync("CustomerCookie");
            return Ok(ApiResponse<bool>.Ok(true, "Đã đăng xuất tài khoản khách hàng."));
        }

        var staffAuth = await HttpContext.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        var userIdStr = staffAuth.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (int.TryParse(userIdStr, out var userId))
        {
            var tabToken = Request.Headers["X-Tab-Session-Id"].FirstOrDefault();
            var record = await _authRepository.GetUserByIdAsync(userId);
            if (record != null && (string.IsNullOrWhiteSpace(tabToken) || string.Equals(record.ActiveSessionToken, tabToken, StringComparison.Ordinal)))
            {
                await _authRepository.UpdateActiveSessionTokenAsync(userId, null);
            }
        }

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Ok(ApiResponse<bool>.Ok(true, "Đã đăng xuất khỏi hệ thống."));
    }

    private bool TryGetCurrentUserId(out int userId)
        => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
}
