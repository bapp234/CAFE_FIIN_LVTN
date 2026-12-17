import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_V1_URL } from '../core/api_config';

export interface PublicCmsBannerDto {
  bannerId: number;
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
}

export interface PublicCmsSectionDto {
  placementId: number;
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
  banners: PublicCmsBannerDto[];
}

export interface PublicCmsArticleCategoryDto {
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
  publishedArticleCount: number;
}

export interface PublicCmsArticleListItemDto {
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
  status: string;
  publishedAt?: string;
  viewCount: number;
  createdAt: string;
}

export interface PublicCmsArticleDetailDto extends PublicCmsArticleListItemDto {
  content: string;
}

export interface PublicCmsFooterBranchDto {
  branchId: number;
  branchCode?: string;
  branchName: string;
  address?: string;
  phoneNumber?: string;
}

export interface PublicCmsFooterDataDto {
  branches: PublicCmsFooterBranchDto[];
}

export interface PublicPagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

interface PublicApiResponse<T> {
  success: boolean;
  data?: T;
}

@Injectable({
  providedIn: 'root',
})
export class CmsPublicService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/cms/public`;

  getPageSections(pageGroup?: string): Observable<PublicApiResponse<PublicCmsSectionDto[]>> {
    let params = new HttpParams();
    if (pageGroup?.trim()) {
      params = params.set('pageGroup', pageGroup.trim().toUpperCase());
    }
    return this.http.get<PublicApiResponse<PublicCmsSectionDto[]>>(`${this.baseUrl}/sections`, {
      params,
    });
  }

  getArticleCategories(): Observable<PublicApiResponse<PublicCmsArticleCategoryDto[]>> {
    return this.http.get<PublicApiResponse<PublicCmsArticleCategoryDto[]>>(`${this.baseUrl}/categories`);
  }

  getArticles(options?: {
    categorySlug?: string;
    isFeatured?: boolean;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Observable<PublicApiResponse<PublicPagedResult<PublicCmsArticleListItemDto>>> {
    let params = new HttpParams();
    if (options?.categorySlug) params = params.set('categorySlug', options.categorySlug);
    if (options?.isFeatured !== undefined) params = params.set('isFeatured', String(options.isFeatured));
    if (options?.search) params = params.set('search', options.search);
    if (options?.page) params = params.set('page', String(options.page));
    if (options?.pageSize) params = params.set('pageSize', String(options.pageSize));

    return this.http.get<PublicApiResponse<PublicPagedResult<PublicCmsArticleListItemDto>>>(
      `${this.baseUrl}/articles`,
      { params },
    );
  }

  getArticleBySlug(slug: string): Observable<PublicApiResponse<PublicCmsArticleDetailDto>> {
    return this.http.get<PublicApiResponse<PublicCmsArticleDetailDto>>(
      `${this.baseUrl}/articles/${encodeURIComponent(slug)}`,
    );
  }

  getStaticPageByCode(pageCode: string): Observable<PublicApiResponse<{ pageCode: string; title: string; contentJson?: string }>> {
    return this.http.get<PublicApiResponse<{ pageCode: string; title: string; contentJson?: string }>>(
      `${this.baseUrl}/pages/${encodeURIComponent(pageCode)}`,
    );
  }

  getFooterData(): Observable<PublicApiResponse<PublicCmsFooterDataDto>> {
    return this.http.get<PublicApiResponse<PublicCmsFooterDataDto>>(`${this.baseUrl}/footer`);
  }
}
