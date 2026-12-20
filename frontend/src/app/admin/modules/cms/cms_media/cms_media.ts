import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  LucideCheck,
  LucideDownload,
  LucideEye,
  LucideFolderOpen,
  LucideImage,
  LucideLayoutGrid,
  LucideList,
  LucideRotateCcw,
  LucideTrash2,
  LucideUpload,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminDrawer } from '../../../shared/components/admin_drawer/admin_drawer';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminModal } from '../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../shared/services/admin_toast_service';
import { CmsMediaFileDto } from '../models/cms_models';
import { CmsAdminService } from '../services/cms_admin_service';

@Component({
  selector: 'app-cms-media',
  templateUrl: './cms_media.html',
  styleUrl: './cms_media.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
    AdminSelectionBarComponent,
    AdminModal,
    AdminDrawer,
    LucideUpload,
    LucideRotateCcw,
    LucideDownload,
    LucideTrash2,
    LucideEye,
    LucideImage,
    LucideFolderOpen,
    LucideLayoutGrid,
    LucideList,
    LucideCheck,
  ],
})
export class CmsMedia implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal<boolean>(false);
  readonly isUploading = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);

  readonly viewMode = signal<'grid' | 'list'>('grid');
  readonly items = signal<CmsMediaFileDto[]>([]);
  readonly availableFolders = signal<string[]>([]);
  readonly folderFilter = signal<string>('all');
  readonly uploadModalOpen = signal<boolean>(false);
  readonly uploadFolder = signal<string>('cms');
  readonly pendingUploadFiles = signal<File[]>([]);
  readonly searchQuery = signal<string>('');

  readonly selectedUrls = signal<string[]>([]);
  readonly previewItem = signal<CmsMediaFileDto | null>(null);
  readonly pendingDeleteItems = signal<CmsMediaFileDto[]>([]);

  readonly standardFolderOptions: ComboOption[] = [
    { value: 'cms', label: 'Chung (CMS)' },
    { value: 'articles', label: 'Bài viết' },
    { value: 'banners', label: 'Banner quảng bá' },
    { value: 'hero', label: 'Hero & Đầu trang' },
    { value: 'about', label: 'Album & Sổ 3D' },
  ];

  private readonly folderLabelMap: Record<string, string> = {
    cms: 'Chung (CMS)',
    articles: 'Bài viết',
    banners: 'Banner quảng bá',
    hero: 'Hero & Đầu trang',
    about: 'Album & Sổ 3D',
  };

  readonly folderOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả thư mục' },
    ...this.standardFolderOptions,
  ]);

  getFolderLabel(folder: string | null | undefined): string {
    const key = (folder || '').trim().toLowerCase();
    return this.folderLabelMap[key] || folder || 'Chung (CMS)';
  }

  onFolderFilterChange(value: string): void {
    this.folderFilter.set(value);
    if (value !== 'all') {
      this.uploadFolder.set(value);
    }
    void this.loadMedia();
  }

  readonly columns: GridColumn[] = [
    { key: 'fileName', label: 'Tệp hình ảnh', minWidth: '18rem', editable: true },
    { key: 'folder', label: 'Thư mục', width: '9rem', align: 'center', editable: true },
    { key: 'sizeBytes', label: 'Dung lượng', width: '7.5rem', align: 'right', editable: true },
    { key: 'updatedAt', label: 'Cập nhật', width: '10rem', align: 'center', editable: true },
    { key: 'actions', label: 'Thao tác', width: '8.5rem', align: 'right', editable: true },
  ];

  readonly gridRows = computed<GridRow[]>(() =>
    this.items().map((m) => ({ _id: m.url, ...m })),
  );

  readonly selectedUrlSet = computed<Set<string>>(() => new Set(this.selectedUrls()));

  readonly selectedItems = computed<CmsMediaFileDto[]>(() => {
    const set = this.selectedUrlSet();
    return this.items().filter((m) => set.has(m.url));
  });

  readonly singleSelectedItem = computed<CmsMediaFileDto | null>(() => {
    const selected = this.selectedItems();
    return selected.length === 1 ? selected[0] : null;
  });

  readonly totalSizeLabel = computed(() => {
    const total = this.items().reduce((acc, item) => acc + item.sizeBytes, 0);
    return this.formatSize(total);
  });

  ngOnInit(): void {
    void this.loadMedia();
  }

  async loadMedia(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.listMedia(this.folderFilter(), this.searchQuery()),
      );
      if (res.success && res.data) {
        this.items.set(res.data);
        if (this.folderFilter() === 'all' && !this.searchQuery().trim()) {
          const folders = Array.from(new Set(res.data.map((m) => m.folder).filter(Boolean))).sort();
          this.availableFolders.set(folders);
        }
        const validUrls = new Set(res.data.map((m) => m.url));
        this.selectedUrls.update((prev) => prev.filter((u) => validUrls.has(u)));
      }
    } catch {
      this.toast.error('Không thể tải danh sách tệp từ Kho Media.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openUploadModal(): void {
    const current = this.folderFilter();
    this.uploadFolder.set(current !== 'all' ? current : 'cms');
    this.pendingUploadFiles.set([]);
    this.uploadModalOpen.set(true);
  }

  closeUploadModal(): void {
    if (this.isUploading()) return;
    this.uploadModalOpen.set(false);
    this.pendingUploadFiles.set([]);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;
    this.pendingUploadFiles.set(files);
    input.value = '';
  }

  async confirmUpload(): Promise<void> {
    const files = this.pendingUploadFiles();
    if (files.length === 0) {
      this.toast.warning('Vui lòng chọn ít nhất 1 tệp ảnh để tải lên.');
      return;
    }

    const targetFolder = this.uploadFolder() || 'cms';
    this.isUploading.set(true);
    let okCount = 0;
    for (const file of files) {
      try {
        const res = await firstValueFrom(this.cmsService.uploadMedia(file, targetFolder));
        if (res.success) okCount++;
      } catch (err: any) {
        this.toast.error(`Lỗi tải tệp ${file.name}: ${err?.error?.message || 'Không hợp lệ'}`);
      }
    }

    this.isUploading.set(false);
    if (okCount > 0) {
      this.uploadModalOpen.set(false);
      this.pendingUploadFiles.set([]);
      this.toast.success(`Đã tải lên thành công ${okCount} tệp vào "${this.getFolderLabel(targetFolder)}".`);
      await this.loadMedia();
    }
  }

  isSelected(url: string): boolean {
    return this.selectedUrlSet().has(url);
  }

  toggleSelect(url: string, event?: Event): void {
    event?.stopPropagation();
    this.selectedUrls.update((prev) =>
      prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url],
    );
  }

  onRowClick(row: GridRow): void {
    const url = String(row['_id'] ?? '');
    if (!url) return;
    this.toggleSelect(url);
  }

  onRowDblClick(row: GridRow): void {
    this.previewItem.set(this.getRaw(row));
  }

  toggleSelectAll(): void {
    const allUrls = this.items().map((m) => m.url);
    if (allUrls.length > 0 && this.selectedUrls().length === allUrls.length) {
      this.selectedUrls.set([]);
    } else {
      this.selectedUrls.set(allUrls);
    }
  }

  clearSelection(): void {
    this.selectedUrls.set([]);
  }

  previewSelected(): void {
    const item = this.singleSelectedItem();
    if (item) {
      this.previewItem.set(item);
    }
  }

  async downloadSelected(): Promise<void> {
    const selected = this.selectedItems();
    if (selected.length === 0) return;
    for (const item of selected) {
      await this.triggerDownload(item);
    }
    this.toast.success(
      selected.length === 1
        ? `Đang tải xuống "${selected[0].fileName}".`
        : `Đang tải xuống ${selected.length} tệp ảnh.`,
    );
  }

  requestDeleteSingle(item: CmsMediaFileDto, event?: Event): void {
    event?.stopPropagation();
    this.pendingDeleteItems.set([item]);
  }

  requestDeleteSelected(): void {
    const selected = this.selectedItems();
    if (selected.length === 0) return;
    this.pendingDeleteItems.set(selected);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.pendingDeleteItems.set([]);
  }

  async downloadFile(item: CmsMediaFileDto, event?: Event): Promise<void> {
    event?.stopPropagation();
    await this.triggerDownload(item);
    this.toast.success(`Đang tải xuống "${item.fileName}".`);
  }

  private async triggerDownload(item: CmsMediaFileDto): Promise<void> {
    try {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error('Fetch failed');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = item.fileName || 'image';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const anchor = document.createElement('a');
      anchor.href = item.url;
      anchor.download = item.fileName || 'image';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  }

  async confirmDelete(): Promise<void> {
    const targets = this.pendingDeleteItems();
    if (targets.length === 0) return;

    this.isDeleting.set(true);
    let okCount = 0;
    const failedNames: string[] = [];

    try {
      for (const target of targets) {
        try {
          const res = await firstValueFrom(this.cmsService.deleteMedia(target.url));
          if (res.success) {
            okCount++;
          } else {
            failedNames.push(target.fileName);
          }
        } catch {
          failedNames.push(target.fileName);
        }
      }

      if (okCount > 0) {
        this.toast.success(
          okCount === 1
            ? `Đã xóa tệp "${targets[0].fileName}".`
            : `Đã xóa thành công ${okCount} tệp hình ảnh.`,
        );
      }
      if (failedNames.length > 0) {
        this.toast.error(`Không thể xóa ${failedNames.length} tệp ảnh.`);
      }

      this.pendingDeleteItems.set([]);
      const deletedSet = new Set(targets.map((t) => t.url));
      this.selectedUrls.update((prev) => prev.filter((u) => !deletedSet.has(u)));
      await this.loadMedia();
    } finally {
      this.isDeleting.set(false);
    }
  }

  getRaw(row: GridRow): CmsMediaFileDto {
    return row as CmsMediaFileDto;
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
