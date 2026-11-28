import { signal } from '@angular/core';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsAdminService } from '../../../services/cms_admin_service';
import {
  alignImageInEditor,
  applyImageDimension,
  attachImageCornerResize,
  extractImageToolbarFields,
  insertImageElementInCanvas,
  removeImageFromEditor,
  setImageAttrOrRemove,
} from './article_editor_dom';
import { escapeHtmlText } from './article_editor_helpers';
import { uploadArticleImageFile } from './article_editor_io';

/**
 * Quản lý trạng thái chọn, co giãn, căn lề, chèn ảnh và SEO cho ảnh trong canvas WYSIWYG.
 */
export class ArticleEditorImageState {
  readonly selectedEl = signal<HTMLImageElement | null>(null);
  readonly widthInput = signal<string>('');
  readonly heightInput = signal<string>('');
  readonly titleInput = signal<string>('');
  readonly descInput = signal<string>('');
  readonly isUploading = signal<boolean>(false);
  readonly isMediaPickerOpen = signal<boolean>(false);
  readonly selectedSource = signal<string>('');

  constructor(
    private readonly deps: {
      cmsService: CmsAdminService;
      toast: AdminToastService;
      getCanvas: () => HTMLDivElement | undefined;
      getExtractedTitle: () => string;
      isHtmlMode: () => boolean;
      appendHtml: (snippet: string) => void;
      captureSelection: () => void;
      restoreSelection: () => void;
      onCanvasChanged: () => void;
      onRefreshFormats: () => void;
    },
  ) {}

  clearSelection(): void {
    const prev = this.selectedEl();
    if (prev) {
      prev.classList.remove('is-img-selected');
    }
    this.selectedEl.set(null);
  }

  onCanvasClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const prev = this.selectedEl();
    if (prev && prev !== target) {
      prev.classList.remove('is-img-selected');
    }

    if (target && target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      img.classList.add('is-img-selected');
      this.selectedEl.set(img);
      this.syncToolbarFromEl(img);
    } else {
      this.selectedEl.set(null);
    }
    this.deps.onRefreshFormats();
  }

  private syncToolbarFromEl(img: HTMLImageElement): void {
    const fields = extractImageToolbarFields(img);
    this.widthInput.set(fields.width);
    this.heightInput.set(fields.height);
    this.titleInput.set(fields.title);
    this.descInput.set(fields.alt);
  }

  onCanvasMousedown(event: MouseEvent): void {
    if (this.deps.isHtmlMode()) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== 'IMG') return;

    const img = target as HTMLImageElement;
    const started = attachImageCornerResize(
      event,
      img,
      (w, h) => {
        this.widthInput.set(String(w));
        this.heightInput.set(String(h));
      },
      () => this.deps.onCanvasChanged(),
    );
    if (started) {
      this.selectedEl.set(img);
    }
  }

  onWidthChange(raw: string): void {
    this.widthInput.set(raw);
    const img = this.selectedEl();
    if (!img) return;
    applyImageDimension(img, 'width', raw);
    this.deps.onCanvasChanged();
  }

  onHeightChange(raw: string): void {
    this.heightInput.set(raw);
    const img = this.selectedEl();
    if (!img) return;
    applyImageDimension(img, 'height', raw);
    this.deps.onCanvasChanged();
  }

  resetSize(): void {
    const img = this.selectedEl();
    if (!img) return;
    img.style.width = '';
    img.style.height = '';
    this.widthInput.set('');
    this.heightInput.set('');
    this.deps.onCanvasChanged();
  }

  onTitleChange(val: string): void {
    this.titleInput.set(val);
    const img = this.selectedEl();
    if (!img) return;
    setImageAttrOrRemove(img, 'title', val);
    this.deps.onCanvasChanged();
  }

  onDescChange(val: string): void {
    this.descInput.set(val);
    const img = this.selectedEl();
    if (!img) return;
    setImageAttrOrRemove(img, 'alt', val);
    this.deps.onCanvasChanged();
  }

  align(align: 'left' | 'center' | 'right'): void {
    const img = this.selectedEl();
    if (!img) return;
    alignImageInEditor(img, align);
    this.deps.onCanvasChanged();
  }

  remove(): void {
    const img = this.selectedEl();
    if (!img) return;
    removeImageFromEditor(img);
    this.selectedEl.set(null);
    this.deps.onCanvasChanged();
  }

  openVaultPicker(): void {
    this.deps.captureSelection();
    this.isMediaPickerOpen.set(true);
  }

  closeMediaPicker(): void {
    this.isMediaPickerOpen.set(false);
  }

  onMediaPicked(url: string): void {
    this.isMediaPickerOpen.set(false);
    const cleanUrl = url?.trim();
    if (!cleanUrl) return;
    this.insertIntoEditor(cleanUrl);
    this.deps.toast.success('Đã chèn ảnh từ Kho. Click vào ảnh để co giãn tự do hoặc nhập SEO.');
  }

  async onDirectFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploading.set(true);
    try {
      const uploaded = await uploadArticleImageFile(this.deps.cmsService, this.deps.toast, file);
      if (uploaded) {
        this.insertIntoEditor(uploaded.url, uploaded.fallbackName);
        this.deps.toast.success('Đã chèn ảnh. Click vào ảnh để co giãn tự do hoặc nhập SEO.');
      }
    } finally {
      this.isUploading.set(false);
      input.value = '';
    }
  }

  private insertIntoEditor(url: string, fallbackAlt?: string): void {
    const rawAlt = this.deps.getExtractedTitle() || fallbackAlt || 'Hình minh họa bài viết';
    if (this.deps.isHtmlMode()) {
      const figureHtml = `<figure class="article-inline-figure"><img src="${escapeHtmlText(url)}" alt="${escapeHtmlText(rawAlt)}" /></figure><p><br></p>`;
      this.deps.appendHtml(figureHtml);
      return;
    }
    this.deps.restoreSelection();
    insertImageElementInCanvas(this.deps.getCanvas(), url, rawAlt);
    this.deps.onCanvasChanged();
  }
}
