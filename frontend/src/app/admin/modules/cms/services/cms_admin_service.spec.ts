import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_V1_URL } from '../../../../core/api_config';
import { CmsAdminService } from './cms_admin_service';

describe('CmsAdminService article collaboration', () => {
  let service: CmsAdminService;
  let http: HttpTestingController;
  const baseUrl = `${API_V1_URL}/cms/admin`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CmsAdminService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the collaboration summary, my articles, request, and member endpoints', () => {
    service.getArticleCollaborationSummaries().subscribe();
    http.expectOne(`${baseUrl}/articles/collaboration-summary`).flush({ success: true, data: [] });

    service.getMyCollaborations(2, 50).subscribe();
    const mine = http.expectOne((request) => request.url === `${baseUrl}/articles/my-collaborations`);
    expect(mine.request.params.get('page')).toBe('2');
    expect(mine.request.params.get('pageSize')).toBe('50');
    mine.flush({ success: true, data: { items: [], total: 0, page: 2, size: 50 } });

    service.getArticleCollaborationRequests(14, 1, 100, 'Pending').subscribe();
    const requests = http.expectOne((request) => request.url === `${baseUrl}/articles/14/collaboration-requests`);
    expect(requests.request.params.get('status')).toBe('Pending');
    requests.flush({ success: true, data: { items: [], total: 0, page: 1, size: 100 } });

    service.getArticleCollaborationMembers(14).subscribe();
    http.expectOne(`${baseUrl}/articles/14/collaboration-members`).flush({ success: true, data: [] });
  });

  it('sends request transitions and collaborator content to their Phase 2 routes', () => {
    service.requestArticleCollaboration(14).subscribe();
    const create = http.expectOne(`${baseUrl}/articles/14/collaboration-requests`);
    expect(create.request.method).toBe('POST');
    create.flush({ success: true });

    service.transitionArticleCollaborationRequest(14, 91, 'Approved').subscribe();
    const transition = http.expectOne(`${baseUrl}/articles/14/collaboration-requests/91`);
    expect(transition.request.method).toBe('PATCH');
    expect(transition.request.body).toEqual({ newStatus: 'Approved' });
    transition.flush({ success: true });

    const content = {
      content: '<p>Updated</p>',
      thumbnailUrl: '/media/cover.webp',
      expectedContentVersion: 8,
    };
    service.saveArticleCollaborationContent(14, content).subscribe();
    const save = http.expectOne(`${baseUrl}/articles/14/collaboration-content`);
    expect(save.request.method).toBe('PATCH');
    expect(save.request.body).toEqual(content);
    save.flush({ success: true, data: { contentVersion: 9 } });
  });

  it('includes expected content versions in owner saves and status updates', () => {
    service.saveArticle({
      articleId: 14,
      title: 'Article',
      categoryId: 1,
      summary: 'Summary',
      content: '<p>Body</p>',
      thumbnailUrl: '/media/cover.webp',
      authorName: 'Owner',
      readTimeMinutes: 1,
      isFeatured: false,
      status: 'Draft',
      expectedContentVersion: 8,
    }).subscribe();
    const save = http.expectOne(`${baseUrl}/articles`);
    expect(save.request.body.expectedContentVersion).toBe(8);
    save.flush({ success: true });

    service.changeArticleStatus(14, 'PendingReview', undefined, 8).subscribe();
    const status = http.expectOne(`${baseUrl}/articles/14/status`);
    expect(status.request.body.expectedContentVersion).toBe(8);
    status.flush({ success: true });
  });

  it('resolves a missing list version from article details before a status update', async () => {
    const version = service.getArticleContentVersion(14);
    http.expectOne(`${baseUrl}/articles/14`).flush({
      success: true,
      data: { contentVersion: 12 },
    });

    await expect(version).resolves.toBe(12);
  });
});
