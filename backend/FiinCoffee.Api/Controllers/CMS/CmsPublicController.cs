using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;
using FiinCoffee.Core.Interfaces.CMS;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers.CMS;

[ApiController]
[AllowAnonymous]
[Route("api/v1/cms/public")]
public class CmsPublicController : ControllerBase
{
    private readonly ICmsPublicRepository _publicRepo;

    public CmsPublicController(ICmsPublicRepository publicRepo)
    {
        _publicRepo = publicRepo;
    }

    [HttpGet("landing")]
    public async Task<IActionResult> GetLandingData()
    {
        var data = await _publicRepo.GetPublicLandingDataAsync();
        return Ok(ApiResponse<CmsPublicLandingDto>.Ok(data));
    }

    [HttpGet("sections")]
    public async Task<IActionResult> GetPageSections([FromQuery] string? pageGroup = null)
    {
        var data = await _publicRepo.GetPublicPageSectionsAsync(pageGroup);
        return Ok(ApiResponse<IEnumerable<CmsPublicSectionDto>>.Ok(data));
    }

    [HttpGet("banners")]
    public async Task<IActionResult> GetBanners([FromQuery] string? area = null)
    {
        var data = await _publicRepo.GetBannersAsync(area);
        return Ok(ApiResponse<IEnumerable<CmsBannerDto>>.Ok(data));
    }

    [HttpGet("categories")]
    public async Task<IActionResult> GetArticleCategories()
    {
        var data = await _publicRepo.GetArticleCategoriesAsync();
        return Ok(ApiResponse<IEnumerable<CmsArticleCategoryDto>>.Ok(data));
    }

    [HttpGet("articles")]
    public async Task<IActionResult> GetArticles(
        [FromQuery] string? categorySlug = null,
        [FromQuery] bool? isFeatured = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        var data = await _publicRepo.GetArticlesAsync(categorySlug, isFeatured, search, page, pageSize);
        return Ok(ApiResponse<PagedResult<CmsArticleListItemDto>>.Ok(data));
    }

    [HttpGet("articles/{slug}")]
    public async Task<IActionResult> GetArticleBySlug(string slug)
    {
        var data = await _publicRepo.GetArticleBySlugAsync(slug);
        if (data == null)
        {
            return NotFound(ApiResponse.Fail("Không tìm thấy bài viết hoặc bài viết chưa được xuất bản."));
        }
        return Ok(ApiResponse<CmsArticleDetailDto>.Ok(data));
    }

    [HttpGet("pages/{pageCode}")]
    public async Task<IActionResult> GetStaticPage(string pageCode)
    {
        var data = await _publicRepo.GetStaticPageAsync(pageCode);
        if (data == null)
        {
            if (pageCode.StartsWith("CMS_", StringComparison.OrdinalIgnoreCase))
            {
                return Ok(ApiResponse<CmsStaticPageDto?>.Ok(null));
            }
            return NotFound(ApiResponse.Fail("Không tìm thấy nội dung trang yêu cầu."));
        }
        return Ok(ApiResponse<CmsStaticPageDto>.Ok(data));
    }

    [HttpGet("footer")]
    public async Task<IActionResult> GetFooterData()
    {
        var data = await _publicRepo.GetFooterDataAsync();
        return Ok(ApiResponse<CmsFooterDataDto>.Ok(data));
    }

    [HttpPost("newsletter")]
    public async Task<IActionResult> SubscribeNewsletter([FromBody] SubscribeNewsletterRequest request)
    {
        var (subscriber, message) = await _publicRepo.SubscribeNewsletterAsync(request.Email, request.SourcePage);
        return Ok(ApiResponse<CmsSubscriberDto>.Ok(subscriber, message));
    }
}
