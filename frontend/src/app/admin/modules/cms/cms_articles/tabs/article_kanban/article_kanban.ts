import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { buildStorefrontUrl } from '../../../../../../core/api_config';
import {
  LucideCalendar,
  LucideCalendarClock,
  LucideClock,
  LucideColumns3,
  LucideExternalLink,
  LucideEye,
  LucideFolderInput,
  LucideImageOff,
  LucideMonitor,
  LucidePencil,
  LucidePlus,
  LucideRotateCcw,
  LucideSmartphone,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminDrawer } from '../../../../../shared/components/admin_drawer/admin_drawer';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { KanbanStatus } from '../../../components/cms_kanban_card/cms_kanban_card';
import { CmsKanbanColumnComponent } from '../../../components/cms_kanban_column/cms_kanban_column';
import { CmsScheduleModalComponent } from '../../../components/cms_schedule_modal/cms_schedule_modal';
import { CmsArticleCategoryDto, CmsArticleListItemDto } from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

export interface TimelineGroup {
  key: string;
  label: string;
  tone: 'today' | 'upcoming' | 'past';
  items: CmsArticleListItemDto[];
}

const ALLOWED_TRANSITIONS: Record<KanbanStatus, KanbanStatus[]> = {
  PendingReview: ['Scheduled', 'Published'],
  Scheduled: ['PendingReview', 'Published'],
  Published: ['Archived', 'PendingReview'],
  Archived: ['PendingReview'],
};

const STATUS_LABELS: Record<KanbanStatus, string> = {
  PendingReview: 'Chờ duyệt',
  Scheduled: 'Đã lên lịch',
  Published: 'Đã xuất bản',
  Archived: 'Lưu trữ',
};

@Component({
  selector: 'app-cms-article-kanban',
  templateUrl: './article_kanban.html',
  styleUrls: ['./article_kanban.css', './article_kanban_drawer.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    CmsKanbanColumnComponent,
    CmsScheduleModalComponent,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminDrawer,
    AdminModal,
    LucideRotateCcw,
    LucideMonitor,
    LucideSmartphone,
    LucideExternalLink,
    LucideColumns3,
    LucideCalendarClock,
    LucideCalendar,
    LucideClock,
    LucideEye,
    LucidePencil,
    LucideImageOff,
    LucideFolderInput,
    LucidePlus,
  ],
})
export class CmsArticleKanbanTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly isLoading = signal<boolean>(false);
  readonly isSavingStatus = signal<boolean>(false);
  readonly articles = signal<CmsArticleListItemDto[]>([]);
  readonly categories = signal<CmsArticleCategoryDto[]>([]);

  readonly viewMode = signal<'kanban' | 'timeline'>('kanban');
  readonly selectedCategory = signal<string>('0');
  readonly searchTerm = signal<string>('');

  // Trạng thái đang kéo để làm mờ các cột không hợp lệ
  readonly draggingFromStatus = signal<KanbanStatus | null>(null);

  // Modal hẹn giờ
  readonly isScheduleModalOpen = signal<boolean>(false);
  readonly schedulingArticle = signal<CmsArticleListItemDto | null>(null);

  // Modal xác nhận gỡ bài đang xuất bản (Published -> PendingReview / Archived)
  readonly pendingUnpublish = signal<{
    article: CmsArticleListItemDto;
    targetStatus: 'PendingReview' | 'Archived';
  } | null>(null);

  // Drawer chọn bài viết hoàn chỉnh từ Kho đưa lên Kanban
  readonly isVaultPickerOpen = signal<boolean>(false);
  readonly isLoadingVault = signal<boolean>(false);
  readonly vaultArticles = signal<CmsArticleListItemDto[]>([]);
  readonly vaultSearchTerm = signal<string>('');
  readonly pullingArticleId = signal<number | null>(null);

  // Drawer xem trước (Shared AdminDrawer)
  readonly isPreviewDrawerOpen = signal<boolean>(false);
  readonly previewArticle = signal<CmsArticleListItemDto | null>(null);
  readonly previewViewport = signal<'desktop' | 'mobile'>('desktop');
  readonly previewImgError = signal<boolean>(false);

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const list: ComboOption[] = [{ value: '0', label: 'Tất cả chuyên mục' }];
    for (const c of this.categories()) {
      list.push({ value: String(c.categoryId), label: c.categoryName });
    }
    return list;
  });

  readonly filteredArticles = computed<CmsArticleListItemDto[]>(() => {
    const catId = Number(this.selectedCategory());
    const search = this.searchTerm().trim().toLowerCase();

    return this.articles().filter((art) => {
      const matchCat = catId === 0 || art.categoryId === catId;
      const matchSearch =
        !search ||
        art.title.toLowerCase().includes(search) ||
        (art.authorName && art.authorName.toLowerCase().includes(search)) ||
        (art.categoryName && art.categoryName.toLowerCase().includes(search));
      return matchCat && matchSearch;
    });
  });

  readonly pendingReviewArticles = computed(() =>
    this.filteredArticles().filter((a) => (a.effectiveStatus || a.status) === 'PendingReview'),
  );

  readonly filteredVaultArticles = computed<CmsArticleListItemDto[]>(() => {
    const q = this.vaultSearchTerm().trim().toLowerCase();
    if (!q) return this.vaultArticles();
    return this.vaultArticles().filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        (a.authorName && a.authorName.toLowerCase().includes(q)) ||
        (a.categoryName && a.categoryName.toLowerCase().includes(q)),
    );
  });

  // Sắp xếp cột Đã lên lịch theo PublishedAt tăng dần (bài sắp đăng nhất nằm trên cùng)
  readonly scheduledArticles = computed(() =>
    this.filteredArticles()
      .filter((a) => (a.effectiveStatus || a.status) === 'Scheduled')
      .sort((a, b) => {
        const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      }),
  );

  readonly publishedArticles = computed(() =>
    this.filteredArticles().filter((a) => (a.effectiveStatus || a.status) === 'Published'),
  );

  readonly archivedArticles = computed(() =>
    this.filteredArticles().filter((a) => (a.effectiveStatus || a.status) === 'Archived'),
  );

  // Chế độ Dòng thời gian: gom bài Scheduled + Published theo mốc ngày
  readonly timelineGroups = computed<TimelineGroup[]>(() => {
    const relevant = this.filteredArticles().filter((a) => {
      const st = a.effectiveStatus || a.status;
      return st === 'Scheduled' || st === 'Published';
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const startOfTomorrow = startOfToday + dayMs;
    const startOfDayAfter = startOfTomorrow + dayMs;
    const endOfWeek = startOfToday + 7 * dayMs;

    const todayItems: CmsArticleListItemDto[] = [];
    const tomorrowItems: CmsArticleListItemDto[] = [];
    const weekItems: CmsArticleListItemDto[] = [];
    const upcomingItems: CmsArticleListItemDto[] = [];
    const pastItems: CmsArticleListItemDto[] = [];

    for (const art of relevant) {
      const ts = art.publishedAt ? new Date(art.publishedAt).getTime() : startOfToday;
      const isScheduled = (art.effectiveStatus || art.status) === 'Scheduled';

      if (ts >= startOfToday && ts < startOfTomorrow) {
        todayItems.push(art);
      } else if (ts >= startOfTomorrow && ts < startOfDayAfter) {
        tomorrowItems.push(art);
      } else if (ts >= startOfDayAfter && ts < endOfWeek) {
        weekItems.push(art);
      } else if (ts >= endOfWeek) {
        upcomingItems.push(art);
      } else if (isScheduled) {
        // Bài hẹn giờ đã quá hạn đưa lên đầu nhóm Hôm nay để dễ xử lý
        todayItems.push(art);
      } else {
        pastItems.push(art);
      }
    }

    const byTimeAsc = (a: CmsArticleListItemDto, b: CmsArticleListItemDto) =>
      (a.publishedAt ? new Date(a.publishedAt).getTime() : 0) -
      (b.publishedAt ? new Date(b.publishedAt).getTime() : 0);

    const byTimeDesc = (a: CmsArticleListItemDto, b: CmsArticleListItemDto) =>
      (b.publishedAt ? new Date(b.publishedAt).getTime() : 0) -
      (a.publishedAt ? new Date(a.publishedAt).getTime() : 0);

    const groups: TimelineGroup[] = [
      { key: 'today', label: 'Hôm nay', tone: 'today', items: todayItems.sort(byTimeAsc) },
      { key: 'tomorrow', label: 'Ngày mai', tone: 'upcoming', items: tomorrowItems.sort(byTimeAsc) },
      { key: 'week', label: 'Tuần này', tone: 'upcoming', items: weekItems.sort(byTimeAsc) },
      { key: 'upcoming', label: 'Sắp tới', tone: 'upcoming', items: upcomingItems.sort(byTimeAsc) },
      { key: 'past', label: 'Đã đăng trước đó', tone: 'past', items: pastItems.sort(byTimeDesc) },
    ];

    return groups.filter((g) => g.items.length > 0);
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadCategories(), this.loadArticles()]);
  }

  async loadCategories(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getCategories());
      if (res.success && res.data) {
        this.categories.set(res.data);
      }
    } catch {
      // ignore
    }
  }

  async loadArticles(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.getArticles(undefined, undefined, undefined, 1, 150, 'KANBAN'),
      );
      if (res.success && res.data) {
        this.articles.set(res.data.items || []);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể tải danh sách bài viết Kanban.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async openVaultPicker(): Promise<void> {
    this.vaultSearchTerm.set('');
    this.isVaultPickerOpen.set(true);
    this.isLoadingVault.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.getArticles(undefined, 'InVault', undefined, 1, 100, 'VAULT'),
      );
      if (res.success && res.data) {
        this.vaultArticles.set(res.data.items || []);
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể tải danh sách Kho bài viết.');
    } finally {
      this.isLoadingVault.set(false);
    }
  }

  closeVaultPicker(): void {
    this.isVaultPickerOpen.set(false);
  }

  async pullArticleToKanban(article: CmsArticleListItemDto): Promise<void> {
    if (this.pullingArticleId() !== null) return;
    this.pullingArticleId.set(article.articleId);
    try {
      const res = await firstValueFrom(
        this.cmsService.changeArticleStatus(article.articleId, 'PendingReview'),
      );
      if (res.success) {
        this.toast.success(`Đã đưa "${article.title}" từ Kho lên cột Chờ duyệt.`);
        this.vaultArticles.update((list) => list.filter((a) => a.articleId !== article.articleId));
        await this.loadArticles();
      } else {
        this.toast.error(res.message || 'Không thể đưa bài viết lên Kanban.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi đưa bài viết lên Kanban.');
    } finally {
      this.pullingArticleId.set(null);
    }
  }

  async returnArticleToVault(article: CmsArticleListItemDto): Promise<void> {
    if (this.isSavingStatus()) return;
    this.isSavingStatus.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.changeArticleStatus(article.articleId, 'InVault'),
      );
      if (res.success) {
        this.toast.success(`Đã trả "${article.title}" về Kho bài viết.`);
        this.articles.update((list) => list.filter((a) => a.articleId !== article.articleId));
      } else {
        this.toast.error(res.message || 'Không thể trả bài viết về Kho.');
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi trả bài viết về Kho.');
    } finally {
      this.isSavingStatus.set(false);
    }
  }

  // ---- LUẬT KÉO THẢ KANBAN ----
  onCardDragStart(fromStatus: KanbanStatus): void {
    this.draggingFromStatus.set(fromStatus);
  }

  onCardDragEnd(): void {
    this.draggingFromStatus.set(null);
  }

  isColumnDropDisabled(targetStatus: KanbanStatus): boolean {
    const from = this.draggingFromStatus();
    if (!from || from === targetStatus) return false;
    return !ALLOWED_TRANSITIONS[from].includes(targetStatus);
  }

  handleArticleDropped(event: {
    articleId: number;
    targetStatus: KanbanStatus;
    fromStatus: KanbanStatus;
  }): void {
    this.draggingFromStatus.set(null);
    const article = this.articles().find((a) => a.articleId === event.articleId);
    if (!article) return;

    const allowed = ALLOWED_TRANSITIONS[event.fromStatus] || [];
    if (!allowed.includes(event.targetStatus)) {
      this.toast.warning(this.getInvalidTransitionMessage(event.fromStatus, event.targetStatus));
      return;
    }

    // Xác nhận nhẹ khi gỡ bài đang xuất bản khỏi web khách hàng
    if (
      event.fromStatus === 'Published' &&
      (event.targetStatus === 'PendingReview' || event.targetStatus === 'Archived')
    ) {
      this.pendingUnpublish.set({ article, targetStatus: event.targetStatus });
      return;
    }

    this.applyStatusChange(article, event.targetStatus);
  }

  private getInvalidTransitionMessage(from: KanbanStatus, to: KanbanStatus): string {
    if (from === 'Archived') {
      return 'Bài ở Lưu trữ chỉ có thể khôi phục về Chờ duyệt để rà soát trước khi đăng lại.';
    }
    if (from === 'Published' && to === 'Scheduled') {
      return 'Bài đang xuất bản không thể chuyển trực tiếp sang Đã lên lịch. Hãy thu hồi về Chờ duyệt trước.';
    }
    if (from === 'PendingReview' && to === 'Archived') {
      return 'Bài chờ duyệt chưa xuất bản hãy bấm Về Kho thay vì chuyển sang Lưu trữ.';
    }
    if (from === 'Scheduled' && to === 'Archived') {
      return 'Bài đang hẹn giờ hãy chuyển về Chờ duyệt để hủy lịch thay vì Lưu trữ.';
    }
    return `Không thể chuyển trực tiếp từ ${STATUS_LABELS[from]} sang ${STATUS_LABELS[to]}.`;
  }

  confirmUnpublish(): void {
    const pending = this.pendingUnpublish();
    if (!pending) return;
    this.pendingUnpublish.set(null);
    this.applyStatusChange(pending.article, pending.targetStatus);
  }

  cancelUnpublish(): void {
    if (this.isSavingStatus()) return;
    this.pendingUnpublish.set(null);
  }

  applyStatusChange(article: CmsArticleListItemDto, targetStatus: KanbanStatus): void {
    if (targetStatus === 'Scheduled') {
      this.openScheduleModal(article);
      return;
    }

    const targetDate = targetStatus === 'Published' ? new Date().toISOString() : undefined;
    void this.executeStatusUpdate(article, targetStatus, targetDate);
  }

  openScheduleModal(article: CmsArticleListItemDto): void {
    this.schedulingArticle.set(article);
    this.isScheduleModalOpen.set(true);
  }

  closeScheduleModal(): void {
    this.isScheduleModalOpen.set(false);
    this.schedulingArticle.set(null);
  }

  async onConfirmSchedule(isoDate: string): Promise<void> {
    const article = this.schedulingArticle();
    if (!article) return;
    this.closeScheduleModal();
    await this.executeStatusUpdate(article, 'Scheduled', isoDate);
  }

  private async executeStatusUpdate(
    article: CmsArticleListItemDto,
    newStatus: KanbanStatus,
    publishedAt?: string,
  ): Promise<void> {
    const oldStatus = article.effectiveStatus || article.status;
    const oldDate = article.publishedAt;

    this.isSavingStatus.set(true);
    this.articles.update((list) =>
      list.map((a) =>
        a.articleId === article.articleId
          ? { ...a, status: newStatus, effectiveStatus: newStatus, publishedAt: publishedAt || a.publishedAt }
          : a,
      ),
    );

    try {
      const res = await firstValueFrom(
        this.cmsService.changeArticleStatus(article.articleId, newStatus, publishedAt),
      );
      if (res.success) {
        this.toast.success(
          `Đã chuyển "${article.title}" sang ${STATUS_LABELS[newStatus] || newStatus}.`,
        );
      } else {
        throw new Error(res.message);
      }
    } catch (err: any) {
      this.articles.update((list) =>
        list.map((a) =>
          a.articleId === article.articleId
            ? { ...a, status: oldStatus, effectiveStatus: oldStatus, publishedAt: oldDate }
            : a,
        ),
      );
      this.toast.error(
        err?.error?.message || err?.message || 'Không thể cập nhật trạng thái bài viết.',
      );
    } finally {
      this.isSavingStatus.set(false);
    }
  }

  openPreview(article: CmsArticleListItemDto): void {
    this.previewImgError.set(false);
    this.previewArticle.set(article);
    this.previewViewport.set('desktop');
    this.isPreviewDrawerOpen.set(true);
  }

  closePreview(): void {
    this.isPreviewDrawerOpen.set(false);
    this.previewArticle.set(null);
  }

  openPublicArticle(slug: string): void {
    window.open(buildStorefrontUrl(`/tin-tuc/${slug}`), '_blank', 'noopener,noreferrer');
  }

  navigateToEdit(article: CmsArticleListItemDto): void {
    if (article.canEdit === false) {
      this.toast.warning('Bạn không có quyền chỉnh sửa bài viết của tác giả khác.');
      return;
    }
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao', article.articleId]);
  }

  navigateToVault(): void {
    void this.router.navigate(['/admin/cms/kho/bai-viet']);
  }

  navigateToCreate(): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao']);
  }
}
