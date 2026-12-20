using System.ComponentModel.DataAnnotations;

namespace FiinCoffee.Core.DTOs.CMS;

public class CmsArticleCategoryDto
{
    public int CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategorySlug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; }
    public int PublishedArticleCount { get; set; }
    public int TotalArticles { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class SaveCmsArticleCategoryRequest
{
    public int? CategoryId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập tên chuyên mục.")]
    [MaxLength(100)]
    public string CategoryName { get; set; } = string.Empty;

    [MaxLength(100)]
    public string? CategorySlug { get; set; }

    [MaxLength(300)]
    public string? Description { get; set; }

    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class CmsArticleListItemDto
{
    public int ArticleId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public int CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string? CategorySlug { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string? PullQuote { get; set; }
    public string ThumbnailUrl { get; set; } = string.Empty;
    public string? Caption { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public int ReadTimeMinutes { get; set; }
    public bool IsFeatured { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? StoredStatus { get; set; }
    public string? EffectiveStatus { get; set; }
    public DateTime? PublishedAt { get; set; }
    public int ViewCount { get; set; }
    public int? CreatedBy { get; set; }
    public string? CreatorUsername { get; set; }
    public string? CreatorFullName { get; set; }
    public int ContentVersion { get; set; }
    public bool IsOwner { get; set; }
    public bool IsWorkflowCollaborator { get; set; }
    public bool CanEdit { get; set; }
    public bool CanGrantAccess { get; set; }
    public int CollaboratorCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class CmsRelatedProductDto
{
    public int ProductId { get; set; }
    public string ProductCode { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public decimal BasePrice { get; set; }
}

public class CmsArticleDetailDto : CmsArticleListItemDto
{
    public string Content { get; set; } = string.Empty;
    public string? RelatedProductIds { get; set; }
    public IReadOnlyList<CmsRelatedProductDto> RelatedProducts { get; set; } = [];
}

public class SaveCmsArticleRequest
{
    public int? ArticleId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập tiêu đề bài viết.")]
    [MaxLength(255)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(255)]
    public string? Slug { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn chuyên mục bài viết.")]
    public int CategoryId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập tóm tắt bài viết.")]
    [MaxLength(500)]
    public string Summary { get; set; } = string.Empty;

    [MaxLength(500)]
    public string? PullQuote { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập nội dung bài viết.")]
    public string Content { get; set; } = string.Empty;

    [MaxLength(500)]
    public string ThumbnailUrl { get; set; } = string.Empty;

    [MaxLength(255)]
    public string? Caption { get; set; }

    [MaxLength(100)]
    public string? AuthorName { get; set; }

    public int ReadTimeMinutes { get; set; } = 3;
    public string? RelatedProductIds { get; set; }
    public bool IsFeatured { get; set; }
    public string Status { get; set; } = "Draft";
    public DateTime? PublishedAt { get; set; }
    public bool IsActive { get; set; } = true;

    [Range(1, int.MaxValue)]
    public int? ExpectedContentVersion { get; set; }
}

public class ChangeArticleStatusRequest
{
    [Required]
    public string NewStatus { get; set; } = "Published";
    public DateTime? PublishedAt { get; set; }

    [Range(1, int.MaxValue)]
    public int? ExpectedContentVersion { get; set; }
}

public class CmsArticleSaveResultDto
{
    public int SavedArticleId { get; set; }
    public string SavedSlug { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public int? ContentVersion { get; set; }
    public bool IsConflict { get; set; }
}

public class CmsArticleStatusChangeResultDto
{
    public int ArticleId { get; set; }
    public string UpdatedStatus { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public int? ContentVersion { get; set; }
    public bool IsConflict { get; set; }
}

public class SaveCmsArticleCollaborationContentRequest
{
    [Required]
    public string Content { get; set; } = string.Empty;

    [MaxLength(500)]
    public string ThumbnailUrl { get; set; } = string.Empty;

    [Range(1, int.MaxValue)]
    public int ExpectedContentVersion { get; set; }
}

public class TransitionCmsArticleCollaborationRequest
{
    [Required]
    [RegularExpression("^(Approved|Rejected|Revoked)$")]
    public string NewStatus { get; set; } = string.Empty;
}

public class CmsCollaborationOperationResultDto
{
    public string Outcome { get; set; } = string.Empty;
    public long? RequestId { get; set; }
    public int? ArticleId { get; set; }
    public string? Status { get; set; }
    public int? ContentVersion { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class CmsArticleCollaborationRequestDto
{
    public long RequestId { get; set; }
    public int ArticleId { get; set; }
    public int RequesterUserId { get; set; }
    public string RequesterUsername { get; set; } = string.Empty;
    public string RequesterFullName { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime RequestedAt { get; set; }
    public int? ProcessedByUserId { get; set; }
    public string? ProcessorFullName { get; set; }
    public DateTime? ProcessedAt { get; set; }
}

public class CmsArticleCollaborationSummaryDto
{
    public int ArticleId { get; set; }
    public int ContentVersion { get; set; }
    public string? MyCollaborationStatus { get; set; }
    public bool CanManageCollaborators { get; set; }
    public int PendingRequestCount { get; set; }
    public int CollaboratorCount { get; set; }
    public string CollaboratorsJson { get; set; } = "[]";
}

public class CmsMyCollaborationArticleDto
{
    public int ArticleId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string ThumbnailUrl { get; set; } = string.Empty;
    public int ContentVersion { get; set; }
    public bool CanEditContent { get; set; }
    public DateTime? ApprovedAt { get; set; }
}

public class CmsArticleCollaboratorDto
{
    public int ArticleId { get; set; }
    public int UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? Email { get; set; }
    public DateTime GrantedAt { get; set; }
}

public class CmsEligibleCollaboratorDto
{
    public int UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? Email { get; set; }
}

public class CmsArticleCollaboratorsResponseDto
{
    public IReadOnlyList<CmsArticleCollaboratorDto> Collaborators { get; set; } = [];
    public IReadOnlyList<CmsEligibleCollaboratorDto> EligibleUsers { get; set; } = [];
}

public class GrantArticleCollaboratorRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn nhân sự nhận quyền.")]
    public int TargetUserId { get; set; }
}