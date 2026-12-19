import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { buildStorefrontUrl } from '../../../../../../core/api_config';
import {
  LucideExternalLink,
  LucideRotateCcw,
  LucideTrash2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsArticleListItemDto } from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

@Component({
  selector: 'app-cms-article-list-tab',
  templateUrl: './article_list.html',
  styleUrl: './article_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideRotateCcw,
    LucideTrash2,
    LucideExternalLink,
    AdminButtonComponent,
    AdminSearchBoxComponent,
    AdminGridTableComponent,
    AdminSelectionBarComponent,
    AdminSubHeaderComponent,
    AdminModal,
  ],
})
export class CmsArticleListTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly isLoading = signal<boolean>(false);
  readonly articles = signal<CmsArticleListItemDto[]>([]);
  readonly totalCount = signal<number>(0);
  readonly currentPage = signal<number>(1);
  readonly totalPages = signal<number>(1);
  readonly searchQuery = signal<string>('');

  // Chọn nhiều dòng (thanh chọn dưới)
  readonly selectedArticleIds = signal<string[]>([]);

  // Modal xác nhận xóa nhiều
  readonly isDeleteModalOpen = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);

  readonly columns: GridColumn[] = [
    { key: 'title', label: 'Tiêu đề bài viết', minWidth: '18rem', editable: true },
    { key: 'categoryName', label: 'Chuyên mục', width: '10rem', editable: true },
    { key: 'authorName', label: 'Tác giả', width: '9.5rem', editable: true },
    { key: 'status', label: 'Trạng thái', width: '8rem', align: 'center', editable: true },
    { key: 'viewCount', label: 'Lượt xem', width: '6rem', align: 'right', editable: true },
    { key: 'publishedAt', label: 'Ngày xuất bản', width: '9.5rem', align: 'center', editable: true },
  ];

  readonly gridRows = computed<GridRow[]>(() =>
    this.articles().map((a) => ({ _id: a.articleId.toString(), ...a })),
  );

  readonly selectedArticles = computed<CmsArticleListItemDto[]>(() => {
    const idSet = new Set(this.selectedArticleIds());
    return this.articles().filter((a) => idSet.has(String(a.articleId)));
  });

  readonly singleSelectedPublished = computed<CmsArticleListItemDto | null>(() => {
    const list = this.selectedArticles();
    if (list.length !== 1) return null;
    const item = list[0];
    return (item.effectiveStatus || item.status) === 'Published' ? item : null;
  });

  ngOnInit(): void {
    void this.loadArticles();
  }

  async loadArticles(page: number = 1): Promise<void> {
    this.isLoading.set(true);
    this.currentPage.set(page);
    try {
      const res = await firstValueFrom(
        this.cmsService.getArticles(undefined, 'ALL', this.searchQuery(), page, 20),
      );
      if (res.success && res.data) {
        const items = res.data.items || [];
        const total = res.data.total ?? 0;
        const size = res.data.size || 20;
        this.articles.set(items);
        this.totalCount.set(total);
        this.totalPages.set(Math.max(1, Math.ceil(total / size)));

        const validIds = new Set(items.map((a) => String(a.articleId)));
        this.selectedArticleIds.update((ids) => ids.filter((id) => validIds.has(id)));
      } else {
        this.toast.error(res.message || 'Không thể tải danh sách bài viết.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi tải danh sách bài viết.');
    } finally {
      this.isLoading.set(false);
    }
  }

  refreshTab(): void {
    void this.loadArticles(1);
  }

  // ---- CHỌN NHIỀU DÒNG ----
  onRowClick(row: GridRow): void {
    const rowId = String(row['_id'] ?? '');
    if (!rowId) return;
    this.selectedArticleIds.update((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId],
    );
  }

  toggleSelectAll(): void {
    const allIds = this.articles().map((a) => String(a.articleId));
    if (allIds.length > 0 && this.selectedArticleIds().length === allIds.length) {
      this.selectedArticleIds.set([]);
    } else {
      this.selectedArticleIds.set(allIds);
    }
  }

  clearSelection(): void {
    this.selectedArticleIds.set([]);
  }

  // ---- ĐIỀU HƯỚNG SANG TRANG SOẠN THẢO ----
  navigateToCreate(): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao']);
  }

  onRowDblClick(row: GridRow): void {
    const item = this.getRaw(row);
    if (!item?.articleId) return;
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao', item.articleId]);
  }

  getStatusLabel(status?: string): string {
    switch (status) {
      case 'Published':
        return 'Xuất bản';
      case 'Scheduled':
        return 'Hẹn giờ';
      case 'Archived':
        return 'Lưu trữ';
      default:
        return 'Bản nháp';
    }
  }

  openPublicArticle(slug: string): void {
    window.open(buildStorefrontUrl(`/tin-tuc/${slug}`), '_blank', 'noopener,noreferrer');
  }

  // ---- XÓA NHIỀU BÀI VIẾT ----
  openDeleteConfirm(): void {
    if (this.selectedArticleIds().length === 0) return;
    this.isDeleteModalOpen.set(true);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.isDeleteModalOpen.set(false);
  }

  async executeDelete(): Promise<void> {
    const targets = this.selectedArticles();
    if (targets.length === 0) return;

    this.isDeleting.set(true);
    let successCount = 0;
    const failedTitles: string[] = [];

    try {
      for (const item of targets) {
        try {
          const res = await firstValueFrom(this.cmsService.deleteArticle(item.articleId));
          if (res.success) {
            successCount++;
          } else {
            failedTitles.push(item.title);
          }
        } catch {
          failedTitles.push(item.title);
        }
      }

      if (successCount > 0) {
        this.toast.success(`Đã xóa thành công ${successCount} bài viết.`);
      }
      if (failedTitles.length > 0) {
        this.toast.error(`Không thể xóa ${failedTitles.length} bài viết.`);
      }

      this.isDeleteModalOpen.set(false);
      this.selectedArticleIds.set([]);
      await this.loadArticles(this.currentPage());
    } finally {
      this.isDeleting.set(false);
    }
  }

  getRaw(row: GridRow): CmsArticleListItemDto {
    return row as CmsArticleListItemDto;
  }
}
