import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlignCenter,
  LucideAlignLeft,
  LucideAlignRight,
  LucideArrowLeft,
  LucideBold,
  LucideCheck,
  LucideCode,
  LucideColumns2,
  LucideEye,
  LucideFileText,
  LucideImagePlus,
  LucideItalic,
  LucideLink,
  LucideList,
  LucideListOrdered,
  LucideMaximize2,
  LucideMinus,
  LucidePencil,
  LucidePlus,
  LucideQuote,
  LucideRedo2,
  LucideRemoveFormatting,
  LucideSave,
  LucideTrash2,
  LucideUnderline,
  LucideUndo2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToggleComponent } from '../../../../../shared/components/admin_toggle/admin_toggle';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../../../components/cms_media_picker_modal/cms_media_picker_modal';
import {
  CmsArticleCategoryDto,
  CmsArticleStatus,
  SaveCmsArticleRequest,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';
import {
  ActiveFormatState,
  SeoCheckItem,
  applyHeadingInCanvas,
  buildLiveSeoTip,
  buildSeoChecklist,
  escapeHtmlText,
  extractAutoSummary,
  extractFirstImageUrl,
  extractPlainText,
  extractTitleFromHtml,
  insertTwoColumnsInCanvas,
  slugifyTitle,
  toggleBlockquoteInCanvas,
} from './article_editor_helpers';
import { CmsArticleEditorPreviewComponent } from './article_editor_preview';

type ArticleStatusValue = CmsArticleStatus;

@Component({
  selector: 'app-cms-article-editor-page',
  templateUrl: './article_editor.html',
  styleUrl: './article_editor.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideArrowLeft,
    LucideCheck,
    LucideSave,
    LucideEye,
    LucidePencil,
    LucideFileText,
    LucideUndo2,
    LucideRedo2,
    LucideBold,
    LucideItalic,
    LucideUnderline,
    LucideAlignLeft,
    LucideAlignCenter,
    LucideAlignRight,
    LucideList,
    LucideListOrdered,
    LucideMaximize2,
    LucideQuote,
    LucideColumns2,
    LucideMinus,
    LucidePlus,
    LucideImagePlus,
    LucideLink,
    LucideCode,
    LucideRemoveFormatting,
    LucideTrash2,
    AdminSubHeaderComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminModal,
    AdminToggleComponent,
    CmsMediaPickerModalComponent,
    CmsArticleEditorPreviewComponent,
  ],
})
export class CmsArticleEditorPage implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly editorCanvas = viewChild<ElementRef<HTMLDivElement>>('editorCanvas');
  readonly imageFileInput = viewChild<ElementRef<HTMLInputElement>>('imageFileInput');

  readonly isLoading = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly activeTab = signal<'write' | 'preview'>('write');
  readonly isHtmlMode = signal<boolean>(false);
  readonly previewViewport = signal<'desktop' | 'mobile'>('desktop');
  readonly previewImgError = signal<boolean>(false);

  // Word-style view & formatting controls
  readonly pageLayout = signal<'full' | 'page'>('page');
  readonly zoomPercent = signal<number>(100);
  readonly selectedHeading = signal<string>('P');
  readonly selectedFont = signal<string>('Lora, serif');
  readonly selectedFontSize = signal<string>('16px');
  readonly selectedTextColor = signal<string>('#231F1C');
  readonly selectedImageEl = signal<HTMLImageElement | null>(null);

  readonly headingOptions: { label: string; value: string }[] = [
    { label: 'Đoạn thường', value: 'P' },
    { label: 'Tiêu đề 1 (H1)', value: 'H1' },
    { label: 'Tiêu đề 2 (H2)', value: 'H2' },
    { label: 'Tiêu đề 3 (H3)', value: 'H3' },
    { label: 'Tiêu đề 4 (H4)', value: 'H4' },
    { label: 'Tiêu đề 5 (H5)', value: 'H5' },
    { label: 'Tiêu đề 6 (H6)', value: 'H6' },
  ];

  readonly fontOptions: { label: string; value: string }[] = [
    { label: 'Lora (Mặc định)', value: 'Lora, serif' },
    { label: 'Be Vietnam Pro', value: 'Be Vietnam Pro, sans-serif' },
    { label: 'Roboto Slab', value: 'Roboto Slab, serif' },
    { label: 'Rokkitt', value: 'Rokkitt, serif' },
    { label: 'Times New Roman', value: 'Times New Roman, serif' },
    { label: 'Georgia', value: 'Georgia, serif' },
    { label: 'Arial', value: 'Arial, sans-serif' },
    { label: 'Monospace', value: 'monospace' },
  ];

  readonly fontSizeOptions: { label: string; value: string }[] = [
    { label: '10px', value: '10px' },
    { label: '11px', value: '11px' },
    { label: '12px', value: '12px' },
    { label: '13px', value: '13px' },
    { label: '14px', value: '14px' },
    { label: '16px', value: '16px' },
    { label: '18px', value: '18px' },
    { label: '20px', value: '20px' },
    { label: '24px', value: '24px' },
    { label: '28px', value: '28px' },
    { label: '32px', value: '32px' },
    { label: '36px', value: '36px' },
    { label: '48px', value: '48px' },
    { label: '64px', value: '64px' },
  ];

  readonly activeFormats = signal<ActiveFormatState>({
    bold: false,
    italic: false,
    underline: false,
    ul: false,
    ol: false,
    alignLeft: false,
    alignCenter: false,
    alignRight: false,
    blockquote: false,
  });

  readonly categories = signal<CmsArticleCategoryDto[]>([]);
  readonly productPool = signal<any[]>([]);

  // Form state
  readonly articleId = signal<number | null>(null);
  readonly formTitle = signal<string>('');
  readonly formSlug = signal<string>('');
  readonly slugManuallyEdited = signal<boolean>(false);
  readonly formCategoryId = signal<string>('0');
  readonly formSummary = signal<string>('');
  readonly formPullQuote = signal<string>('');
  readonly formContent = signal<string>('');
  readonly formThumbnailUrl = signal<string>('');
  readonly formCaption = signal<string>('');
  readonly formAuthorName = signal<string>('Fiin Coffee Editorial');
  readonly formIsFeatured = signal<boolean>(false);
  readonly formStatus = signal<ArticleStatusValue>('Draft');
  readonly formPublishedAt = signal<string>('');
  readonly formRelatedProductIds = signal<string>('');
  readonly isOwner = signal<boolean>(true);

  // Upload ảnh trực tiếp hoặc chọn từ Kho + chỉnh kích thước & SEO ảnh ngay trên thanh đang chọn ảnh
  readonly isUploadingImage = signal<boolean>(false);
  readonly isMediaPickerOpen = signal<boolean>(false);
  readonly selectedImageSource = signal<string>('');
  readonly imageSourceOptions: ComboOption[] = [
    { value: 'local', label: 'Nhập từ máy' },
    { value: 'vault', label: 'Nhập từ kho' },
  ];
  readonly imgWidthInput = signal<string>('');
  readonly imgHeightInput = signal<string>('');
  readonly imgTitleInput = signal<string>('');
  readonly imgDescInput = signal<string>('');

  // Modal nhập thông tin lưu bài viết (Tiêu đề, Tác giả, Chuyên mục, Mô tả, Trích dẫn, Nổi bật)
  readonly isSaveModalOpen = signal<boolean>(false);
  readonly pendingSaveStatus = signal<ArticleStatusValue>('Draft');
  readonly modalTitleInput = signal<string>('');
  readonly modalAuthorInput = signal<string>('');
  readonly modalCategoryId = signal<string>('0');
  readonly modalSummaryInput = signal<string>('');
  readonly modalPullQuoteInput = signal<string>('');
  readonly modalIsFeatured = signal<boolean>(false);

  // Modal chèn liên kết
  readonly isInsertLinkOpen = signal<boolean>(false);
  readonly insertLinkUrl = signal<string>('');
  readonly insertLinkText = signal<string>('');

  private savedRange: Range | null = null;

  readonly isEditMode = computed<boolean>(() => this.articleId() !== null);

  readonly statusOptions: ComboOption[] = [
    { value: 'Draft', label: 'Bản nháp' },
    { value: 'Scheduled', label: 'Hẹn giờ xuất bản' },
    { value: 'Published', label: 'Xuất bản công khai' },
    { value: 'Archived', label: 'Lưu trữ' },
  ];

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const currentCatId = Number(this.formCategoryId());
    return this.categories()
      .filter((c) => c.isActive || c.categoryId === currentCatId)
      .map((c) => ({
        value: String(c.categoryId),
        label: c.isActive ? c.categoryName : `${c.categoryName} (đang ẩn)`,
      }));
  });

  readonly plainContent = computed<string>(() => extractPlainText(this.formContent()));
  readonly wordCount = computed<number>(() => {
    const plain = this.plainContent();
    return plain ? plain.split(' ').length : 0;
  });
  readonly charCount = computed<number>(() => this.plainContent().length);
  readonly estimatedReadMinutes = computed<number>(() => Math.max(1, Math.ceil(this.wordCount() / 200)));
  readonly autoExtractedSummary = computed<string>(() => extractAutoSummary(this.plainContent()));
  readonly effectiveSummary = computed<string>(
    () => this.formSummary().trim() || this.autoExtractedSummary(),
  );
  readonly firstInlineImageUrl = computed<string>(() => extractFirstImageUrl(this.formContent()));
  readonly effectiveThumbnailUrl = computed<string>(
    () => this.formThumbnailUrl().trim() || this.firstInlineImageUrl(),
  );
  readonly hasInlineH1 = computed<boolean>(() => /<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(this.formContent()));
  readonly extractedTitle = computed<string>(() => extractTitleFromHtml(this.formContent()));
  readonly titleLength = computed<number>(() => this.extractedTitle().length);
  readonly effectiveSummaryLength = computed<number>(() => this.effectiveSummary().length);

  readonly seoChecklist = computed<SeoCheckItem[]>(() =>
    buildSeoChecklist({
      titleLen: this.titleLength(),
      summaryLen: this.effectiveSummaryLength(),
      hasCustomSummary: this.formSummary().trim().length > 0,
      html: this.formContent(),
      hasThumb: this.effectiveThumbnailUrl().length > 0,
      words: this.wordCount(),
    }),
  );

  readonly seoScore = computed<number>(() => this.seoChecklist().filter((item) => item.passed).length);
  readonly seoScorePercent = computed<number>(() =>
    Math.round((this.seoScore() / this.seoChecklist().length) * 100),
  );
  readonly seoScoreLevel = computed<'good' | 'medium' | 'low'>(() => {
    const score = this.seoScore();
    return score >= 4 ? 'good' : score >= 2 ? 'medium' : 'low';
  });

  readonly liveSeoNextTip = computed<string>(() =>
    buildLiveSeoTip({
      titleLen: this.titleLength(),
      words: this.wordCount(),
      html: this.formContent(),
      hasThumb: this.effectiveThumbnailUrl().length > 0,
      summaryLen: this.effectiveSummaryLength(),
    }),
  );

  readonly seoTooltip = computed<string>(() =>
    this.seoChecklist()
      .map((item) => `${item.passed ? '✓' : '○'} ${item.label} (${item.detail})`)
      .join('\n'),
  );

  readonly selectedProductIds = computed<number[]>(() =>
    this.formRelatedProductIds()
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => n > 0),
  );

  readonly selectedProductsPreview = computed<any[]>(() => {
    const ids = new Set(this.selectedProductIds());
    return this.productPool().filter((p) => ids.has(p.productId));
  });

  readonly previewCategoryName = computed<string>(() => {
    const cat = this.categories().find((c) => String(c.categoryId) === this.formCategoryId());
    return cat?.categoryName || 'Chuyên mục';
  });

  async ngOnInit(): Promise<void> {
    const idParam = this.route.snapshot.paramMap.get('id');
    const parsedId = idParam ? Number(idParam) : null;
    if (parsedId && !Number.isNaN(parsedId) && parsedId > 0) {
      this.articleId.set(parsedId);
    }

    this.isLoading.set(true);
    try {
      await Promise.all([this.loadCategories(), this.loadProductPool()]);

      if (this.articleId()) {
        await this.loadArticleDetail(this.articleId()!);
      } else {
        const firstActive = this.categories().find((c) => c.isActive) ?? this.categories()[0];
        if (firstActive) {
          this.formCategoryId.set(String(firstActive.categoryId));
        }
      }
    } finally {
      this.isLoading.set(false);
      this.syncCanvasFromSignal();
    }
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

  private async loadProductPool(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getProductPool());
      if (res.success && res.data) {
        this.productPool.set(res.data);
      }
    } catch {
      // ignore
    }
  }

  private async loadArticleDetail(id: number): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getArticleById(id));
      if (res.success && res.data) {
        const d = res.data;
        if (d.canEdit === false) {
          this.toast.warning('Bạn không có quyền chỉnh sửa bài viết của tác giả khác.');
          this.goBack();
          return;
        }
        this.isOwner.set(d.isOwner !== false);
        const rawContent = d.content || '';
        const hasH1 = /<h1\b/i.test(rawContent);
        const mergedContent =
          !hasH1 && d.title
            ? `<h1>${this.escapeHtml(d.title)}</h1>\n${rawContent}`
            : rawContent;

        this.formTitle.set(d.title);
        this.formSlug.set(d.slug);
        this.slugManuallyEdited.set(true);
        this.formCategoryId.set(String(d.categoryId));
        this.formSummary.set(d.summary);
        this.formPullQuote.set(d.pullQuote || '');
        this.formContent.set(mergedContent);
        this.formThumbnailUrl.set(d.thumbnailUrl);
        this.formCaption.set(d.caption || '');
        this.formAuthorName.set(d.authorName || 'Fiin Coffee Editorial');
        this.formIsFeatured.set(d.isFeatured);
        this.formStatus.set((d.status || d.storedStatus || 'Draft') as ArticleStatusValue);
        this.formPublishedAt.set(d.publishedAt ? d.publishedAt.substring(0, 16) : '');
        this.formRelatedProductIds.set(d.relatedProductIds || '');
      } else {
        this.toast.error('Không tìm thấy bài viết cần chỉnh sửa.');
        this.goBack();
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi tải chi tiết bài viết.');
      this.goBack();
    }
  }

  // ---- WYSIWYG CANVAS SYNC & COMMANDS ----
  private syncCanvasFromSignal(): void {
    setTimeout(() => {
      const el = this.editorCanvas()?.nativeElement;
      if (el) {
        el.innerHTML = this.formContent() || '';
      }
    });
  }

  onCanvasInput(clearIfEmpty: boolean = true): void {
    const el = this.editorCanvas()?.nativeElement;
    if (!el) return;

    // Gỡ các thẻ <figure> rỗng còn sót lại sau khi xóa ảnh bằng Backspace/Delete
    el.querySelectorAll('figure').forEach((fig) => {
      if (!fig.querySelector('img') && !(fig.textContent || '').replace(/\u00A0|\u200B/g, '').trim()) {
        fig.remove();
      }
    });

    const plainText = (el.textContent || '').replace(/\u00A0|\u200B/g, '').trim();
    const hasMedia = !!el.querySelector('img, hr, video, iframe, table');

    if (clearIfEmpty && !plainText && !hasMedia) {
      if (el.innerHTML !== '') {
        el.innerHTML = '';
      }
      this.formContent.set('');
      this.selectedHeading.set('P');
    } else {
      this.formContent.set(el.innerHTML);
    }

    if (!this.isEditMode() && !this.slugManuallyEdited()) {
      this.formSlug.set(this.slugify(this.extractedTitle()));
    }
    this.refreshActiveFormats();
  }

  refreshActiveFormats(): void {
    if (this.isHtmlMode()) return;
    try {
      const sel = window.getSelection();
      const anchor = sel?.anchorNode ?? null;
      const anchorEl =
        anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
      const canvas = this.editorCanvas()?.nativeElement;
      const bq = anchorEl?.closest('blockquote') ?? null;
      const inBlockquote = !!(bq && canvas && canvas.contains(bq));

      this.activeFormats.set({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
        alignLeft: document.queryCommandState('justifyLeft'),
        alignCenter: document.queryCommandState('justifyCenter'),
        alignRight: document.queryCommandState('justifyRight'),
        blockquote: inBlockquote,
      });

      if (canvas && anchorEl && canvas.contains(anchorEl)) {
        this.captureSelection();
        const block = anchorEl.closest('h1, h2, h3, h4, h5, h6, p');
        const tag = block ? block.tagName.toUpperCase() : 'P';
        this.selectedHeading.set(this.headingOptions.some((h) => h.value === tag) ? tag : 'P');

        const computedPx = `${Math.round(parseFloat(getComputedStyle(anchorEl).fontSize || '16'))}px`;
        if (this.fontSizeOptions.some((s) => s.value === computedPx)) {
          this.selectedFontSize.set(computedPx);
        }
      }
    } catch {
      // ignore unsupported browser state queries
    }
  }

  setActiveTab(tab: 'write' | 'preview'): void {
    if (this.activeTab() === tab) return;
    this.selectedImageEl.set(null);
    this.activeTab.set(tab);
    if (tab === 'write' && !this.isHtmlMode()) {
      this.syncCanvasFromSignal();
    }
  }

  toggleHtmlMode(): void {
    const next = !this.isHtmlMode();
    if (next && !this.plainContent() && !/<(img|hr|video|iframe|table)\b/i.test(this.formContent())) {
      this.formContent.set('');
    }
    this.isHtmlMode.set(next);
    if (!next) {
      this.syncCanvasFromSignal();
    }
  }

  execCmd(command: string, value?: string): void {
    if (this.isHtmlMode()) return;
    const el = this.editorCanvas()?.nativeElement;
    if (!el) return;
    el.focus({ preventScroll: true });
    document.execCommand(command, false, value);
    this.onCanvasInput();
  }

  formatBlock(tag: 'P' | 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'BLOCKQUOTE'): void {
    this.execCmd('formatBlock', tag);
  }

  toggleBlockquote(): void {
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;
    toggleBlockquoteInCanvas(canvas);
    this.onCanvasInput();
    this.refreshActiveFormats();
  }

  onCanvasKeydown(event: KeyboardEvent): void {
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;

    const sel = window.getSelection();
    const anchor = sel?.anchorNode ?? null;
    const anchorEl =
      anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as HTMLElement | null);
    const headingBlock = anchorEl?.closest('h1, h2, h3, h4, h5, h6');
    const quoteBlock = anchorEl?.closest('blockquote');

    // Nhấn Enter ở dòng trống trong khối trích dẫn (hoặc nhấn Tab) -> thoát khỏi <blockquote> sang <p> mới
    if (quoteBlock && canvas.contains(quoteBlock)) {
      const currentLineEl = anchorEl?.closest('p, div, blockquote') ?? quoteBlock;
      const isEmptyLine = !(currentLineEl.textContent || '').trim();
      if ((event.key === 'Enter' && !event.shiftKey && isEmptyLine) || event.key === 'Tab') {
        event.preventDefault();
        if (currentLineEl !== quoteBlock && isEmptyLine) {
          currentLineEl.remove();
        }
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        quoteBlock.after(p);

        const range = document.createRange();
        range.selectNodeContents(p);
        range.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(range);

        this.onCanvasInput();
        this.refreshActiveFormats();
        return;
      }
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      if (headingBlock && canvas.contains(headingBlock)) {
        // Xuống dòng + Tab (hoặc nhấn Tab trong thẻ H) -> thoát khỏi thẻ H về đoạn văn bản thường <p>
        const p = document.createElement('p');
        if (headingBlock.textContent?.trim()) {
          while (headingBlock.firstChild) {
            p.appendChild(headingBlock.firstChild);
          }
        } else {
          p.appendChild(document.createElement('br'));
        }
        headingBlock.replaceWith(p);

        const range = document.createRange();
        range.selectNodeContents(p);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);

        this.selectedHeading.set('P');
        this.onCanvasInput();
      } else {
        document.execCommand('insertText', false, '    ');
        this.onCanvasInput();
      }
      return;
    }

    // Nhấn Enter khi đang trong thẻ H -> xuống dòng nhưng giữ nguyên thẻ H đó (không tự mất)
    if (event.key === 'Enter' && !event.shiftKey && headingBlock && canvas.contains(headingBlock)) {
      event.preventDefault();
      const tagName = headingBlock.tagName.toLowerCase();
      const newHeading = document.createElement(tagName);

      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const afterRange = document.createRange();
        afterRange.setStart(range.endContainer, range.endOffset);
        afterRange.setEnd(headingBlock, headingBlock.childNodes.length);
        const trailing = afterRange.extractContents();
        newHeading.appendChild(trailing);
      }

      if (!newHeading.textContent && newHeading.querySelectorAll('br,img').length === 0) {
        newHeading.appendChild(document.createElement('br'));
      }
      if (!headingBlock.textContent && headingBlock.querySelectorAll('br,img').length === 0) {
        headingBlock.appendChild(document.createElement('br'));
      }

      headingBlock.insertAdjacentElement('afterend', newHeading);

      const nextRange = document.createRange();
      nextRange.setStart(newHeading, 0);
      nextRange.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(nextRange);

      this.onCanvasInput();
    }
  }

  onHeadingChange(tag: string): void {
    this.selectedHeading.set(tag);
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;

    const normalizedTag = tag.toLowerCase();
    setTimeout(() => {
      this.restoreSelection();
      applyHeadingInCanvas(canvas, normalizedTag);
      this.onCanvasInput();
    });
  }

  insertHorizontalRule(): void {
    this.execCmd('insertHorizontalRule');
  }

  insertTwoColumnBlock(): void {
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;
    this.restoreSelection();
    insertTwoColumnsInCanvas(canvas);
    this.onCanvasInput();
  }

  captureCurrentSelection(): void {
    this.captureSelection();
  }

  onFontFamilyChange(font: string): void {
    this.selectedFont.set(font);
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;

    setTimeout(() => {
      this.restoreSelection();
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        document.execCommand('fontName', false, font);
      } else {
        this.insertStyledCaretSpan(canvas, sel, { fontFamily: font });
      }
      this.onCanvasInput();
    });
  }

  onFontSizeChange(raw: string): void {
    const trimmed = raw.trim().toLowerCase();
    const numeric = /^(\d+)(px)?$/.exec(trimmed);
    const px = numeric ? `${Math.min(120, Math.max(8, Number(numeric[1])))}px` : trimmed;
    if (!px || !/^\d+px$/.test(px)) {
      this.toast.error('Vui lòng nhập cỡ chữ hợp lệ (ví dụ: 14, 18px, 24px).');
      return;
    }

    this.selectedFontSize.set(px);
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;

    setTimeout(() => {
      this.restoreSelection();
      const sel = window.getSelection();

      if (sel && !sel.isCollapsed) {
        document.execCommand('fontSize', false, '7');
        const fonts = canvas.querySelectorAll('font[size="7"]');
        fonts.forEach((f) => {
          const span = document.createElement('span');
          span.style.fontSize = px;
          span.innerHTML = f.innerHTML;
          f.replaceWith(span);
        });
      } else {
        this.insertStyledCaretSpan(canvas, sel, { fontSize: px });
      }

      this.onCanvasInput();
    });
  }

  private insertStyledCaretSpan(
    canvas: HTMLDivElement,
    sel: Selection | null,
    styles: { fontSize?: string; fontFamily?: string },
  ): void {
    const span = document.createElement('span');
    if (styles.fontSize) span.style.fontSize = styles.fontSize;
    if (styles.fontFamily) span.style.fontFamily = styles.fontFamily;
    const zws = document.createTextNode('\u200B');
    span.appendChild(zws);

    if (sel && sel.rangeCount > 0 && canvas.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(zws, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      canvas.appendChild(span);
    }
  }

  onTextColorChange(color: string): void {
    this.selectedTextColor.set(color);
    if (this.isHtmlMode()) return;
    this.restoreSelection();
    document.execCommand('foreColor', false, color);
    this.onCanvasInput();
  }

  // ---- CHỌN, CO GIÃN TỰ DO & CHUẨN HÓA SEO ẢNH TRONG BÀI ----
  onCanvasClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const prev = this.selectedImageEl();
    if (prev && prev !== target) {
      prev.classList.remove('is-img-selected');
    }

    if (target && target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      img.classList.add('is-img-selected');
      this.selectedImageEl.set(img);
      this.syncImageToolbarFromEl(img);
    } else {
      this.selectedImageEl.set(null);
    }
    this.refreshActiveFormats();
  }

  private syncImageToolbarFromEl(img: HTMLImageElement): void {
    const w = img.style.width ? img.style.width.replace('px', '') : '';
    const h = img.style.height && img.style.height !== 'auto' ? img.style.height.replace('px', '') : '';
    this.imgWidthInput.set(w);
    this.imgHeightInput.set(h);
    this.imgTitleInput.set(img.getAttribute('title') || '');
    this.imgDescInput.set(img.getAttribute('alt') || '');
  }

  onCanvasMousedown(event: MouseEvent): void {
    if (this.isHtmlMode()) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== 'IMG') return;

    const img = target as HTMLImageElement;
    const rect = img.getBoundingClientRect();
    // Nếu nhấn giữ vào vùng góc dưới phải của ảnh -> kéo co giãn tự do W x H
    const inResizeCorner = event.clientX >= rect.right - 24 && event.clientY >= rect.bottom - 24;
    if (!inResizeCorner) return;

    event.preventDefault();
    img.classList.add('is-img-selected');
    this.selectedImageEl.set(img);

    const startX = event.clientX;
    const startY = event.clientY;
    const startW = rect.width;
    const startH = rect.height;

    const onMove = (moveEv: MouseEvent) => {
      const nextW = Math.max(40, Math.round(startW + (moveEv.clientX - startX)));
      const nextH = Math.max(30, Math.round(startH + (moveEv.clientY - startY)));
      img.style.width = `${nextW}px`;
      img.style.height = `${nextH}px`;
      this.imgWidthInput.set(String(nextW));
      this.imgHeightInput.set(String(nextH));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.onCanvasInput();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  onImgWidthChange(raw: string): void {
    this.imgWidthInput.set(raw);
    const img = this.selectedImageEl();
    if (!img) return;
    const v = raw.trim();
    if (!v) {
      img.style.width = '';
    } else if (/^\d+$/.test(v)) {
      img.style.width = `${Math.max(20, Number(v))}px`;
    } else {
      img.style.width = v;
    }
    this.onCanvasInput();
  }

  onImgHeightChange(raw: string): void {
    this.imgHeightInput.set(raw);
    const img = this.selectedImageEl();
    if (!img) return;
    const v = raw.trim();
    if (!v) {
      img.style.height = '';
    } else if (/^\d+$/.test(v)) {
      img.style.height = `${Math.max(20, Number(v))}px`;
    } else {
      img.style.height = v;
    }
    this.onCanvasInput();
  }

  resetImgSize(): void {
    const img = this.selectedImageEl();
    if (!img) return;
    img.style.width = '';
    img.style.height = '';
    this.imgWidthInput.set('');
    this.imgHeightInput.set('');
    this.onCanvasInput();
  }

  onImgTitleChange(val: string): void {
    this.imgTitleInput.set(val);
    const img = this.selectedImageEl();
    if (!img) return;
    const trimmed = val.trim();
    if (trimmed) {
      img.setAttribute('title', trimmed);
    } else {
      img.removeAttribute('title');
    }
    this.onCanvasInput();
  }

  onImgDescChange(val: string): void {
    this.imgDescInput.set(val);
    const img = this.selectedImageEl();
    if (!img) return;
    const trimmed = val.trim();
    if (trimmed) {
      img.setAttribute('alt', trimmed);
    } else {
      img.removeAttribute('alt');
    }
    this.onCanvasInput();
  }

  alignSelectedImage(align: 'left' | 'center' | 'right'): void {
    const img = this.selectedImageEl();
    if (!img) return;
    const figure = img.closest('figure');
    if (figure) {
      figure.style.textAlign = align;
    } else {
      img.style.display = 'block';
      img.style.marginLeft = align === 'left' ? '0' : 'auto';
      img.style.marginRight = align === 'right' ? '0' : 'auto';
    }
    this.onCanvasInput();
  }

  removeSelectedImage(): void {
    const img = this.selectedImageEl();
    if (!img) return;
    const figure = img.closest('figure');
    if (figure) {
      figure.remove();
    } else {
      img.remove();
    }
    this.selectedImageEl.set(null);
    this.onCanvasInput();
  }

  // ---- ZOOM & KHỔ GIẤY KIỂU WORD ----
  zoomOut(): void {
    this.zoomPercent.update((z) => Math.max(80, z - 10));
  }

  zoomIn(): void {
    this.zoomPercent.update((z) => Math.min(140, z + 10));
  }

  resetZoom(): void {
    this.zoomPercent.set(100);
  }

  captureSelection(): void {
    const sel = window.getSelection();
    const canvas = this.editorCanvas()?.nativeElement;
    if (sel && sel.rangeCount > 0 && canvas && canvas.contains(sel.anchorNode)) {
      this.savedRange = sel.getRangeAt(0).cloneRange();
    }
  }

  private restoreSelection(): void {
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;
    canvas.focus({ preventScroll: true });
    if (this.savedRange && canvas.contains(this.savedRange.commonAncestorContainer)) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(this.savedRange);
      }
    }
  }

  // ---- CHÈN ẢNH TỪ MÁY HOẶC TỪ KHO MEDIA ----
  onImageSourceSelected(source: string): void {
    this.selectedImageSource.set('');
    if (source === 'local') {
      this.triggerDirectImageUpload();
    } else if (source === 'vault') {
      this.captureSelection();
      this.isMediaPickerOpen.set(true);
    }
  }

  closeMediaPicker(): void {
    this.isMediaPickerOpen.set(false);
  }

  onMediaPicked(url: string): void {
    this.isMediaPickerOpen.set(false);
    const cleanUrl = url?.trim();
    if (!cleanUrl) return;
    this.insertImageIntoEditor(cleanUrl);
    this.toast.success('Đã chèn ảnh từ Kho. Click vào ảnh để co giãn tự do hoặc nhập SEO.');
  }

  triggerDirectImageUpload(): void {
    if (this.isUploadingImage()) return;
    this.captureSelection();
    this.imageFileInput()?.nativeElement.click();
  }

  async onDirectImageFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingImage.set(true);
    try {
      const res = await firstValueFrom(this.cmsService.uploadMedia(file, 'articles'));
      const url = res.data?.url?.trim();
      if (!res.success || !url) {
        this.toast.error(res.message || 'Không thể tải ảnh lên máy chủ.');
        return;
      }

      const fallbackName = file.name.replace(/\.[^.]+$/, '');
      this.insertImageIntoEditor(url, fallbackName);
      this.toast.success('Đã chèn ảnh. Click vào ảnh để co giãn tự do hoặc nhập SEO.');
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi tải ảnh lên máy chủ.');
    } finally {
      this.isUploadingImage.set(false);
      input.value = '';
    }
  }

  private insertImageIntoEditor(url: string, fallbackAlt?: string): void {
    const rawAlt = this.extractedTitle() || fallbackAlt || 'Hình minh họa bài viết';
    const defaultAlt = this.escapeHtml(rawAlt);
    const safeUrl = this.escapeHtml(url);
    const figureHtml = `<figure class="article-inline-figure"><img src="${safeUrl}" alt="${defaultAlt}" /></figure><p><br></p>`;

    if (this.isHtmlMode()) {
      this.formContent.update((cur) => (cur ? `${cur}\n${figureHtml}` : figureHtml));
      return;
    }

    this.restoreSelection();
    const inserted = document.execCommand('insertHTML', false, figureHtml);
    const canvas = this.editorCanvas()?.nativeElement;
    if (canvas && (!inserted || !canvas.querySelector(`img[src="${CSS.escape(url)}"]`))) {
      const figure = document.createElement('figure');
      figure.className = 'article-inline-figure';
      const img = document.createElement('img');
      img.src = url;
      img.alt = rawAlt;
      figure.appendChild(img);
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      canvas.appendChild(figure);
      canvas.appendChild(p);
    }
    this.onCanvasInput();
  }

  // ---- CHÈN LIÊN KẾT ----
  openInsertLinkModal(): void {
    this.captureSelection();
    const sel = window.getSelection();
    const selectedText = sel ? sel.toString().trim() : '';
    this.insertLinkUrl.set('https://');
    this.insertLinkText.set(selectedText);
    this.isInsertLinkOpen.set(true);
  }

  closeInsertLinkModal(): void {
    this.isInsertLinkOpen.set(false);
  }

  confirmInsertLink(): void {
    const url = this.insertLinkUrl().trim();
    if (!url || url === 'https://') {
      this.toast.error('Vui lòng nhập đường dẫn URL hợp lệ.');
      return;
    }
    const label = this.escapeHtml(this.insertLinkText().trim() || url);
    const safeUrl = this.escapeHtml(url);
    const linkHtml = `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;

    this.isInsertLinkOpen.set(false);

    if (this.isHtmlMode()) {
      this.formContent.update((cur) => (cur ? `${cur} ${linkHtml}` : linkHtml));
      return;
    }

    this.restoreSelection();
    document.execCommand('insertHTML', false, linkHtml);
    this.onCanvasInput();
  }

  // ---- FORM HANDLERS ----
  onSlugChange(value: string): void {
    this.slugManuallyEdited.set(true);
    this.formSlug.set(value);
  }

  regenerateSlug(): void {
    const slug = this.slugify(this.extractedTitle());
    if (slug) {
      this.formSlug.set(slug);
    }
  }

  onStatusChange(value: string): void {
    this.formStatus.set(value as ArticleStatusValue);
  }

  onThumbnailChange(url: string): void {
    this.previewImgError.set(false);
    this.formThumbnailUrl.set(url);
  }

  toggleProduct(productId: number): void {
    const list = [...this.selectedProductIds()];
    const idx = list.indexOf(productId);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(productId);
    this.formRelatedProductIds.set(list.join(','));
  }

  openSaveModal(overrideStatus?: ArticleStatusValue): void {
    if (this.isSaving() || this.isLoading()) return;

    const targetStatus = overrideStatus ?? (this.isEditMode() ? this.formStatus() : 'InVault');
    const isDraft = targetStatus === 'Draft' || targetStatus === 'Archived';

    if (!isDraft) {
      if (this.wordCount() === 0 && !this.extractedTitle().trim()) {
        this.toast.error('Vui lòng viết nội dung trước khi lưu bài viết vào Kho.');
        this.editorCanvas()?.nativeElement.focus();
        return;
      }
      if (targetStatus === 'Scheduled' && !this.formPublishedAt()) {
        this.toast.error('Vui lòng chọn ngày giờ hẹn xuất bản.');
        return;
      }
    }

    const defaultTitle = this.extractedTitle().trim() || this.formTitle().trim();
    const defaultCategoryId =
      Number(this.formCategoryId()) > 0
        ? this.formCategoryId()
        : String(this.categories().find((c) => c.isActive)?.categoryId ?? this.categories()[0]?.categoryId ?? 0);

    this.pendingSaveStatus.set(targetStatus);
    this.modalTitleInput.set(defaultTitle);
    this.modalAuthorInput.set(this.formAuthorName().trim() || 'Fiin Coffee Editorial');
    this.modalCategoryId.set(defaultCategoryId);
    this.modalSummaryInput.set(this.formSummary().trim());
    this.modalPullQuoteInput.set(this.formPullQuote().trim());
    this.modalIsFeatured.set(this.formIsFeatured());
    this.isSaveModalOpen.set(true);
  }

  closeSaveModal(): void {
    if (this.isSaving()) return;
    this.isSaveModalOpen.set(false);
  }

  async confirmSaveFromModal(): Promise<void> {
    const title = this.modalTitleInput().trim();
    const author = this.modalAuthorInput().trim();
    const categoryId = Number(this.modalCategoryId());

    if (!title) {
      this.toast.error('Vui lòng nhập tiêu đề bài viết.');
      return;
    }
    if (!author) {
      this.toast.error('Vui lòng nhập tên tác giả.');
      return;
    }
    if (!categoryId || categoryId <= 0) {
      this.toast.error('Vui lòng chọn chuyên mục bài viết.');
      return;
    }

    this.formTitle.set(title);
    this.formAuthorName.set(author);
    this.formCategoryId.set(String(categoryId));
    this.formSummary.set(this.modalSummaryInput().trim());
    this.formPullQuote.set(this.modalPullQuoteInput().trim());
    this.formIsFeatured.set(this.modalIsFeatured());
    if (!this.slugManuallyEdited() || !this.formSlug().trim()) {
      this.formSlug.set(this.slugify(title));
    }

    await this.saveArticle(this.pendingSaveStatus(), title);
  }

  async saveArticle(overrideStatus?: ArticleStatusValue, explicitTitle?: string): Promise<void> {
    if (this.isSaving()) return;

    const title = (explicitTitle ?? this.extractedTitle() ?? this.formTitle()).trim();
    const content = this.formContent().trim();
    const categoryId = Number(this.formCategoryId()) || this.categories()[0]?.categoryId || 0;
    const status = overrideStatus ?? (this.isEditMode() ? this.formStatus() : 'InVault');
    const isDraft = status === 'Draft' || status === 'Archived';

    if (!title) {
      this.toast.error('Vui lòng nhập tiêu đề bài viết.');
      return;
    }
    if (!categoryId) {
      this.toast.error('Chưa có chuyên mục nào trong hệ thống.');
      return;
    }

    const summary = this.effectiveSummary() || title;
    const thumbnailUrl = this.effectiveThumbnailUrl();

    // Bắt buộc đủ nội dung khi Lưu vào Kho, Chờ duyệt, Xuất bản hoặc Hẹn giờ (cho phép lưu không cần ảnh)
    if (!isDraft) {
      if (this.wordCount() === 0 && !title) {
        this.toast.error('Vui lòng viết nội dung trước khi lưu bài viết vào Kho.');
        return;
      }
      if (status === 'Scheduled' && !this.formPublishedAt()) {
        this.toast.error('Vui lòng chọn ngày giờ hẹn xuất bản.');
        return;
      }
    }

    const req: SaveCmsArticleRequest = {
      articleId: this.articleId() ?? undefined,
      title,
      slug: this.formSlug().trim() || this.slugify(title) || undefined,
      categoryId,
      summary,
      pullQuote: this.formPullQuote().trim() || undefined,
      content: content || '<p></p>',
      thumbnailUrl: thumbnailUrl || '',
      caption: this.formCaption().trim() || undefined,
      authorName: this.formAuthorName().trim() || 'Fiin Coffee Editorial',
      readTimeMinutes: this.estimatedReadMinutes(),
      relatedProductIds: this.formRelatedProductIds().trim() || undefined,
      isFeatured: this.formIsFeatured(),
      status,
      publishedAt: this.formPublishedAt() || undefined,
    };

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(this.cmsService.saveArticle(req));
      if (res.success) {
        this.isSaveModalOpen.set(false);
        await this.cmsService.refreshMyDraftCount();
        this.toast.success(
          res.message ||
            (status === 'Draft'
              ? 'Đã lưu vào Kho lưu nháp cá nhân.'
              : status === 'InVault'
                ? 'Đã lưu bài viết vào Kho bài viết.'
                : 'Đã cập nhật bài viết.'),
        );
        void this.router.navigate(['/admin/cms/bai-viet/quy-trinh-xuat-ban']);
      } else {
        this.toast.error(res.message || 'Không thể lưu bài viết.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi lưu bài viết.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openPublicArticle(): void {
    const slug = this.formSlug().trim();
    if (!slug) return;
    window.open(`/tin-tuc/${slug}`, '_blank', 'noopener,noreferrer');
  }

  goBack(): void {
    const st = this.formStatus();
    if (this.isEditMode() && st === 'Draft') {
      void this.router.navigate(['/admin/cms/kho/luu-nhap']);
    } else if (!this.isEditMode() || st === 'InVault') {
      void this.router.navigate(['/admin/cms/kho/bai-viet']);
    } else {
      void this.router.navigate(['/admin/cms/bai-viet/quy-trinh-xuat-ban']);
    }
  }

  private slugify(raw: string): string {
    return slugifyTitle(raw);
  }

  private escapeHtml(raw: string): string {
    return escapeHtmlText(raw);
  }
}
