import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, SecurityContext, computed, inject, signal, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { buildStorefrontUrl } from '../../../../../../core/api_config';
import {
  LucideArrowLeft,
  LucideCheck,
  LucideEye,
  LucideImage,
  LucidePencil,
  LucideRefreshCw,
  LucideSave,
} from '@lucide/angular';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../../../components/cms_media_picker_modal/cms_media_picker_modal';
import {
  CmsArticleCategoryDto,
  CmsArticleDetailDto,
  CmsArticleStatus,
  SaveCmsArticleCollaborationContentRequest,
  SaveCmsArticleRequest,
} from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';
import {
  ActiveFormatState,
  ArticleEditorMetrics,
  applyHeadingInCanvas,
  buildSaveArticlePayload,
  computeArticleMetrics,
  escapeHtmlText,
  insertTwoColumnsInCanvas,
  resolveSaveModalDefaults,
  slugifyTitle,
  toggleBlockquoteInCanvas,
} from './article_editor_helpers';
import {
  ARTICLE_FONT_SIZE_OPTIONS,
  ARTICLE_HEADING_OPTIONS,
} from './article_editor.constants';
import {
  applyFontFamilyToCanvas,
  applyFontSizeToCanvas,
  captureRangeFromCanvas,
  handleEditorKeydown,
  normalizeCanvasHtml,
  queryCanvasSelectionSnapshot,
  restoreRangeToCanvas,
} from './article_editor_dom';
import { ArticleEditorImageState } from './article_editor_image';
import {
  fetchEditableArticleDetail,
  getArticleContentConflict,
  loadInitialArticleResources,
  navigateBackFromEditor,
  submitCollaborationContentRequest,
  submitArticleSaveRequest,
} from './article_editor_io';
import { ArticleSaveModalPayload, CmsArticleEditorModalsComponent } from './article_editor_modals';
import { CmsArticleEditorPreviewComponent } from './article_editor_preview';
import { CmsArticleEditorRibbonComponent } from './article_editor_ribbon';
import { CmsArticleEditorStatusBarComponent } from './article_editor_statusbar';

type ArticleStatusValue = CmsArticleStatus;

@Component({
  selector: 'app-cms-article-editor-page',
  templateUrl: './article_editor.html',
  styleUrls: ['./article_editor.css', './article_editor_canvas.css', './article_editor_extra.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideArrowLeft,
    LucideCheck,
    LucideSave,
    LucideEye,
    LucideImage,
    LucidePencil,
    LucideRefreshCw,
    AdminSubHeaderComponent,
    AdminButtonComponent,
    AdminModal,
    CmsMediaPickerModalComponent,
    CmsArticleEditorModalsComponent,
    CmsArticleEditorPreviewComponent,
    CmsArticleEditorRibbonComponent,
    CmsArticleEditorStatusBarComponent,
  ],
})
export class CmsArticleEditorPage implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly editorCanvas = viewChild<ElementRef<HTMLDivElement>>('editorCanvas');
  readonly modals = viewChild(CmsArticleEditorModalsComponent);

  readonly isLoading = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly activeTab = signal<'write' | 'preview'>('write');
  readonly isHtmlMode = signal<boolean>(false);
  readonly previewViewport = signal<'desktop' | 'mobile'>('desktop');
  readonly previewImgError = signal<boolean>(false);
  readonly isCoverPickerOpen = signal<boolean>(false);
  readonly coverPreviewErrorUrl = signal<string>('');
  readonly isWorkflowCollaborator = signal<boolean>(false);
  readonly contentVersion = signal<number | null>(null);
  readonly conflictMessage = signal<string>('');
  readonly conflictContentVersion = signal<number | null>(null);
  readonly isConflictReloadOpen = signal<boolean>(false);
  readonly isReloadingLatest = signal<boolean>(false);

  // Word-style view & formatting controls
  readonly pageLayout = signal<'full' | 'page'>('page');
  readonly zoomPercent = signal<number>(100);
  readonly selectedHeading = signal<string>('P');
  readonly selectedFont = signal<string>('Lora, serif');
  readonly selectedFontSize = signal<string>('16px');
  readonly selectedTextColor = signal<string>('#231F1C');
  readonly imgState = new ArticleEditorImageState({
    cmsService: this.cmsService,
    toast: this.toast,
    getCanvas: () => this.editorCanvas()?.nativeElement,
    getExtractedTitle: () => this.extractedTitle(),
    isHtmlMode: () => this.isHtmlMode(),
    appendHtml: (snippet) => this.formContent.update((cur) => (cur ? `${cur}\n${snippet}` : snippet)),
    captureSelection: () => this.captureSelection(),
    restoreSelection: () => this.restoreSelection(),
    onCanvasChanged: () => this.onCanvasInput(),
    onRefreshFormats: () => this.refreshActiveFormats(),
  });

  readonly activeFormats = signal<ActiveFormatState>({
    bold: false, italic: false, underline: false, ul: false, ol: false,
    alignLeft: false, alignCenter: false, alignRight: false, blockquote: false,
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
  private savedRange: Range | null = null;

  readonly isEditMode = computed<boolean>(() => this.articleId() !== null);
  readonly isCollaboratorEditor = computed<boolean>(() => this.isWorkflowCollaborator() && !this.isOwner());
  readonly canEditArticleContent = computed<boolean>(() => {
    if (!this.isCollaboratorEditor()) return true;
    return ['Draft', 'PendingReview'].includes(this.formStatus());
  });

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const currentCatId = Number(this.formCategoryId());
    return this.categories()
      .filter((c) => c.isActive || c.categoryId === currentCatId)
      .map((c) => ({
        value: String(c.categoryId),
        label: c.isActive ? c.categoryName : `${c.categoryName} (đang ẩn)`,
      }));
  });

  readonly metrics = computed<ArticleEditorMetrics>(() =>
    computeArticleMetrics({
      content: this.formContent(),
      summary: this.formSummary(),
      thumbnailUrl: this.formThumbnailUrl(),
    }),
  );
  readonly wordCount = computed<number>(() => this.metrics().wordCount);
  readonly effectiveSummary = computed<string>(() => this.metrics().effectiveSummary);
  readonly effectiveThumbnailUrl = computed<string>(() => this.metrics().effectiveThumbnailUrl);
  readonly hasInlineH1 = computed<boolean>(() => this.metrics().hasInlineH1);
  readonly extractedTitle = computed<string>(() => this.metrics().extractedTitle);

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
      const resources = await loadInitialArticleResources(this.cmsService);
      this.categories.set(resources.categories);
      this.productPool.set(resources.productPool);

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

  private async loadArticleDetail(id: number): Promise<void> {
    const loaded = await fetchEditableArticleDetail(this.cmsService, this.toast, id, () => this.goBack());
    if (!loaded) return;
    const { detail: d, mergedContent } = loaded;
    this.applyArticleDetail(d, mergedContent);
  }

  private applyArticleDetail(
    d: CmsArticleDetailDto,
    mergedContent: string,
  ): void {
    this.isOwner.set(d.isOwner !== false);
    this.isWorkflowCollaborator.set(d.isWorkflowCollaborator);
    this.contentVersion.set(d.contentVersion);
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
  }

  private readonly sanitizer = inject(DomSanitizer);

  // ---- WYSIWYG CANVAS SYNC & COMMANDS ----
  private syncCanvasFromSignal(): void {
    setTimeout(() => {
      const el = this.editorCanvas()?.nativeElement;
      if (el) {
        el.innerHTML = this.sanitizer.sanitize(SecurityContext.HTML, this.formContent() || '') ?? '';
      }
    });
  }

  onCanvasInput(clearIfEmpty: boolean = true): void {
    const el = this.editorCanvas()?.nativeElement;
    if (!el) return;

    const normalized = normalizeCanvasHtml(el);
    if (clearIfEmpty && normalized.isEmpty) {
      this.formContent.set('');
      this.selectedHeading.set('P');
    } else {
      this.formContent.set(normalized.html);
    }

    if (!this.isEditMode() && !this.slugManuallyEdited()) {
      this.formSlug.set(slugifyTitle(this.extractedTitle()));
    }
    this.refreshActiveFormats();
  }

  refreshActiveFormats(): void {
    if (this.isHtmlMode()) return;
    try {
      const snap = queryCanvasSelectionSnapshot(
        this.editorCanvas()?.nativeElement,
        ARTICLE_HEADING_OPTIONS.map((h) => h.value),
        ARTICLE_FONT_SIZE_OPTIONS.map((s) => s.value),
      );
      this.activeFormats.set(snap.formats);
      if (snap.range) this.savedRange = snap.range;
      if (snap.heading) this.selectedHeading.set(snap.heading);
      if (snap.fontSize) this.selectedFontSize.set(snap.fontSize);
    } catch {
      // ignore unsupported browser state queries
    }
  }

  setActiveTab(tab: 'write' | 'preview'): void {
    if (this.activeTab() === tab) return;
    this.imgState.clearSelection();
    this.activeTab.set(tab);
    if (tab === 'write' && !this.isHtmlMode()) {
      this.syncCanvasFromSignal();
    }
  }

  toggleHtmlMode(): void {
    const next = !this.isHtmlMode();
    if (next && !this.metrics().plainContent && !/<(img|hr|video|iframe|table)\b/i.test(this.formContent())) {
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
    handleEditorKeydown(event, canvas, {
      onInput: () => this.onCanvasInput(),
      onRefreshFormats: () => this.refreshActiveFormats(),
      onResetHeading: () => this.selectedHeading.set('P'),
    });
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

  onFontFamilyChange(font: string): void {
    this.selectedFont.set(font);
    if (this.isHtmlMode()) return;
    const canvas = this.editorCanvas()?.nativeElement;
    if (!canvas) return;

    setTimeout(() => {
      this.restoreSelection();
      applyFontFamilyToCanvas(canvas, font);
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
      applyFontSizeToCanvas(canvas, px);
      this.onCanvasInput();
    });
  }

  onTextColorChange(color: string): void {
    this.selectedTextColor.set(color);
    if (this.isHtmlMode()) return;
    this.restoreSelection();
    document.execCommand('foreColor', false, color);
    this.onCanvasInput();
  }

  zoomOut(): void { this.zoomPercent.update((z) => Math.max(80, z - 10)); }
  zoomIn(): void { this.zoomPercent.update((z) => Math.min(140, z + 10)); }
  resetZoom(): void { this.zoomPercent.set(100); }

  captureSelection(): void {
    const r = captureRangeFromCanvas(this.editorCanvas()?.nativeElement);
    if (r) this.savedRange = r;
  }

  private restoreSelection(): void {
    restoreRangeToCanvas(this.editorCanvas()?.nativeElement, this.savedRange);
  }

  openCoverPicker(): void {
    if (this.isLoading() || this.isSaving() || !this.canEditArticleContent()) return;
    this.imgState.closeMediaPicker();
    this.isCoverPickerOpen.set(true);
  }

  onMediaPicked(url: string): void {
    if (this.isCoverPickerOpen()) {
      this.formThumbnailUrl.set(url);
      this.coverPreviewErrorUrl.set('');
      this.previewImgError.set(false);
    } else {
      this.imgState.onMediaPicked(url);
    }
  }

  closeMediaPicker(): void {
    this.isCoverPickerOpen.set(false);
    this.imgState.closeMediaPicker();
  }

  // ---- CHÈN LIÊN KẾT ----
  openInsertLinkModal(): void {
    this.captureSelection();
    const sel = window.getSelection();
    const selectedText = sel ? sel.toString().trim() : '';
    this.modals()?.openLinkModal(selectedText);
  }

  onInsertLinkConfirmed(payload: { url: string; text: string }): void {
    const label = escapeHtmlText(payload.text || payload.url);
    const safeUrl = escapeHtmlText(payload.url);
    const linkHtml = `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;

    if (this.isHtmlMode()) {
      this.formContent.update((cur) => (cur ? `${cur} ${linkHtml}` : linkHtml));
      return;
    }

    this.restoreSelection();
    document.execCommand('insertHTML', false, linkHtml);
    this.onCanvasInput();
  }

  openSaveModal(overrideStatus?: ArticleStatusValue): void {
    if (this.isSaving() || this.isLoading() || this.isCollaboratorEditor()) return;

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

    const defaults = resolveSaveModalDefaults({
      extractedTitle: this.extractedTitle(),
      formTitle: this.formTitle(),
      formCategoryId: this.formCategoryId(),
      categories: this.categories(),
      formAuthorName: this.formAuthorName(),
      formSummary: this.formSummary(),
      formPullQuote: this.formPullQuote(),
      formIsFeatured: this.formIsFeatured(),
    });

    this.modals()?.openSaveModal(targetStatus, defaults);
  }

  async onSaveConfirmed(payload: ArticleSaveModalPayload): Promise<void> {
    if (this.isCollaboratorEditor()) return;
    this.formTitle.set(payload.title);
    this.formAuthorName.set(payload.author);
    this.formCategoryId.set(String(payload.categoryId));
    this.formSummary.set(payload.summary);
    this.formPullQuote.set(payload.pullQuote);
    this.formIsFeatured.set(payload.isFeatured);
    if (!this.slugManuallyEdited() || !this.formSlug().trim()) {
      this.formSlug.set(slugifyTitle(payload.title));
    }

    await this.saveArticle(payload.status, payload.title);
  }

  async saveArticle(overrideStatus?: ArticleStatusValue, explicitTitle?: string): Promise<void> {
    if (this.isSaving()) return;
    if (this.isCollaboratorEditor()) {
      await this.saveCollaboratorContent();
      return;
    }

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
      ...buildSaveArticlePayload({
      articleId: this.articleId(),
      title,
      slug: this.formSlug(),
      categoryId,
      summary,
      pullQuote: this.formPullQuote(),
      content,
      thumbnailUrl,
      caption: this.formCaption(),
      authorName: this.formAuthorName(),
      readTimeMinutes: this.metrics().estimatedReadMinutes,
      relatedProductIds: this.formRelatedProductIds(),
      isFeatured: this.formIsFeatured(),
      status,
      publishedAt: this.formPublishedAt(),
      }),
      expectedContentVersion: this.contentVersion() ?? undefined,
    };

    let ok = false;
    this.isSaving.set(true);
    try {
      ok = await submitArticleSaveRequest(
        this.cmsService,
        this.toast,
        this.router,
        req,
        (version, message) => {
          this.conflictContentVersion.set(version ?? null);
          this.conflictMessage.set(message);
        },
      );
    } finally {
      this.isSaving.set(false);
    }
    if (ok) {
      this.modals()?.closeSaveModal();
    }
  }

  private async saveCollaboratorContent(): Promise<void> {
    if (!this.canEditArticleContent()) {
      this.toast.warning('Cộng tác viên chỉ được sửa bài ở trạng thái Nháp hoặc Chờ duyệt.');
      return;
    }

    const articleId = this.articleId();
    const expectedContentVersion = this.contentVersion();
    if (!articleId || expectedContentVersion === null || expectedContentVersion < 1) {
      this.toast.error('Không tìm thấy phiên bản nội dung để lưu an toàn.');
      return;
    }

    const request: SaveCmsArticleCollaborationContentRequest = {
      content: this.formContent().trim(),
      thumbnailUrl: this.effectiveThumbnailUrl(),
      expectedContentVersion,
    };

    this.isSaving.set(true);
    try {
      const newVersion = await submitCollaborationContentRequest(this.cmsService, { ...request, articleId });
      this.contentVersion.set(newVersion);
      this.clearContentConflict();
      this.toast.success('Đã lưu nội dung và ảnh bìa bài viết.');
    } catch (error) {
      const conflict = getArticleContentConflict(error);
      if (conflict) {
        this.conflictContentVersion.set(conflict.contentVersion ?? null);
        this.conflictMessage.set(conflict.message);
      } else {
        this.toast.error(error instanceof Error ? error.message : 'Không thể lưu nội dung cộng tác.');
      }
    } finally {
      this.isSaving.set(false);
    }
  }

  openConflictReloadConfirmation(): void {
    if (this.isReloadingLatest() || !this.conflictMessage()) return;
    this.isConflictReloadOpen.set(true);
  }

  closeConflictReloadConfirmation(): void {
    if (this.isReloadingLatest()) return;
    this.isConflictReloadOpen.set(false);
  }

  async confirmReloadLatestContent(): Promise<void> {
    const id = this.articleId();
    if (!id || !this.isConflictReloadOpen() || this.isReloadingLatest()) return;
    this.isReloadingLatest.set(true);
    try {
      const loaded = await fetchEditableArticleDetail(this.cmsService, this.toast, id, () => this.goBack());
      if (!loaded) return;
      this.applyArticleDetail(loaded.detail, loaded.mergedContent);
      this.syncCanvasFromSignal();
      this.clearContentConflict();
      this.isConflictReloadOpen.set(false);
      this.toast.info('Đã tải phiên bản mới nhất của bài viết.');
    } finally {
      this.isReloadingLatest.set(false);
    }
  }

  private clearContentConflict(): void {
    this.conflictMessage.set('');
    this.conflictContentVersion.set(null);
  }

  openPublicArticle(): void {
    const slug = this.formSlug().trim();
    if (!slug) return;
    window.open(buildStorefrontUrl(`/tin-tuc/${slug}`), '_blank', 'noopener,noreferrer');
  }

  goBack(): void {
    navigateBackFromEditor(this.router, this.isEditMode(), this.formStatus());
  }
}
