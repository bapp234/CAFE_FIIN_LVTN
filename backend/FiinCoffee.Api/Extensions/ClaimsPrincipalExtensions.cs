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
}