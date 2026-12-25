using System.Security.Claims;
using System.Text.Json.Serialization;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers.Customer;

[ApiController]
[Route("api/v1/payments")]
public sealed class VnPayController(
    VnPayService vnPayService,
    ICustomerOrderRepository orderRepo) : ControllerBase
{
    public sealed record CreateVnPayRequest(int OrderId);

    private sealed record VnPayIpnResponse(
        [property: JsonPropertyName("RspCode")] string RspCode,
        [property: JsonPropertyName("Message")] string Message);

    [HttpPost("vnpay/create")]
    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    public async Task<IActionResult> CreatePaymentUrl([FromBody] CreateVnPayRequest request)
    {
        if (request.OrderId <= 0)
            return BadRequest(ApiResponse.Fail("Mã đơn hàng không hợp lệ."));

        if (!vnPayService.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                ApiResponse.Fail("Cổng thanh toán VNPay Sandbox chưa được cấu hình (VnPay:TmnCode / HashSecret)."));

        var userId = GetCustomerUserId();
        if (userId <= 0)
            return Unauthorized(ApiResponse.Fail("Phiên đăng nhập khách hàng không hợp lệ."));

        var order = await orderRepo.GetOrderForPaymentAsync(userId, request.OrderId);
        if (order is null)
            return NotFound(ApiResponse.Fail("Không tìm thấy đơn hàng thuộc tài khoản của bạn."));

        if (string.Equals(order.OrderStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))
            return BadRequest(ApiResponse.Fail("Đơn hàng đã bị hủy, không thể thanh toán."));

        if (string.Equals(order.PaymentStatus, "Paid", StringComparison.OrdinalIgnoreCase))
            return BadRequest(ApiResponse.Fail("Đơn hàng này đã được thanh toán trước đó."));

        var clientIp = HttpContext.Connection.RemoteIpAddress?.MapToIPv4().ToString() ?? "127.0.0.1";
        var paymentUrl = vnPayService.BuildPaymentUrl(
            order.OrderCode,
            order.TotalAmount,
            $"Thanh toan don hang {order.OrderCode} - Ca Phe Fiin",
            clientIp);

        return Ok(ApiResponse<object>.Ok(new
        {
            paymentUrl,
            orderCode = order.OrderCode,
            amount = order.TotalAmount,
        }));
    }

    [HttpGet("vnpay-ipn")]
    [AllowAnonymous]
    public async Task<IActionResult> HandleIpn()
    {
        if (!vnPayService.VerifySignature(Request.Query))
            return Ok(new VnPayIpnResponse("97", "Invalid signature"));

        var orderCode = Request.Query["vnp_TxnRef"].FirstOrDefault()?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(orderCode))
            return Ok(new VnPayIpnResponse("01", "Order not found"));

        var responseCode = Request.Query["vnp_ResponseCode"].FirstOrDefault();
        var txnStatus = Request.Query["vnp_TransactionStatus"].FirstOrDefault();
        var txnNo = Request.Query["vnp_TransactionNo"].FirstOrDefault() ?? string.Empty;
        var bankCode = Request.Query["vnp_BankCode"].FirstOrDefault();
        var payDate = Request.Query["vnp_PayDate"].FirstOrDefault();
        var amountRaw = Request.Query["vnp_Amount"].FirstOrDefault();

        if (!long.TryParse(amountRaw, out var amountMinor) || amountMinor <= 0 || amountMinor % 100 != 0)
            return Ok(new VnPayIpnResponse("04", "Invalid amount"));

        if (responseCode != "00" || txnStatus != "00")
            return Ok(new VnPayIpnResponse("00", "Confirm Success"));

        try
        {
            var amountVnd = amountMinor / 100m;
            var res = await orderRepo.ConfirmVnPayIpnAsync(orderCode, amountVnd, txnNo, bankCode, payDate);
            return Ok(new VnPayIpnResponse(res.RspCode, res.Message));
        }
        catch
        {
            return Ok(new VnPayIpnResponse("99", "Unknown error"));
        }
    }

    [HttpGet("vnpay-return")]
    [AllowAnonymous]
    public IActionResult HandleReturn()
    {
        // TODO [Middle Drill #2 - Phần 2]: Xử lý trang trả về cho trình duyệt khách hàng
        // Lưu ý bảo mật quan trọng khi phản biện:
        //   - KHÔNG dùng vnpay-return để tự đánh dấu Paid trong DB (vì URL trình duyệt dễ bị giả/đóng tab giữa chừng).
        //   - CHỈ xác thực chữ ký bằng vnPayService.VerifySignature(Request.Query) để hiển thị thông báo đúng cho khách,
        //     còn nguồn chân lý cập nhật Paid trong DB phải là webhook vnpay-ipn ở trên!
        var isValid = vnPayService.VerifySignature(Request.Query);
        var responseCode = Request.Query["vnp_ResponseCode"].FirstOrDefault();
        var orderCode = Request.Query["vnp_TxnRef"].FirstOrDefault() ?? string.Empty;
        var status = isValid && responseCode == "00" ? "success" : "failed";

        var baseUrl = vnPayService.FrontendReturnUrl.TrimEnd('/');
        var redirectUrl = $"{baseUrl}?tab=orders&vnpay={status}&orderCode={Uri.EscapeDataString(orderCode)}";
        return Redirect(redirectUrl);
    }

    private int GetCustomerUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(raw, out var id) ? id : 0;
    }
}
