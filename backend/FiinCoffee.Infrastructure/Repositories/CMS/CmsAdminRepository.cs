using System.Data;
using Dapper;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;
using FiinCoffee.Core.Interfaces.CMS;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories.CMS;

public class CmsAdminRepository : BaseRepository, ICmsAdminRepository
{
    public CmsAdminRepository(IDbConnectionFactory connectionFactory) : base(connectionFactory)
    {
    }

    public async Task<CmsAdminDashboardDto> GetDashboardSummaryAsync(int userId, int? month = null, int? year = null)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Admin_GetDashboardSummary",
            new { UserId = userId, Month = month, Year = year },
            commandType: CommandType.StoredProcedure);

        var kpi = await multi.ReadFirstOrDefaultAsync<CmsDashboardKpiDto>() ?? new CmsDashboardKpiDto();
        var recentArticles = (await multi.ReadAsync<CmsArticleListItemDto>()).ToList();
        var recentSubscribers = (await multi.ReadAsync<CmsSubscriberDto>()).ToList();
        var categoryStats = (await multi.ReadAsync<CmsCategoryStatDto>()).ToList();

        return new CmsAdminDashboardDto
        {
            Kpi = kpi,
            RecentArticles = recentArticles,
            RecentSubscribers = recentSubscribers,
            CategoryStats = categoryStats
        };
    }

    #region Banners

    public async Task<IEnumerable<CmsBannerDto>> GetBannersAsync(int userId, string? area = null, bool? isActive = null, string? searchKeyword = null)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsBannerDto>(
            "dbo.sp_CMS_Admin_GetBanners",
            new
            {
                UserId = userId,
                Area = NormalizeFilter(area),
                IsActive = isActive,
                SearchKeyword = NormalizeSearch(searchKeyword)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<(int SavedBannerId, string Message)> SaveBannerAsync(int userId, SaveCmsBannerRequest request)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<SaveBannerRow>(
            "dbo.sp_CMS_Admin_SaveBanner",
            new
            {
                UserId = userId,
                BannerId = request.BannerId is > 0 ? request.BannerId : null,
                BannerArea = request.BannerArea.Trim().ToUpperInvariant(),
                BannerType = string.IsNullOrWhiteSpace(request.BannerType) ? "IMAGE" : request.BannerType.Trim().ToUpperInvariant(),
                Title = request.Title.Trim(),
                Subtitle = NormalizeSearch(request.Subtitle),
                Description = NormalizeSearch(request.Description),
                ContentText = NormalizeSearch(request.ContentText),
                ImageUrl = NormalizeSearch(request.ImageUrl),
                MobileImageUrl = NormalizeSearch(request.MobileImageUrl),
                TargetUrl = NormalizeSearch(request.TargetUrl),
                RelatedProductId = request.RelatedProductId is > 0 ? request.RelatedProductId : null,
                request.DisplayOrder,
                request.StartAt,
                request.EndAt,
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);

        return (row.SavedBannerId, row.Message);
    }

    public async Task<string> DeleteBannerAsync(int userId, int bannerId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_DeleteBanner",
            new { UserId = userId, BannerId = bannerId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    #endregion

    #region Placements

    public async Task<IEnumerable<CmsPlacementDto>> GetPlacementsAsync(
        int userId,
        string? pageGroup = null,
        string? searchKeyword = null)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsPlacementDto>(
            "dbo.sp_CMS_Admin_GetPlacements",
            new
            {
                UserId = userId,
                PageGroup = NormalizeFilter(pageGroup),
                SearchKeyword = NormalizeSearch(searchKeyword)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<(int SavedPlacementId, string SavedPlacementCode, string Message)> SavePlacementAsync(
        int userId,
        SaveCmsPlacementRequest request)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<SavePlacementRow>(
            "dbo.sp_CMS_Admin_SavePlacement",
            new
            {
                UserId = userId,
                PlacementId = request.PlacementId is > 0 ? request.PlacementId : null,
                PlacementCode = request.PlacementCode.Trim().ToUpperInvariant(),
                PageGroup = request.PageGroup.Trim().ToUpperInvariant(),
                PageRoute = request.PageRoute.Trim(),
                SectionType = request.SectionType.Trim().ToUpperInvariant(),
                Title = request.Title.Trim(),
                Subtitle = NormalizeSearch(request.Subtitle),
                Description = NormalizeSearch(request.Description),
                request.ContentHtml,
                ImageUrl = NormalizeSearch(request.ImageUrl),
                CtaLabel = NormalizeSearch(request.CtaLabel),
                CtaLink = NormalizeSearch(request.CtaLink),
                LinkedPageCode = NormalizeSearch(request.LinkedPageCode),
                request.DisplayOrder,
                request.IsVisible
            },
            commandType: CommandType.StoredProcedure);

        return (row.SavedPlacementId, row.SavedPlacementCode, row.Message);
    }

    public async Task<string> TogglePlacementVisibilityAsync(int userId, int placementId, bool isVisible)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_TogglePlacementVisibility",
            new { UserId = userId, PlacementId = placementId, IsVisible = isVisible },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<string> DeletePlacementAsync(int userId, int placementId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_DeletePlacement",
            new { UserId = userId, PlacementId = placementId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    #endregion

    #region Categories

    public async Task<IEnumerable<CmsArticleCategoryDto>> GetCategoriesAsync(int userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsArticleCategoryDto>(
            "dbo.sp_CMS_Admin_GetCategories",
            new { UserId = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<(int SavedCategoryId, string Message)> SaveCategoryAsync(int userId, SaveCmsArticleCategoryRequest request)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<SaveCategoryRow>(
            "dbo.sp_CMS_Admin_SaveCategory",
            new
            {
                UserId = userId,
                CategoryId = request.CategoryId is > 0 ? request.CategoryId : null,
                CategoryName = request.CategoryName.Trim(),
                CategorySlug = NormalizeSearch(request.CategorySlug),
                Description = NormalizeSearch(request.Description),
                request.DisplayOrder,
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);

        return (row.SavedCategoryId, row.Message);
    }

    public async Task<string> DeleteCategoryAsync(int userId, int categoryId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_DeleteCategory",
            new { UserId = userId, CategoryId = categoryId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    #endregion

    #region Articles

    public async Task<PagedResult<CmsArticleListItemDto>> GetArticlesAsync(
        int userId,
        int? categoryId = null,
        string? status = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 20,
        string? scope = null)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Admin_GetArticles",
            new
            {
                UserId = userId,
                CategoryId = categoryId is > 0 ? categoryId : null,
                Status = NormalizeFilter(status),
                SearchKeyword = NormalizeSearch(searchKeyword),
                Page = page < 1 ? 1 : page,
                PageSize = pageSize < 1 ? 20 : pageSize,
                Scope = NormalizeFilter(scope)
            },
            commandType: CommandType.StoredProcedure);

        var meta = await multi.ReadFirstOrDefaultAsync<PaginationMetaRow>() ?? new PaginationMetaRow();
        var items = (await multi.ReadAsync<CmsArticleListItemDto>()).ToList(); // hoặc CmsSubscriberDto ở GetSubscribersAsync

        return new PagedResult<CmsArticleListItemDto>
        {
            Items = items,
            Total = meta.TotalCount,
            Page = meta.CurrentPage,
            Size = meta.PageSize
        };
    }

    public async Task<CmsArticleDetailDto?> GetArticleByIdAsync(int userId, int articleId)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Admin_GetArticleById",
            new { UserId = userId, ArticleId = articleId },
            commandType: CommandType.StoredProcedure);

        var article = await multi.ReadFirstOrDefaultAsync<CmsArticleDetailDto>();
        if (article == null) return null;

        if (!multi.IsConsumed)
        {
            article.RelatedProducts = (await multi.ReadAsync<CmsRelatedProductDto>()).ToList();
        }

        return article;
    }

    public async Task<CmsArticleSaveResultDto> SaveArticleAsync(int userId, SaveCmsArticleRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<CmsArticleSaveResultDto>(
            "dbo.sp_CMS_Admin_SaveArticle",
            new
            {
                UserId = userId,
                ArticleId = request.ArticleId is > 0 ? request.ArticleId : null,
                Title = request.Title.Trim(),
                Slug = NormalizeSearch(request.Slug),
                request.CategoryId,
                Summary = request.Summary.Trim(),
                PullQuote = NormalizeSearch(request.PullQuote),
                request.Content,
                ThumbnailUrl = (request.ThumbnailUrl ?? string.Empty).Trim(),
                Caption = NormalizeSearch(request.Caption),
                AuthorName = NormalizeSearch(request.AuthorName),
                ReadTimeMinutes = request.ReadTimeMinutes <= 0 ? 3 : request.ReadTimeMinutes,
                RelatedProductIds = NormalizeSearch(request.RelatedProductIds),
                request.IsFeatured,
                Status = string.IsNullOrWhiteSpace(request.Status) ? "Draft" : request.Status.Trim(),
                request.PublishedAt,
                request.IsActive,
                request.ExpectedContentVersion
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<string> DeleteArticleAsync(int userId, int articleId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_DeleteArticle",
            new { UserId = userId, ArticleId = articleId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<CmsArticleStatusChangeResultDto> ChangeArticleStatusAsync(int userId, int articleId, ChangeArticleStatusRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<CmsArticleStatusChangeResultDto>(
            "dbo.sp_CMS_Admin_ChangeArticleStatus",
            new
            {
                UserId = userId,
                ArticleId = articleId,
                NewStatus = request.NewStatus.Trim(),
                request.PublishedAt,
                request.ExpectedContentVersion
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<CmsArticleCollaboratorsResponseDto> GetArticleCollaboratorsAsync(int userId, int articleId)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Admin_GetArticleCollaborators",
            new { UserId = userId, ArticleId = articleId },
            commandType: CommandType.StoredProcedure);

        var collaborators = (await multi.ReadAsync<CmsArticleCollaboratorDto>()).ToList();
        var eligibleUsers = !multi.IsConsumed
            ? (await multi.ReadAsync<CmsEligibleCollaboratorDto>()).ToList()
            : [];

        return new CmsArticleCollaboratorsResponseDto
        {
            Collaborators = collaborators,
            EligibleUsers = eligibleUsers
        };
    }

    public async Task<string> GrantArticleCollaboratorAsync(int userId, int articleId, int targetUserId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_GrantArticleCollaborator",
            new { UserId = userId, ArticleId = articleId, TargetUserId = targetUserId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<string> RevokeArticleCollaboratorAsync(int userId, int articleId, int targetUserId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_RevokeArticleCollaborator",
            new { UserId = userId, ArticleId = articleId, TargetUserId = targetUserId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<CmsCollaborationOperationResultDto> RequestArticleCollaborationAsync(int userId, int articleId)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<CmsCollaborationOperationResultDto>(
            "dbo.sp_CMS_Collab_RequestArticle",
            new { UserId = userId, ArticleId = articleId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PagedResult<CmsArticleCollaborationRequestDto>> GetArticleCollaborationRequestsAsync(
        int userId,
        int articleId,
        int page = 1,
        int pageSize = 20,
        string? status = null)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Collab_GetRequests",
            new
            {
                UserId = userId,
                ArticleId = articleId,
                Page = page < 1 ? 1 : page,
                PageSize = pageSize < 1 ? 20 : pageSize,
                Status = NormalizeFilter(status)
            },
            commandType: CommandType.StoredProcedure);

        var meta = await multi.ReadFirstOrDefaultAsync<PaginationMetaRow>() ?? new PaginationMetaRow();
        var items = (await multi.ReadAsync<CmsArticleCollaborationRequestDto>()).ToList();

        return new PagedResult<CmsArticleCollaborationRequestDto>(
            items,
            meta.TotalCount,
            meta.CurrentPage,
            meta.PageSize);
    }

    public async Task<CmsCollaborationOperationResultDto> TransitionArticleCollaborationRequestAsync(
        int userId,
        int articleId,
        long requestId,
        string newStatus)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<CmsCollaborationOperationResultDto>(
            "dbo.sp_CMS_Collab_TransitionRequest",
            new
            {
                UserId = userId,
                ArticleId = articleId,
                RequestId = requestId,
                NewStatus = newStatus
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<CmsArticleCollaboratorDto>> GetArticleCollaborationMembersAsync(int userId, int articleId)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsArticleCollaboratorDto>(
            "dbo.sp_CMS_Collab_GetCollaborators",
            new { UserId = userId, ArticleId = articleId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<CmsArticleCollaborationSummaryDto>> GetArticleCollaborationSummariesAsync(int userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsArticleCollaborationSummaryDto>(
            "dbo.sp_CMS_Collab_GetKanbanSummaries",
            new { UserId = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PagedResult<CmsMyCollaborationArticleDto>> GetMyCollaborationArticlesAsync(
        int userId,
        int page = 1,
        int pageSize = 20)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Collab_GetMyArticles",
            new
            {
                UserId = userId,
                Page = page < 1 ? 1 : page,
                PageSize = pageSize < 1 ? 20 : pageSize
            },
            commandType: CommandType.StoredProcedure);

        var meta = await multi.ReadFirstOrDefaultAsync<PaginationMetaRow>() ?? new PaginationMetaRow();
        var items = (await multi.ReadAsync<CmsMyCollaborationArticleDto>()).ToList();

        return new PagedResult<CmsMyCollaborationArticleDto>(
            items,
            meta.TotalCount,
            meta.CurrentPage,
            meta.PageSize);
    }

    public async Task<CmsCollaborationOperationResultDto> SaveArticleCollaborationContentAsync(
        int userId,
        int articleId,
        SaveCmsArticleCollaborationContentRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<CmsCollaborationOperationResultDto>(
            "dbo.sp_CMS_Collab_SaveContent",
            new
            {
                UserId = userId,
                ArticleId = articleId,
                request.Content,
                request.ThumbnailUrl,
                request.ExpectedContentVersion
            },
            commandType: CommandType.StoredProcedure);
    }

    #endregion

    #region Static Pages & Subscribers

    public async Task<IEnumerable<CmsStaticPageDto>> GetStaticPagesAsync(int userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsStaticPageDto>(
            "dbo.sp_CMS_Admin_GetStaticPages",
            new { UserId = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<CmsStaticPageDto?> GetStaticPageByCodeAsync(int userId, string pageCode)
    {
        using var conn = CreateConnection();
        var pages = await conn.QueryAsync<CmsStaticPageDto>(
            "dbo.sp_CMS_Admin_GetStaticPages",
            new { UserId = userId },
            commandType: CommandType.StoredProcedure);

        return pages.FirstOrDefault(p => p.PageCode.Equals(pageCode.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    public async Task<string> SaveStaticPageAsync(int userId, SaveCmsStaticPageRequest request)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_SaveStaticPage",
            new
            {
                UserId = userId,
                PageCode = request.PageCode.Trim().ToUpperInvariant(),
                Title = request.Title.Trim(),
                Summary = NormalizeSearch(request.Summary),
                request.ContentText,
                request.ContentJson,
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<PagedResult<CmsSubscriberDto>> GetSubscribersAsync(
        int userId,
        bool? isActive = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 20
        )
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_Admin_GetSubscribers",
            new
            {
                UserId = userId,
                IsActive = isActive,
                SearchKeyword = NormalizeSearch(searchKeyword),
                Page = page < 1 ? 1 : page,
                PageSize = pageSize < 1 ? 20 : pageSize
            },
            commandType: CommandType.StoredProcedure);

        var meta = await multi.ReadFirstOrDefaultAsync<PaginationMetaRow>() ?? new PaginationMetaRow();
        var items = (await multi.ReadAsync<CmsSubscriberDto>()).ToList();

        return new PagedResult<CmsSubscriberDto>
        {
            Items = items,
            Total = meta.TotalCount,
            Page = meta.CurrentPage,
            Size = meta.PageSize
        };
    }

    public async Task<string> ToggleSubscriberStatusAsync(int userId, int subscriberId, bool isActive)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_ToggleSubscriberStatus",
            new { UserId = userId, SubscriberId = subscriberId, IsActive = isActive },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    public async Task<string> DeleteSubscriberAsync(int userId, int subscriberId)
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<MessageRow>(
            "dbo.sp_CMS_Admin_DeleteSubscriber",
            new { UserId = userId, SubscriberId = subscriberId },
            commandType: CommandType.StoredProcedure);
        return row.Message;
    }

    #endregion

    private class MessageRow
    {
        public string Message { get; set; } = string.Empty;
    }

    private sealed class SaveBannerRow : MessageRow
    {
        public int SavedBannerId { get; set; }
    }

    private sealed class SaveCategoryRow : MessageRow
    {
        public int SavedCategoryId { get; set; }
    }

    private sealed class SavePlacementRow : MessageRow
    {
        public int SavedPlacementId { get; set; }
        public string SavedPlacementCode { get; set; } = string.Empty;
    }
}