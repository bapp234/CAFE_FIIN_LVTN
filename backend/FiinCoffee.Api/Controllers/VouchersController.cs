using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CRM;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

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

        try
        {
            var voucherId = await repo.SaveVoucherAsync(request);
            return Ok(ApiResponse<object>.Ok(new { voucherId }, "Lưu Voucher thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpDelete("{voucherId:int}")]
    public async Task<IActionResult> Delete(int voucherId)
    {
        try
        {
            await repo.DeleteVoucherAsync(voucherId);
            return Ok(ApiResponse.Ok("Đã xóa Voucher."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }
}
