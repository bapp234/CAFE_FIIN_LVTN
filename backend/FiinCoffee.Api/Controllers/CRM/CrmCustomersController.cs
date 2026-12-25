using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/customers")]
[Authorize]
public sealed class CrmCustomersController(ICrmRepository repo) : ControllerBase
{
    [HttpGet("filter-options")]
    public async Task<IActionResult> GetFilterOptions()
        => Ok(ApiResponse<object>.Ok(await repo.GetCustomerFilterOptionsAsync(), "Lấy bộ lọc thành công."));

    [HttpGet]
    public async Task<IActionResult> GetCustomers(
        [FromQuery] string? search = null,
        [FromQuery] string? tier = null,
        [FromQuery] string? joinOrder = "newest",
        [FromQuery] string? segment = null,
        [FromQuery] string? provinceId = null,
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 50)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetCustomersAsync(search, tier, joinOrder, segment, provinceId, offset, limit),
            "Lấy danh sách khách hàng thành công."));

    [HttpGet("point-transactions")]
    public async Task<IActionResult> GetPointTransactions(
        [FromQuery] string? search = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] string? balanceFilter = null,
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 100)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetPointTransactionsAsync(search, sortOrder, balanceFilter, offset, limit),
            "Lấy lịch sử Điểm Fiin thành công."));

    [HttpGet("voucher-history")]
    public async Task<IActionResult> GetVoucherHistory(
        [FromQuery] string? search = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] string? statusFilter = null,
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 100)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetVoucherHistoryAsync(search, sortOrder, statusFilter, offset, limit),
            "Lấy lịch sử Voucher thành công."));

    [HttpGet("audit-logs")]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] string? search = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] string? actionFilter = null,
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 100)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetAuditLogsAsync(search, sortOrder, actionFilter, offset, limit),
            "Lấy lịch sử chỉnh sửa khách hàng thành công."));
}
