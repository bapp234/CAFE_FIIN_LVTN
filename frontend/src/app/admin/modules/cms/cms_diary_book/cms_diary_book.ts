import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  LucideArrowDown,
  LucideArrowUp,
  LucideBookOpen,
  LucideImage,
  LucidePlus,
  LucideRotateCcw,
  LucideSave,
  LucideTrash2,
  LucideUpload,
} from '@lucide/angular';
import { resolveBackendUrl } from '../../../../core/api_config';
import {
  CMS_DIARY_BOOK_PAGE_CODE,
  DEFAULT_DIARY_BOOK_CONFIG,
  DIARY_BOOK_MAX_PAGES,
  DIARY_BOOK_MIN_PAGES,
  DIARY_LAYOUT_OPTIONS,
  DiaryBookConfig,
  DiaryBookPage,
  DiaryPageLayout,
  cloneDiaryBookConfig,
  createEmptyDiaryPage,
  normalizeDiaryPageNumbers,
  parseDiaryBookJson,
} from '../../../../entities/diary_book_models';
import { WidgetDiaryBook3d } from '../../../../widgets/widget_diary_book_3d/diaryBook3d';
import { AdminButtonComponent } from '../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminSubHeaderComponent } from '../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../components/cms_media_picker_modal/cms_media_picker_modal';
import { CmsAdminService } from '../services/cms_admin_service';

@Component({
  selector: 'app-cms-diary-book',
  imports: [
    CommonModule,
    FormsModule,
    AdminSubHeaderComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    CmsMediaPickerModalComponent,
    WidgetDiaryBook3d,
    LucideArrowUp,
    LucideArrowDown,
    LucideBookOpen,
    LucideImage,
    LucidePlus,
    LucideRotateCcw,
    LucideSave,
    LucideTrash2,
    LucideUpload,
  ],
  templateUrl: './cms_diary_book.html',
  styleUrl: './cms_diary_book.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CmsDiaryBook implements OnInit {
  private readonly cmsAdminService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);

  readonly layoutOptions: ComboOption[] = DIARY_LAYOUT_OPTIONS.map((o) => ({
    value: o.value,
    label: o.label,
  }));
  readonly minPages = DIARY_BOOK_MIN_PAGES;
  readonly maxPages = DIARY_BOOK_MAX_PAGES;

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isUploadingImage = signal(false);
  readonly showBookSettings = signal(false);

  readonly draftBook = signal<DiaryBookConfig>(cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG));
  readonly selectedPageIndex = signal(0);

  // Kho chọn ảnh từ CMS Media Library
  readonly mediaModalOpen = signal(false);

  readonly activePage = computed<DiaryBookPage>(() => {
    const pages = this.draftBook().pages;
    const idx = Math.max(0, Math.min(pages.length - 1, this.selectedPageIndex()));
    return pages[idx] ?? pages[0];
  });

  readonly canAddPage = computed(() => this.draftBook().pages.length < this.maxPages);
  readonly canDeletePage = computed(() => this.draftBook().pages.length > this.minPages);

  ngOnInit(): void {
    void this.loadDiaryConfig();
  }

  async loadDiaryConfig(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsAdminService.getStaticPageByCode(CMS_DIARY_BOOK_PAGE_CODE),
      );
      if (res?.success && res.data?.contentJson) {
        this.draftBook.set(parseDiaryBookJson(res.data.contentJson));
      } else {
        this.draftBook.set(cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG));
      }
      this.selectedPageIndex.set(0);
    } catch {
      this.draftBook.set(cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG));
      this.toast.error('Không tải được cấu hình Sổ Nhật Ký từ CMS, đang hiển thị bản mặc định.');
    } finally {
      this.isLoading.set(false);
    }
  }

  selectPage(index: number): void {
    const maxIdx = Math.max(0, this.draftBook().pages.length - 1);
    this.selectedPageIndex.set(Math.max(0, Math.min(maxIdx, index)));
  }

  updateBookField<K extends keyof Omit<DiaryBookConfig, 'pages'>>(
    field: K,
    value: DiaryBookConfig[K],
  ): void {
    this.draftBook.update((book) => ({
      ...book,
      [field]: value,
    }));
  }

  updateActivePageField<K extends keyof DiaryBookPage>(field: K, value: DiaryBookPage[K]): void {
    const targetIdx = this.selectedPageIndex();
    this.draftBook.update((book) => ({
      ...book,
      pages: book.pages.map((page, idx) =>
        idx === targetIdx ? { ...page, [field]: value } : page,
      ),
    }));
  }

  updateActiveLayout(layout: string): void {
    this.updateActivePageField('layout', layout as DiaryPageLayout);
  }

  addPage(): void {
    if (!this.canAddPage()) {
      this.toast.error(`Cuốn sổ chỉ hỗ trợ tối đa ${this.maxPages} trang.`);
      return;
    }

    const nextIdx = this.draftBook().pages.length;
    const newPage = createEmptyDiaryPage(nextIdx);
    this.draftBook.update((book) => ({
      ...book,
      pages: normalizeDiaryPageNumbers([...book.pages, newPage]),
    }));
    this.selectedPageIndex.set(nextIdx);
  }

  removePage(index: number): void {
    if (!this.canDeletePage()) {
      this.toast.error(`Cần giữ ít nhất ${this.minPages} trang để lật sổ 3D.`);
      return;
    }

    this.draftBook.update((book) => ({
      ...book,
      pages: normalizeDiaryPageNumbers(book.pages.filter((_, idx) => idx !== index)),
    }));
    this.selectPage(Math.max(0, index - 1));
  }

  /**
   * Đổi vị trí trang lên/xuống bất biến và đánh lại số trang tự động.
   */
  movePage(index: number, delta: -1 | 1): void {
    const currentPages = this.draftBook().pages;
    const target = index + delta;
    if (target < 0 || target >= currentPages.length) return;

    const next = [...currentPages];
    [next[index], next[target]] = [next[target], next[index]];
    this.draftBook.update((book) => ({
      ...book,
      pages: normalizeDiaryPageNumbers(next),
    }));
    this.selectedPageIndex.set(target);
  }

  /**
   * Validate nghiệp vụ & an toàn đường dẫn ảnh trước khi lưu JSON xuống bảng dbo.CmsStaticPages.
   * Tự động chuyển con trỏ về đúng trang gặp lỗi nếu phát hiện dữ liệu chưa hợp lệ.
   */
  validateBookBeforeSave(book: DiaryBookConfig): string | null {
    const heading = (book.heading || '').trim();
    if (!heading) {
      return 'Tiêu đề cuốn sổ không được để trống.';
    }
    if (heading.length > 100) {
      return 'Tiêu đề cuốn sổ tối đa 100 ký tự.';
    }

    if (book.pages.length < this.minPages || book.pages.length > this.maxPages) {
      return `Số trang phải nằm trong khoảng ${this.minPages} – ${this.maxPages} trang.`;
    }

    for (let idx = 0; idx < book.pages.length; idx++) {
      const page = book.pages[idx];
      const label = `Trang ${String(idx + 1).padStart(2, '0')}`;
      const year = (page.year || '').trim();
      const title = (page.title || '').trim();
      const detail = (page.detail || '').trim();
      const imageUrl = (page.imageUrl || '').trim();

      if (!year || year.length > 12) {
        this.selectedPageIndex.set(idx);
        return `${label}: Năm / cột mốc bắt buộc nhập (tối đa 12 ký tự).`;
      }
      if (!title || title.length > 90) {
        this.selectedPageIndex.set(idx);
        return `${label}: Tiêu đề bắt buộc nhập (tối đa 90 ký tự).`;
      }
      if (!detail || detail.length > 420) {
        this.selectedPageIndex.set(idx);
        return `${label}: Nội dung câu chuyện bắt buộc nhập (tối đa 420 ký tự).`;
      }
      if (
        imageUrl &&
        !imageUrl.startsWith('/') &&
        !imageUrl.startsWith('http://') &&
        !imageUrl.startsWith('https://')
      ) {
        this.selectedPageIndex.set(idx);
        return `${label}: Đường dẫn ảnh không hợp lệ (chỉ chấp nhận URL bắt đầu bằng "/", "http://" hoặc "https://").`;
      }
    }

    return null;
  }

  async saveBook(): Promise<void> {
    const normalized: DiaryBookConfig = {
      ...this.draftBook(),
      pages: normalizeDiaryPageNumbers(this.draftBook().pages),
    };

    const validationError = this.validateBookBeforeSave(normalized);
    if (validationError) {
      this.toast.error(validationError);
      return;
    }

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsAdminService.saveStaticPage({
          pageCode: CMS_DIARY_BOOK_PAGE_CODE,
          title: 'Sổ Nhật Ký 10 Năm (3D Flipbook)',
          summary: 'Cấu hình nội dung, bố cục và hình ảnh từng trang của cuốn sổ Nhật ký 3D.',
          contentText: normalized.heading,
          contentJson: JSON.stringify(normalized),
          isActive: true,
        }),
      );

      if (res?.success) {
        this.draftBook.set(normalized);
        this.toast.success('Đã lưu Sổ Nhật Ký 3D. Trang Giới thiệu sẽ nhận ngay sau khi tải lại.');
      } else {
        this.toast.error(res?.message || 'Lưu Sổ Nhật Ký 3D thất bại.');
      }
    } catch {
      this.toast.error('Lỗi kết nối máy chủ khi lưu Sổ Nhật Ký 3D.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openMediaPicker(): void {
    this.mediaModalOpen.set(true);
  }

  closeMediaPicker(): void {
    this.mediaModalOpen.set(false);
  }

  pickMediaUrl(url: string): void {
    this.updateActivePageField('imageUrl', url);
    this.mediaModalOpen.set(false);
  }

  async onDirectImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingImage.set(true);
    try {
      const res = await firstValueFrom(this.cmsAdminService.uploadMedia(file, 'about'));
      if (res?.success && res.data?.url) {
        this.updateActivePageField('imageUrl', res.data.url);
        this.toast.success('Đã tải ảnh lên và gắn vào trang sổ.');
      } else {
        this.toast.error(res?.message || 'Tải ảnh lên thất bại.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi tải ảnh lên máy chủ.');
    } finally {
      this.isUploadingImage.set(false);
      input.value = '';
    }
  }

  resolvePreviewImage(url: string): string {
    return url?.trim() ? resolveBackendUrl(url.trim()) : '';
  }
}
