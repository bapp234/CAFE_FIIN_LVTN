using System.ComponentModel.DataAnnotations;

namespace FiinCoffee.Core.DTOs.CMS;

public class CmsStaticPageDto
{
    public int PageId { get; set; }
    public string PageCode { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string? Summary { get; set; }
    public string? ContentText { get; set; }
    public string? ContentJson { get; set; }
    public bool IsActive { get; set; }
    public int? UpdatedBy { get; set; }
    public string? UpdatedByUsername { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class SaveCmsStaticPageRequest
{
    [Required(ErrorMessage = "Mã trang tĩnh không được để trống.")]
    [MaxLength(50)]
    public string PageCode { get; set; } = string.Empty;

    [Required(ErrorMessage = "Tiêu đề trang tĩnh không được để trống.")]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(500)]
    public string? Summary { get; set; }

    public string? ContentText { get; set; }
    public string? ContentJson { get; set; }
    public bool IsActive { get; set; } = true;
}

public class CmsSubscriberDto
{
    public int SubscriberId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string SourcePage { get; set; } = "LANDING";
    public bool IsActive { get; set; }
    public DateTime SubscribedAt { get; set; }
    public DateTime? UnsubscribedAt { get; set; }
}

public class SubscribeNewsletterRequest
{
    [Required(ErrorMessage = "Vui lòng nhập địa chỉ email.")]
    [EmailAddress(ErrorMessage = "Địa chỉ email không hợp lệ.")]
    public string Email { get; set; } = string.Empty;

    public string SourcePage { get; set; } = "LANDING";
}