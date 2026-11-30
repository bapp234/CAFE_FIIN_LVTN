using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/orders")]
[Authorize]
public sealed class CrmOrdersController(ICrmRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetOrders(
        [FromQuery] string? search = null,
        [FromQuery] string? orderType = null,
        [FromQuery] string? orderStatus = null,
        [FromQuery] string? paymentStatus = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 50)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetOrdersAsync(search, orderType, orderStatus, paymentStatus, sortOrder, offset, limit),
            "Lấy danh sách đơn hàng thành công."));

    [HttpGet("abandoned-carts")]
    public async Task<IActionResult> GetAbandonedCarts(
        [FromQuery] string? search = null,
        [FromQuery] string? sortOrder = "newest")
        => Ok(ApiResponse<object>.Ok(
            await repo.GetAbandonedCartsAsync(search, sortOrder),
            "Lấy danh sách giỏ hàng đang chọn thành công."));
}
