import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  LucideArrowRight,
  LucideCheck,
  LucideChevronDown,
  LucideClock,
  LucideCoffee,
  LucideCopy,
  LucideFileText,
  LucidePlus,
  LucideRotateCcw,
  LucideSearch,
  LucideTicket,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import {
  SearchArticleCard,
  SearchProductCard,
  SearchVoucherCard,
  SiteSearchService,
} from '../../services/site_search_service';

export type SearchScope = 'all' | 'products' | 'articles' | 'vouchers';
export type ProductSortMode = 'featured' | 'price-asc' | 'price-desc' | 'name-asc';

@Component({
  selector: 'app-page-search',
  imports: [
    CommonModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    MediaFrameComponent,
    LucideSearch,
    LucideCoffee,
    LucideFileText,
    LucideTicket,
    LucidePlus,
    LucideArrowRight,
    LucideCopy,
    LucideCheck,
    LucideClock,
    LucideRotateCcw,
    LucideChevronDown,
  ],
  templateUrl: './search.html',
  styleUrls: ['./search.css', './search.results.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageSearch implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly siteSearch = inject(SiteSearchService);

  readonly searchQuery = signal<string>('');
  readonly activeScope = signal<SearchScope>('all');
  readonly selectedSort = signal<ProductSortMode>('featured');

  readonly copiedCode = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isLoading = computed(
    () => this.siteSearch.isLoading() && !this.siteSearch.isLoaded()
  );

  private readonly rawMatches = computed(() => this.siteSearch.search(this.searchQuery()));

  readonly matchingProducts = computed<SearchProductCard[]>(() => {
    const sort = this.selectedSort();
    const sorted = [...this.rawMatches().products];
    if (sort === 'price-asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sort === 'name-asc') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    } else {
      sorted.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    }
    return sorted;
  });

  readonly matchingArticles = computed<SearchArticleCard[]>(() => this.rawMatches().articles);
  readonly matchingVouchers = computed<SearchVoucherCard[]>(() => this.rawMatches().vouchers);
  readonly totalMatches = computed(() => this.rawMatches().total);

  readonly displayedProducts = computed(() => {
    const list = this.matchingProducts();
    return this.activeScope() === 'all' ? list.slice(0, 8) : list;
  });

  readonly displayedArticles = computed(() => {
    const list = this.matchingArticles();
    return this.activeScope() === 'all' ? list.slice(0, 4) : list;
  });

  readonly displayedVouchers = computed(() => {
    const list = this.matchingVouchers();
    return this.activeScope() === 'all' ? list.slice(0, 4) : list;
  });

  readonly popularRecommendations = computed(() => {
    const all = this.siteSearch.products();
    const featured = all.filter((p) => p.isFeatured);
    return (featured.length >= 4 ? featured : all).slice(0, 4);
  });

  ngOnInit(): void {
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const q = String(params['q'] || '');
        this.searchQuery.set(q);
        const scope = params['scope'] as SearchScope | undefined;
        if (scope && ['all', 'products', 'articles', 'vouchers'].includes(scope)) {
          this.activeScope.set(scope);
        } else {
          this.activeScope.set('all');
        }
      });

    void this.siteSearch.ensureLoaded();
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.activeScope.set('all');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: null, scope: null },
      queryParamsHandling: 'merge',
    });
  }

  setScope(scope: SearchScope): void {
    this.activeScope.set(scope);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onSortSelect(event: Event): void {
    const val = (event.target as HTMLSelectElement).value as ProductSortMode;
    this.selectedSort.set(val);
  }

  openProduct(productId: string): void {
    void this.router.navigate(['/san-pham', productId]);
  }

  openArticle(slug: string): void {
    void this.router.navigate(['/tin-tuc'], { queryParams: { slug } });
  }

  copyVoucherCode(code: string): void {
    navigator.clipboard?.writeText(code).then(() => {
      this.copiedCode.set(code);
      this.showToast(`Đã sao chép mã ${code} vào bộ nhớ tạm.`);
      setTimeout(() => {
        if (this.copiedCode() === code) this.copiedCode.set(null);
      }, 2200);
    });
  }

  navigateToHome(): void {
    void this.router.navigate(['/home']);
  }

  formatPrice(price: number): string {
    return this.siteSearch.formatPrice(price);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 2600);
  }
}
