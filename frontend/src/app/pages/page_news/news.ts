import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  LucideArrowRight,
  LucideCalendar,
  LucideCheck,
  LucideChevronUp,
  LucideClock,
  LucidePhone,
  LucideShare2,
  LucideX,
} from '@lucide/angular';
import { HttpClient } from '@angular/common/http';
import { API_V1_URL, resolveBackendUrl } from '../../core/api_config';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { CmsPublicService, PublicCmsArticleListItemDto } from '../../services/cms_public_service';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';

export interface ArticleItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  readTime: string;
  date: string;
  author: string;
  excerpt: string;
  content: string[];
  contentHtml?: string;
  image: string;
  isFeatured?: boolean;
}

export interface NewsCategory {
  id: string;
  name: string;
  icon: string;
}

function formatViLongDate(iso?: string): string {
  if (!iso) return 'Mới đăng';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Mới đăng';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function htmlToParagraphs(raw: string): string[] {
  if (!raw) return [];
  const plain = raw
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  return plain
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

@Component({
  selector: 'app-page-news',
  imports: [
    CommonModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    MediaFrameComponent,
    LucideArrowRight,
    LucideCalendar,
    LucideCheck,
    LucideChevronUp,
    LucideClock,
    LucidePhone,
    LucideShare2,
    LucideX,
  ],
  templateUrl: './news.html',
  styleUrls: ['./news.css', './news.article.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageNews implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly cmsPublicService = inject(CmsPublicService);

  readonly isLoading = signal<boolean>(true);
  readonly selectedCategory = signal<string>('all');
  readonly selectedArticle = signal<ArticleItem | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly categories = signal<NewsCategory[]>([
    { id: 'all', name: 'Tất Cả Câu Chuyện', icon: '✦' },
  ]);

  readonly articles = signal<ArticleItem[]>([]);

  readonly filteredArticles = computed(() => {
    const cat = this.selectedCategory();
    const list = this.articles();
    if (cat === 'all') {
      return list;
    }
    return list.filter((a) => a.category === cat);
  });

  readonly featuredArticle = computed<ArticleItem | null>(() => {
    const list = this.articles();
    if (list.length === 0) return null;
    return list.find((a) => a.isFeatured) || list[0];
  });

  readonly regularArticles = computed(() => {
    const cat = this.selectedCategory();
    const list = this.filteredArticles();
    const feat = this.featuredArticle();
    if (cat === 'all' && feat) {
      return list.filter((a) => a.id !== feat.id);
    }
    return list;
  });

  async ngOnInit(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [catRes, artRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getArticleCategories()).catch(() => null),
        firstValueFrom(this.cmsPublicService.getArticles({ page: 1, pageSize: 50 })).catch(() => null),
      ]);

      if (catRes?.success && Array.isArray(catRes.data)) {
        const mappedCats: NewsCategory[] = [
          { id: 'all', name: 'Tất Cả Câu Chuyện', icon: '✦' },
          ...catRes.data
            .filter((c) => c.isActive)
            .map((c) => ({
              id: c.categorySlug || String(c.categoryId),
              name: c.categoryName,
              icon: '☕',
            })),
        ];
        this.categories.set(mappedCats);
      }

      if (artRes?.success && artRes.data?.items) {
        const mappedArticles: ArticleItem[] = artRes.data.items.map((a: PublicCmsArticleListItemDto) => ({
          id: String(a.articleId),
          slug: a.slug,
          title: a.title,
          category: a.categorySlug || String(a.categoryId),
          categoryLabel: (a.categoryName || 'TIN TỨC').toUpperCase(),
          readTime: `${Math.max(1, a.readTimeMinutes || 3)} phút đọc`,
          date: formatViLongDate(a.publishedAt || a.createdAt),
          author: a.authorName || 'Ban Biên Tập Fiin',
          excerpt: a.summary || '',
          content: a.summary ? [a.summary] : [],
          image: a.thumbnailUrl ? resolveBackendUrl(a.thumbnailUrl) : '',
          isFeatured: a.isFeatured,
        }));
        this.articles.set(mappedArticles);

        const targetSlug = this.route.snapshot.queryParamMap.get('slug');
        if (targetSlug) {
          const found = mappedArticles.find((a) => a.slug === targetSlug);
          if (found) {
            void this.openArticleModal(found);
          }
        }
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  selectCategory(catId: string): void {
    this.selectedCategory.set(catId);
  }

  async openArticleModal(article: ArticleItem): Promise<void> {
    this.selectedArticle.set(article);
    if (!article.slug) return;
    try {
      const res = await firstValueFrom(this.cmsPublicService.getArticleBySlug(article.slug));
      if (res?.success && res.data?.content) {
        const paragraphs = htmlToParagraphs(res.data.content);
        const updated: ArticleItem = {
          ...article,
          content: paragraphs.length > 0 ? paragraphs : [article.excerpt],
          contentHtml: res.data.content,
        };
        this.selectedArticle.set(updated);
      }
    } catch {
      // Giữ phần tóm tắt nếu không tải được chi tiết
    }
  }

  closeArticleModal(): void {
    this.selectedArticle.set(null);
  }

  shareArticle(article: ArticleItem): void {
    if (navigator.share) {
      navigator
        .share({
          title: article.title,
          text: article.excerpt,
          url: window.location.href,
        })
        .catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      this.triggerToast('Đã sao chép liên kết bài viết vào bộ nhớ tạm!');
    }
  }

  async subscribeNewsletter(email: string): Promise<void> {
    if (!email || !email.includes('@')) {
      this.triggerToast('Vui lòng nhập địa chỉ thư điện tử (email) hợp lệ.');
      return;
    }
    try {
      const res = await firstValueFrom(
        this.http.post<{ success: boolean; message?: string }>(
          `${API_V1_URL}/cms/public/newsletter`,
          { email: email.trim(), sourcePage: 'NEWS' },
        ),
      );
      this.triggerToast(res.message || `Đã ghi nhận email ${email}.`);
    } catch {
      this.triggerToast('Không thể kết nối máy chủ. Vui lòng thử lại sau.');
    }
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navigateToHome(): void {
    this.router.navigate(['/home']);
  }

  private triggerToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 2800);
  }
}
