using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

/// <summary>
/// Cổng B2B công khai dành riêng cho Nhà cung cấp mở Magic Link báo giá 1 lần (không cấp tài khoản nội bộ).
/// </summary>
[ApiController]
[Route("api/v1/public/supplier-quotes")]
[AllowAnonymous]
public sealed class PublicSupplierQuoteController(IErpOperationsRepository repo) : ControllerBase
{
    [HttpGet("{token}")]
    public async Task<IActionResult> GetByToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length < 16)
            return NotFound(ApiResponse.Fail("Đường dẫn báo giá không hợp lệ."));

        try
        {
            var data = await repo.GetPublicSupplierQuoteAsync(token.Trim());
            return Ok(ApiResponse<object>.Ok(data));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return MapTokenError(ex.Message);
        }
    }

    [HttpPost("{token}")]
    public async Task<IActionResult> SubmitQuote(string token, [FromBody] SubmitPublicQuoteRequest req)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length < 16)
            return NotFound(ApiResponse.Fail("Đường dẫn báo giá không hợp lệ."));
        if (req.Items is null || req.Items.Count == 0)
            return BadRequest(ApiResponse.Fail("Vui lòng nhập ít nhất 1 dòng báo giá."));

        try
        {
            var result = await repo.SubmitPublicSupplierQuoteAsync(token.Trim(), req);
            return Ok(ApiResponse<object>.Ok(result, "Đã gửi báo giá thành công. Đường dẫn báo giá đã được đóng."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return MapTokenError(ex.Message);
        }
    }

    private IActionResult MapTokenError(string message) => message switch
    {
        "TOKEN_NOT_FOUND" => NotFound(ApiResponse.Fail("Đường dẫn báo giá không tồn tại hoặc đã bị hủy.")),
        "TOKEN_USED" => StatusCode(StatusCodes.Status410Gone, ApiResponse.Fail("Phiếu báo giá này đã được gửi phản hồi và tự động khóa.")),
        "TOKEN_EXPIRED" => StatusCode(StatusCodes.Status410Gone, ApiResponse.Fail("Đường dẫn báo giá đã hết hạn hiệu lực. Vui lòng liên hệ Cà Phê Fiin để nhận link mới.")),
        _ => BadRequest(ApiResponse.Fail(message))
    };
}
