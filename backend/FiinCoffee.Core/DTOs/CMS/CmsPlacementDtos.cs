using System.ComponentModel.DataAnnotations;

namespace FiinCoffee.Core.DTOs.CMS;

public class CmsPlacementDto
{
    public int PlacementId { get; set; }
    public string PlacementCode { get; set; } = string.Empty;
    public string PageGroup { get; set; } = string.Empty;
    public string PageRoute { get; set; } = string.Empty;
    public string SectionType { get; set; } = "BANNER";
    public string Title { get; set; } = string.Empty;
    public string? Subtitle { get; set; }
    public string? Description { get; set; }
    public string? ContentHtml { get; set; }
    public string? ImageUrl { get; set; }
    public string? CtaLabel { get; set; }
    public string? CtaLink { get; set; }
    public string? LinkedPageCode { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsVisible { get; set; }
    public bool IsSystem { get; set; }
    public int ActiveBannerCount { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class SaveCmsPlacementRequest
{
    public int? PlacementId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập mã vị trí Section.")]
    [MaxLength(50)]
    public string PlacementCode { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng chọn trang hiển thị.")]
    [MaxLength(30)]
    public string PageGroup { get; set; } = "LANDING";

    [Required(ErrorMessage = "Vui lòng nhập đường dẫn trang.")]
    [MaxLength(100)]
    public string PageRoute { get; set; } = "/";

    [Required]
    [MaxLength(30)]
    public string SectionType { get; set; } = "BANNER";

    [Required(ErrorMessage = "Vui lòng nhập tiêu đề Section.")]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(300)]
    public string? Subtitle { get; set; }

    [MaxLength(500)]
    public string? Description { get; set; }

    public string? ContentHtml { get; set; }

    [MaxLength(500)]
    public string? ImageUrl { get; set; }

    [MaxLength(100)]
    public string? CtaLabel { get; set; }

    [MaxLength(300)]
    public string? CtaLink { get; set; }

    [MaxLength(50)]
    public string? LinkedPageCode { get; set; }

    public int DisplayOrder { get; set; } = 1;
    public bool IsVisible { get; set; } = true;
}

public class TogglePlacementVisibilityRequest
{
    public bool IsVisible { get; set; }
}

public class CmsPublicSectionDto : CmsPlacementDto
{
    public IReadOnlyList<CmsBannerDto> Banners { get; set; } = [];
}
