using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CRM;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/vouchers")]
[Authorize]
public sealed class VouchersController(ICrmRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAll()
        => Ok(ApiResponse<object>.Ok(await repo.GetVouchersAsync(), "Lấy danh sách Voucher thành công."));

    [HttpPost]
    public async Task<IActionResult> Save([FromBody] SaveVoucherRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.VoucherCode) || string.IsNullOrWhiteSpace(request.VoucherName))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã và tên Voucher."));

        var voucherId = await repo.SaveVoucherAsync(request);
        return Ok(ApiResponse<object>.Ok(new { voucherId }, "Lưu Voucher thành công."));
    }

    [HttpDelete("{voucherId:int}")]
    public async Task<IActionResult> Delete(int voucherId)
    {
        await repo.DeleteVoucherAsync(voucherId);
        return Ok(ApiResponse.Ok("Đã xóa Voucher."));
    }
}
