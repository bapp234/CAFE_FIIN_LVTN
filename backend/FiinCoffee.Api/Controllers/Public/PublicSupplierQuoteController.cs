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

        var (normalizedReq, validationError) = NormalizeAndValidateQuote(req);
        if (validationError is not null)
            return BadRequest(ApiResponse.Fail(validationError));

        try
        {
            var result = await repo.SubmitPublicSupplierQuoteAsync(token.Trim(), normalizedReq);
            return Ok(ApiResponse<object>.Ok(result, "Đã gửi báo giá thành công. Đường dẫn báo giá đã được đóng."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return MapTokenError(ex.Message);
        }
    }

    private static (SubmitPublicQuoteRequest Normalized, string? Error) NormalizeAndValidateQuote(SubmitPublicQuoteRequest req)
    {
        var seenIds = new HashSet<int>();
        var normalizedItems = new List<SubmitPublicQuoteItemDto>(req.Items.Count);

        foreach (var item in req.Items)
        {
            if (item.PoItemId <= 0 || !seenIds.Add(item.PoItemId))
                return (req, "Danh sách dòng báo giá chứa mã dòng không hợp lệ hoặc bị trùng lặp.");

            if (item.IsUnavailable)
            {
                // Ép UnitPrice = 0 cho dòng NCC báo hết hàng, giữ nguyên dòng làm Audit Trail
                var reason = string.IsNullOrWhiteSpace(item.UnavailableReason)
                    ? "NCC báo hết hàng / ngừng cung cấp"
                    : item.UnavailableReason.Trim();
                if (reason.Length > 250)
                    return (req, "Lý do hết hàng không được vượt quá 250 ký tự.");

                normalizedItems.Add(item with
                {
                    UnitPrice = 0m,
                    UnavailableReason = reason,
                    Notes = string.IsNullOrWhiteSpace(item.Notes) ? null : item.Notes.Trim()
                });
            }
            else
            {
                if (item.UnitPrice <= 0m)
                    return (req, "Các mặt hàng còn cung cấp phải nhập đơn giá (chưa VAT) lớn hơn 0.");

                normalizedItems.Add(item with
                {
                    UnavailableReason = null,
                    Notes = string.IsNullOrWhiteSpace(item.Notes) ? null : item.Notes.Trim()
                });
            }
        }

        // Khóa bảo mật: không cho phép link công khai tự ghi đè thông tin tài khoản ngân hàng NCC (tránh giả mạo STK nhận VietQR)
        return (req with
        {
            BankName = null,
            BankAccountNo = null,
            BankAccountHolder = null,
            Items = normalizedItems
        }, null);
    }

    private IActionResult MapTokenError(string message) => message switch
    {
        "TOKEN_NOT_FOUND" => NotFound(ApiResponse.Fail("Đường dẫn báo giá không tồn tại hoặc đã bị hủy.")),
        "TOKEN_USED" => StatusCode(StatusCodes.Status410Gone, ApiResponse.Fail("Phiếu báo giá này đã được gửi phản hồi và tự động khóa.")),
        "TOKEN_EXPIRED" => StatusCode(StatusCodes.Status410Gone, ApiResponse.Fail("Đường dẫn báo giá đã hết hạn hiệu lực. Vui lòng liên hệ Cà Phê Fiin để nhận link mới.")),
        _ => BadRequest(ApiResponse.Fail(message))
    };
}
