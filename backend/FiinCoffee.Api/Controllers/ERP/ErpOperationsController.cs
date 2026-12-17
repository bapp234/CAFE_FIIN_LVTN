using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Core.Interfaces.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/erp")]
[Authorize]
public sealed class ErpOperationsController(
    IErpOperationsRepository repo,
    IConfiguration config,
    IEmailSender emailSender,
    IMediaStorageService mediaStorage) : ControllerBase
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

    [HttpGet("transfers/{transferId:int}")]
    public async Task<IActionResult> GetTransferDetail(int transferId)
    {
        var detail = await repo.GetTransferDetailAsync(transferId);
        return detail is null
            ? NotFound(ApiResponse.Fail("Không tìm thấy phiếu điều chuyển nội bộ."))
            : Ok(ApiResponse<object>.Ok(detail));
    }

    [HttpPost("transfers/{transferId:int}/approve")]
    public async Task<IActionResult> ApproveTransfer(int transferId)
    {
        try
        {
            await repo.ApproveTransferAsync(transferId, CurrentUserId);
            return Ok(ApiResponse.Ok("Đã duyệt xuất kho."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("transfers/{transferId:int}/reject")]
    public async Task<IActionResult> RejectTransfer(int transferId)
    {
        await repo.RejectTransferAsync(transferId);
        return Ok(ApiResponse.Ok("Đã từ chối phiếu xin."));
    }

    [HttpPost("transfers/{transferId:int}/receive")]
    public async Task<IActionResult> ConfirmTransferReceived(int transferId)
    {
        try
        {
            await repo.ConfirmTransferReceivedAsync(transferId, CurrentUserId);
            return Ok(ApiResponse.Ok("Đã xác nhận nhận hàng vào kho chi nhánh."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("branches")]
    public async Task<IActionResult> GetBranches([FromQuery] string? search = null, [FromQuery] bool? isActive = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetBranchesAsync(search, isActive)));

    [HttpPost("branches")]
    public async Task<IActionResult> SaveBranch([FromBody] SaveBranchRequest req)
    {
        try
        {
            var id = await repo.SaveBranchAsync(req);
            return Ok(ApiResponse<object>.Ok(new { branchId = id }, req.BranchId > 0 ? "Đã cập nhật chi nhánh." : "Đã tạo chi nhánh mới."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpDelete("branches/{branchId:int}")]
    public async Task<IActionResult> DeleteBranch(int branchId)
    {
        try
        {
            await repo.DeleteBranchAsync(branchId);
            return Ok(ApiResponse.Ok("Đã xóa chi nhánh."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("branch/inventory")]
    public async Task<IActionResult> GetBranchInventory([FromQuery] int branchId, [FromQuery] string? search = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetBranchInventoryAsync(branchId, search)));

    [HttpPut("branch/inventory/reorder")]
    public async Task<IActionResult> SaveBranchReorderLevel([FromBody] SaveBranchReorderRequest req)
    {
        try
        {
            await repo.SaveBranchReorderLevelAsync(req);
            return Ok(ApiResponse.Ok("Đã cập nhật ngưỡng cảnh báo tồn kho chi nhánh."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpPost("branch/transfer-requests")]
    public async Task<IActionResult> CreateBranchTransferRequest([FromBody] CreateBranchTransferRequestDto req)
    {
        try
        {
            var res = await repo.CreateBranchTransferRequestAsync(req, CurrentUserId);
            return Ok(ApiResponse<object>.Ok(res, "Đã gửi phiếu đề nghị cấp hàng lên Kho tổng."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    [HttpGet("branch/settings")]
    public async Task<IActionResult> GetBranchSettings([FromQuery] int branchId)
    {
        var data = await repo.GetBranchSettingsAsync(branchId);
        return data is null
            ? NotFound(ApiResponse.Fail("Không tìm thấy thiết lập chi nhánh."))
            : Ok(ApiResponse<object>.Ok(data));
    }

    [HttpPost("branch/settings")]
    public async Task<IActionResult> SaveBranchSettings([FromBody] SaveBranchSettingsRequest req)
    {
        try
        {
            await repo.SaveBranchSettingsAsync(req);
            return Ok(ApiResponse.Ok("Đã lưu thiết lập chi nhánh."));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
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

    [HttpGet("suppliers/{supplierId:int}/items")]
    public async Task<IActionResult> GetSupplierItems(int supplierId, [FromQuery] bool includeInactive = true)
    {
        if (supplierId <= 0)
            return BadRequest(ApiResponse.Fail("Mã nhà cung cấp không hợp lệ."));
        return Ok(ApiResponse<object>.Ok(await repo.GetSupplierItemsAsync(supplierId, includeInactive)));
    }

    [HttpPost("suppliers/{supplierId:int}/items")]
    public async Task<IActionResult> SaveSupplierItem(int supplierId, [FromBody] SaveSupplierItemRequest req)
    {
        if (supplierId <= 0)
            return BadRequest(ApiResponse.Fail("Mã nhà cung cấp không hợp lệ."));

        var itemName = req.ItemName?.Trim() ?? string.Empty;
        var unit = req.Unit?.Trim() ?? string.Empty;
        var notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim();

        if (string.IsNullOrEmpty(itemName) || string.IsNullOrEmpty(unit))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập đầy đủ Tên mặt hàng và ĐVT."));
        if (itemName.Length > 200)
            return BadRequest(ApiResponse.Fail("Tên mặt hàng không được vượt quá 200 ký tự."));
        if (unit.Length > 50)
            return BadRequest(ApiResponse.Fail("Đơn vị tính không được vượt quá 50 ký tự."));
        if (notes is { Length: > 500 })
            return BadRequest(ApiResponse.Fail("Ghi chú không được vượt quá 500 ký tự."));

        var normalized = req with { ItemName = itemName, Unit = unit, Notes = notes };
        try
        {
            var id = await repo.SaveSupplierItemAsync(supplierId, normalized);
            return Ok(ApiResponse<object>.Ok(new { supplierItemId = id }, "Lưu mặt hàng nhà cung cấp thành công."));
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
            var expireHours = req?.ExpireHours ?? 72;
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
            var result = await repo.SendPurchaseRfqAsync(poId, token, expireHours);
            var frontendBase = !string.IsNullOrWhiteSpace(emailSender.FrontendBaseUrl)
                ? emailSender.FrontendBaseUrl
                : (config.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault() ?? "http://localhost:4200").TrimEnd('/');
            var quoteUrl = $"{frontendBase}/supplier-quote/{token}";

            var poCode = (string)result.PoCode;
            var supplierName = (string)result.SupplierName;
            var supplierEmail = ((string?)result.SupplierEmail)?.Trim();
            var emailSent = false;
            string? emailNote = null;

            if (!string.IsNullOrWhiteSpace(supplierEmail))
            {
                try
                {
                    var detailObj = await repo.GetPurchaseOrderDetailAsync(poId);
                    var (headerDict, itemRows) = ExtractPoDetail(detailObj);
                    var expectedDateText = FormatEmailDate(GetDictVal(headerDict, "ExpectedDeliveryDate"));
                    var requestNotes = GetDictString(headerDict, "Notes");

                    var rowsHtml = new StringBuilder();
                    var stt = 1;
                    foreach (var row in itemRows)
                    {
                        var itemName = WebUtility.HtmlEncode(GetDictString(row, "ItemName"));
                        var unit = WebUtility.HtmlEncode(GetDictString(row, "Unit"));
                        var qty = FormatEmailNumber(GetDictDecimal(row, "OrderedQty"));
                        rowsHtml.Append($@"
    <tr>
      <td style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: center;"">{stt++}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 7px 8px; font-weight: 600;"">{itemName}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: center;"">{unit}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: right; font-weight: 700;"">{qty}</td>
    </tr>");
                    }

                    var itemsTableHtml = rowsHtml.Length > 0
                        ? $@"
  <table style=""width: 100%; border-collapse: collapse; margin: 14px 0; background: #FFFDF7; font-size: 13px;"">
    <thead>
      <tr style=""background: #F2E8D0; color: #1C1512;"">
        <th style=""border: 1px solid #D8CEBA; padding: 7px 8px; width: 42px;"">STT</th>
        <th style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: left;"">Tên hàng hóa / vật tư</th>
        <th style=""border: 1px solid #D8CEBA; padding: 7px 8px; width: 70px;"">ĐVT</th>
        <th style=""border: 1px solid #D8CEBA; padding: 7px 8px; width: 90px; text-align: right;"">Số lượng</th>
      </tr>
    </thead>
    <tbody>{rowsHtml}
    </tbody>
  </table>"
                        : "";

                    var extraMeta = new StringBuilder();
                    if (!string.IsNullOrWhiteSpace(expectedDateText))
                        extraMeta.Append($"<p style=\"margin: 0 0 6px; font-size: 13px;\">• Ngày mong muốn nhận: <strong>{WebUtility.HtmlEncode(expectedDateText)}</strong></p>");
                    if (!string.IsNullOrWhiteSpace(requestNotes))
                        extraMeta.Append($"<p style=\"margin: 0 0 6px; font-size: 13px;\">• Ghi chú: <em>{WebUtility.HtmlEncode(requestNotes)}</em></p>");

                    var safeSupplier = WebUtility.HtmlEncode(supplierName);
                    var safePoCode = WebUtility.HtmlEncode(poCode);
                    var safeUrl = WebUtility.HtmlEncode(quoteUrl);
                    var subject = $"[Cà Phê Fiin] Yêu cầu báo giá phiếu {poCode}";
                    var htmlBody = $@"
<div style=""font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; background: #FAF4E4; border: 1px solid #D8CEBA; padding: 24px; color: #231F1C;"">
  <h2 style=""margin: 0 0 10px; color: #9B2D20;"">CÀ PHÊ FIIN · YÊU CẦU BÁO GIÁ</h2>
  <p style=""margin: 0 0 10px;"">Kính gửi <strong>{safeSupplier}</strong>,</p>
  <p style=""margin: 0 0 12px; line-height: 1.5;"">
    Cà Phê Fiin gửi đến quý đối tác phiếu yêu cầu báo giá mã <strong>{safePoCode}</strong> với danh mục hàng hóa như sau:
  </p>
  {itemsTableHtml}
  {extraMeta}
  <p style=""margin: 18px 0;"">
    <a href=""{safeUrl}"" style=""display: inline-block; background: #9B2D20; color: #FFFDF7; text-decoration: none; padding: 12px 22px; font-weight: bold; border-radius: 3px;"">
      Mở Phiếu Báo Giá Online (Hiệu lực {expireHours} giờ)
    </a>
  </p>
  <p style=""font-size: 12px; color: #6B6157; word-break: break-all; margin: 0;"">
    Hoặc sao chép đường dẫn: <a href=""{safeUrl}"" style=""color: #2F5D58;"">{safeUrl}</a>
  </p>
</div>";
                    emailSent = await emailSender.SendAsync(supplierEmail, subject, htmlBody);
                    if (!emailSent)
                    {
                        emailNote = "Chưa cấu hình SMTP AppPassword trong appsettings.json nên chỉ tạo liên kết.";
                    }
                }
                catch (Exception mailEx)
                {
                    emailSent = false;
                    emailNote = $"Gửi Gmail thất bại: {mailEx.Message}";
                }
            }
            else
            {
                emailNote = "Nhà cung cấp chưa có Email nên chỉ tạo liên kết báo giá.";
            }

            var message = emailSent
                ? $"Đã gửi Gmail báo giá tới {supplierEmail} (liên kết hiệu lực {expireHours} giờ)."
                : $"Đã phát hành liên kết báo giá {expireHours} giờ. {emailNote}";

            return Ok(ApiResponse<object>.Ok(new
            {
                poId = (int)result.PoId,
                poCode,
                quoteToken = token,
                quoteUrl,
                expiresAt = result.QuoteTokenExpiresAt,
                supplierName,
                supplierEmail,
                emailSent,
                emailNote
            }, message));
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
            var actionReq = req ?? new ApprovePoRequest();
            var result = await repo.ApprovePurchaseOrderAsync(poId, actionReq);
            var isCancel = string.Equals(actionReq.Action, "Cancel", StringComparison.OrdinalIgnoreCase);

            var emailSent = false;
            string? supplierEmail = null;

            try
            {
                var detailObj = await repo.GetPurchaseOrderDetailAsync(poId);
                var (headerDict, itemRows) = ExtractPoDetail(detailObj);
                supplierEmail = GetDictString(headerDict, "SupplierEmail").Trim();
                if (!string.IsNullOrWhiteSpace(supplierEmail))
                {
                    var poCode = GetDictString(headerDict, "PoCode");
                    var supplierName = GetDictString(headerDict, "SupplierName");
                    var expectedDate = FormatEmailDate(GetDictVal(headerDict, "ExpectedDeliveryDate"));
                    var totalAmount = GetDictDecimal(headerDict, "TotalAmount");
                    var subTotal = GetDictDecimal(headerDict, "SubTotal");
                    var taxAmount = GetDictDecimal(headerDict, "TaxAmount");
                    var safeSupplier = WebUtility.HtmlEncode(supplierName);
                    var safePoCode = WebUtility.HtmlEncode(poCode);

                    if (isCancel)
                    {
                        var reasonHtml = !string.IsNullOrWhiteSpace(actionReq.Notes)
                            ? $"<p style=\"margin: 0 0 10px;\">Ghi chú: <em>{WebUtility.HtmlEncode(actionReq.Notes)}</em></p>"
                            : "";
                        var cancelHtml = $@"
<div style=""font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #FAF4E4; border: 1px solid #D8CEBA; padding: 24px; color: #231F1C;"">
  <h2 style=""margin: 0 0 10px; color: #9B2D20;"">CÀ PHÊ FIIN · THÔNG BÁO HỦY PHIẾU MUA HÀNG</h2>
  <p style=""margin: 0 0 10px;"">Kính gửi <strong>{safeSupplier}</strong>,</p>
  <p style=""margin: 0 0 10px; line-height: 1.5;"">
    Cà Phê Fiin xin thông báo hủy phiếu mua hàng mã <strong>{safePoCode}</strong>. Rất mong tiếp tục hợp tác cùng quý đối tác trong các đợt nhập hàng tiếp theo.
  </p>
  {reasonHtml}
</div>";
                        emailSent = await emailSender.SendAsync(supplierEmail, $"[Cà Phê Fiin] Thông báo hủy phiếu {poCode}", cancelHtml);
                    }
                    else
                    {
                        var rowsHtml = new StringBuilder();
                        var stt = 1;
                        foreach (var row in itemRows)
                        {
                            var itemName = WebUtility.HtmlEncode(GetDictString(row, "ItemName"));
                            var unit = WebUtility.HtmlEncode(GetDictString(row, "Unit"));
                            var qty = FormatEmailNumber(GetDictDecimal(row, "OrderedQty"));
                            var unitPrice = FormatEmailMoney(GetDictDecimal(row, "UnitPrice"));
                            var vat = FormatEmailNumber(GetDictDecimal(row, "VatRateSnapshot"));
                            var lineTotal = FormatEmailMoney(GetDictDecimal(row, "LineTotal"));
                            rowsHtml.Append($@"
    <tr>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: center;"">{stt++}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; font-weight: 600;"">{itemName}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: center;"">{unit}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">{qty}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">{unitPrice}</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: center;"">{vat}%</td>
      <td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right; font-weight: 700;"">{lineTotal}</td>
    </tr>");
                        }

                        var approveHtml = $@"
<div style=""font-family: Arial, sans-serif; max-width: 680px; margin: 0 auto; background: #FAF4E4; border: 1px solid #D8CEBA; padding: 24px; color: #231F1C;"">
  <h2 style=""margin: 0 0 10px; color: #2F5D58;"">CÀ PHÊ FIIN · XÁC NHẬN ĐẶT HÀNG</h2>
  <p style=""margin: 0 0 10px;"">Kính gửi <strong>{safeSupplier}</strong>,</p>
  <p style=""margin: 0 0 12px; line-height: 1.5;"">
    Cà Phê Fiin xác nhận đặt hàng theo báo giá đã duyệt cho phiếu <strong>{safePoCode}</strong>. Kính nhờ quý đối tác chuẩn bị giao hàng đúng tiến độ kèm Hóa đơn điện tử GTGT.
  </p>
  <table style=""width: 100%; border-collapse: collapse; margin: 14px 0; background: #FFFDF7; font-size: 12.5px;"">
    <thead>
      <tr style=""background: #F2E8D0; color: #1C1512;"">
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px;"">STT</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: left;"">Hàng hóa / vật tư</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px;"">ĐVT</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">SL</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">Đơn giá</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px;"">VAT</th>
        <th style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">Thành tiền</th>
      </tr>
    </thead>
    <tbody>{rowsHtml}</tbody>
    <tfoot>
      <tr><td colspan=""6"" style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">Cộng tiền hàng:</td><td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right; font-weight: 700;"">{FormatEmailMoney(subTotal)} đ</td></tr>
      <tr><td colspan=""6"" style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right;"">Thuế GTGT:</td><td style=""border: 1px solid #D8CEBA; padding: 6px 8px; text-align: right; font-weight: 700;"">{FormatEmailMoney(taxAmount)} đ</td></tr>
      <tr style=""background: #F2E8D0;""><td colspan=""6"" style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: right; font-weight: 700;"">TỔNG CỘNG THANH TOÁN:</td><td style=""border: 1px solid #D8CEBA; padding: 7px 8px; text-align: right; font-weight: 700; color: #9B2D20;"">{FormatEmailMoney(totalAmount)} đ</td></tr>
    </tfoot>
  </table>
  <p style=""margin: 0 0 6px; font-size: 13px;"">• Địa điểm giao hàng: <strong>Kho tổng Cà Phê Fiin — 128 Nguyễn Du, P. Bến Thành, Q.1, TP.HCM</strong></p>
  {(string.IsNullOrWhiteSpace(expectedDate) ? "" : $"<p style=\"margin: 0 0 6px; font-size: 13px;\">• Ngày giao dự kiến: <strong>{WebUtility.HtmlEncode(expectedDate)}</strong></p>")}
  <p style=""margin: 10px 0 0; font-size: 12px; color: #6B6157;"">Thông tin xuất HĐĐT: CÔNG TY TNHH CÀ PHÊ FIIN SÀI GÒN · MST: 0318999888.</p>
</div>";
                        emailSent = await emailSender.SendAsync(supplierEmail, $"[Cà Phê Fiin] Xác nhận Đặt hàng — Phiếu {poCode}", approveHtml);
                    }
                }
            }
            catch
            {
                emailSent = false;
            }

            var msg = isCancel
                ? (emailSent ? $"Đã hủy phiếu và gửi thông báo tới {supplierEmail}." : "Đã hủy phiếu mua hàng.")
                : (emailSent ? $"Đã xác nhận Đặt hàng & gửi Gmail chốt đơn tới {supplierEmail}!" : "Đã xác nhận Đặt hàng gửi Nhà cung cấp.");

            return Ok(ApiResponse<object>.Ok(new { result, emailSent, supplierEmail }, msg));
        }
        catch (Exception ex) when (ex.GetType().Name == "SqlException")
        {
            return BadRequest(ApiResponse.Fail(ex.Message));
        }
    }

    private static (IDictionary<string, object>? Header, List<IDictionary<string, object>> Items) ExtractPoDetail(object? detailObj)
    {
        if (detailObj is null) return (null, []);
        var t = detailObj.GetType();
        var header = t.GetProperty("header")?.GetValue(detailObj) as IDictionary<string, object>;
        var rawItems = t.GetProperty("items")?.GetValue(detailObj) as System.Collections.IEnumerable;
        var items = new List<IDictionary<string, object>>();
        if (rawItems is not null)
        {
            foreach (var it in rawItems)
            {
                if (it is IDictionary<string, object> dict) items.Add(dict);
            }
        }
        return (header, items);
    }

    private static object? GetDictVal(IDictionary<string, object>? dict, string key)
    {
        if (dict is null) return null;
        if (dict.TryGetValue(key, out var v)) return v;
        foreach (var kv in dict)
        {
            if (string.Equals(kv.Key, key, StringComparison.OrdinalIgnoreCase)) return kv.Value;
        }
        return null;
    }

    private static string GetDictString(IDictionary<string, object>? dict, string key)
        => Convert.ToString(GetDictVal(dict, key)) ?? string.Empty;

    private static decimal GetDictDecimal(IDictionary<string, object>? dict, string key)
    {
        var v = GetDictVal(dict, key);
        if (v is null || v is DBNull) return 0m;
        return decimal.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out var d) ? d : 0m;
    }

    private static string FormatEmailDate(object? val)
    {
        if (val is DateTime dt) return dt.ToString("dd/MM/yyyy");
        var s = Convert.ToString(val);
        return DateTime.TryParse(s, out var parsed) ? parsed.ToString("dd/MM/yyyy") : string.Empty;
    }

    private static string FormatEmailNumber(decimal val)
        => val % 1 == 0 ? val.ToString("N0", new CultureInfo("vi-VN")) : val.ToString("0.##", CultureInfo.InvariantCulture);

    private static string FormatEmailMoney(decimal val)
        => Math.Round(val, 0).ToString("N0", new CultureInfo("vi-VN"));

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

    [HttpPost("purchase-orders/payment-proof")]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<IActionResult> UploadPaymentProof(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return BadRequest(ApiResponse.Fail("Vui lòng chọn tệp ảnh hoặc PDF chứng từ chuyển khoản."));

        if (file.Length > 10 * 1024 * 1024)
            return BadRequest(ApiResponse.Fail("Kích thước chứng từ tối đa là 10 MB."));

        try
        {
            await using var stream = file.OpenReadStream();
            var url = await mediaStorage.SaveImageAsync(stream, file.FileName, "payments", cancellationToken);
            return Ok(ApiResponse<object>.Ok(new { url, fileName = file.FileName }, "Đã tải lên chứng từ thanh toán."));
        }
        catch (ArgumentException ex)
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
    public async Task<IActionResult> GetRevenueReport(
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? channel = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] int? cursorYm = null,
        [FromQuery] int pageSize = 12)
        => Ok(ApiResponse<object>.Ok(await repo.GetRevenueReportAsync(year, branchId, channel, fromDate, toDate, cursorYm, pageSize)));

    [HttpGet("reports/profit")]
    public async Task<IActionResult> GetProfitLossReport(
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? channel = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] int? cursorYm = null,
        [FromQuery] int pageSize = 12)
        => Ok(ApiResponse<object>.Ok(await repo.GetProfitLossReportAsync(year, branchId, channel, fromDate, toDate, cursorYm, pageSize)));

    [HttpGet("reports/products")]
    public async Task<IActionResult> GetProductRevenueReport(
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? channel = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetProductRevenueReportAsync(year, branchId, channel, fromDate, toDate)));

    [HttpGet("reports/branches")]
    public async Task<IActionResult> GetBranchRevenueReport(
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? channel = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null)
        => Ok(ApiResponse<object>.Ok(await repo.GetBranchRevenueReportAsync(year, branchId, channel, fromDate, toDate)));

    public sealed record AdvanceOrderDto(string NextStatus);
}
