import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { LucideCheck, LucideImage, LucideRotateCcw, LucideUpload } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminDrawer } from '../../../../shared/components/admin_drawer/admin_drawer';
import { AdminSearchBoxComponent } from '../../../../shared/components/admin_search_box/admin_search_box';
import { AdminToastService } from '../../../../shared/services/admin_toast_service';
import { CmsMediaFileDto } from '../../models/cms_models';
import { CmsAdminService } from '../../services/cms_admin_service';

@Component({
  selector: 'app-cms-media-picker-modal',
  templateUrl: './cms_media_picker_modal.html',
  styleUrl: './cms_media_picker_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    AdminDrawer,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminSearchBoxComponent,
    LucideCheck,
    LucideImage,
    LucideRotateCcw,
    LucideUpload,
  ],
})
export class CmsMediaPickerModalComponent {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);

  readonly isOpen = input.required<boolean>();
  readonly defaultFolder = input<string>('all');
  readonly selectedUrl = input<string>('');

  readonly picked = output<string>();
  readonly closed = output<void>();

  readonly isLoading = signal<boolean>(false);
  readonly isUploading = signal<boolean>(false);
  readonly items = signal<CmsMediaFileDto[]>([]);
  readonly folderFilter = signal<string>('all');
  readonly searchQuery = signal<string>('');
  readonly activeUrl = signal<string>('');

  readonly folderOptions: ComboOption[] = [
    { value: 'all', label: 'Tất cả thư mục' },
    { value: 'products', label: 'Sản phẩm' },
    { value: 'articles', label: 'Bài viết' },
    { value: 'banners', label: 'Banner quảng bá' },
    { value: 'hero', label: 'Hero & Đầu trang' },
    { value: 'about', label: 'Album & Sổ 3D' },
    { value: 'cms', label: 'Chung (CMS)' },
  ];

  getFolderLabel(folder: string): string {
    const found = this.folderOptions.find((o) => o.value === (folder || '').toLowerCase());
    return found ? found.label : folder || 'Chung (CMS)';
  }

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.folderFilter.set(this.defaultFolder() || 'all');
        this.activeUrl.set(this.selectedUrl() || '');
        void this.loadMedia();
      }
    });
  }

  async loadMedia(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.listMedia(this.folderFilter(), this.searchQuery()),
      );
      if (res.success && res.data) {
        this.items.set(res.data);
      }
    } catch {
      this.toast.error('Không thể tải danh sách tệp từ Kho Media.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async onFileUpload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploading.set(true);
    try {
      const fallbackFolder = this.defaultFolder() && this.defaultFolder() !== 'all' ? this.defaultFolder() : 'cms';
      const targetFolder = this.folderFilter() === 'all' ? fallbackFolder : this.folderFilter();
      const res = await firstValueFrom(this.cmsService.uploadMedia(file, targetFolder));
      if (res.success && res.data?.url) {
        this.toast.success('Đã tải ảnh mới lên Kho Media.');
        this.activeUrl.set(res.data.url);
        await this.loadMedia();
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi tải ảnh lên máy chủ.');
    } finally {
      this.isUploading.set(false);
      input.value = '';
    }
  }

  confirmPick(): void {
    if (!this.activeUrl()) return;
    this.picked.emit(this.activeUrl());
    this.closed.emit();
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
