export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  errorCode?: string;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
}

// ----------------- KPI & Dashboard DTOs -----------------
export interface CmsDashboardKpiDto {
  totalPublishedArticles: number;
  totalDraftArticles: number;
  totalScheduledArticles: number;
  totalArticles: number;
  totalArticleViews: number;
  totalActiveBanners: number;
  totalActiveSubscribers: number;
  totalCategories: number;
  totalStaticPages: number;
}

export interface CmsCategoryStatDto {
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  totalArticles: number;
  publishedArticles: number;
}

export interface CmsAdminDashboardDto {
  kpi: CmsDashboardKpiDto;
  recentArticles: CmsArticleListItemDto[];
  recentSubscribers: CmsSubscriberDto[];
  categoryStats: CmsCategoryStatDto[];
}

// ----------------- Article DTOs -----------------
export interface CmsArticleCategoryDto {
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
  publishedArticleCount: number;
  totalArticles: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveCmsArticleCategoryRequest {
  categoryId?: number;
  categoryName: string;
  categorySlug?: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
}

export type CmsArticleStatus =
  | 'Draft'
  | 'InVault'
  | 'PendingReview'
  | 'Scheduled'
  | 'Published'
  | 'Archived';

export type CmsArticleScope = 'MY_DRAFTS' | 'VAULT' | 'KANBAN';

export interface CmsArticleListItemDto {
  articleId: number;
  title: string;
  slug: string;
  categoryId: number;
  categoryName: string;
  categorySlug?: string;
  summary: string;
  pullQuote?: string;
  thumbnailUrl: string;
  caption?: string;
  authorName: string;
  readTimeMinutes: number;
  isFeatured: boolean;
  status: CmsArticleStatus | string;
  storedStatus?: string;
  effectiveStatus?: string;
  publishedAt?: string;
  viewCount: number;
  createdBy?: number;
  creatorUsername?: string;
  creatorFullName?: string;
  isOwner?: boolean;
  canEdit?: boolean;
  canGrantAccess?: boolean;
  contentVersion?: number;
  collaboratorCount?: number;
  isWorkflowCollaborator?: boolean;
  myCollaborationStatus?: CmsArticleCollaborationStatus | null;
  canManageCollaborators?: boolean;
  pendingRequestCount?: number;
  collaborators?: CmsArticleCollaboratorPreviewDto[];
  createdAt: string;
  updatedAt?: string;
}

export interface CmsRelatedProductDto {
  productId: number;
  productCode: string;
  productName: string;
  description?: string;
  imageUrl?: string;
  basePrice: number;
}

export interface CmsArticleDetailDto extends CmsArticleListItemDto {
  content: string;
  contentVersion: number;
  isWorkflowCollaborator: boolean;
  relatedProductIds?: string;
  relatedProducts: CmsRelatedProductDto[];
}

export interface SaveCmsArticleRequest {
  articleId?: number;
  title: string;
  slug?: string;
  categoryId: number;
  summary: string;
  pullQuote?: string;
  content: string;
  thumbnailUrl: string;
  caption?: string;
  authorName: string;
  readTimeMinutes: number;
  relatedProductIds?: string;
  isFeatured: boolean;
  status: CmsArticleStatus;
  publishedAt?: string;
  expectedContentVersion?: number;
}

export type CmsArticleCollaborationStatus = 'Pending' | 'Approved' | 'Rejected' | 'Revoked';

export type CmsArticleCollaborationTransitionStatus = 'Approved' | 'Rejected' | 'Revoked';

export interface CmsArticleCollaboratorPreviewDto {
  userId: number;
  fullName: string;
}

export interface CmsArticleCollaborationSummaryDto {
  articleId: number;
  contentVersion: number;
  myCollaborationStatus: CmsArticleCollaborationStatus | null;
  canManageCollaborators: boolean;
  pendingRequestCount: number;
  collaboratorCount: number;
  collaboratorsJson: string;
}

export interface CmsArticleCollaborationRequestDto {
  requestId: number;
  articleId: number;
  requesterUserId: number;
  requesterUsername: string;
  requesterFullName: string;
  status: CmsArticleCollaborationStatus;
  requestedAt: string;
  processedByUserId?: number;
  processorFullName?: string;
  processedAt?: string;
}

export interface CmsMyCollaborationArticleDto {
  articleId: number;
  title: string;
  slug: string;
  status: CmsArticleStatus | string;
  thumbnailUrl: string;
  contentVersion: number;
  canEditContent: boolean;
  approvedAt?: string;
}

export interface SaveCmsArticleCollaborationContentRequest {
  content: string;
  thumbnailUrl: string;
  expectedContentVersion: number;
}

export interface CmsArticleCollaboratorDto {
  articleId: number;
  userId: number;
  username: string;
  fullName: string;
  email?: string;
  grantedAt: string;
}

export interface CmsEligibleCollaboratorDto {
  userId: number;
  username: string;
  fullName: string;
  email?: string;
}

export interface CmsArticleCollaboratorsResponseDto {
  collaborators: CmsArticleCollaboratorDto[];
  eligibleUsers: CmsEligibleCollaboratorDto[];
}

// ----------------- Banner DTOs -----------------
export interface CmsBannerDto {
  bannerId: number;
  bannerArea: 'LANDING_HERO' | 'LANDING_MARQUEE' | 'HOME_SLIDER' | 'HOME_PAIRING_BANNER' | string;
  bannerType: 'IMAGE' | 'MARQUEE_TEXT' | 'VIDEO' | string;
  title: string;
  subtitle?: string;
  description?: string;
  contentText?: string;
  imageUrl?: string;
  mobileImageUrl?: string;
  targetUrl?: string;
  relatedProductId?: number;
  relatedProductName?: string;
  relatedProductCode?: string;
  relatedProductImageUrl?: string;
  relatedProductBasePrice?: number;
  displayOrder: number;
  startAt?: string;
  endAt?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveCmsBannerRequest {
  bannerId?: number;
  bannerArea: string;
  bannerType: string;
  title: string;
  subtitle?: string;
  description?: string;
  contentText?: string;
  imageUrl?: string;
  mobileImageUrl?: string;
  targetUrl?: string;
  relatedProductId?: number;
  displayOrder: number;
  startAt?: string;
  endAt?: string;
  isActive: boolean;
}

// ----------------- Static Page DTOs -----------------
export interface CmsStaticPageDto {
  pageId: number;
  pageCode: string;
  title: string;
  summary?: string;
  contentText?: string;
  contentJson?: string;
  isActive: boolean;
  updatedBy?: number;
  updatedByUsername?: string;
  updatedAt: string;
}

export interface SaveCmsStaticPageRequest {
  pageCode: string;
  title: string;
  summary?: string;
  contentText?: string;
  contentJson?: string;
  isActive: boolean;
}

// ----------------- Subscriber DTOs -----------------
export interface CmsSubscriberDto {
  subscriberId: number;
  email: string;
  sourcePage: string;
  isActive: boolean;
  subscribedAt: string;
  unsubscribedAt?: string;
}

// ----------------- Media Library DTO -----------------
export interface CmsMediaFileDto {
  fileName: string;
  url: string;
  folder: string;
  sizeBytes: number;
  updatedAt: string;
}

// ----------------- Page Sections / Placements Config -----------------
export type CmsSectionType =
  | 'HERO'
  | 'MARQUEE'
  | 'SLIDER'
  | 'BANNER'
  | 'ALBUM_3D'
  | 'ARTICLE_LIST'
  | 'RICH_TEXT'
  | 'FOOTER';

export interface CmsPlacementDto {
  placementId: number;
  placementCode: string;
  pageGroup: string;
  pageRoute: string;
  sectionType: CmsSectionType | string;
  title: string;
  subtitle?: string;
  description?: string;
  contentHtml?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaLink?: string;
  linkedPageCode?: string;
  displayOrder: number;
  isVisible: boolean;
  isSystem: boolean;
  activeBannerCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveCmsPlacementRequest {
  placementId?: number;
  placementCode: string;
  pageGroup: string;
  pageRoute: string;
  sectionType: string;
  title: string;
  subtitle?: string;
  description?: string;
  contentHtml?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaLink?: string;
  linkedPageCode?: string;
  displayOrder: number;
  isVisible: boolean;
}

export interface CmsPageSectionItem {
  sectionKey: string;
  pageGroup: 'LANDING' | 'HOME' | 'ABOUT' | 'GLOBAL';
  title: string;
  subtitle: string;
  description: string;
  ctaLabel?: string;
  ctaLink?: string;
  imageUrl?: string;
  isVisible: boolean;
  displayOrder: number;
  linkedPageCode?: string;
  linkedBannerArea?: string;
}

// ----------------- CMS Product Showcase Override -----------------
export interface CmsProductShowcaseItem {
  productId: number;
  cmsDisplayTitle?: string;
  cmsDisplayImageUrl?: string;
  /** Danh sách ảnh mô tả thêm hiển thị ở trang chi tiết sản phẩm */
  galleryImages?: string[];
  marketingSubtitle?: string;
  marketingStory?: string;
  tastingNotes?: string;
  badgeText?: string;
  isFeaturedOnWeb: boolean;
  isHiddenOnWeb: boolean;
  updatedAt?: string;
}
