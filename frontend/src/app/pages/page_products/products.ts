import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideCakeSlice,
  LucideCheck,
  LucideChevronDown,
  LucideChevronLeft,
  LucideChevronRight,
  LucideChevronUp,
  LucideCoffee,
  LucideCroissant,
  LucideCupSoda,
  LucideFlame,
  LucideLayoutGrid,
  LucideLeaf,
  LucidePhone,
  LucidePlus,
  LucideRotateCcw,
  LucideSlidersHorizontal,
  LucideSnowflake,
  LucideSparkles,
} from '@lucide/angular';
import gsap from 'gsap';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import {
  WidgetProductModal,
  CustomizedItem,
  ToppingOption,
} from '../../widgets/widget_product_modal/modal';
import { CustomerAuthService } from '../../services/customer_auth_service';
import { CustomerOrderService, MenuVariantDto } from '../../services/customer_order_service';
import {
  CartItem,
  CategoryIconKey,
  CategoryItem,
  PRICE_OPTIONS,
  ProductItem,
  SERVING_OPTIONS,
  STATIC_FALLBACK_PRODUCTS,
} from './products.data';

export type { ProductItem, CategoryIconKey, CategoryItem, CartItem };

@Component({
  selector: 'app-page-products',
  imports: [
    CommonModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    WidgetProductModal,
    LucideSlidersHorizontal,
    LucidePlus,
    LucideChevronDown,
    LucideChevronUp,
    LucideChevronLeft,
    LucideChevronRight,
    LucidePhone,
    LucideCheck,
    LucideRotateCcw,
    LucideFlame,
    LucideSparkles,
    LucideCoffee,
    LucideLeaf,
    LucideSnowflake,
    LucideCroissant,
    LucideCakeSlice,
    LucideCupSoda,
    LucideLayoutGrid,
  ],
  templateUrl: './products.html',
  styleUrls: ['./products.css', './products.grid.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageProducts implements OnInit, AfterViewInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  readonly pageWrapperRef = viewChild.required<ElementRef<HTMLElement>>('pageWrapper');
  readonly gridContainerRef = viewChild<ElementRef<HTMLElement>>('productsGrid');
  readonly categoryTrackRef = viewChild.required<ElementRef<HTMLElement>>('categoryTrack');

  // Filter Signals
  readonly selectedCategory = signal<string>('all');
  readonly selectedPriceRange = signal<'all' | 'under30' | 'from30to45' | 'over45'>('all');
  readonly selectedServing = signal<'all' | 'ice' | 'hot' | 'banchay' | 'moi'>('all');
  readonly selectedSort = signal<'featured' | 'price-asc' | 'price-desc' | 'name-asc'>('featured');

  // UI Signals
  readonly selectedProductForModal = signal<ProductItem | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly categories = signal<CategoryItem[]>([
    { id: 'all', name: 'Tất Cả Thực Đơn', iconKey: 'all' },
  ]);

  readonly allProducts = signal<ProductItem[]>([]);
  private variantsByProduct = new Map<number, MenuVariantDto[]>();

  readonly priceOptions = PRICE_OPTIONS;

  readonly servingOptions = SERVING_OPTIONS;

  private readonly staticFallbackProducts = STATIC_FALLBACK_PRODUCTS;

  readonly categoryCounts = computed(() => {
    const list = this.allProducts();
    const map: Record<string, number> = { all: list.length };
    for (const p of list) {
      map[p.category] = (map[p.category] ?? 0) + 1;
    }
    return map;
  });

  readonly filteredProducts = computed(() => {
    let list = [...this.allProducts()];
    const cat = this.selectedCategory();
    const price = this.selectedPriceRange();
    const serving = this.selectedServing();
    const sort = this.selectedSort();

    if (cat !== 'all') {
      list = list.filter((p) => p.category === cat);
    }

    if (price === 'under30') {
      list = list.filter((p) => p.price < 30000);
    } else if (price === 'from30to45') {
      list = list.filter((p) => p.price >= 30000 && p.price <= 45000);
    } else if (price === 'over45') {
      list = list.filter((p) => p.price > 45000);
    }

    if (serving === 'ice') {
      list = list.filter((p) => p.servingType === 'ice' || p.servingType === 'both');
    } else if (serving === 'hot') {
      list = list.filter((p) => p.servingType === 'hot' || p.servingType === 'both');
    } else if (serving === 'banchay') {
      list = list.filter((p) => p.badge === 'BÁN CHẠY!');
    } else if (serving === 'moi') {
      list = list.filter((p) => p.badge === 'MỚI' || p.badge === 'THỬ NGAY!');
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

  readonly hasActiveFilters = computed(() => {
    return (
      this.selectedCategory() !== 'all' ||
      this.selectedPriceRange() !== 'all' ||
      this.selectedServing() !== 'all'
    );
  });

  private gsapCtx?: gsap.Context;
  private isFirstRender = true;

  constructor(private readonly router: Router) {
    effect(() => {
      const items = this.filteredProducts();
      if (this.isFirstRender) {
        this.isFirstRender = false;
        return;
      }
      if (items.length > 0) {
        requestAnimationFrame(() => {
          const grid = this.gridContainerRef()?.nativeElement;
          if (!grid) return;
          gsap.fromTo(
            grid.querySelectorAll('.catalog-product-card'),
            { y: 16, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.36,
              stagger: 0.03,
              ease: 'power2.out',
              clearProps: 'transform',
            }
          );
        });
      }
    });
  }

  ngAfterViewInit(): void {
    this.gsapCtx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

      tl.from('.gsap-top-reveal', {
        y: 14,
        opacity: 0,
        duration: 0.42,
        stagger: 0.06,
      }).from(
        '.catalog-product-card',
        {
          y: 20,
          opacity: 0,
          duration: 0.45,
          stagger: 0.035,
          clearProps: 'transform',
        },
        '-=0.22'
      );
    }, this.pageWrapperRef().nativeElement);
  }

  ngOnDestroy(): void {
    this.gsapCtx?.revert();
  }

  // Điều khiển cuộn ngang dải danh mục
  scrollCategories(direction: 'left' | 'right'): void {
    const track = this.categoryTrackRef().nativeElement;
    const distance = direction === 'left' ? -280 : 280;
    track.scrollBy({ left: distance, behavior: 'smooth' });
  }

  async ngOnInit(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
      const mapIcon = (slug: string): CategoryIconKey => {
        if (slug.includes('đá xay') || slug.includes('freeze')) return 'snowflake';
        if (slug.includes('phindi') || slug.includes('sáng tạo') || slug.includes('đặc sản')) return 'sparkles';
        if (slug.includes('ca-phe') || slug.includes('cà phê') || slug.includes('phin')) return 'coffee';
        if (slug.includes('trà sữa')) return 'cup';
        if (slug.includes('tra') || slug.includes('trà')) return 'leaf';
        if (slug.includes('banh-mi') || slug.includes('bánh mì')) return 'croissant';
        if (slug.includes('banh') || slug.includes('bánh')) return 'cake';
        if (slug.includes('luu-niem') || slug.includes('combo')) return 'cup';
        return 'coffee';
      };

      const cats: CategoryItem[] = [
        { id: 'all', name: 'Tất Cả Thực Đơn', iconKey: 'all' },
        ...menu.categories.map((c) => ({
          id: c.slug || String(c.categoryId),
          name: c.categoryName,
          iconKey: mapIcon(`${c.categoryName} ${c.slug || ''}`.toLowerCase()),
        })),
      ];
      this.categories.set(cats);

      this.route.queryParamMap.subscribe((params) => {
        const qCat = params.get('category');
        if (qCat && this.categories().some((c) => c.id === qCat)) {
          this.selectedCategory.set(qCat);
        }
      });

      this.variantsByProduct.clear();
      for (const v of menu.variants) {
        const list = this.variantsByProduct.get(v.productId) ?? [];
        list.push(v);
        this.variantsByProduct.set(v.productId, list);
      }

      const prods: ProductItem[] = menu.products.map((p) => {
        const vars = this.variantsByProduct.get(p.productId) ?? [];
        const defVar = vars.find((v) => v.isDefault) ?? vars[0];
        const lowerName = p.productName.toLowerCase();
        const servingType: 'ice' | 'hot' | 'both' = lowerName.includes('nóng')
          ? 'hot'
          : lowerName.includes('đá') || lowerName.includes('freeze') || lowerName.includes('trà')
            ? 'ice'
            : 'both';
        return {
          id: String(p.productId),
          productId: p.productId,
          defaultVariantId: defVar?.variantId,
          name: p.productName,
          brand: 'CÀ PHÊ FIIN',
          price: defVar ? defVar.price : p.basePrice,
          image: p.imageUrl || '/assets/images/hero/slide-01-desktop.webp',
          badge: p.isFeatured ? 'BÁN CHẠY!' : undefined,
          category: p.categorySlug || String(p.categoryId),
          servingType,
          description: p.description || 'Hương vị cà phê Sài Gòn truyền thống.',
        };
      });
      this.allProducts.set(prods);

      const user = await this.authService.ensureLoaded();
      if (user) {
        await this.orderService.loadCart();
      }
    } catch {
      this.allProducts.set(this.staticFallbackProducts);
    }
  }

  onCategorySelect(catId: string): void {
    this.selectedCategory.set(catId);
  }

  onPriceSelect(range: 'all' | 'under30' | 'from30to45' | 'over45'): void {
    this.selectedPriceRange.set(range);
  }

  onServingSelect(serving: 'all' | 'ice' | 'hot' | 'banchay' | 'moi'): void {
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

  resetAllFilters(): void {
    this.selectedCategory.set('all');
    this.selectedPriceRange.set('all');
    this.selectedServing.set('all');
    this.selectedSort.set('featured');
  }

  openProductModal(product: ProductItem, event?: MouseEvent): void {
    if (event) {
      const card = (event.currentTarget as HTMLElement).closest('.catalog-product-card') as HTMLElement;
      if (card) {
        gsap.fromTo(
          card,
          { scale: 0.98 },
          {
            scale: 1,
            duration: 0.18,
            ease: 'back.out(2)',
            onComplete: () => this.router.navigate(['/san-pham', product.id]),
          }
        );
        return;
      }
    }
    this.router.navigate(['/san-pham', product.id]);
  }

  closeProductModal(): void {
    this.selectedProductForModal.set(null);
  }

  async quickAddToCart(product: ProductItem, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const user = await this.authService.ensureLoaded();
    if (!user) {
      this.triggerToast('Vui lòng đăng nhập để thêm món vào giỏ hàng!');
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
      this.triggerToast('Không thể thêm món. Vui lòng thử lại.');
    }
  }

  async onProductCustomized(item: CustomizedItem): Promise<void> {
    const user = await this.authService.ensureLoaded();
    if (!user) {
      this.closeProductModal();
      this.router.navigate(['/auth'], { queryParams: { returnUrl: '/san-pham' } });
      return;
    }
    const prod = item.product as ProductItem;
    const pid = prod.productId ?? Number(prod.id);
    const vars = this.variantsByProduct.get(pid) ?? [];
    const matchedVar =
      vars.find((v) => v.sizeName.toUpperCase() === item.size.toUpperCase()) ?? vars[0];
    if (matchedVar) {
      await this.orderService.addToCart(matchedVar.variantId, item.quantity, item.note);
    }
    this.closeProductModal();
    this.triggerToast(`Đã thêm "${item.product.name}" vào giỏ hàng!`);
    this.orderService.openCart();
  }

  getToppingsText(toppings?: ToppingOption[]): string {
    if (!toppings || toppings.length === 0) return '';
    return toppings.map((t) => t.name).join(', ');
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