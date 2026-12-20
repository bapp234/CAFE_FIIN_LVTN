import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CmsArticleListItemDto } from '../../models/cms_models';
import { CmsKanbanCardComponent } from './cms_kanban_card';

describe('CmsKanbanCardComponent collaboration actions', () => {
  let fixture: ComponentFixture<CmsKanbanCardComponent>;

  const article: CmsArticleListItemDto = {
    articleId: 14,
    title: 'Bài viết thử nghiệm',
    slug: 'bai-viet-thu-nghiem',
    categoryId: 1,
    categoryName: 'Tin tức',
    summary: '',
    thumbnailUrl: '',
    authorName: 'Chủ bài',
    readTimeMinutes: 1,
    isFeatured: false,
    status: 'PendingReview',
    viewCount: 0,
    createdAt: '',
    contentVersion: 8,
    isOwner: false,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CmsKanbanCardComponent] }).compileComponents();
    fixture = TestBed.createComponent(CmsKanbanCardComponent);
    fixture.componentRef.setInput('article', { ...article });
    fixture.componentRef.setInput('currentStatus', 'PendingReview');
    fixture.detectChanges();
  });

  it('shows the request button and emits the article without making an API call', () => {
    const emitted: CmsArticleListItemDto[] = [];
    fixture.componentInstance.requestCollaboration.subscribe((value) => emitted.push(value));

    const button = fixture.nativeElement.querySelector('.ec-collab-request-btn') as HTMLButtonElement;
    expect(button.textContent).toContain('Xin làm cộng tác viên');
    button.click();

    expect(emitted).toEqual([expect.objectContaining({ articleId: 14 })]);
  });

  it.each([
    ['Pending', 'Đang chờ duyệt'],
    ['Approved', 'Đang cộng tác'],
    ['Rejected', 'Đã từ chối'],
  ])('shows the %s request state', (status, label) => {
    fixture.componentRef.setInput('article', { ...article, myCollaborationStatus: status });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.ec-collab-state').textContent).toContain(label);
  });

  it('shows collaborator initials and the owner management badge', () => {
    const emitted: CmsArticleListItemDto[] = [];
    fixture.componentInstance.manageCollaborators.subscribe((value) => emitted.push(value));
    fixture.componentRef.setInput('article', {
      ...article,
      isOwner: true,
      canManageCollaborators: true,
      pendingRequestCount: 3,
      collaborators: [{ userId: 22, fullName: 'Nguyễn An' }],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.ec-collab-avatar').textContent).toContain('NA');
    const manageButton = fixture.nativeElement.querySelector('.ec-collab-manage-btn') as HTMLButtonElement;
    expect(manageButton.textContent).toContain('3');
    manageButton.click();
    expect(emitted).toEqual([expect.objectContaining({ articleId: 14 })]);
  });
});
