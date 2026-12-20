import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  CmsArticleCategoryDto,
  CmsArticleDetailDto,
  SaveCmsArticleCollaborationContentRequest,
  SaveCmsArticleRequest,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';
import { escapeHtmlText } from './article_editor_helpers';

export async function loadInitialArticleResources(cmsService: CmsAdminService): Promise<{
  categories: CmsArticleCategoryDto[];
  productPool: any[];
}> {
  const [catRes, poolRes] = await Promise.all([
    firstValueFrom(cmsService.getCategories()).catch(() => null),
    firstValueFrom(cmsService.getProductPool()).catch(() => null),
  ]);
  return {
    categories: catRes?.success && catRes.data ? catRes.data : [],
    productPool: poolRes?.success && poolRes.data ? poolRes.data : [],
  };
}

export async function fetchEditableArticleDetail(
  cmsService: CmsAdminService,
  toast: AdminToastService,
  id: number,
  onInvalid: () => void,
): Promise<{ detail: CmsArticleDetailDto; mergedContent: string } | null> {
  try {
    const res = await firstValueFrom(cmsService.getArticleById(id));
    if (!res.success || !res.data) {
      toast.error('Không tìm thấy bài viết cần chỉnh sửa.');
      onInvalid();
      return null;
    }
    const d = res.data;
    if (d.canEdit === false && !d.isWorkflowCollaborator) {
      toast.warning('Bạn không có quyền chỉnh sửa bài viết của tác giả khác.');
      onInvalid();
      return null;
    }
    const rawContent = d.content || '';
    const hasH1 = /<h1\b/i.test(rawContent);
    const mergedContent = !hasH1 && d.title ? `<h1>${escapeHtmlText(d.title)}</h1>\n${rawContent}` : rawContent;
    return { detail: d, mergedContent };
  } catch (err: any) {
    toast.error(err?.error?.message || 'Lỗi khi tải chi tiết bài viết.');
    onInvalid();
    return null;
  }
}

export async function uploadArticleImageFile(
  cmsService: CmsAdminService,
  toast: AdminToastService,
  file: File,
): Promise<{ url: string; fallbackName: string } | null> {
  try {
    const res = await firstValueFrom(cmsService.uploadMedia(file, 'articles'));
    const url = res.data?.url?.trim();
    if (!res.success || !url) {
      toast.error(res.message || 'Không thể tải ảnh lên máy chủ.');
      return null;
    }
    return { url, fallbackName: file.name.replace(/\.[^.]+$/, '') };
  } catch (err: any) {
    toast.error(err?.error?.message || 'Lỗi khi tải ảnh lên máy chủ.');
    return null;
  }
}

export async function submitArticleSaveRequest(
  cmsService: CmsAdminService,
  toast: AdminToastService,
  router: Router,
  req: SaveCmsArticleRequest,
  onConflict?: (version: number | undefined, message: string) => void,
): Promise<boolean> {
  try {
    const res = await firstValueFrom(cmsService.saveArticle(req));
    if (!res.success) {
      toast.error(res.message || 'Không thể lưu bài viết.');
      return false;
    }
    await cmsService.refreshMyDraftCount();
    toast.success(
      res.message ||
        (req.status === 'Draft'
          ? 'Đã lưu vào Kho lưu nháp cá nhân.'
          : req.status === 'InVault'
            ? 'Đã lưu bài viết vào Kho bài viết.'
            : 'Đã cập nhật bài viết.'),
    );
    void router.navigate(['/admin/cms/bai-viet/quy-trinh-xuat-ban']);
    return true;
  } catch (err: any) {
    const conflict = getArticleContentConflict(err);
    if (conflict) {
      onConflict?.(conflict.contentVersion, conflict.message);
      return false;
    }
    toast.error(err?.error?.message || 'Lỗi khi lưu bài viết.');
    return false;
  }
}

export async function submitCollaborationContentRequest(
  cmsService: CmsAdminService,
  request: SaveCmsArticleCollaborationContentRequest & { articleId: number },
): Promise<number> {
  const { articleId, ...body } = request;
  const res = await firstValueFrom(cmsService.saveArticleCollaborationContent(articleId, body));
  if (!res.success || !res.data || !Number.isInteger(res.data.contentVersion) || res.data.contentVersion < 1) {
    throw new Error(res.message || 'Máy chủ chưa trả phiên bản nội dung mới.');
  }
  return res.data.contentVersion;
}

export function getArticleContentConflict(
  error: unknown,
): { contentVersion?: number; message: string } | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  const body = isRecord(error.error) ? error.error : {};
  const data = isRecord(body['data']) ? body['data'] : {};
  const contentVersion = data['contentVersion'];
  return {
    contentVersion: typeof contentVersion === 'number' ? contentVersion : undefined,
    message: typeof body['message'] === 'string' ? body['message'] : 'Bài viết đã được cập nhật bởi người khác.',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function navigateBackFromEditor(router: Router, isEditMode: boolean, status: string): void {
  if (isEditMode && status === 'Draft') {
    void router.navigate(['/admin/cms/kho/luu-nhap']);
  } else if (!isEditMode || status === 'InVault') {
    void router.navigate(['/admin/cms/kho/bai-viet']);
  } else {
    void router.navigate(['/admin/cms/bai-viet/quy-trinh-xuat-ban']);
  }
}
