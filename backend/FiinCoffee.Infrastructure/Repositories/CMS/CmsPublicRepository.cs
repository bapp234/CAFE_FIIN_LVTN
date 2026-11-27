using System.Data;
using Dapper;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.CMS;
using FiinCoffee.Core.Interfaces.CMS;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories.CMS;

public class CmsPublicRepository : BaseRepository, ICmsPublicRepository
{
    public CmsPublicRepository(IDbConnectionFactory connectionFactory) : base(connectionFactory)
    {
    }

    public async Task<CmsPublicLandingDto> GetPublicLandingDataAsync()
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_GetPublicLandingData",
            commandType: CommandType.StoredProcedure);

        var heroBanners = (await multi.ReadAsync<CmsBannerDto>()).ToList();
        var marqueeItems = (await multi.ReadAsync<CmsBannerDto>()).ToList();
        var albumConfig = await multi.ReadFirstOrDefaultAsync<CmsStaticPageDto>();
        var featuredNews = (await multi.ReadAsync<CmsArticleListItemDto>()).ToList();
        var footerInfo = await multi.ReadFirstOrDefaultAsync<CmsStaticPageDto>();
        var branches = (await multi.ReadAsync<CmsFooterBranchDto>()).ToList();
        var products = (await multi.ReadAsync<CmsRelatedProductDto>()).ToList();

        return new CmsPublicLandingDto
        {
            HeroBanners = heroBanners,
            MarqueeItems = marqueeItems,
            Album3DConfig = albumConfig,
            FeaturedNews = featuredNews,
            Footer = new CmsFooterDataDto
            {
                FooterInfo = footerInfo,
                Branches = branches,
                FeaturedProducts = products
            }
        };
    }

    public async Task<IEnumerable<CmsPublicSectionDto>> GetPublicPageSectionsAsync(string? pageGroup = null)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_GetPublicPageSections",
            new { PageGroup = NormalizeFilter(pageGroup) },
            commandType: CommandType.StoredProcedure);

        var sections = (await multi.ReadAsync<CmsPublicSectionDto>()).ToList();
        var banners = !multi.IsConsumed
            ? (await multi.ReadAsync<CmsBannerDto>()).ToList()
            : [];

        var bannersByArea = banners
            .GroupBy(b => b.BannerArea, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<CmsBannerDto>)g.ToList(), StringComparer.OrdinalIgnoreCase);

        foreach (var sec in sections)
        {
            if (bannersByArea.TryGetValue(sec.PlacementCode, out var areaBanners))
            {
                sec.Banners = areaBanners;
            }
        }

        return sections;
    }

    public async Task<IEnumerable<CmsBannerDto>> GetBannersAsync(string? area = null)
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsBannerDto>(
            "dbo.sp_CMS_GetBanners",
            new { Area = NormalizeFilter(area) },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IEnumerable<CmsArticleCategoryDto>> GetArticleCategoriesAsync()
    {
        using var conn = CreateConnection();
        return await conn.QueryAsync<CmsArticleCategoryDto>(
            "dbo.sp_CMS_GetArticleCategories",
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PagedResult<CmsArticleListItemDto>> GetArticlesAsync(
        string? categorySlug = null,
        bool? isFeatured = null,
        string? searchKeyword = null,
        int page = 1,
        int pageSize = 10)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_GetArticles",
            new
            {
                CategorySlug = NormalizeFilter(categorySlug),
                IsFeatured = isFeatured,
                SearchKeyword = NormalizeSearch(searchKeyword),
                Page = page < 1 ? 1 : page,
                PageSize = pageSize < 1 ? 10 : pageSize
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

    public async Task<CmsArticleDetailDto?> GetArticleBySlugAsync(string slug)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_GetArticleBySlug",
            new { Slug = slug.Trim() },
            commandType: CommandType.StoredProcedure);

        var article = await multi.ReadFirstOrDefaultAsync<CmsArticleDetailDto>();
        if (article == null) return null;

        if (!multi.IsConsumed)
        {
            article.RelatedProducts = (await multi.ReadAsync<CmsRelatedProductDto>()).ToList();
        }

        return article;
    }

    public async Task<CmsStaticPageDto?> GetStaticPageAsync(string pageCode)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<CmsStaticPageDto>(
            "dbo.sp_CMS_GetStaticPage",
            new { PageCode = pageCode.Trim().ToUpperInvariant() },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<CmsFooterDataDto> GetFooterDataAsync()
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CMS_GetFooterData",
            commandType: CommandType.StoredProcedure);

        var footerInfo = await multi.ReadFirstOrDefaultAsync<CmsStaticPageDto>();
        var branches = (await multi.ReadAsync<CmsFooterBranchDto>()).ToList();
        var products = (await multi.ReadAsync<CmsRelatedProductDto>()).ToList();

        return new CmsFooterDataDto
        {
            FooterInfo = footerInfo,
            Branches = branches,
            FeaturedProducts = products
        };
    }

    public async Task<(CmsSubscriberDto Subscriber, string Message)> SubscribeNewsletterAsync(string email, string sourcePage = "LANDING")
    {
        using var conn = CreateConnection();
        var row = await conn.QuerySingleAsync<SubscribeRow>(
            "dbo.sp_CMS_SubscribeNewsletter",
            new
            {
                Email = email.Trim(),
                SourcePage = string.IsNullOrWhiteSpace(sourcePage) ? "LANDING" : sourcePage.Trim().ToUpperInvariant()
            },
            commandType: CommandType.StoredProcedure);

        var dto = new CmsSubscriberDto
        {
            SubscriberId = row.SubscriberId,
            Email = row.Email,
            SourcePage = row.SourcePage,
            IsActive = row.IsActive,
            SubscribedAt = row.SubscribedAt
        };

        return (dto, row.Message);
    }

    private sealed class SubscribeRow : CmsSubscriberDto
    {
        public string Message { get; set; } = string.Empty;
    }
}