using FiinCoffee.Api.Extensions;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;
using FiinCoffee.Core.Interfaces.CMS;
using FiinCoffee.Core.Interfaces.Common;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers.CMS;

[ApiController]
[Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme)]
[Route("api/v1/cms/admin")]
public class CmsAdminController : ControllerBase
{
    private readonly ICmsAdminRepository _adminRepo;

    public CmsAdminController(ICmsAdminRepository adminRepo)
    {
        _adminRepo = adminRepo;
    }

    [HttpGet("dashboard")]
    public async Task<IActionResult> GetDashboard([FromQuery] int? month = null, [FromQuery] int? year = null)
    {
        var data = await _adminRepo.GetDashboardSummaryAsync(User.GetUserId(), month, year);
        return Ok(ApiResponse<CmsAdminDashboardDto>.Ok(data));
    }

    #region Banners

    [HttpGet("banners")]
    public async Task<IActionResult> GetBanners(
        [FromQuery] string? area = null,
        [FromQuery] bool? isActive = null,
        [FromQuery] string? search = null)
    {
        var data = await _adminRepo.GetBannersAsync(User.GetUserId(), area, isActive, search);
        return Ok(ApiResponse<IEnumerable<CmsBannerDto>>.Ok(data));
    }

    [HttpPost("banners")]
    public async Task<IActionResult> SaveBanner([FromBody] SaveCmsBannerRequest request)
    {
        var (bannerId, message) = await _adminRepo.SaveBannerAsync(User.GetUserId(), request);
        return Ok(ApiResponse<object>.Ok(new { bannerId }, message));
    }

    [HttpDelete("banners/{bannerId:int}")]
    public async Task<IActionResult> DeleteBanner(int bannerId)
    {
        var message = await _adminRepo.DeleteBannerAsync(User.GetUserId(), bannerId);
        return Ok(ApiResponse.Ok(message));
    }

    #endregion

    #region Placements

    [HttpGet("placements")]
    public async Task<IActionResult> GetPlacements(
        [FromQuery] string? pageGroup = null,
        [FromQuery] string? search = null)
    {
        var data = await _adminRepo.GetPlacementsAsync(User.GetUserId(), pageGroup, search);
        return Ok(ApiResponse<IEnumerable<CmsPlacementDto>>.Ok(data));
    }

    [HttpPost("placements")]
    public async Task<IActionResult> SavePlacement([FromBody] SaveCmsPlacementRequest request)
    {
        var (placementId, placementCode, message) = await _adminRepo.SavePlacementAsync(User.GetUserId(), request);
        return Ok(ApiResponse<object>.Ok(new { placementId, placementCode }, message));
    }

    [HttpPatch("placements/{placementId:int}/visibility")]
    public async Task<IActionResult> TogglePlacementVisibility(
        int placementId,
        [FromBody] TogglePlacementVisibilityRequest request)
    {
        var message = await _adminRepo.TogglePlacementVisibilityAsync(User.GetUserId(), placementId, request.IsVisible);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpDelete("placements/{placementId:int}")]
    public async Task<IActionResult> DeletePlacement(int placementId)
    {
        var message = await _adminRepo.DeletePlacementAsync(User.GetUserId(), placementId);
        return Ok(ApiResponse.Ok(message));
    }

    #endregion

    #region Categories

    [HttpGet("categories")]
    public async Task<IActionResult> GetCategories()
    {
        var data = await _adminRepo.GetCategoriesAsync(User.GetUserId());
        return Ok(ApiResponse<IEnumerable<CmsArticleCategoryDto>>.Ok(data));
    }

    [HttpPost("categories")]
    public async Task<IActionResult> SaveCategory([FromBody] SaveCmsArticleCategoryRequest request)
    {
        var (categoryId, message) = await _adminRepo.SaveCategoryAsync(User.GetUserId(), request);
        return Ok(ApiResponse<object>.Ok(new { categoryId }, message));
    }

    [HttpDelete("categories/{categoryId:int}")]
    public async Task<IActionResult> DeleteCategory(int categoryId)
    {
        var message = await _adminRepo.DeleteCategoryAsync(User.GetUserId(), categoryId);
        return Ok(ApiResponse.Ok(message));
    }

    #endregion

    #region Articles

    [HttpGet("articles")]
    public async Task<IActionResult> GetArticles(
        [FromQuery] int? categoryId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? scope = null)
    {
        var data = await _adminRepo.GetArticlesAsync(User.GetUserId(), categoryId, status, search, page, pageSize, scope);
        return Ok(ApiResponse<PagedResult<CmsArticleListItemDto>>.Ok(data));
    }

    [HttpGet("articles/{articleId:int}")]
    public async Task<IActionResult> GetArticleById(int articleId)
    {
        var data = await _adminRepo.GetArticleByIdAsync(User.GetUserId(), articleId);
        if (data == null)
        {
            return NotFound(ApiResponse.Fail("Không tìm thấy bài viết."));
        }
        return Ok(ApiResponse<CmsArticleDetailDto>.Ok(data));
    }

    [HttpPost("articles")]
    public async Task<IActionResult> SaveArticle([FromBody] SaveCmsArticleRequest request)
    {
        var result = await _adminRepo.SaveArticleAsync(User.GetUserId(), request);
        var data = new
        {
            articleId = result.SavedArticleId,
            slug = result.SavedSlug,
            contentVersion = result.ContentVersion
        };

        if (result.IsConflict)
        {
            return Conflict(new ApiResponse<object>
            {
                Success = false,
                Message = result.Message,
                Data = data
            });
        }

        return Ok(ApiResponse<object>.Ok(data, result.Message));
    }

    [HttpPatch("articles/{articleId:int}/status")]
    public async Task<IActionResult> ChangeArticleStatus(int articleId, [FromBody] ChangeArticleStatusRequest request)
    {
        var result = await _adminRepo.ChangeArticleStatusAsync(User.GetUserId(), articleId, request);
        if (result.IsConflict)
        {
            return Conflict(new ApiResponse<CmsArticleStatusChangeResultDto>
            {
                Success = false,
                Message = result.Message,
                Data = result
            });
        }

        return Ok(ApiResponse<object>.Ok(new
        {
            articleId = result.ArticleId,
            status = result.UpdatedStatus,
            contentVersion = result.ContentVersion
        }, result.Message));
    }

    [HttpDelete("articles/{articleId:int}")]
    public async Task<IActionResult> DeleteArticle(int articleId)
    {
        var message = await _adminRepo.DeleteArticleAsync(User.GetUserId(), articleId);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpGet("articles/{articleId:int}/collaborators")]
    public async Task<IActionResult> GetArticleCollaborators(int articleId)
    {
        var data = await _adminRepo.GetArticleCollaboratorsAsync(User.GetUserId(), articleId);
        return Ok(ApiResponse<CmsArticleCollaboratorsResponseDto>.Ok(data));
    }

    [HttpPost("articles/{articleId:int}/collaborators")]
    public async Task<IActionResult> GrantArticleCollaborator(int articleId, [FromBody] GrantArticleCollaboratorRequest request)
    {
        var message = await _adminRepo.GrantArticleCollaboratorAsync(User.GetUserId(), articleId, request.TargetUserId);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpDelete("articles/{articleId:int}/collaborators/{targetUserId:int}")]
    public async Task<IActionResult> RevokeArticleCollaborator(int articleId, int targetUserId)
    {
        var message = await _adminRepo.RevokeArticleCollaboratorAsync(User.GetUserId(), articleId, targetUserId);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpGet("articles/collaboration-summary")]
    public async Task<IActionResult> GetArticleCollaborationSummaries()
    {
        var data = await _adminRepo.GetArticleCollaborationSummariesAsync(User.GetUserId());
        return Ok(ApiResponse<IEnumerable<CmsArticleCollaborationSummaryDto>>.Ok(data));
    }

    [HttpGet("articles/my-collaborations")]
    public async Task<IActionResult> GetMyCollaborationArticles(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var data = await _adminRepo.GetMyCollaborationArticlesAsync(User.GetUserId(), page, pageSize);
        return Ok(ApiResponse<PagedResult<CmsMyCollaborationArticleDto>>.Ok(data));
    }

    [HttpPost("articles/{articleId:int}/collaboration-requests")]
    public async Task<IActionResult> RequestArticleCollaboration(int articleId)
    {
        var result = await _adminRepo.RequestArticleCollaborationAsync(User.GetUserId(), articleId);
        return CollaborationResult(result);
    }

    [HttpGet("articles/{articleId:int}/collaboration-requests")]
    public async Task<IActionResult> GetArticleCollaborationRequests(
        int articleId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? status = null)
    {
        var data = await _adminRepo.GetArticleCollaborationRequestsAsync(
            User.GetUserId(), articleId, page, pageSize, status);
        return Ok(ApiResponse<PagedResult<CmsArticleCollaborationRequestDto>>.Ok(data));
    }

    [HttpPatch("articles/{articleId:int}/collaboration-requests/{requestId:long}")]
    public async Task<IActionResult> TransitionArticleCollaborationRequest(
        int articleId,
        long requestId,
        [FromBody] TransitionCmsArticleCollaborationRequest request)
    {
        var result = await _adminRepo.TransitionArticleCollaborationRequestAsync(
            User.GetUserId(), articleId, requestId, request.NewStatus);
        return CollaborationResult(result);
    }

    [HttpGet("articles/{articleId:int}/collaboration-members")]
    public async Task<IActionResult> GetArticleCollaborationMembers(int articleId)
    {
        var data = await _adminRepo.GetArticleCollaborationMembersAsync(User.GetUserId(), articleId);
        return Ok(ApiResponse<IEnumerable<CmsArticleCollaboratorDto>>.Ok(data));
    }

    [HttpPatch("articles/{articleId:int}/collaboration-content")]
    public async Task<IActionResult> SaveArticleCollaborationContent(
        int articleId,
        [FromBody] SaveCmsArticleCollaborationContentRequest request)
    {
        var result = await _adminRepo.SaveArticleCollaborationContentAsync(
            User.GetUserId(), articleId, request);
        return CollaborationResult(result);
    }

    #endregion

    #region Static Pages & Subscribers

    [HttpGet("pages")]
    public async Task<IActionResult> GetStaticPages()
    {
        var data = await _adminRepo.GetStaticPagesAsync(User.GetUserId());
        return Ok(ApiResponse<IEnumerable<CmsStaticPageDto>>.Ok(data));
    }

    [HttpGet("pages/{pageCode}")]
    public async Task<IActionResult> GetStaticPageByCode(string pageCode)
    {
        var data = await _adminRepo.GetStaticPageByCodeAsync(User.GetUserId(), pageCode);
        if (data == null)
        {
            return NotFound(ApiResponse.Fail("Không tìm thấy trang cấu hình."));
        }
        return Ok(ApiResponse<CmsStaticPageDto>.Ok(data));
    }

    [HttpPost("pages")]
    public async Task<IActionResult> SaveStaticPage([FromBody] SaveCmsStaticPageRequest request)
    {
        var message = await _adminRepo.SaveStaticPageAsync(User.GetUserId(), request);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpGet("subscribers")]
    public async Task<IActionResult> GetSubscribers(
        [FromQuery] bool? isActive = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var data = await _adminRepo.GetSubscribersAsync(User.GetUserId(), isActive, search, page, pageSize);
        return Ok(ApiResponse<PagedResult<CmsSubscriberDto>>.Ok(data));
    }

    [HttpPatch("subscribers/{subscriberId:int}/status")]
    public async Task<IActionResult> ToggleSubscriberStatus(int subscriberId, [FromQuery] bool isActive)
    {
        var message = await _adminRepo.ToggleSubscriberStatusAsync(User.GetUserId(), subscriberId, isActive);
        return Ok(ApiResponse.Ok(message));
    }

    [HttpDelete("subscribers/{subscriberId:int}")]
    public async Task<IActionResult> DeleteSubscriber(int subscriberId)
    {
        var message = await _adminRepo.DeleteSubscriberAsync(User.GetUserId(), subscriberId);
        return Ok(ApiResponse.Ok(message));
    }

    #endregion

    #region Media Upload & Library

    [HttpGet("media")]
    public async Task<IActionResult> ListMedia(
        [FromServices] IMediaStorageService mediaStorage,
        [FromQuery] string? folder = null,
        [FromQuery] string? search = null,
        CancellationToken cancellationToken = default)
    {
        var items = await mediaStorage.ListImagesAsync(folder, search, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<MediaFileDto>>.Ok(items));
    }

    [HttpPost("media/upload")]
    [RequestSizeLimit(10 * 1024 * 1024)] // Tối đa 10MB
    public async Task<IActionResult> UploadMedia(
        [FromServices] IMediaStorageService mediaStorage,
        IFormFile file,
        [FromQuery] string folder = "cms",
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(ApiResponse.Fail("Vui lòng chọn tệp ảnh để tải lên."));
        }

        var ext = Path.GetExtension(file.FileName)?.ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".webp" or ".gif"))
        {
            return BadRequest(ApiResponse.Fail("Chỉ hỗ trợ tải lên tệp ảnh (.jpg, .jpeg, .png, .webp, .gif)."));
        }

        var normalizedFolder = (folder ?? "cms").Trim().ToLowerInvariant();
        if (normalizedFolder is not ("cms" or "articles" or "banners" or "about" or "hero"))
        {
            normalizedFolder = "cms";
        }

        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms, cancellationToken);
        if (!IsValidImageMagicBytes(ms.GetBuffer(), (int)ms.Length))
        {
            return BadRequest(ApiResponse.Fail("Nội dung tệp không phải định dạng ảnh hợp lệ."));
        }
        ms.Position = 0;

        var relativeUrl = await mediaStorage.SaveImageAsync(ms, file.FileName, normalizedFolder, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { url = relativeUrl }, "Tải ảnh lên thành công."));
    }

    private static bool IsValidImageMagicBytes(byte[] b, int len)
    {
        if (len < 12) return false;
        var isJpeg = b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF;
        var isPng = b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47;
        var isGif = b[0] == 0x47 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x38;
        var isWebp = b[0] == 0x52 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x46
                  && b[8] == 0x57 && b[9] == 0x45 && b[10] == 0x42 && b[11] == 0x50;
        return isJpeg || isPng || isGif || isWebp;
    }

    [HttpDelete("media")]
    public async Task<IActionResult> DeleteMedia(
        [FromServices] IMediaStorageService mediaStorage,
        [FromQuery] string url,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return BadRequest(ApiResponse.Fail("Thiếu đường dẫn tệp ảnh cần xóa."));
        }

        // Giải mã URL + chuẩn hóa dấu gạch chéo để chống bypass /payments/ bằng backslash hoặc double-encode
        var normalized = Uri.UnescapeDataString(Uri.UnescapeDataString(url)).Replace('\\', '/');
        if (normalized.Contains("..", StringComparison.Ordinal)
            || normalized.Contains("/products/", StringComparison.OrdinalIgnoreCase)
            || normalized.Contains("/payments/", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(ApiResponse.Fail("Không thể xóa tài nguyên thuộc ERP/POS từ Kho Media CMS."));
        }

        var deleted = await mediaStorage.DeleteImageAsync(url, cancellationToken);
        if (!deleted)
        {
            return NotFound(ApiResponse.Fail("Không tìm thấy tệp ảnh trên máy chủ."));
        }

        return Ok(ApiResponse.Ok("Đã xóa tệp ảnh khỏi Kho Media."));
    }

    #endregion

    private IActionResult CollaborationResult(CmsCollaborationOperationResultDto result)
    {
        var statusCode = result.Outcome switch
        {
            "Created" => StatusCodes.Status201Created,
            "Updated" or "Saved" => StatusCodes.Status200OK,
            "IneligibleEmployee" or "NotApproved" or "Forbidden" => StatusCodes.Status403Forbidden,
            "NotFound" => StatusCodes.Status404NotFound,
            "InvalidInput" => StatusCodes.Status400BadRequest,
            "Duplicate" or "Conflict" or "InvalidTransition" or "StatusBlocked"
                or "CannotRequestOwnArticle" or "ArticleNotOnKanban"
                or "NoResponsibleUser" or "RequesterIneligible" => StatusCodes.Status409Conflict,
            _ => throw new InvalidOperationException(
                $"Unexpected CMS collaboration outcome '{result.Outcome}'.")
        };

        return StatusCode(statusCode, new ApiResponse<CmsCollaborationOperationResultDto>
        {
            Success = statusCode < StatusCodes.Status400BadRequest,
            Message = result.Message,
            Data = result
        });
    }
}
