using System.Security.Claims;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
public sealed class CustomerMenuOrdersController(ICustomerOrderRepository repo) : ControllerBase
{
    private int? CurrentUserId =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null;

    [AllowAnonymous]
    [HttpGet("api/v1/menu")]
    public async Task<IActionResult> GetPublicMenu()
        => Ok(ApiResponse<object>.Ok(await repo.GetPublicMenuAsync()));

    [AllowAnonymous]
    [HttpGet("api/v1/membership/overview")]
    public async Task<IActionResult> GetPublicMembershipOverview()
        => Ok(ApiResponse<object>.Ok(await repo.GetPublicMembershipOverviewAsync()));

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpGet("api/v1/customer/cart")]
    public async Task<IActionResult> GetCart()
    {
        if (CurrentUserId is null) return Unauthorized();
        return Ok(ApiResponse<object>.Ok(await repo.GetCartAsync(CurrentUserId.Value)));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/cart/add")]
    public async Task<IActionResult> AddToCart([FromBody] AddCartDto req)
    {
        if (CurrentUserId is null) return Unauthorized();
        await repo.AddToCartAsync(CurrentUserId.Value, req.VariantId, req.Quantity, req.Notes);
        return Ok(ApiResponse.Ok("Đã thêm vào giỏ hàng."));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpDelete("api/v1/customer/cart/{cartItemId:int}")]
    public async Task<IActionResult> RemoveCartItem(int cartItemId)
    {
        if (CurrentUserId is null) return Unauthorized();
        await repo.RemoveCartItemAsync(CurrentUserId.Value, cartItemId);
        return Ok(ApiResponse.Ok("Đã xóa món khỏi giỏ hàng."));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPut("api/v1/customer/cart/{cartItemId:int}")]
    public async Task<IActionResult> UpdateCartQuantity(int cartItemId, [FromBody] UpdateCartQuantityDto req)
    {
        if (CurrentUserId is null) return Unauthorized();
        await repo.UpdateCartQuantityAsync(CurrentUserId.Value, cartItemId, req.Quantity);
        return Ok(ApiResponse.Ok("Đã cập nhật số lượng món."));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpGet("api/v1/customer/vouchers")]
    public async Task<IActionResult> GetVoucherWallet()
    {
        if (CurrentUserId is null) return Unauthorized();
        return Ok(ApiResponse<object>.Ok(await repo.GetVoucherWalletAsync(CurrentUserId.Value)));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/vouchers/{voucherId:int}/redeem")]
    public async Task<IActionResult> RedeemVoucher(int voucherId)
    {
        if (CurrentUserId is null) return Unauthorized();
        var points = await repo.RedeemVoucherAsync(CurrentUserId.Value, voucherId);
        return Ok(ApiResponse<object>.Ok(new { loyaltyPoints = points }, "Đổi Voucher thành công!"));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/orders")]
    public async Task<IActionResult> PlaceOrder([FromBody] PlaceOrderDto req)
    {
        if (CurrentUserId is null) return Unauthorized();
        var res = await repo.PlaceOrderAsync(CurrentUserId.Value, req.OrderType, req.CustomerVoucherId, req.BranchId);
        return Ok(ApiResponse<object>.Ok(res, "Đặt hàng thành công!"));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/orders/{orderId:int}/pay")]
    public async Task<IActionResult> PayOrder(int orderId, [FromBody] PayOrderDto? req)
    {
        if (CurrentUserId is null) return Unauthorized();
        var res = await repo.PayOrderAsync(CurrentUserId.Value, orderId, req?.PaymentMethod ?? "VietQR", req?.ReferenceCode);
        return Ok(ApiResponse<object>.Ok(res, "Thanh toán đơn hàng thành công!"));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpGet("api/v1/customer/orders")]
    public async Task<IActionResult> GetMyOrders()
    {
        if (CurrentUserId is null) return Unauthorized();
        return Ok(ApiResponse<object>.Ok(await repo.GetMyOrdersAsync(CurrentUserId.Value)));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/orders/{orderId:int}/cancel")]
    public async Task<IActionResult> CancelOrReturnOrder(int orderId, [FromBody] CancelOrderDto? req)
    {
        if (CurrentUserId is null) return Unauthorized();
        await repo.CancelOrReturnOrderAsync(CurrentUserId.Value, orderId, req?.Reason ?? "Khách hàng yêu cầu hủy/trả");
        return Ok(ApiResponse.Ok("Đã xử lý yêu cầu hủy/trả đơn hàng."));
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPost("api/v1/customer/orders/{orderId:int}/confirm-received")]
    public async Task<IActionResult> ConfirmReceivedOrder(int orderId)
    {
        if (CurrentUserId is null) return Unauthorized();
        if (orderId <= 0) return BadRequest(ApiResponse.Fail("Mã đơn hàng không hợp lệ."));
        try
        {
            var res = await repo.ConfirmOrderReceivedAsync(CurrentUserId.Value, orderId);
            return Ok(ApiResponse<object>.Ok(res, "Cảm ơn bạn đã xác nhận nhận hàng thành công!"));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    public sealed record AddCartDto(int VariantId, int Quantity = 1, string? Notes = null);
    public sealed record UpdateCartQuantityDto(int Quantity = 1);
    public sealed record PlaceOrderDto(string OrderType = "OnlineDelivery", int? CustomerVoucherId = null, int? BranchId = null);
    public sealed record PayOrderDto(string PaymentMethod = "VietQR", string? ReferenceCode = null);
    public sealed record CancelOrderDto(string? Reason = null);
}
