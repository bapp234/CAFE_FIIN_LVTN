using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;

namespace FiinCoffee.Core.Interfaces.CMS;

public interface ICmsAdminRepository
{
    Task<CmsAdminDashboardDto> GetDashboardSummaryAsync(int userId, int? month = null, int? year = null);

    // Banners
    Task<IEnumerable<CmsBannerDto>> GetBannersAsync(int userId, string? area = null, bool? isActive = null, string? searchKeyword = null);
    Task<(int SavedBannerId, string Message)> SaveBannerAsync(int userId, SaveCmsBannerRequest request);
    Task<string> DeleteBannerAsync(int userId, int bannerId);

    // Placements (Trang & Section động)
    Task<IEnumerable<CmsPlacementDto>> GetPlacementsAsync(int userId, string? pageGroup = null, string? searchKeyword = null);
    Task<(int SavedPlacementId, string SavedPlacementCode, string Message)> SavePlacementAsync(int userId, SaveCmsPlacementRequest request);
    Task<string> TogglePlacementVisibilityAsync(int userId, int placementId, bool isVisible);
    Task<string> DeletePlacementAsync(int userId, int placementId);

    // Categories
    Task<IEnumerable<CmsArticleCategoryDto>> GetCategoriesAsync(int userId);
    Task<(int SavedCategoryId, string Message)> SaveCategoryAsync(int userId, SaveCmsArticleCategoryRequest request);
    Task<string> DeleteCategoryAsync(int userId, int categoryId);

    // Articles
    Task<PagedResult<CmsArticleListItemDto>> GetArticlesAsync(
        int userId,
        int? categoryId = null,
        string? status = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 20,
        string? scope = null);
    Task<CmsArticleDetailDto?> GetArticleByIdAsync(int userId, int articleId);
    Task<CmsArticleSaveResultDto> SaveArticleAsync(int userId, SaveCmsArticleRequest request);
    Task<string> DeleteArticleAsync(int userId, int articleId);
    Task<CmsArticleStatusChangeResultDto> ChangeArticleStatusAsync(int userId, int articleId, ChangeArticleStatusRequest request);
    Task<CmsArticleCollaboratorsResponseDto> GetArticleCollaboratorsAsync(int userId, int articleId);
    Task<string> GrantArticleCollaboratorAsync(int userId, int articleId, int targetUserId);
    Task<string> RevokeArticleCollaboratorAsync(int userId, int articleId, int targetUserId);
    Task<CmsCollaborationOperationResultDto> RequestArticleCollaborationAsync(int userId, int articleId);
    Task<PagedResult<CmsArticleCollaborationRequestDto>> GetArticleCollaborationRequestsAsync(
        int userId,
        int articleId,
        int page = 1,
        int pageSize = 20,
        string? status = null);
    Task<CmsCollaborationOperationResultDto> TransitionArticleCollaborationRequestAsync(
        int userId,
        int articleId,
        long requestId,
        string newStatus);
    Task<IEnumerable<CmsArticleCollaboratorDto>> GetArticleCollaborationMembersAsync(int userId, int articleId);
    Task<IEnumerable<CmsArticleCollaborationSummaryDto>> GetArticleCollaborationSummariesAsync(int userId);
    Task<PagedResult<CmsMyCollaborationArticleDto>> GetMyCollaborationArticlesAsync(
        int userId,
        int page = 1,
        int pageSize = 20);
    Task<CmsCollaborationOperationResultDto> SaveArticleCollaborationContentAsync(
        int userId,
        int articleId,
        SaveCmsArticleCollaborationContentRequest request);

    // Static Pages
    Task<IEnumerable<CmsStaticPageDto>> GetStaticPagesAsync(int userId);
    Task<CmsStaticPageDto?> GetStaticPageByCodeAsync(int userId, string pageCode);
    Task<string> SaveStaticPageAsync(int userId, SaveCmsStaticPageRequest request);

    // Newsletter Subscribers
    Task<PagedResult<CmsSubscriberDto>> GetSubscribersAsync(
        int userId,
        bool? isActive = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 20);
    Task<string> ToggleSubscriberStatusAsync(int userId, int subscriberId, bool isActive);
    Task<string> DeleteSubscriberAsync(int userId, int subscriberId);
}