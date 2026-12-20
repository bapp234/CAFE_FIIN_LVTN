import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../../../components/cms_media_picker_modal/cms_media_picker_modal';
import { CmsArticleDetailDto } from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';
import { CmsArticleEditorPage } from './article_editor';

describe('Article cover selection', () => {
  let fixture: ComponentFixture<CmsArticleEditorPage>;
  let page: CmsArticleEditorPage;
  const saveArticle = vi.fn(() => of({ success: true, data: { articleId: 42, slug: 'test' } }));
  const saveCollaborationContent = vi.fn(() => of({ success: true, data: { contentVersion: 9 } }));
  let latestArticle: CmsArticleDetailDto;
  const initialContent = '<h1>Bài viết thử nghiệm</h1><p>Nội dung được giữ nguyên.</p>';

  beforeEach(async () => {
    saveArticle.mockClear();
    saveCollaborationContent.mockClear();
    latestArticle = {
      articleId: 42,
      title: 'Bài viết mới nhất',
      slug: 'bai-viet-moi-nhat',
      categoryId: 1,
      categoryName: 'Tin tức',
      summary: 'Tóm tắt',
      thumbnailUrl: '/uploads/articles/latest.webp',
      authorName: 'Chủ bài',
      readTimeMinutes: 1,
      isFeatured: false,
      status: 'Draft',
      viewCount: 0,
      createdAt: '',
      content: '<h1>Bài viết mới nhất</h1><p>Bản mới.</p>',
      relatedProducts: [],
      contentVersion: 9,
      isOwner: false,
      isWorkflowCollaborator: true,
      canEdit: true,
    };
    await TestBed.configureTestingModule({
      imports: [CmsArticleEditorPage],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        { provide: AdminToastService, useValue: {
          success: vi.fn(),
          error: vi.fn(),
          warning: vi.fn(),
          info: vi.fn(),
        } },
        { provide: CmsAdminService, useValue: {
          getCategories: () => of({ success: true, data: [{ categoryId: 1, categoryName: 'Tin tức', isActive: true }] }),
          getProductPool: () => of({ success: true, data: [] }),
          listMedia: () => of({ success: true, data: [] }),
          getArticleById: () => of({ success: true, data: latestArticle }),
          saveArticle,
          saveArticleCollaborationContent: saveCollaborationContent,
          refreshMyDraftCount: vi.fn().mockResolvedValue(0),
        } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CmsArticleEditorPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(page.isLoading()).toBe(false));
    page.formContent.set(initialContent);
    fixture.detectChanges();
  });

  function picker(): CmsMediaPickerModalComponent {
    return fixture.debugElement.query(By.directive(CmsMediaPickerModalComponent)).componentInstance;
  }

  function openCover(): void {
    (fixture.nativeElement.querySelector('.cover-control button') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function enableCollaboratorMode(): void {
    page.articleId.set(42);
    page.isOwner.set(false);
    page.isWorkflowCollaborator.set(true);
    page.contentVersion.set(8);
    page.formStatus.set('Draft');
    fixture.detectChanges();
  }

  it('chooses and replaces a cover through the existing picker without inserting into the article', async () => {
    expect(fixture.nativeElement.querySelector('.cover-control').textContent).toContain('Chọn ảnh bìa');
    openCover();
    expect(picker().isOpen()).toBe(true);
    picker().activeUrl.set('/uploads/articles/cover-one.webp');
    picker().confirmPick();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cover-control').textContent).toContain('Đổi ảnh bìa');
    expect(fixture.nativeElement.querySelector('.cover-thumbnail').getAttribute('src')).toBe('/uploads/articles/cover-one.webp');
    expect(picker().isOpen()).toBe(false);

    openCover();
    expect(picker().selectedUrl()).toBe('/uploads/articles/cover-one.webp');
    picker().activeUrl.set('/uploads/articles/cover-two.webp');
    picker().confirmPick();
    fixture.detectChanges();
    expect(page.formContent()).toBe(initialContent);
    expect(page.effectiveThumbnailUrl()).toBe('/uploads/articles/cover-two.webp');
    await page.saveArticle('Draft', 'Bài viết thử nghiệm');
    expect(saveArticle).toHaveBeenCalledWith(expect.objectContaining({
      thumbnailUrl: '/uploads/articles/cover-two.webp', content: initialContent, status: 'Draft',
    }));
  });

  it('keeps the saved cover and body when a different media selection is cancelled', () => {
    page.formThumbnailUrl.set('/uploads/articles/existing.webp');
    fixture.detectChanges();
    openCover();
    picker().activeUrl.set('/uploads/articles/cancelled.webp');
    picker().closed.emit();
    fixture.detectChanges();
    expect(page.formThumbnailUrl()).toBe('/uploads/articles/existing.webp');
    expect(page.formContent()).toBe(initialContent);
    expect(picker().isOpen()).toBe(false);
    expect(saveArticle).not.toHaveBeenCalled();
  });

  it('retains the legacy first-body-image fallback until an explicit cover is chosen', () => {
    page.formContent.set(initialContent + '<img src="/uploads/articles/inline.webp">');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cover-control').textContent).toContain('Đổi ảnh bìa');
    openCover();
    expect(picker().selectedUrl()).toBe('/uploads/articles/inline.webp');
    picker().activeUrl.set('/uploads/articles/explicit.webp');
    picker().confirmPick();
    expect(page.effectiveThumbnailUrl()).toBe('/uploads/articles/explicit.webp');
    expect(page.formContent()).toContain('src="/uploads/articles/inline.webp"');
  });

  it('still inserts body images after the cover picker has been closed', () => {
    openCover();
    picker().activeUrl.set('/uploads/articles/cover.webp');
    picker().confirmPick();
    page.isHtmlMode.set(true);
    page.imgState.openVaultPicker();
    fixture.detectChanges();
    expect(picker().selectedUrl()).toBe('');
    picker().activeUrl.set('/uploads/articles/body.webp');
    picker().confirmPick();
    expect(page.formContent()).toContain('src="/uploads/articles/body.webp"');
    expect(page.formThumbnailUrl()).toBe('/uploads/articles/cover.webp');
  });

  it('allows replacement after an image load failure and resets preview errors', () => {
    page.formThumbnailUrl.set('/uploads/articles/missing.webp');
    page.previewImgError.set(true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.cover-thumbnail').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cover-error').textContent).toContain('Không tải được ảnh bìa');
    openCover();
    picker().activeUrl.set('/uploads/articles/replacement.webp');
    picker().confirmPick();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cover-error')).toBeNull();
    expect(fixture.nativeElement.querySelector('.cover-thumbnail').getAttribute('src')).toBe('/uploads/articles/replacement.webp');
    expect(page.previewImgError()).toBe(false);
  });

  it('prevents opening the cover picker while loading or saving', () => {
    for (const busy of [page.isLoading, page.isSaving]) {
      busy.set(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.cover-control button').disabled).toBe(true);
      page.openCoverPicker();
      expect(page.isCoverPickerOpen()).toBe(false);
      busy.set(false);
    }
  });

  it('lets an approved collaborator save only body content and cover with the expected version', async () => {
    enableCollaboratorMode();
    page.formContent.set(initialContent);
    page.formThumbnailUrl.set('/uploads/articles/collaborator-cover.webp');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.collaborator-save-button')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.owner-save-actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('.wysiwyg-canvas').getAttribute('contenteditable')).toBe('true');

    await page.saveArticle();

    expect(saveCollaborationContent).toHaveBeenCalledWith(42, {
      content: initialContent,
      thumbnailUrl: '/uploads/articles/collaborator-cover.webp',
      expectedContentVersion: 8,
    });
    expect(saveArticle).not.toHaveBeenCalled();
  });

  it('keeps unsaved collaborator content after a 409 and only replaces it after confirming reload', async () => {
    enableCollaboratorMode();
    page.formContent.set('<h1>Chưa lưu</h1><p>Nội dung cần giữ.</p>');
    saveCollaborationContent.mockImplementation(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Bài viết đã được cập nhật.', data: { contentVersion: 9 } },
          }),
      ),
    );
    fixture.detectChanges();

    await page.saveArticle();
    fixture.detectChanges();

    expect(page.formContent()).toContain('Nội dung cần giữ.');
    expect(fixture.nativeElement.querySelector('.conflict-banner').textContent).toContain('Bài viết đã được cập nhật');

    (fixture.nativeElement.querySelector('.conflict-reload-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.formContent()).toContain('Nội dung cần giữ.');

    (fixture.nativeElement.querySelector('.modal-wrapper .btn-confirm') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(page.formContent()).toContain('Bản mới.');
    expect(page.contentVersion()).toBe(9);
  });

  it('locks collaborator editing when the article is not Draft or PendingReview', () => {
    enableCollaboratorMode();
    page.formStatus.set('Published');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.wysiwyg-canvas').getAttribute('contenteditable')).toBe('false');
    expect(
      (fixture.nativeElement.querySelector('.collaborator-save-button button') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('sends the owner content version and preserves form data after a 409', async () => {
    page.articleId.set(42);
    page.contentVersion.set(8);
    page.formContent.set('<h1>Chưa lưu</h1><p>Nội dung của chủ bài.</p>');
    saveArticle.mockImplementation(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Bài viết đã thay đổi.', data: { contentVersion: 9 } },
          }),
      ),
    );

    await page.saveArticle('Draft');
    fixture.detectChanges();

    expect(saveArticle).toHaveBeenCalledWith(expect.objectContaining({ expectedContentVersion: 8 }));
    expect(page.formContent()).toContain('Nội dung của chủ bài.');
    expect(fixture.nativeElement.querySelector('.conflict-banner').textContent).toContain('Bài viết đã thay đổi.');
  });
});
