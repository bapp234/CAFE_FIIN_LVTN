using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/dashboard")]
[Authorize]
public sealed class CrmDashboardController(ICrmRepository repo) : ControllerBase
{
    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary([FromQuery] int? year = null, [FromQuery] int? month = null)
    {
        var now = DateTime.Now;
        var data = await repo.GetDashboardSummaryAsync(year ?? now.Year, month ?? now.Month);
        return Ok(ApiResponse<object>.Ok(data, "Lấy thống kê CRM Dashboard thành công."));
    }
}
