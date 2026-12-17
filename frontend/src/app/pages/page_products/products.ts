import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideCheck,
  LucideChevronUp,
  LucidePhone,
  LucidePlus,
  LucideRotateCcw,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import {
  WidgetProductModal,
  CustomizedItem,
} from '../../widgets/widget_product_modal/modal';
import { CustomerAuthService } from '../../services/customer_auth_service';
import { CustomerOrderService, MenuVariantDto } from '../../services/customer_order_service';
import { CategoryItem, ProductItem, SortOption } from './products.data';

export type { ProductItem, CategoryItem, SortOption };

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isVariantSoldOut(v: MenuVariantDto): boolean {
  return v.maxSellableQty != null && v.maxSellableQty <= 0;
}

@Component({
  selector: 'app-page-products',
  imports: [
    WidgetHeader,
    WidgetLandingFooter,
    WidgetProductModal,
    MediaFrameComponent,
    LucidePlus,
    LucideChevronUp,
    LucidePhone,
    LucideCheck,
    LucideRotateCcw,
  ],
  templateUrl: './products.html',
  styleUrls: ['./products.css', './products.grid.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageProducts implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  // Filter & Sort Signals (100% chạy từ dữ liệu DB thật)
  readonly selectedCategory = signal<string>('all');
  readonly searchQuery = signal<string>('');
  readonly selectedSort = signal<SortOption>('newest');

  // TODO [Middle Drill]: Thêm bộ lọc nhanh "Chỉ hiện sản phẩm còn hàng" (onlyInStock = signal<boolean>(false))
  // - Bước 1: Tạo signal `onlyInStock = signal<boolean>(false)` và hàm `toggleOnlyInStock()`.
  // - Bước 2: Trong `filteredProducts()`, nếu `this.onlyInStock()` là true thì lọc `!p.isSoldOut`.
  // - Bước 3: Cập nhật `hasActiveFilters()` và `resetAllFilters()`, sau đó gắn 1 nút toggle nhỏ trong `products.html`.
  // - Edge case: Khi mọi sản phẩm đều hết hàng hoặc đang tìm kiếm, đảm bảo Empty State hiện nút "Đặt lại bộ lọc".

  // UI Signals
  readonly isLoading = signal<boolean>(true);
  readonly isSwitching = signal<boolean>(false);
  readonly switchTick = signal<number>(0);
  readonly selectedProductForModal = signal<ProductItem | null>(null);
  readonly toastMessage = signal<string | null>(null);
  private switchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly categories = signal<CategoryItem[]>([{ id: 'all', name: 'Tất cả' }]);
  readonly allProducts = signal<ProductItem[]>([]);

  readonly categoryCounts = computed<Record<string, number>>(() => {
    const list = this.allProducts();
    const map: Record<string, number> = { all: list.length };
    for (const p of list) {
      map[p.category] = (map[p.category] ?? 0) + 1;
    }
    return map;
  });

  getCategoryCount(catId: string): number {
    return this.categoryCounts()[catId] ?? 0;
  }

  readonly filteredProducts = computed<ProductItem[]>(() => {
    let list = [...this.allProducts()];
    const cat = this.selectedCategory();
    const query = normalizeText(this.searchQuery());
    const sort = this.selectedSort();

    if (cat !== 'all') {
      list = list.filter((p) => p.category === cat);
    }

    if (query) {
      list = list.filter((p) => normalizeText(p.name).includes(query));
    }

    if (sort === 'newest') {
      list.sort((a, b) => b.productId - a.productId);
    } else if (sort === 'price-asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sort === 'name-asc') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }

    return list;
  });

  readonly hasActiveFilters = computed<boolean>(() => {
    return (
      this.selectedCategory() !== 'all' ||
      this.searchQuery().trim().length > 0 ||
      this.selectedSort() !== 'newest'
    );
  });

  async ngOnInit(): Promise<void> {
    this.destroyRef.onDestroy(() => {
      if (this.switchTimer) {
        clearTimeout(this.switchTimer);
        this.switchTimer = null;
      }
    });
    this.isLoading.set(true);
    try {
      const menu = await this.orderService.getMenu();

      const cats: CategoryItem[] = [
        { id: 'all', name: 'Tất cả' },
        ...menu.categories.map((c) => ({
          id: c.slug || String(c.categoryId),
          name: c.categoryName,
        })),
      ];
      this.categories.set(cats);

      const variantsByProduct = new Map<number, MenuVariantDto[]>();
      for (const v of menu.variants) {
        const list = variantsByProduct.get(v.productId) ?? [];
        list.push(v);
        variantsByProduct.set(v.productId, list);
      }

      const prods: ProductItem[] = menu.products.map((p) => {
        const vars = variantsByProduct.get(p.productId) ?? [];
        const isSoldOut =
          vars.length > 0 ? vars.every(isVariantSoldOut) : !p.isAvailable;
        const defaultVar =
          vars.find((v) => v.isDefault && !isVariantSoldOut(v)) ??
          vars.find((v) => !isVariantSoldOut(v)) ??
          vars.find((v) => v.isDefault) ??
          vars[0];

        return {
          id: String(p.productId),
          productId: p.productId,
          defaultVariantId: defaultVar?.variantId,
          name: p.productName,
          price: defaultVar ? defaultVar.price : p.basePrice,
          image: p.imageUrl || '',
          badge: p.badgeText || (p.isFeatured ? 'Nổi bật' : undefined),
          category: p.categorySlug || String(p.categoryId),
          description: p.description || '',
          isSoldOut,
          variants: vars,
        };
      });
      this.allProducts.set(prods);

      this.route.queryParamMap
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((params) => {
          const qCat = params.get('category') || params.get('cat');
          if (qCat && this.categories().some((c) => c.id === qCat)) {
            this.selectedCategory.set(qCat);
          }
          const qSearch = params.get('q');
          if (qSearch !== null) {
            this.searchQuery.set(qSearch);
          }
        });

      const user = await this.authService.ensureLoaded();
      if (user) {
        await this.orderService.loadCart();
      }
    } catch {
      this.categories.set([{ id: 'all', name: 'Tất cả' }]);
      this.allProducts.set([]);
    } finally {
      this.isLoading.set(false);
    }
  }

  onCategorySelect(catId: string): void {
    const changed = this.selectedCategory() !== catId;
    this.selectedCategory.set(catId);
    this.triggerCatalogRefresh(changed);
  }

  resetAllFilters(): void {
    this.selectedCategory.set('all');
    this.searchQuery.set('');
    this.selectedSort.set('newest');
    this.triggerCatalogRefresh(true);
  }

  private triggerCatalogRefresh(animate = true): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!animate) return;
    if (this.switchTimer) {
      clearTimeout(this.switchTimer);
    }
    this.isSwitching.set(true);
    this.switchTick.update((n) => n + 1);
    this.switchTimer = setTimeout(() => {
      this.isSwitching.set(false);
      this.switchTimer = null;
    }, 170);
  }

  goToDetail(product: ProductItem): void {
    this.router.navigate(['/san-pham', product.id]);
  }

  closeProductModal(): void {
    this.selectedProductForModal.set(null);
  }

  async onQuickAdd(product: ProductItem, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (product.isSoldOut) return;

    // Nếu sản phẩm có từ 2 biến thể trở lên -> mở popup chọn nhanh biến thể thật từ DB
    if (product.variants.length > 1) {
      this.selectedProductForModal.set(product);
      return;
    }

    const user = await this.authService.ensureLoaded();
    if (!user) {
      this.triggerToast('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng!');
      this.router.navigate(['/auth'], { queryParams: { returnUrl: '/san-pham' } });
      return;
    }

    if (!product.defaultVariantId) {
      this.router.navigate(['/san-pham', product.id]);
      return;
    }

    try {
      await this.orderService.addToCart(product.defaultVariantId, 1);
      this.triggerToast(`Đã thêm "${product.name}" vào giỏ hàng!`);
      this.orderService.openCart();
    } catch {
      this.triggerToast('Không thể thêm sản phẩm. Vui lòng thử lại.');
    }
  }

  async onProductCustomized(item: CustomizedItem): Promise<void> {
    const user = await this.authService.ensureLoaded();
    if (!user) {
      this.closeProductModal();
      this.triggerToast('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng!');
      this.router.navigate(['/auth'], { queryParams: { returnUrl: '/san-pham' } });
      return;
    }

    const prod = item.product as ProductItem;
    const variantId =
      item.variantId ??
      prod.variants?.find((v) => v.sizeName.toUpperCase() === item.size.toUpperCase())?.variantId ??
      prod.defaultVariantId;

    if (!variantId) {
      this.closeProductModal();
      this.router.navigate(['/san-pham', prod.id]);
      return;
    }

    try {
      await this.orderService.addToCart(variantId, item.quantity, item.note);
      this.closeProductModal();
      this.triggerToast(`Đã thêm "${item.product.name}" (${item.size}) vào giỏ hàng!`);
      this.orderService.openCart();
    } catch {
      this.triggerToast('Không thể thêm sản phẩm. Vui lòng thử lại.');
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

  formatPrice(price: number): string {
    return price.toLocaleString('vi-VN') + 'đ';
  }
}
