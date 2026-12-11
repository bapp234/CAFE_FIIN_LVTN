import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { resolveBackendUrl } from '../../core/api_config';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { CmsPublicService, PublicCmsArticleListItemDto } from '../../services/cms_public_service';

gsap.registerPlugin(ScrollTrigger);

export interface LeadNewsItem {
  slug: string;
  image: string;
  alt: string;
  caption: string;
  tag: string;
  title: string;
  pullQuote: string;
  pullNote: string;
  col1: string;
  col2: string;
}

export interface SideNewsItem {
  id: string;
  slug: string;
  tag: string;
  title: string;
  date: string;
  image: string;
  alt: string;
}

function formatViDate(iso?: string): string {
  if (!iso) return 'Mới đăng';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Mới đăng';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function splitToTwoCols(text: string): [string, string] {
  const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return ['', ''];
  if (clean.length < 140) return [clean, ''];
  const mid = Math.floor(clean.length / 2);
  const splitIdx = clean.indexOf(' ', mid);
  if (splitIdx < 0) return [clean, ''];
  return [clean.slice(0, splitIdx).trim(), clean.slice(splitIdx + 1).trim()];
}

@Component({
  selector: 'app-widget-landing-news',
  standalone: true,
  imports: [RouterLink, MediaFrameComponent],
  templateUrl: './widget_landingNews.html',
  styleUrl: './widget_landingNews.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingNews implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cmsPublicService = inject(CmsPublicService);

  readonly newsSection = viewChild<ElementRef<HTMLElement>>('newsSection');

  readonly mainStory = signal<LeadNewsItem | null>(null);
  readonly sideStories = signal<SideNewsItem[]>([]);

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const sectionEl = this.newsSection()?.nativeElement;
      if (!sectionEl) return;

      const animCtx = gsap.context(() => {
        gsap.from('[data-news-masthead]', {
          y: -22,
          autoAlpha: 0,
          duration: 0.6,
          ease: 'power3.out',
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: { trigger: sectionEl, start: 'top 78%', once: true },
        });
      }, sectionEl);

      this.destroyRef.onDestroy(() => animCtx.revert());
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsPublicService.getArticles({ page: 1, pageSize: 5 }));
      const items: PublicCmsArticleListItemDto[] = res?.success && res.data?.items ? res.data.items : [];
      if (items.length === 0) {
        this.mainStory.set(null);
        this.sideStories.set([]);
        return;
      }

      const lead = items.find((a) => a.isFeatured) ?? items[0];
      const others = items.filter((a) => a.articleId !== lead.articleId).slice(0, 4);

      let bodySource = lead.summary || '';
      try {
        const detailRes = await firstValueFrom(this.cmsPublicService.getArticleBySlug(lead.slug));
        if (detailRes?.success && detailRes.data?.content) {
          bodySource = detailRes.data.content;
        }
      } catch {
        // Dùng summary nếu không tải được chi tiết
      }

      const [col1, col2] = splitToTwoCols(bodySource || lead.summary || '');
      this.mainStory.set({
        slug: lead.slug,
        image: lead.thumbnailUrl ? resolveBackendUrl(lead.thumbnailUrl) : '',
        alt: lead.title,
        caption: lead.caption || `${lead.categoryName || 'Nhật báo Fiin'} • ${formatViDate(lead.publishedAt || lead.createdAt)}`,
        tag: (lead.categoryName || 'TIN TỨC').toUpperCase(),
        title: lead.title,
        pullQuote: lead.pullQuote || lead.summary || lead.title,
        pullNote: lead.authorName ? `— ${lead.authorName}` : '— Cà Phê Fiin',
        col1: col1 || lead.summary || '',
        col2: col2 || lead.summary || '',
      });

      this.sideStories.set(
        others.map((item) => ({
          id: String(item.articleId),
          slug: item.slug,
          tag: (item.categoryName || 'TIN TỨC').toUpperCase(),
          title: item.title,
          date: formatViDate(item.publishedAt || item.createdAt),
          image: item.thumbnailUrl ? resolveBackendUrl(item.thumbnailUrl) : '',
          alt: item.title,
        })),
      );
    } catch {
      this.mainStory.set(null);
      this.sideStories.set([]);
    }
  }
}
