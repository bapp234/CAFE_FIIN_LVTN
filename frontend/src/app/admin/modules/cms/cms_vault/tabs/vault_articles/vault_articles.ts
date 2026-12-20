import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideEye,
  LucidePencil,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideUndo2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminDrawer } from '../../../../../shared/components/admin_drawer/admin_drawer';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  CmsArticleCategoryDto,
  CmsArticleDetailDto,
  CmsArticleListItemDto,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

@Component({
  selector: 'app-cms-vault-articles-tab',
  templateUrl: './vault_articles.html',
  styleUrl: './vault_articles.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideRotateCcw,
    LucideEye,
    LucidePencil,
    LucidePlus,
    LucideUndo2,
    LucideTrash2,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
    AdminSelectionBarComponent,
    AdminDrawer,
    AdminModal,
  ],
})
export class CmsVaultArticlesTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly isLoading = signal<boolean>(false);
  readonly articles = signal<CmsArticleListItemDto[]>([]);
  readonly categories = signal<CmsArticleCategoryDto[]>([]);
  readonly totalCount = signal<number>(0);
  readonly currentPage = signal<number>(1);

  readonly searchQuery = signal<string>('');
  readonly selectedCategory = signal<string>('0');
  readonly selectedArticleIds = signal<string[]>([]);

  isRowSelected(row: GridRow): boolean {
    return this.selectedArticleIds().includes(String(row['_id']));
  }

  readonly previewDetail = signal<CmsArticleDetailDto | null>(null);
  readonly isDeleteModalOpen = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);

  readonly columns: GridColumn[] = [
    { key: 'title', label: 'Bài viết trong Kho', minWidth: '20rem', editable: true },
    { key: 'categoryName', label: 'Chuyên mục', width: '11rem', editable: true },
    { key: 'status', label: 'Trạng thái', width: '9rem', align: 'center', editable: true },
    { key: 'authorName', label: 'Tác giả', width: '11.5rem', editable: true },
    { key: 'updatedAt', label: 'Cập nhật lúc', width: '10rem', align: 'center', editable: true },
  ];

  readonly selectedArticles = computed<CmsArticleListItemDto[]>(() => {
    const idSet = new Set(this.selectedArticleIds());
    return this.articles().filter((a) => idSet.has(String(a.articleId)));
  });

  readonly singleSelectedArticle = computed<CmsArticleListItemDto | null>(() => {
    const list = this.selectedArticles();
    return list.length === 1 ? list[0] : null;
  });

  readonly selectedEditableArticles = computed<CmsArticleListItemDto[]>(() =>
    this.selectedArticles().filter((a) => a.canEdit),
  );

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const opts: ComboOption[] = [{ value: '0', label: 'Tất cả chuyên mục' }];
    for (const c of this.categories()) {
      opts.push({ value: String(c.categoryId), label: c.categoryName });
    }
    return opts;
  });

  readonly gridRows = computed<GridRow[]>(() =>
    this.articles().map((a) => ({ _id: String(a.articleId), ...a })),
  );

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.loadCategories(),
      this.loadVaultArticles(1),
      this.cmsService.refreshMyDraftCount(),
    ]);
  }

  private async loadCategories(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getCategories());
      if (res.success && res.data) {
        this.categories.set(res.data);
      }
    } catch {
      // ignore
    }
  }

  async loadVaultArticles(page: number = 1): Promise<void> {
    this.isLoading.set(true);
    this.currentPage.set(page);
    try {
      const catId = Number(this.selectedCategory()) || undefined;
      const res = await firstValueFrom(
        this.cmsService.getArticles(catId, undefined, this.searchQuery(), page, 50, 'VAULT'),
      );
      if (res.success && res.data) {
        const items = res.data.items || [];
        this.articles.set(items);
        this.totalCount.set(res.data.total ?? 0);
        const validIds = new Set(items.map((a) => String(a.articleId)));
        this.selectedArticleIds.update((ids) => ids.filter((id) => validIds.has(id)));
      } else {
        this.toast.error(res.message || 'Không thể tải danh sách Kho bài viết.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi tải Kho bài viết.');
    } finally {
      this.isLoading.set(false);
    }
  }

  navigateToCreate(): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao']);
  }

  navigateToEdit(item: CmsArticleListItemDto): void {
    if (!item.canEdit) {
      this.toast.warning('Bạn không có quyền chỉnh sửa bài viết của tác giả khác.');
      return;
    }
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao', item.articleId]);
  }

  onRowDblClick(row: GridRow): void {
    const item = this.getRaw(row);
    if (item.canEdit) {
      this.navigateToEdit(item);
    } else {
      void this.openPreview(item);
    }
  }

  async openPreview(item: CmsArticleListItemDto): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getArticleById(item.articleId));
      if (res.success && res.data) {
        this.previewDetail.set(res.data);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể tải chi tiết bài viết.');
    }
  }

  closePreview(): void {
    this.previewDetail.set(null);
  }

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

  async moveSelectedToDraft(): Promise<void> {
    const targets = this.selectedEditableArticles();
    if (targets.length === 0) return;
    let okCount = 0;
    for (const item of targets) {
      try {
        const expectedContentVersion =
          item.contentVersion && item.contentVersion > 0
            ? item.contentVersion
            : await this.cmsService.getArticleContentVersion(item.articleId);
        const res = await firstValueFrom(
          this.cmsService.changeArticleStatus(item.articleId, 'Draft', undefined, expectedContentVersion),
        );
        if (res.success) okCount++;
      } catch (err: any) {
        this.toast.error(err?.error?.message || `Không thể chuyển "${item.title}" về nháp.`);
      }
    }
    if (okCount > 0) {
      this.toast.success(
        okCount === 1
          ? `Đã chuyển "${targets[0].title}" về Kho lưu nháp cá nhân.`
          : `Đã chuyển ${okCount} bài viết về Kho lưu nháp cá nhân.`,
      );
      this.selectedArticleIds.set([]);
      await Promise.all([this.loadVaultArticles(this.currentPage()), this.cmsService.refreshMyDraftCount()]);
    }
  }

  openDeleteConfirm(): void {
    if (this.selectedEditableArticles().length === 0) return;
    this.isDeleteModalOpen.set(true);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.isDeleteModalOpen.set(false);
  }

  async executeDelete(): Promise<void> {
    const targets = this.selectedEditableArticles();
    if (targets.length === 0) return;
    this.isDeleting.set(true);
    let okCount = 0;
    try {
      for (const target of targets) {
        try {
          const res = await firstValueFrom(this.cmsService.deleteArticle(target.articleId));
          if (res.success) okCount++;
        } catch {
          // continue others
        }
      }
      if (okCount > 0) {
        this.toast.success(
          okCount === 1 ? 'Đã xóa bài viết khỏi Kho.' : `Đã xóa ${okCount} bài viết khỏi Kho.`,
        );
      }
      this.isDeleteModalOpen.set(false);
      this.selectedArticleIds.set([]);
      await this.loadVaultArticles(this.currentPage());
    } finally {
      this.isDeleting.set(false);
    }
  }

  getStatusLabel(status?: string): string {
    switch (status) {
      case 'Published':
        return 'Đã xuất bản';
      case 'Scheduled':
        return 'Đã lên lịch';
      case 'PendingReview':
        return 'Chờ duyệt';
      case 'Archived':
        return 'Lưu trữ';
      case 'InVault':
      default:
        return 'Trong Kho';
    }
  }

  getRaw(row: GridRow): CmsArticleListItemDto {
    return row as CmsArticleListItemDto;
  }
}
