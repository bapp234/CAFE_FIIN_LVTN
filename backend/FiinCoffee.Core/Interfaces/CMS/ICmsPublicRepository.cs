using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;

namespace FiinCoffee.Core.Interfaces.CMS;

public interface ICmsPublicRepository
{
    Task<CmsPublicLandingDto> GetPublicLandingDataAsync();
    Task<IEnumerable<CmsPublicSectionDto>> GetPublicPageSectionsAsync(string? pageGroup = null);
    Task<IEnumerable<CmsBannerDto>> GetBannersAsync(string? area = null);
    Task<IEnumerable<CmsArticleCategoryDto>> GetArticleCategoriesAsync();
    Task<PagedResult<CmsArticleListItemDto>> GetArticlesAsync(
        string? categorySlug = null,
        bool? isFeatured = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 10);
    Task<CmsArticleDetailDto?> GetArticleBySlugAsync(string slug);
    Task<CmsStaticPageDto?> GetStaticPageAsync(string pageCode);
    Task<CmsFooterDataDto> GetFooterDataAsync();
    Task<(CmsSubscriberDto Subscriber, string Message)> SubscribeNewsletterAsync(string email, string sourcePage = "LANDING");
}