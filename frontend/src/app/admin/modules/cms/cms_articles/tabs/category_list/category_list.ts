import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucidePencil,
  LucideRotateCcw,
  LucideTrash2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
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
  SaveCmsArticleCategoryRequest,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

const NEW_ROW_ID = '__new__';

@Component({
  selector: 'app-cms-category-list-tab',
  templateUrl: './category_list.html',
  styleUrl: './category_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  
    LucideRotateCcw,
    LucideTrash2,
    LucideCheck,
    LucidePencil,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSearchBoxComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
    AdminSelectionBarComponent,
    AdminSubHeaderComponent,
    AdminModal,
  ],
})
export class CmsCategoryListTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal<boolean>(false);
  readonly categories = signal<CmsArticleCategoryDto[]>([]);
  readonly searchQuery = signal<string>('');

  // Chọn nhiều dòng
  readonly selectedCategoryIds = signal<string[]>([]);

  // Sửa / thêm trực tiếp 1 dòng kiểu Excel
  readonly editingRowId = signal<string | null>(null);
  readonly isSaving = signal<boolean>(false);
  readonly draftName = signal<string>('');
  readonly draftDescription = signal<string>('');
  readonly draftDisplayOrder = signal<number>(1);
  readonly draftCategorySlug = signal<string>('');
  readonly draftIsActive = signal<boolean>(true);

  // Modal xác nhận xóa nhiều
  readonly isDeleteModalOpen = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);

  readonly isInlineEditing = computed<boolean>(() => this.editingRowId() !== null);
  readonly isAddingNew = computed<boolean>(() => this.editingRowId() === NEW_ROW_ID);

  readonly filteredCategories = computed<CmsArticleCategoryDto[]>(() => {
    let list = this.categories();
    const query = this.searchQuery().trim().toLowerCase();

    if (query) {
      list = list.filter(
        (c) =>
          c.categoryName.toLowerCase().includes(query) ||
          c.categorySlug.toLowerCase().includes(query) ||
          (c.description && c.description.toLowerCase().includes(query)),
      );
    }

    return list;
  });

  readonly selectedCategories = computed<CmsArticleCategoryDto[]>(() => {
    const idSet = new Set(this.selectedCategoryIds());
    return this.categories().filter((c) => idSet.has(String(c.categoryId)));
  });

  readonly deletableCategories = computed<CmsArticleCategoryDto[]>(() =>
    this.selectedCategories().filter((c) => c.totalArticles === 0),
  );

  readonly blockedCategories = computed<CmsArticleCategoryDto[]>(() =>
    this.selectedCategories().filter((c) => c.totalArticles > 0),
  );

  readonly isAllSelected = computed<boolean>(() => {
    const list = this.filteredCategories();
    if (list.length === 0) return false;
    const selected = new Set(this.selectedCategoryIds());
    return list.every((c) => selected.has(String(c.categoryId)));
  });

  readonly editingStatusText = computed<string>(() => {
    const id = this.editingRowId();
    if (!id) return '';
    if (id === NEW_ROW_ID) return 'Đang thêm chuyên mục mới';
    const found = this.categories().find((c) => String(c.categoryId) === id);
    return `Đang sửa chuyên mục: ${found?.categoryName ?? '#' + id}`;
  });

  readonly previewNewSlug = computed<string>(() => this.slugify(this.draftName()));

  isRowSelected(row: GridRow): boolean {
    return this.selectedCategoryIds().includes(String(row['_id']));
  }

  readonly columns: GridColumn[] = [
    { key: 'categoryId', label: 'ID', width: '4.5rem', align: 'center', editable: true },
    { key: 'categoryName', label: 'Tên chuyên mục', width: '14rem', editable: true },
    { key: 'categorySlug', label: 'Đường dẫn (Slug)', width: '12rem', editable: true },
    { key: 'description', label: 'Mô tả chuyên mục', minWidth: '16rem', editable: true },
    { key: 'isActive', label: 'Hiển thị', width: '6rem', align: 'center', editable: true },
    { key: 'totalArticles', label: 'Số bài viết', width: '7rem', align: 'center', editable: true },
  ];

  readonly gridRows = computed<GridRow[]>(() => {
    const existingRows: GridRow[] = this.filteredCategories().map((c) => ({
      _id: String(c.categoryId),
      _isNew: false,
      ...c,
    }));

    if (this.isAddingNew()) {
      const draftRow: GridRow = {
        _id: NEW_ROW_ID,
        _isNew: true,
        categoryId: 0,
        categoryName: this.draftName(),
        categorySlug: this.previewNewSlug(),
        description: this.draftDescription(),
        displayOrder: this.draftDisplayOrder(),
        publishedArticleCount: 0,
        totalArticles: 0,
        isActive: this.draftIsActive(),
      };
      return [draftRow, ...existingRows];
    }

    return existingRows;
  });

  ngOnInit(): void {
    this.loadCategories();
  }

  async loadCategories(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(this.cmsService.getCategories());
      if (res.success && res.data) {
        this.categories.set(res.data);
        const validIds = new Set(res.data.map((c) => String(c.categoryId)));
        this.selectedCategoryIds.update((ids) => ids.filter((id) => validIds.has(id)));
      } else {
        this.toast.error(res.message || 'Không thể tải danh sách chuyên mục.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi kết nối khi tải chuyên mục.');
    } finally {
      this.isLoading.set(false);
    }
  }

  // ---- CHỌN NHIỀU DÒNG ----
  onRowClick(row: GridRow): void {
    const rowId = String(row['_id'] ?? '');
    if (!rowId || rowId === NEW_ROW_ID || this.editingRowId() === rowId) {
      return;
    }

    this.selectedCategoryIds.update((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId],
    );
  }

  toggleSelectAll(): void {
    if (this.isAllSelected()) {
      this.selectedCategoryIds.set([]);
    } else {
      this.selectedCategoryIds.set(this.filteredCategories().map((c) => String(c.categoryId)));
    }
  }

  clearSelection(): void {
    this.selectedCategoryIds.set([]);
  }

  // ---- THÊM / SỬA TRỰC TIẾP KIỂU EXCEL (CHỈ 1 DÒNG) ----
  isRowEditing(row: GridRow): boolean {
    const id = this.editingRowId();
    return id !== null && String(row['_id']) === id;
  }

  isNewRow(row: GridRow): boolean {
    return Boolean(row['_isNew']);
  }

  startAddInlineRow(): void {
    if (this.isAddingNew()) return;
    this.selectedCategoryIds.set([]);
    this.editingRowId.set(NEW_ROW_ID);
    this.draftName.set('');
    this.draftDescription.set('');
    this.draftDisplayOrder.set(this.categories().length + 1);
    this.draftCategorySlug.set('');
    this.draftIsActive.set(true);
  }

  onRowDblClick(row: GridRow): void {
    const rowId = String(row['_id'] ?? '');
    if (!rowId || rowId === NEW_ROW_ID || this.editingRowId() === rowId) {
      return;
    }

    const cat = this.getRaw(row);
    this.selectedCategoryIds.set([]);
    this.editingRowId.set(rowId);
    this.draftName.set(cat.categoryName);
    this.draftDescription.set(cat.description || '');
    this.draftDisplayOrder.set(cat.displayOrder);
    this.draftCategorySlug.set(cat.categorySlug);
    this.draftIsActive.set(cat.isActive);
  }

  cancelInlineEdit(): void {
    if (this.isSaving()) return;
    this.editingRowId.set(null);
  }

  onInlineKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.saveInlineEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelInlineEdit();
    }
  }

  async saveInlineEdit(): Promise<void> {
    const editId = this.editingRowId();
    if (!editId || this.isSaving()) return;

    const name = this.draftName().trim();
    const description = this.draftDescription().trim();
    const isNew = editId === NEW_ROW_ID;

    if (!name) {
      this.toast.error('Vui lòng nhập tên chuyên mục.');
      return;
    }
    if (name.length > 100) {
      this.toast.error('Tên chuyên mục không được vượt quá 100 ký tự.');
      return;
    }
    if (description.length > 300) {
      this.toast.error('Mô tả chuyên mục không được vượt quá 300 ký tự.');
      return;
    }

    const generatedSlug = isNew ? this.slugify(name) : this.draftCategorySlug();
    if (isNew && !generatedSlug) {
      this.toast.error('Tên chuyên mục phải chứa ít nhất 1 chữ cái hoặc chữ số hợp lệ.');
      return;
    }

    const currentId = isNew ? null : Number(editId);
    const existing = !isNew
      ? this.categories().find((c) => c.categoryId === currentId) ?? null
      : null;

    // Dirty check: không gọi API nếu người dùng không thay đổi gì
    if (
      existing &&
      existing.categoryName === name &&
      (existing.description || '').trim() === description &&
      existing.isActive === this.draftIsActive()
    ) {
      this.editingRowId.set(null);
      return;
    }

    // Kiểm tra trùng tên / slug phía client trước khi gọi API
    const normalizedName = name.toLowerCase();
    const duplicateName = this.categories().some(
      (c) => c.categoryId !== currentId && c.categoryName.trim().toLowerCase() === normalizedName,
    );
    if (duplicateName) {
      this.toast.error('Tên chuyên mục đã tồn tại. Vui lòng nhập tên khác.');
      return;
    }

    if (isNew) {
      const duplicateSlug = this.categories().some((c) => c.categorySlug === generatedSlug);
      if (duplicateSlug) {
        this.toast.error('Đường dẫn (Slug) sinh ra bị trùng với chuyên mục khác.');
        return;
      }
    }

    const req: SaveCmsArticleCategoryRequest = {
      categoryId: currentId ?? undefined,
      categoryName: name,
      categorySlug: generatedSlug || undefined,
      description: description || undefined,
      displayOrder: Number(this.draftDisplayOrder()) || 0,
      isActive: this.draftIsActive(),
    };

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(this.cmsService.saveCategory(req));
      if (res.success) {
        const wasHidden = existing && existing.isActive && !this.draftIsActive();
        const activeCountAfter =
          this.categories().filter((c) => c.categoryId !== currentId && c.isActive).length +
          (this.draftIsActive() ? 1 : 0);

        if (wasHidden && existing.publishedArticleCount > 0) {
          this.toast.warning(
            `Đã ẩn chuyên mục "${name}" cùng ${existing.publishedArticleCount} bài viết đã đăng bên trong khỏi website công khai.`,
          );
        } else if (wasHidden && activeCountAfter === 0) {
          this.toast.warning(
            'Đã lưu. Lưu ý: hiện không còn chuyên mục nào đang hiển thị trên website.',
          );
        } else {
          this.toast.success(
            res.message || (isNew ? 'Đã thêm chuyên mục mới.' : 'Đã cập nhật chuyên mục.'),
          );
        }

        this.editingRowId.set(null);
        await this.loadCategories();
      } else {
        this.toast.error(res.message || 'Không thể lưu chuyên mục.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi lưu chuyên mục.');
    } finally {
      this.isSaving.set(false);
    }
  }

  // ---- XÓA NHIỀU CHUYÊN MỤC ----
  openDeleteConfirm(): void {
    if (this.selectedCategoryIds().length === 0) return;

    if (this.deletableCategories().length === 0) {
      this.toast.error(
        'Không thể xóa vì các chuyên mục đã chọn đều đang có bài viết. Vui lòng chuyển bài viết hoặc bỏ chọn Hiển thị.',
      );
      return;
    }

    this.isDeleteModalOpen.set(true);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.isDeleteModalOpen.set(false);
  }

  async executeDelete(): Promise<void> {
    const targets = this.deletableCategories();
    const skippedCount = this.blockedCategories().length;
    if (targets.length === 0) return;

    this.isDeleting.set(true);
    let successCount = 0;
    const failedNames: string[] = [];

    try {
      for (const cat of targets) {
        try {
          const res = await firstValueFrom(this.cmsService.deleteCategory(cat.categoryId));
          if (res.success) {
            successCount++;
          } else {
            failedNames.push(cat.categoryName);
          }
        } catch {
          failedNames.push(cat.categoryName);
        }
      }

      if (successCount > 0) {
        const skipNote = skippedCount > 0 ? ` (đã giữ lại ${skippedCount} chuyên mục còn bài viết)` : '';
        this.toast.success(`Đã xóa thành công ${successCount} chuyên mục${skipNote}.`);
      }
      if (failedNames.length > 0) {
        this.toast.error(
          `Không thể xóa ${failedNames.length} chuyên mục (${failedNames.join(', ')}) do đang có bài viết liên quan hoặc lỗi hệ thống.`,
        );
      }

      this.isDeleteModalOpen.set(false);
      this.selectedCategoryIds.set([]);
      await this.loadCategories();
    } finally {
      this.isDeleting.set(false);
    }
  }

  getRaw(row: GridRow): CmsArticleCategoryDto {
    return row as CmsArticleCategoryDto;
  }

  private slugify(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return trimmed
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
}
