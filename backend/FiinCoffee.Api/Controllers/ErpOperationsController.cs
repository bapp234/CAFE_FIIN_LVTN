using System.Security.Claims;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/erp")]
[Authorize]
public sealed class ErpOperationsController(IErpOperationsRepository repo) : ControllerBase
{
    private int? CurrentUserId =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null;

    [HttpGet("inventory/central")]
    public async Task<IActionResult> GetCentralInventory([FromQuery] string? search = null, [FromQuery] string? group = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetCentralInventoryAsync(search, group)));

    [HttpPost("inventory/ingredients")]
    public async Task<IActionResult> SaveIngredient([FromBody] SaveIngredientRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.IngredientCode) || string.IsNullOrWhiteSpace(req.IngredientName))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã và tên vật tư."));
        try
        {
            var id = await repo.SaveIngredientAsync(req);
            return Ok(ApiResponse<object>.Ok(new { ingredientId = id }, "Lưu vật tư thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpGet("transfers")]
    public async Task<IActionResult> GetTransfers([FromQuery] int? branchId = null, [FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetTransfersAsync(branchId, status)));

    [HttpPost("transfers/{transferId:int}/approve")]
    public async Task<IActionResult> ApproveTransfer(int transferId)
    {
        try
        {
            await repo.ApproveTransferAsync(transferId, CurrentUserId);
            return Ok(ApiResponse.Ok("Đã duyệt xuất kho."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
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
        try
        {
            var id = await repo.SavePeriodicRuleAsync(req);
            return Ok(ApiResponse<object>.Ok(new { ruleId = id }, "Lưu thiết lập định kỳ thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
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
        try
        {
            var id = await repo.CreateExtraTransferRequestAsync(req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(new { transferId = id }, "Đã gửi đơn xin nhập kho."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpPost("transfers/{transferId:int}/receive")]
    public async Task<IActionResult> ConfirmTransferReceived(int transferId)
    {
        try
        {
            await repo.ConfirmTransferReceivedAsync(transferId, CurrentUserId);
            return Ok(ApiResponse.Ok("Đã xác nhận nhập hàng vào kho chi nhánh."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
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
            return Ok(ApiResponse<object>.Ok(new { recipeId = id }, "Lưu công thức món thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpDelete("recipes/{recipeId:int}")]
    public async Task<IActionResult> DeleteRecipe(int recipeId)
    {
        await repo.DeleteRecipeAsync(recipeId);
        return Ok(ApiResponse.Ok("Đã xóa công thức."));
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

    [HttpGet("suppliers")]
    public async Task<IActionResult> GetSuppliers([FromQuery] string? search = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetSuppliersAsync(search)));

    [HttpPost("suppliers")]
    public async Task<IActionResult> SaveSupplier([FromBody] SaveSupplierRequest req)
    {
        try
        {
            var id = await repo.SaveSupplierAsync(req);
            return Ok(ApiResponse<object>.Ok(new { supplierId = id }, "Lưu nhà cung cấp thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpDelete("suppliers/{supplierId:int}")]
    public async Task<IActionResult> DeleteSupplier(int supplierId)
    {
        try
        {
            await repo.DeleteSupplierAsync(supplierId);
            return Ok(ApiResponse.Ok("Đã xóa nhà cung cấp."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpGet("purchase-orders")]
    public async Task<IActionResult> GetPurchaseOrders([FromQuery] string? search = null, [FromQuery] string? status = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetPurchaseOrdersAsync(search, status)));

    [HttpPost("purchase-orders")]
    public async Task<IActionResult> SavePurchaseOrder([FromBody] SavePoRequest req)
    {
        try
        {
            var id = await repo.SavePurchaseOrderAsync(req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(new { poId = id }, "Lưu phiếu nhập hàng thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpGet("live-orders")]
    public async Task<IActionResult> GetLiveOrders([FromQuery] string? search = null, [FromQuery] string? orderStatus = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetLiveOrdersAsync(search, orderStatus)));

    [HttpPost("live-orders/{orderId:int}/advance")]
    public async Task<IActionResult> AdvanceOrderStatus(int orderId, [FromBody] AdvanceOrderDto req)
    {
        try
        {
            await repo.AdvanceOrderStatusAsync(orderId, req.NextStatus);
            return Ok(ApiResponse.Ok($"Đã chuyển trạng thái đơn sang {req.NextStatus}."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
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
