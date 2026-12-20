import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import {
  ApiResponse,
  CmsAdminDashboardDto,
  CmsArticleCategoryDto,
  CmsArticleCollaborationRequestDto,
  CmsArticleCollaborationSummaryDto,
  CmsArticleCollaboratorsResponseDto,
  CmsArticleDetailDto,
  CmsArticleListItemDto,
  CmsArticleScope,
  CmsArticleCollaborationTransitionStatus,
  CmsArticleCollaboratorDto,
  CmsMyCollaborationArticleDto,
  CmsBannerDto,
  CmsMediaFileDto,
  CmsPlacementDto,
  CmsStaticPageDto,
  CmsSubscriberDto,
  PagedResult,
  SaveCmsArticleCategoryRequest,
  SaveCmsArticleCollaborationContentRequest,
  SaveCmsArticleRequest,
  SaveCmsBannerRequest,
  SaveCmsPlacementRequest,
  SaveCmsStaticPageRequest,
} from '../models/cms_models';

export * from '../models/cms_models';
import { API_V1_URL } from '../../../../core/api_config';

@Injectable({
  providedIn: 'root',
})
export class CmsAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/cms/admin`;

  /** Số lượng bản nháp gắn với tài khoản đang đăng nhập (ẩn/hiện tab Kho lưu nháp) */
  readonly myDraftCount = signal<number>(0);

  // 1. Dashboard
  getDashboard(month?: number, year?: number): Observable<ApiResponse<CmsAdminDashboardDto>> {
    let params = new HttpParams();
    if (month) params = params.set('month', month.toString());
    if (year) params = params.set('year', year.toString());
    return this.http.get<ApiResponse<CmsAdminDashboardDto>>(`${this.baseUrl}/dashboard`, { params });
  }

  // 2. Banners
  getBanners(area?: string, isActive?: boolean, search?: string): Observable<ApiResponse<CmsBannerDto[]>> {
    let params = new HttpParams();
    if (area && area !== 'ALL') params = params.set('area', area);
    if (isActive !== undefined && isActive !== null) params = params.set('isActive', isActive.toString());
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get<ApiResponse<CmsBannerDto[]>>(`${this.baseUrl}/banners`, { params });
  }

  saveBanner(request: SaveCmsBannerRequest): Observable<ApiResponse<{ bannerId: number }>> {
    return this.http.post<ApiResponse<{ bannerId: number }>>(`${this.baseUrl}/banners`, request);
  }

  deleteBanner(bannerId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/banners/${bannerId}`);
  }

  // 2b. Placements (Trang & Section động)
  getPlacements(pageGroup?: string, search?: string): Observable<ApiResponse<CmsPlacementDto[]>> {
    let params = new HttpParams();
    if (pageGroup && pageGroup !== 'ALL') params = params.set('pageGroup', pageGroup);
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get<ApiResponse<CmsPlacementDto[]>>(`${this.baseUrl}/placements`, { params });
  }

  savePlacement(
    request: SaveCmsPlacementRequest,
  ): Observable<ApiResponse<{ placementId: number; placementCode: string }>> {
    return this.http.post<ApiResponse<{ placementId: number; placementCode: string }>>(
      `${this.baseUrl}/placements`,
      request,
    );
  }

  togglePlacementVisibility(placementId: number, isVisible: boolean): Observable<ApiResponse<void>> {
    return this.http.patch<ApiResponse<void>>(`${this.baseUrl}/placements/${placementId}/visibility`, {
      isVisible,
    });
  }

  deletePlacement(placementId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/placements/${placementId}`);
  }

  // 3. Categories
  getCategories(): Observable<ApiResponse<CmsArticleCategoryDto[]>> {
    return this.http.get<ApiResponse<CmsArticleCategoryDto[]>>(`${this.baseUrl}/categories`);
  }

  saveCategory(request: SaveCmsArticleCategoryRequest): Observable<ApiResponse<{ categoryId: number }>> {
    return this.http.post<ApiResponse<{ categoryId: number }>>(`${this.baseUrl}/categories`, request);
  }

  deleteCategory(categoryId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/categories/${categoryId}`);
  }

  // 4. Articles
  getArticles(
    categoryId?: number,
    status?: string,
    search?: string,
    page: number = 1,
    pageSize: number = 20,
    scope?: CmsArticleScope,
  ): Observable<ApiResponse<PagedResult<CmsArticleListItemDto>>> {
    let params = new HttpParams().set('page', page.toString()).set('pageSize', pageSize.toString());
    if (categoryId && categoryId > 0) params = params.set('categoryId', categoryId.toString());
    if (status && status !== 'ALL') params = params.set('status', status);
    if (search?.trim()) params = params.set('search', search.trim());
    if (scope) params = params.set('scope', scope);
    return this.http.get<ApiResponse<PagedResult<CmsArticleListItemDto>>>(`${this.baseUrl}/articles`, { params });
  }

  async refreshMyDraftCount(): Promise<number> {
    try {
      const res = await firstValueFrom(this.getArticles(undefined, 'Draft', undefined, 1, 1, 'MY_DRAFTS'));
      const total = res.success && res.data ? (res.data.total ?? 0) : 0;
      this.myDraftCount.set(total);
      return total;
    } catch {
      this.myDraftCount.set(0);
      return 0;
    }
  }

  getArticleCollaborators(articleId: number): Observable<ApiResponse<CmsArticleCollaboratorsResponseDto>> {
    return this.http.get<ApiResponse<CmsArticleCollaboratorsResponseDto>>(
      `${this.baseUrl}/articles/${articleId}/collaborators`,
    );
  }

  getArticleCollaborationSummaries(): Observable<ApiResponse<CmsArticleCollaborationSummaryDto[]>> {
    return this.http.get<ApiResponse<CmsArticleCollaborationSummaryDto[]>>(
      `${this.baseUrl}/articles/collaboration-summary`,
    );
  }

  getMyCollaborations(
    page: number = 1,
    pageSize: number = 20,
  ): Observable<ApiResponse<PagedResult<CmsMyCollaborationArticleDto>>> {
    const params = new HttpParams().set('page', String(page)).set('pageSize', String(pageSize));
    return this.http.get<ApiResponse<PagedResult<CmsMyCollaborationArticleDto>>>(
      `${this.baseUrl}/articles/my-collaborations`,
      { params },
    );
  }

  requestArticleCollaboration(articleId: number): Observable<ApiResponse<{ outcome: string; status?: string }>> {
    return this.http.post<ApiResponse<{ outcome: string; status?: string }>>(
      `${this.baseUrl}/articles/${articleId}/collaboration-requests`,
      {},
    );
  }

  getArticleCollaborationRequests(
    articleId: number,
    page: number = 1,
    pageSize: number = 20,
    status?: string,
  ): Observable<ApiResponse<PagedResult<CmsArticleCollaborationRequestDto>>> {
    let params = new HttpParams().set('page', String(page)).set('pageSize', String(pageSize));
    if (status) params = params.set('status', status);
    return this.http.get<ApiResponse<PagedResult<CmsArticleCollaborationRequestDto>>>(
      `${this.baseUrl}/articles/${articleId}/collaboration-requests`,
      { params },
    );
  }

  transitionArticleCollaborationRequest(
    articleId: number,
    requestId: number,
    newStatus: CmsArticleCollaborationTransitionStatus,
  ): Observable<ApiResponse<{ outcome: string; status?: string }>> {
    return this.http.patch<ApiResponse<{ outcome: string; status?: string }>>(
      `${this.baseUrl}/articles/${articleId}/collaboration-requests/${requestId}`,
      { newStatus },
    );
  }

  getArticleCollaborationMembers(articleId: number): Observable<ApiResponse<CmsArticleCollaboratorDto[]>> {
    return this.http.get<ApiResponse<CmsArticleCollaboratorDto[]>>(
      `${this.baseUrl}/articles/${articleId}/collaboration-members`,
    );
  }

  saveArticleCollaborationContent(
    articleId: number,
    request: SaveCmsArticleCollaborationContentRequest,
  ): Observable<ApiResponse<{ articleId: number; status: string; contentVersion: number }>> {
    return this.http.patch<ApiResponse<{ articleId: number; status: string; contentVersion: number }>>(
      `${this.baseUrl}/articles/${articleId}/collaboration-content`,
      request,
    );
  }

  grantArticleCollaborator(articleId: number, targetUserId: number): Observable<ApiResponse<void>> {
    return this.http.post<ApiResponse<void>>(`${this.baseUrl}/articles/${articleId}/collaborators`, {
      targetUserId,
    });
  }

  revokeArticleCollaborator(articleId: number, targetUserId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(
      `${this.baseUrl}/articles/${articleId}/collaborators/${targetUserId}`,
    );
  }

  getArticleById(articleId: number): Observable<ApiResponse<CmsArticleDetailDto>> {
    return this.http.get<ApiResponse<CmsArticleDetailDto>>(`${this.baseUrl}/articles/${articleId}`);
  }

  async getArticleContentVersion(articleId: number): Promise<number> {
    const res = await firstValueFrom(this.getArticleById(articleId));
    const version = res.data?.contentVersion;
    if (!res.success || !res.data || typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      throw new Error(res.message || 'Không thể xác định phiên bản nội dung bài viết.');
    }
    return version;
  }

  saveArticle(
    request: SaveCmsArticleRequest,
  ): Observable<ApiResponse<{ articleId: number; slug: string; contentVersion?: number }>> {
    return this.http.post<ApiResponse<{ articleId: number; slug: string; contentVersion?: number }>>(
      `${this.baseUrl}/articles`,
      request,
    );
  }

  changeArticleStatus(
    articleId: number,
    status: string,
    publishedAt?: string,
    expectedContentVersion?: number,
  ): Observable<ApiResponse<{ articleId: number; status: string; contentVersion?: number }>> {
    return this.http.patch<ApiResponse<{ articleId: number; status: string; contentVersion?: number }>>(
      `${this.baseUrl}/articles/${articleId}/status`,
      {
        newStatus: status,
        publishedAt: publishedAt || null,
        expectedContentVersion,
      },
    );
  }

  deleteArticle(articleId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/articles/${articleId}`);
  }

  // 5. Static Pages
  getStaticPages(): Observable<ApiResponse<CmsStaticPageDto[]>> {
    return this.http.get<ApiResponse<CmsStaticPageDto[]>>(`${this.baseUrl}/pages`);
  }

  getStaticPageByCode(pageCode: string): Observable<ApiResponse<CmsStaticPageDto>> {
    return this.http.get<ApiResponse<CmsStaticPageDto>>(`${this.baseUrl}/pages/${pageCode}`);
  }

  saveStaticPage(request: SaveCmsStaticPageRequest): Observable<ApiResponse<void>> {
    return this.http.post<ApiResponse<void>>(`${this.baseUrl}/pages`, request);
  }

  // 6. Newsletter Subscribers
  getSubscribers(
    isActive?: boolean,
    search?: string,
    page: number = 1,
    pageSize: number = 20,
  ): Observable<ApiResponse<PagedResult<CmsSubscriberDto>>> {
    let params = new HttpParams().set('page', page.toString()).set('pageSize', pageSize.toString());
    if (isActive !== undefined && isActive !== null) params = params.set('isActive', isActive.toString());
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get<ApiResponse<PagedResult<CmsSubscriberDto>>>(`${this.baseUrl}/subscribers`, { params });
  }

  toggleSubscriberStatus(subscriberId: number, isActive: boolean): Observable<ApiResponse<void>> {
    const params = new HttpParams().set('isActive', isActive.toString());
    return this.http.patch<ApiResponse<void>>(`${this.baseUrl}/subscribers/${subscriberId}/status`, {}, { params });
  }

  deleteSubscriber(subscriberId: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/subscribers/${subscriberId}`);
  }

  // 7. Media Library & Upload
  listMedia(folder?: string, search?: string): Observable<ApiResponse<CmsMediaFileDto[]>> {
    let params = new HttpParams();
    if (folder && folder !== 'all') params = params.set('folder', folder);
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get<ApiResponse<CmsMediaFileDto[]>>(`${this.baseUrl}/media`, { params });
  }

  uploadMedia(file: File, folder: string = 'cms'): Observable<ApiResponse<{ url: string }>> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    const params = new HttpParams().set('folder', folder);
    return this.http.post<ApiResponse<{ url: string }>>(`${this.baseUrl}/media/upload`, formData, { params });
  }

  deleteMedia(url: string): Observable<ApiResponse<void>> {
    const params = new HttpParams().set('url', url);
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/media`, { params });
  }

  // 8. ERP Product Pool (cho chọn sản phẩm liên quan & CMS Sản phẩm hiển thị)
  getProductPool(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${API_V1_URL}/erp/categories/products-pool`);
  }

  getErpProducts(limit = 200): Observable<ApiResponse<{ items: any[]; totalCount: number } | any[]>> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<ApiResponse<{ items: any[]; totalCount: number } | any[]>>(
      `${API_V1_URL}/erp/products`,
      { params },
    );
  }
}
