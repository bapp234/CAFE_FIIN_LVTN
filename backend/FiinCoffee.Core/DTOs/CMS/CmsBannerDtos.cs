using System.ComponentModel.DataAnnotations;

namespace FiinCoffee.Core.DTOs.CMS;

public class CmsBannerDto
{
    public int BannerId { get; set; }
    public string BannerArea { get; set; } = string.Empty;
    public string BannerType { get; set; } = "IMAGE";
    public string Title { get; set; } = string.Empty;
    public string? Subtitle { get; set; }
    public string? Description { get; set; }
    public string? ContentText { get; set; }
    public string? ImageUrl { get; set; }
    public string? MobileImageUrl { get; set; }
    public string? TargetUrl { get; set; }
    public int? RelatedProductId { get; set; }
    public string? RelatedProductName { get; set; }
    public string? RelatedProductCode { get; set; }
    public string? RelatedProductImageUrl { get; set; }
    public decimal RelatedProductBasePrice { get; set; }
    public int DisplayOrder { get; set; }
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public bool IsActive { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class SaveCmsBannerRequest
{
    public int? BannerId { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn khu vực hiển thị banner.")]
    public string BannerArea { get; set; } = "LANDING_HERO";

    public string BannerType { get; set; } = "IMAGE";

    [Required(ErrorMessage = "Vui lòng nhập tiêu đề banner.")]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(300)]
    public string? Subtitle { get; set; }

    [MaxLength(500)]
    public string? Description { get; set; }

    public string? ContentText { get; set; }
    public string? ImageUrl { get; set; }
    public string? MobileImageUrl { get; set; }
    public string? TargetUrl { get; set; }
    public int? RelatedProductId { get; set; }
    public int DisplayOrder { get; set; }
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public bool IsActive { get; set; } = true;
}