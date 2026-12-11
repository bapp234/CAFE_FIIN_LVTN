using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/erp")]
[Authorize]
public sealed class ErpOperationsController(IErpOperationsRepository repo, IConfiguration config) : ControllerBase
{
    private int? CurrentUserId =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null;

    [HttpGet("inventory/central")]
    public async Task<IActionResult> GetCentralInventory(
        [FromQuery] string? search = null,
        [FromQuery] string? group = null,
        [FromQuery] string? itemType = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetCentralInventoryAsync(search, group, itemType)));

    [HttpPost("inventory/ingredients")]
    public async Task<IActionResult> SaveIngredient([FromBody] SaveIngredientRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.IngredientCode) || string.IsNullOrWhiteSpace(req.IngredientName))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã và tên hàng / vật tư."));
        try
        {
            var id = await repo.SaveIngredientAsync(req);
            return Ok(ApiResponse<object>.Ok(new { ingredientId = id }, "Lưu mã kho thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("inventory/ingredients/{ingredientId:int}")]
    public async Task<IActionResult> DeleteIngredient(int ingredientId)
    {
        try
        {
            var softDeleted = await repo.DeleteIngredientAsync(ingredientId);
            return Ok(ApiResponse<object>.Ok(
                new { ingredientId, softDeleted },
                softDeleted
                    ? "Mã kho đã có lịch sử giao dịch nên đã chuyển sang Ngừng dùng."
                    : "Đã xóa mã kho thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("inventory/ingredients/{variantId:int}/toggle-retail")]
    public async Task<IActionResult> ToggleRetail1to1(int variantId, [FromBody] ToggleRetail1to1Request req)
    {
        try
        {
            var result = await repo.ToggleRetail1to1Async(variantId, req);
            var msg = req.CanBeSold
                ? "Đã mở bán 1-1: mặt hàng đã xuất hiện trên Danh sách sản phẩm."
                : "Đã ngừng bán 1-1: mặt hàng vẫn được giữ nguyên trong Kho tổng.";
            return Ok(ApiResponse<object>.Ok(result, msg));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("inventory/ingredients/{variantId:int}/adjust")]
    public async Task<IActionResult> AdjustCentralStock(int variantId, [FromBody] AdjustCentralStockRequest req)
    {
        if (req.ActualStock < 0)
            return BadRequest(ApiResponse.Fail("Tồn kho thực tế không được âm."));
        if (string.IsNullOrWhiteSpace(req.Reason))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập lý do kiểm kê / điều chỉnh tồn kho."));
        try
        {
            var result = await repo.AdjustCentralStockAsync(variantId, req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(result, "Đã cập nhật tồn kho kiểm kê và ghi sổ cái kho."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("transfers")]
    public async Task<IActionResult> GetTransfers([FromQuery] int? branchId = null, [FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetTransfersAsync(branchId, status)));

    [HttpPost("transfers/{transferId:int}/approve")]
    public async Task<IActionResult> ApproveTransfer(int transferId)
    {
        await repo.ApproveTransferAsync(transferId, CurrentUserId);
        return Ok(ApiResponse.Ok("Đã duyệt xuất kho."));
    }

    [HttpPost("transfers/{transferId:int}/reject")]
    public async Task<IActionResult> RejectTransfer(int transferId)
    {
        await repo.RejectTransferAsync(transferId);
        return Ok(ApiResponse.Ok("Đã từ chối phiếu xin."));
    }

    [HttpGet("periodic-rules")]
    public async Task<IActionResult> GetPeriodicRules()
        => Ok(ApiResponse<object>.Ok(await repo.GetPeriodicRulesAsync()));

    [HttpPost("periodic-rules")]
    public async Task<IActionResult> SavePeriodicRule([FromBody] SavePeriodicRuleRequest req)
    {
        var id = await repo.SavePeriodicRuleAsync(req);
        return Ok(ApiResponse<object>.Ok(new { ruleId = id }, "Lưu thiết lập định kỳ thành công."));
    }

    [HttpGet("inventory/transactions")]
    public async Task<IActionResult> GetInventoryTransactions([FromQuery] int? branchId = null, [FromQuery] string? txType = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetInventoryTransactionsAsync(branchId, txType)));

    [HttpGet("branch/inventory")]
    public async Task<IActionResult> GetBranchInventory([FromQuery] int branchId, [FromQuery] string? search = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetBranchInventoryAsync(branchId, search)));

    [HttpPost("branch/transfer-requests")]
    public async Task<IActionResult> CreateExtraTransferRequest([FromBody] CreateExtraRequestDto req)
    {
        var id = await repo.CreateExtraTransferRequestAsync(req, CurrentUserId);
        return Ok(ApiResponse<object>.Ok(new { transferId = id }, "Đã gửi đơn xin nhập kho."));
    }

    [HttpPost("transfers/{transferId:int}/receive")]
    public async Task<IActionResult> ConfirmTransferReceived(int transferId)
    {
        await repo.ConfirmTransferReceivedAsync(transferId, CurrentUserId);
        return Ok(ApiResponse.Ok("Đã xác nhận nhập hàng vào kho chi nhánh."));
    }

    [HttpGet("variants")]
    public async Task<IActionResult> GetVariants()
        => Ok(ApiResponse<object>.Ok(await repo.GetVariantsAsync()));

    [HttpGet("recipes")]
    public async Task<IActionResult> GetRecipes([FromQuery] string? search = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetRecipesAsync(search)));

    [HttpPost("recipes")]
    public async Task<IActionResult> SaveRecipe([FromBody] SaveRecipeRequest req)
    {
        try
        {
            var id = await repo.SaveRecipeAsync(req);
            return Ok(ApiResponse<object>.Ok(new { recipeId = id }, "Lưu định mức vật tư thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("recipes/{recipeId:int}")]
    public async Task<IActionResult> DeleteRecipe(int recipeId)
    {
        try
        {
            await repo.DeleteRecipeAsync(recipeId);
            return Ok(ApiResponse.Ok("Đã xóa định mức vật tư."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("branch/delivery-settings")]
    public async Task<IActionResult> GetBranchDeliverySettings([FromQuery] int? branchId = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetBranchDeliverySettingsAsync(branchId)));

    [HttpPost("branch/delivery-settings")]
    public async Task<IActionResult> SaveBranchDeliverySettings([FromBody] SaveDeliverySettingsRequest req)
    {
        await repo.SaveBranchDeliverySettingsAsync(req);
        return Ok(ApiResponse.Ok("Đã lưu cấu hình giao hàng & phí ship."));
    }

    [HttpGet("tax-rates")]
    public async Task<IActionResult> GetTaxRates([FromQuery] DateTime? asOfDate = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetTaxRatesAsync(asOfDate)));

    [HttpGet("suppliers")]
    public async Task<IActionResult> GetSuppliers([FromQuery] string? search = null)
                => Ok(ApiResponse<object>.Ok(await repo.GetSuppliersAsync(search)));

    [HttpPost("suppliers")]
    public async Task<IActionResult> SaveSupplier([FromBody] SaveSupplierRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.SupplierCode) || string.IsNullOrWhiteSpace(req.SupplierName))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã và tên nhà cung cấp."));

        if (!string.IsNullOrWhiteSpace(req.TaxCode)
            && !Regex.IsMatch(req.TaxCode.Trim(), @"^\d{10}(-\d{3})?$"))
        {
            return BadRequest(ApiResponse.Fail("Mã số thuế phải gồm 10 chữ số hoặc định dạng chi nhánh 10 số-3 số (VD: 0312345678-001)."));
        }
        
        try
        {
            var id = await repo.SaveSupplierAsync(req);
            return Ok(ApiResponse<object>.Ok(new { supplierId = id }, "Lưu nhà cung cấp thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("suppliers/{supplierId:int}")]
    public async Task<IActionResult> DeleteSupplier(int supplierId)
    {
        try
        {
            await repo.DeleteSupplierAsync(supplierId);
            return Ok(ApiResponse.Ok("Đã xóa nhà cung cấp."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("purchase-orders")]
    public async Task<IActionResult> GetPurchaseOrders([FromQuery] string? search = null, [FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetPurchaseOrdersAsync(search, status)));

    [HttpGet("purchase-orders/{poId:int}")]
    public async Task<IActionResult> GetPurchaseOrderDetail(int poId)
    {
        var detail = await repo.GetPurchaseOrderDetailAsync(poId);
        return detail is null
            ? NotFound(ApiResponse.Fail("Không tìm thấy phiếu mua hàng."))
            : Ok(ApiResponse<object>.Ok(detail));
    }

    [HttpPost("purchase-orders")]
    public async Task<IActionResult> SavePurchaseOrder([FromBody] SavePoRequest req)
    {
        try
        {
            var id = await repo.SavePurchaseOrderAsync(req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(new { poId = id }, "Lưu phiếu mua hàng thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("purchase-orders/{poId:int}/send-rfq")]
    public async Task<IActionResult> SendPurchaseRfq(int poId, [FromBody] SendRfqRequest? req = null)
    {
        try
        {
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
            var result = await repo.SendPurchaseRfqAsync(poId, token, req?.ExpireHours ?? 72);
            var frontendBase = config.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault() ?? "http://localhost:4200";
            var quoteUrl = $"{frontendBase.TrimEnd('/')}/supplier-quote/{token}";
            return Ok(ApiResponse<object>.Ok(new
            {
                poId = (int)result.PoId,
                poCode = (string)result.PoCode,
                quoteToken = token,
                quoteUrl,
                expiresAt = result.QuoteTokenExpiresAt,
                supplierName = (string)result.SupplierName,
                supplierEmail = (string?)result.SupplierEmail,
                emailSent = false
            }, "Đã phát hành Magic Link báo giá cho Nhà cung cấp (hiệu lực 72 giờ)."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("purchase-orders/{poId:int}/approve")]
    public async Task<IActionResult> ApprovePurchaseOrder(int poId, [FromBody] ApprovePoRequest? req = null)
    {
        try
        {
            var result = await repo.ApprovePurchaseOrderAsync(poId, req ?? new ApprovePoRequest());
            var msg = string.Equals(req?.Action, "Cancel", StringComparison.OrdinalIgnoreCase)
                ? "Đã hủy phiếu mua hàng."
                : "Đã xác nhận đơn đặt hàng (PO) gửi Nhà cung cấp.";
            return Ok(ApiResponse<object>.Ok(result, msg));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("purchase-orders/{poId:int}/receive")]
    public async Task<IActionResult> ReceivePurchaseOrder(int poId, [FromBody] ReceivePoRequest req)
    {
        try
        {
            var result = await repo.ReceivePurchaseOrderAsync(poId, req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(result, "Đã kiểm nhận hàng (Mẫu 01-VT) và chuyển sang Bảng Chờ phân loại kho."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("purchase-orders/{poId:int}/payments")]
    public async Task<IActionResult> RecordSupplierPayment(int poId, [FromBody] RecordSupplierPaymentRequest req)
    {
        if (req.Amount <= 0)
            return BadRequest(ApiResponse.Fail("Số tiền thanh toán phải lớn hơn 0."));
        if (req.PaymentMethod is not ("Cash" or "BankTransfer"))
            return BadRequest(ApiResponse.Fail("Phương thức thanh toán chỉ hỗ trợ Tiền mặt (Cash) hoặc Chuyển khoản (BankTransfer)."));
        if (req.PaymentMethod == "BankTransfer" && string.IsNullOrWhiteSpace(req.PaymentRefCode))
            return BadRequest(ApiResponse.Fail("Thanh toán chuyển khoản bắt buộc nhập Số Ủy nhiệm chi / Mã giao dịch ngân hàng."));
        try
        {
            var result = await repo.RecordSupplierPaymentAsync(poId, req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(result, "Đã ghi nhận thanh toán công nợ Nhà cung cấp."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("purchasing/periodic-rules")]
    public async Task<IActionResult> GetSupplierPeriodicRules()
        => Ok(ApiResponse<object>.Ok(await repo.GetSupplierPeriodicRulesAsync()));

    [HttpPost("purchasing/periodic-rules")]
    public async Task<IActionResult> SaveSupplierPeriodicRule([FromBody] SaveSupplierPeriodicRuleRequest req)
    {
        try
        {
            var id = await repo.SaveSupplierPeriodicRuleAsync(req);
            return Ok(ApiResponse<object>.Ok(new { ruleId = id }, "Lưu lịch nhập định kỳ thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("purchasing/periodic-rules/{ruleId:int}")]
    public async Task<IActionResult> DeleteSupplierPeriodicRule(int ruleId)
    {
        await repo.DeleteSupplierPeriodicRuleAsync(ruleId);
        return Ok(ApiResponse.Ok("Đã xóa lịch nhập định kỳ."));
    }

    [HttpPost("purchasing/periodic-rules/generate-rfqs")]
    public async Task<IActionResult> GeneratePeriodicRfqs([FromQuery] DateTime? asOfDate = null)
    {
        var created = await repo.GeneratePeriodicRfqsAsync(asOfDate, CurrentUserId);
        return Ok(ApiResponse<object>.Ok(created, $"Đã sinh {created.Count} phiếu yêu cầu báo giá từ lịch định kỳ đến hạn."));
    }

    [HttpGet("purchasing/incoming-queue")]
    public async Task<IActionResult> GetIncomingStockQueue([FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetIncomingStockQueueAsync(status)));

    [HttpPost("purchasing/incoming-queue/{queueId:int}/classify-and-stock")]
    public async Task<IActionResult> ClassifyAndStockIncomingItem(int queueId, [FromBody] ClassifyIncomingItemRequest req)
    {
        try
        {
            var result = await repo.ClassifyAndStockIncomingItemAsync(queueId, req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(result, "Đã phân loại và nhập kho chính thức thành công."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("live-orders")]
    public async Task<IActionResult> GetLiveOrders([FromQuery] string? search = null, [FromQuery] string? orderStatus = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetLiveOrdersAsync(search, orderStatus)));

    [HttpPost("live-orders/{orderId:int}/advance")]
    public async Task<IActionResult> AdvanceOrderStatus(int orderId, [FromBody] AdvanceOrderDto req)
    {
        await repo.AdvanceOrderStatusAsync(orderId, req.NextStatus);
        return Ok(ApiResponse.Ok($"Đã chuyển trạng thái đơn sang {req.NextStatus}."));
    }

    [HttpGet("order-history")]
    public async Task<IActionResult> GetOrderHistory(
        [FromQuery] string? search = null,
        [FromQuery] string? orderStatus = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 50)
        => Ok(ApiResponse<object>.Ok(await repo.GetOrderHistoryAsync(search, orderStatus, sortOrder, offset, limit)));

    [HttpGet("disposal-reviews")]
    public async Task<IActionResult> GetDisposalReviews([FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetDisposalReviewsAsync(status)));

    [HttpPost("disposal-reviews/approve")]
    public async Task<IActionResult> ApproveDisposalReview([FromBody] ApproveDisposalRequest req)
    {
        await repo.ApproveDisposalReviewAsync(req, CurrentUserId);
        return Ok(ApiResponse.Ok("Đã duyệt xử lý đơn trả/hủy."));
    }

    [HttpGet("reports/revenue")]
    public async Task<IActionResult> GetRevenueReport([FromQuery] int? year = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetRevenueReportAsync(year)));

    [HttpGet("reports/products")]
    public async Task<IActionResult> GetProductRevenueReport([FromQuery] int? year = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetProductRevenueReportAsync(year)));

    public sealed record AdvanceOrderDto(string NextStatus);
}
