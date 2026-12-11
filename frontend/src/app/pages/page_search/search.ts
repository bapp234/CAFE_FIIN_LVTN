import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  LucideCheck,
  LucideChevronDown,
  LucideChevronUp,
  LucidePhone,
  LucidePlus,
  LucideRotateCcw,
  LucideSearch,
  LucideX,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import {
  WidgetProductModal,
  CustomizedItem,
} from '../../widgets/widget_product_modal/modal';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { CategoryItem, ProductItem } from '../../entities/entity_product/product';
import { CustomerOrderService } from '../../services/customer_order_service';

@Component({
  selector: 'app-page-search',
  imports: [
    CommonModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    WidgetProductModal,
    MediaFrameComponent,
    LucideSearch,
    LucideX,
    LucidePlus,
    LucideRotateCcw,
    LucideChevronDown,
    LucideChevronUp,
    LucidePhone,
    LucideCheck,
  ],
  templateUrl: './search.html',
  styleUrls: ['./search.css', './search.results.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageSearch implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly orderService = inject(CustomerOrderService);

  readonly searchQuery = signal<string>('');
  readonly selectedCategory = signal<string>('all');
  readonly selectedServing = signal<'all' | 'ice' | 'hot' | 'banchay'>('all');
  readonly selectedSort = signal<'featured' | 'price-asc' | 'price-desc' | 'name-asc'>('featured');

  readonly selectedProductForModal = signal<ProductItem | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly allProducts = signal<ProductItem[]>([]);
  readonly categories = signal<CategoryItem[]>([]);

  readonly matchingProducts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const list = this.allProducts();
    if (!q) {
      return list;
    }
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
    );
  });

  readonly activeCategoriesInResults = computed(() => {
    const list = this.matchingProducts();
    const map = new Map<string, number>();
    for (const p of list) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    return this.categories()
      .filter((c) => c.id === 'all' || (map.get(c.id) || 0) > 0)
      .map((c) => ({
        ...c,
        count: c.id === 'all' ? list.length : map.get(c.id) || 0,
      }));
  });

  readonly filteredResults = computed(() => {
    let list = [...this.matchingProducts()];
    const cat = this.selectedCategory();
    const serving = this.selectedServing();
    const sort = this.selectedSort();

    if (cat !== 'all') {
      list = list.filter((p) => p.category === cat);
    }

    if (serving === 'ice') {
      list = list.filter((p) => p.servingType === 'ice' || p.servingType === 'both');
    } else if (serving === 'hot') {
      list = list.filter((p) => p.servingType === 'hot' || p.servingType === 'both');
    } else if (serving === 'banchay') {
      list = list.filter((p) => p.badge === 'BÁN CHẠY!');
    }

    if (sort === 'price-asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sort === 'name-asc') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }

    return list;
  });

  readonly popularRecommendations = computed(() => {
    return this.allProducts().filter((p) => p.badge === 'BÁN CHẠY!').slice(0, 4);
  });

  ngOnInit(): void {
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const q = params['q'] || '';
        this.searchQuery.set(q);
        this.selectedCategory.set('all');
      });

    void this.loadMenu();
  }

  private async loadMenu(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
      const cats: CategoryItem[] = [
        { id: 'all', name: 'Tất Cả Thực Đơn', icon: '✦' },
        ...menu.categories.map((c) => ({
          id: c.slug || String(c.categoryId),
          name: c.categoryName,
          icon: '•',
        })),
      ];
      this.categories.set(cats);

      const priceMap = new Map<number, number>();
      for (const v of menu.variants) {
        if (v.isDefault || !priceMap.has(v.productId)) {
          priceMap.set(v.productId, v.price);
        }
      }

      const prods: ProductItem[] = menu.products.map((p) => {
        const lowerName = p.productName.toLowerCase();
        const servingType: 'ice' | 'hot' | 'both' = lowerName.includes('nóng')
          ? 'hot'
          : lowerName.includes('đá') || lowerName.includes('freeze') || lowerName.includes('trà')
            ? 'ice'
            : 'both';
        return {
          id: String(p.productId),
          name: p.productName,
          brand: 'CÀ PHÊ FIIN',
          price: priceMap.get(p.productId) ?? p.basePrice,
          image: p.imageUrl || '',
          badge: p.badgeText || (p.isFeatured ? 'BÁN CHẠY!' : undefined),
          category: p.categorySlug || String(p.categoryId),
          servingType,
          description: p.description || '',
        };
      });
      this.allProducts.set(prods);
    } catch {
      this.categories.set([]);
      this.allProducts.set([]);
    }
  }

  onSearchSubmit(newTerm: string): void {
    const q = (newTerm || '').trim();
    this.searchQuery.set(q);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: q || null },
      queryParamsHandling: 'merge',
    });
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: null },
      queryParamsHandling: 'merge',
    });
  }

  setCategory(catId: string): void {
    this.selectedCategory.set(catId);
  }

  setServing(serving: 'all' | 'ice' | 'hot' | 'banchay'): void {
    this.selectedServing.set(serving);
  }

  onSortSelect(e: Event): void {
    const val = (e.target as HTMLSelectElement).value as
      | 'featured'
      | 'price-asc'
      | 'price-desc'
      | 'name-asc';
    this.selectedSort.set(val);
  }

  resetFilters(): void {
    this.selectedCategory.set('all');
    this.selectedServing.set('all');
    this.selectedSort.set('featured');
    this.clearSearch();
  }

  openProductModal(product: ProductItem): void {
    this.router.navigate(['/san-pham', product.id]);
  }

  closeProductModal(): void {
    this.selectedProductForModal.set(null);
  }

  onProductCustomized(item: CustomizedItem): void {
    this.closeProductModal();
    this.router.navigate(['/san-pham', item.product.id]);
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navigateToHome(): void {
    this.router.navigate(['/home']);
  }

  formatPrice(price: number): string {
    return price.toLocaleString('vi-VN') + 'đ';
  }
}
