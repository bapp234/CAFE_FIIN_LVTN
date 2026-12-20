import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideFolderInput,
  LucidePencil,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash,
  LucideTrash2,
  LucideUserPlus,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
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
  CmsArticleCollaboratorDto,
  CmsArticleListItemDto,
  CmsEligibleCollaboratorDto,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

@Component({
  selector: 'app-cms-vault-drafts-tab',
  templateUrl: './vault_drafts.html',
  styleUrl: './vault_drafts.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideRotateCcw,
    LucidePencil,
    LucidePlus,
    LucideUserPlus,
    LucideFolderInput,
    LucideTrash,
    LucideTrash2,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
    AdminSelectionBarComponent,
    AdminModal,
  ],
})
export class CmsVaultDraftsTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly isLoading = signal<boolean>(false);
  readonly drafts = signal<CmsArticleListItemDto[]>([]);
  readonly totalCount = signal<number>(0);
  readonly currentPage = signal<number>(1);
  readonly searchQuery = signal<string>('');

  // Chọn nhiều dòng (thanh chọn dưới)
  readonly selectedDraftIds = signal<string[]>([]);

  isRowSelected(row: GridRow): boolean {
    return this.selectedDraftIds().includes(String(row['_id']));
  }

  // Cấp quyền đồng chỉnh sửa bản nháp (chỉ chủ bài nháp)
  readonly sharingArticle = signal<CmsArticleListItemDto | null>(null);
  readonly collaborators = signal<CmsArticleCollaboratorDto[]>([]);
  readonly eligibleUsers = signal<CmsEligibleCollaboratorDto[]>([]);
  readonly selectedTargetUserId = signal<string>('');
  readonly isLoadingCollab = signal<boolean>(false);
  readonly isSavingCollab = signal<boolean>(false);

  // Xóa bản nháp (1 hoặc nhiều bản nháp sở hữu)
  readonly isDeleteModalOpen = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);

  readonly columns: GridColumn[] = [
    { key: 'title', label: 'Tiêu đề bản nháp', minWidth: '18rem', editable: true },
    { key: 'categoryName', label: 'Chuyên mục', width: '10.5rem', editable: true },
    { key: 'ownership', label: 'Quyền hạn', width: '12rem', editable: true },
    { key: 'collaborators', label: 'Đồng chỉnh sửa', width: '9.5rem', align: 'center', editable: true },
    { key: 'updatedAt', label: 'Cập nhật lúc', width: '9.5rem', align: 'center', editable: true },
  ];

  readonly gridRows = computed<GridRow[]>(() =>
    this.drafts().map((a) => ({ _id: String(a.articleId), ...a })),
  );

  readonly selectedDrafts = computed<CmsArticleListItemDto[]>(() => {
    const idSet = new Set(this.selectedDraftIds());
    return this.drafts().filter((a) => idSet.has(String(a.articleId)));
  });

  readonly singleSelectedDraft = computed<CmsArticleListItemDto | null>(() => {
    const list = this.selectedDrafts();
    return list.length === 1 ? list[0] : null;
  });

  readonly selectedOwnedDrafts = computed<CmsArticleListItemDto[]>(() =>
    this.selectedDrafts().filter((a) => a.isOwner),
  );

  readonly eligibleUserOptions = computed<ComboOption[]>(() =>
    this.eligibleUsers().map((u) => ({
      value: String(u.userId),
      label: `${u.fullName} (@${u.username})`,
    })),
  );

  async ngOnInit(): Promise<void> {
    await this.loadMyDrafts(1);
  }

  async loadMyDrafts(page: number = 1): Promise<void> {
    this.isLoading.set(true);
    this.currentPage.set(page);
    try {
      const res = await firstValueFrom(
        this.cmsService.getArticles(undefined, 'Draft', this.searchQuery(), page, 50, 'MY_DRAFTS'),
      );
      if (res.success && res.data) {
        const items = res.data.items || [];
        const total = res.data.total ?? 0;
        this.drafts.set(items);
        this.totalCount.set(total);
        const validIds = new Set(items.map((a) => String(a.articleId)));
        this.selectedDraftIds.update((ids) => ids.filter((id) => validIds.has(id)));

        if (!this.searchQuery().trim()) {
          this.cmsService.myDraftCount.set(total);
          // Nếu người dùng không còn bài nháp nào -> ẩn tab Kho lưu nháp và chuyển sang Kho bài viết
          if (total === 0) {
            void this.router.navigate(['/admin/cms/kho/bai-viet']);
          }
        }
      } else {
        this.toast.error(res.message || 'Không thể tải Kho lưu nháp.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi tải Kho lưu nháp.');
    } finally {
      this.isLoading.set(false);
    }
  }

  onRowClick(row: GridRow): void {
    const rowId = String(row['_id'] ?? '');
    if (!rowId) return;
    this.selectedDraftIds.update((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId],
    );
  }

  toggleSelectAll(): void {
    const allIds = this.drafts().map((a) => String(a.articleId));
    if (allIds.length > 0 && this.selectedDraftIds().length === allIds.length) {
      this.selectedDraftIds.set([]);
    } else {
      this.selectedDraftIds.set(allIds);
    }
  }

  clearSelection(): void {
    this.selectedDraftIds.set([]);
  }

  navigateToCreate(): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao']);
  }

  navigateToEdit(item: CmsArticleListItemDto): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao', item.articleId]);
  }

  onRowDblClick(row: GridRow): void {
    this.navigateToEdit(this.getRaw(row));
  }

  async pushSelectedToVault(): Promise<void> {
    const targets = this.selectedOwnedDrafts();
    if (targets.length === 0) return;

    const missingThumb = targets.find((t) => !t.thumbnailUrl?.trim());
    if (missingThumb) {
      this.toast.warning(
        `Bản nháp "${missingThumb.title}" chưa có ảnh. Vui lòng mở để chèn ít nhất 1 ảnh trước khi đẩy vào Kho.`,
      );
      if (targets.length === 1) {
        this.navigateToEdit(missingThumb);
      }
      return;
    }

    let okCount = 0;
    for (const item of targets) {
      try {
        const expectedContentVersion =
          item.contentVersion && item.contentVersion > 0
            ? item.contentVersion
            : await this.cmsService.getArticleContentVersion(item.articleId);
        const res = await firstValueFrom(
          this.cmsService.changeArticleStatus(item.articleId, 'InVault', undefined, expectedContentVersion),
        );
        if (res.success) okCount++;
      } catch (err: any) {
        this.toast.error(err?.error?.message || `Không thể đẩy "${item.title}" vào Kho.`);
      }
    }

    if (okCount > 0) {
      this.toast.success(
        okCount === 1
          ? `Đã chuyển "${targets[0].title}" sang Kho bài viết.`
          : `Đã chuyển ${okCount} bài viết sang Kho bài viết.`,
      );
      this.selectedDraftIds.set([]);
      await this.loadMyDrafts(this.currentPage());
    }
  }

  openDeleteConfirm(): void {
    if (this.selectedOwnedDrafts().length === 0) return;
    this.isDeleteModalOpen.set(true);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.isDeleteModalOpen.set(false);
  }

  // ---- CẤP / THU HỒI QUYỀN SỬA NHÁP ----
  async openCollaboratorsModal(item: CmsArticleListItemDto): Promise<void> {
    if (!item.canGrantAccess) return;
    this.sharingArticle.set(item);
    this.selectedTargetUserId.set('');
    await this.reloadCollaborators(item.articleId);
  }

  closeCollaboratorsModal(): void {
    this.sharingArticle.set(null);
    this.collaborators.set([]);
    this.eligibleUsers.set([]);
    this.selectedTargetUserId.set('');
  }

  private async reloadCollaborators(articleId: number): Promise<void> {
    this.isLoadingCollab.set(true);
    try {
      const res = await firstValueFrom(this.cmsService.getArticleCollaborators(articleId));
      if (res.success && res.data) {
        this.collaborators.set(res.data.collaborators || []);
        this.eligibleUsers.set(res.data.eligibleUsers || []);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể tải danh sách phân quyền.');
    } finally {
      this.isLoadingCollab.set(false);
    }
  }

  async grantAccess(): Promise<void> {
    const art = this.sharingArticle();
    const targetId = Number(this.selectedTargetUserId());
    if (!art || !targetId) return;

    this.isSavingCollab.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.grantArticleCollaborator(art.articleId, targetId),
      );
      if (res.success) {
        this.toast.success(res.message || 'Đã cấp quyền đồng chỉnh sửa bản nháp.');
        this.selectedTargetUserId.set('');
        await Promise.all([this.reloadCollaborators(art.articleId), this.loadMyDrafts(this.currentPage())]);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể cấp quyền chỉnh sửa.');
    } finally {
      this.isSavingCollab.set(false);
    }
  }

  async revokeAccess(targetUserId: number): Promise<void> {
    const art = this.sharingArticle();
    if (!art) return;

    this.isSavingCollab.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.revokeArticleCollaborator(art.articleId, targetUserId),
      );
      if (res.success) {
        this.toast.success(res.message || 'Đã thu hồi quyền chỉnh sửa.');
        await Promise.all([this.reloadCollaborators(art.articleId), this.loadMyDrafts(this.currentPage())]);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể thu hồi quyền chỉnh sửa.');
    } finally {
      this.isSavingCollab.set(false);
    }
  }

  async executeDelete(): Promise<void> {
    const targets = this.selectedOwnedDrafts();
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
          okCount === 1 ? 'Đã xóa bản nháp.' : `Đã xóa ${okCount} bản nháp.`,
        );
      }
      this.isDeleteModalOpen.set(false);
      this.selectedDraftIds.set([]);
      await this.loadMyDrafts(this.currentPage());
    } finally {
      this.isDeleting.set(false);
    }
  }

  getRaw(row: GridRow): CmsArticleListItemDto {
    return row as CmsArticleListItemDto;
  }
}
