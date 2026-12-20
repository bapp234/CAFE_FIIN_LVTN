import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../../../components/cms_media_picker_modal/cms_media_picker_modal';
import { CmsAdminService } from '../../../services/cms_admin_service';
import { CmsArticleEditorPage } from './article_editor';

describe('Article cover selection', () => {
  let fixture: ComponentFixture<CmsArticleEditorPage>;
  let page: CmsArticleEditorPage;
  const saveArticle = vi.fn(() => of({ success: true, data: { articleId: 42, slug: 'test' } }));
  const initialContent = '<h1>Bài viết thử nghiệm</h1><p>Nội dung được giữ nguyên.</p>';

  beforeEach(async () => {
    saveArticle.mockClear();
    await TestBed.configureTestingModule({
      imports: [CmsArticleEditorPage],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        { provide: AdminToastService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
        { provide: CmsAdminService, useValue: {
          getCategories: () => of({ success: true, data: [{ categoryId: 1, categoryName: 'Tin tức', isActive: true }] }),
          getProductPool: () => of({ success: true, data: [] }),
          listMedia: () => of({ success: true, data: [] }),
          saveArticle,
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
});
