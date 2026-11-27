namespace FiinCoffee.Core.DTOs.CMS;

public class CmsPublicLandingDto
{
    public IReadOnlyList<CmsBannerDto> HeroBanners { get; set; } = [];
    public IReadOnlyList<CmsBannerDto> MarqueeItems { get; set; } = [];
    public CmsStaticPageDto? Album3DConfig { get; set; }
    public IReadOnlyList<CmsArticleListItemDto> FeaturedNews { get; set; } = [];
    public CmsFooterDataDto Footer { get; set; } = new();
}

public class CmsFooterDataDto
{
    public CmsStaticPageDto? FooterInfo { get; set; }
    public IReadOnlyList<CmsFooterBranchDto> Branches { get; set; } = [];
    public IReadOnlyList<CmsRelatedProductDto> FeaturedProducts { get; set; } = [];
}

public class CmsFooterBranchDto
{
    public int BranchId { get; set; }
    public string? BranchCode { get; set; }
    public string BranchName { get; set; } = string.Empty;
    public string? Address { get; set; }
    public string? PhoneNumber { get; set; }
}

public class CmsAdminDashboardDto
{
    public CmsDashboardKpiDto Kpi { get; set; } = new();
    public IReadOnlyList<CmsArticleListItemDto> RecentArticles { get; set; } = [];
    public IReadOnlyList<CmsSubscriberDto> RecentSubscribers { get; set; } = [];
    public IReadOnlyList<CmsCategoryStatDto> CategoryStats { get; set; } = [];
}

public class CmsDashboardKpiDto
{
    public int TotalPublishedArticles { get; set; }
    public int TotalDraftArticles { get; set; }
    public int TotalScheduledArticles { get; set; }
    public int TotalArticles { get; set; }
    public int TotalArticleViews { get; set; }
    public int TotalActiveBanners { get; set; }
    public int TotalActiveSubscribers { get; set; }
    public int TotalCategories { get; set; }
    public int TotalStaticPages { get; set; }
}

public class CmsCategoryStatDto
{
    public int CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategorySlug { get; set; } = string.Empty;
    public int TotalArticles { get; set; }
    public int PublishedArticles { get; set; }
}