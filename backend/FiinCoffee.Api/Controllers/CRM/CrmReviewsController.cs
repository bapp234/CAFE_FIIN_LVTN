using System.Security.Claims;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CRM;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
[Route("api/v1/crm/reviews")]
[Authorize]
public sealed class CrmReviewsController(ICrmRepository repo) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetReviews(
        [FromQuery] string? search = null,
        [FromQuery] int? rating = null,
        [FromQuery] bool? isVisible = null,
        [FromQuery] string? sortOrder = "newest",
        [FromQuery] int offset = 0,
        [FromQuery] int limit = 50)
        => Ok(ApiResponse<object>.Ok(
            await repo.GetReviewsAsync(search, rating, isVisible, sortOrder, offset, limit),
            "Lấy danh sách đánh giá thành công."));

    [HttpPost("reply")]
    public async Task<IActionResult> SaveReply([FromBody] SaveReviewReplyRequest request)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        int? userId = int.TryParse(userIdClaim, out var uid) ? uid : null;

        await repo.SaveReviewReplyAsync(request, userId);
        return Ok(ApiResponse.Ok("Đã cập nhật phản hồi đánh giá."));
    }
}
