using System.Security.Claims;

namespace FiinCoffee.Api.Extensions;

public static class ClaimsPrincipalExtensions
{
    public static int GetUserId(this ClaimsPrincipal principal)
    {
        var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(raw, out var userId) || userId <= 0)
        {
            throw new UnauthorizedAccessException("Không xác định được mã định danh người dùng từ phiên đăng nhập.");
        }
        return userId;
    }

    /// <summary>
    /// Đọc UserId đích danh từ danh tính CustomerCookie (tránh lấy nhầm UserId Admin khi mở song song 2 tab trên cùng trình duyệt).
    /// </summary>
    public static bool TryGetCustomerUserId(this ClaimsPrincipal principal, out int userId)
    {
        var customerIdentity = principal.Identities.FirstOrDefault(i =>
            i.IsAuthenticated &&
            string.Equals(i.AuthenticationType, "CustomerCookie", StringComparison.Ordinal));
        var raw = customerIdentity?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return int.TryParse(raw, out userId) && userId > 0;
    }
}