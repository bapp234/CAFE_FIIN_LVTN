using System.Security.Claims;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CRM;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/loyalty-rules")]
[Authorize]
public sealed class LoyaltyRulesController(ICrmRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAll()
        => Ok(ApiResponse<object>.Ok(await repo.GetLoyaltyRulesAsync(), "Lấy danh sách quy tắc Điểm Fiin thành công."));

    [HttpPost]
    public async Task<IActionResult> Save([FromBody] SaveLoyaltyRuleRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.RuleCode) || string.IsNullOrWhiteSpace(request.RuleName))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập mã và tên quy tắc."));

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        int? userId = int.TryParse(userIdClaim, out var uid) ? uid : null;

        try
        {
            var ruleId = await repo.SaveLoyaltyRuleAsync(request, userId);
            return Ok(ApiResponse<object>.Ok(new { ruleId }, "Lưu quy tắc Điểm Fiin thành công."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }

    [HttpDelete("{ruleId:int}")]
    public async Task<IActionResult> Delete(int ruleId)
    {
        try
        {
            await repo.DeleteLoyaltyRuleAsync(ruleId);
            return Ok(ApiResponse.Ok("Đã xóa quy tắc Điểm Fiin."));
        }
        catch (SqlException ex) { return BadRequest(ApiResponse.Fail(ex.Message)); }
    }
}
