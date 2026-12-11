import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideChevronLeft,
  LucideChevronRight,
  LucideMinus,
  LucidePlus,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { ProductItem } from '../../entities/entity_product/product';
import { CustomerAuthService } from '../../services/customer_auth_service';
import {
  CustomerOrderService,
  MenuProductDto,
  MenuToppingDto,
  MenuVariantDto,
} from '../../services/customer_order_service';

const RECENTLY_VIEWED_STORAGE_KEY = 'fiin_recently_viewed_ids';

@Component({
  selector: 'app-page-product-detail',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    MediaFrameComponent,
    LucideChevronLeft,
    LucideChevronRight,
    LucideMinus,
    LucidePlus,
  ],
  templateUrl: './productDetail.html',
  styleUrls: ['./productDetail.css', './productDetail.sections.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageProductDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  readonly isLoading = signal<boolean>(true);
  readonly currentVariants = signal<MenuVariantDto[]>([]);
  readonly availableToppings = signal<MenuToppingDto[]>([]);
  readonly selectedToppingIds = signal<number[]>([]);
  readonly currentProduct = signal<ProductItem | null>(null);
  readonly selectedVariantId = signal<number | null>(null);
  readonly selectedSize = signal<string>('Size M');
  readonly selectedSugar = signal<string>('100%');
  readonly selectedIce = signal<string>('100%');
  readonly customNote = signal<string>('');
  readonly quantity = signal<number>(1);
  readonly activeImageIndex = signal<number>(0);
  readonly toastMessage = signal<string | null>(null);

  readonly isDrinkProduct = computed(() => {
    const p = this.currentProduct();
    if (!p) return false;
    const text = `${p.categoryName || ''} ${p.name || ''}`.toLowerCase();
    return !text.includes('bánh') && !text.includes('banh');
  });

  readonly relatedProducts = signal<ProductItem[]>([]);
  readonly pastryProducts = signal<ProductItem[]>([]);
  readonly recentlyViewed = signal<ProductItem[]>([]);

  readonly categoryName = computed(() => {
    return this.currentProduct()?.categoryName || 'Thực Đơn';
  });

  readonly galleryImages = computed(() => {
    const p = this.currentProduct();
    if (!p) return [];
    if (p.galleryImages && p.galleryImages.length > 0) {
      return p.galleryImages;
    }
    return p.image ? [p.image] : [];
  });

  readonly activeImage = computed(() => {
    const list = this.galleryImages();
    const idx = this.activeImageIndex();
    return list[idx] ?? list[0] ?? this.currentProduct()?.image ?? '';
  });

  readonly activeSku = computed(() => {
    const variants = this.currentVariants();
    const vid = this.selectedVariantId();
    const matched = variants.find((v) => v.variantId === vid) ?? variants[0];
    return matched?.sku || this.currentProduct()?.sku || '';
  });

  readonly selectedToppingsTotal = computed(() => {
    const ids = this.selectedToppingIds();
    return this.availableToppings()
      .filter((t) => ids.includes(t.toppingId))
      .reduce((sum, t) => sum + Number(t.price || 0), 0);
  });

  readonly unitPrice = computed(() => {
    const p = this.currentProduct();
    if (!p) return 0;
    const variants = this.currentVariants();
    const vid = this.selectedVariantId();
    const matched = variants.find((v) => v.variantId === vid) ?? variants[0];
    const base = matched && (matched.price > 0) ? matched.price : p.price;
    return base + this.selectedToppingsTotal();
  });

  readonly totalPrice = computed(() => {
    return this.unitPrice() * this.quantity();
  });

  readonly cartCount = computed(() => this.orderService.cartCount());
  readonly cartTotal = computed(() => this.orderService.cartSubtotal());
  readonly cartItems = computed(() => this.orderService.cartItems());

  constructor() {
    const sub = this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      void this.loadProduct(id);
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  private mapMenuProduct(
    p: MenuProductDto,
    variants: MenuVariantDto[],
  ): ProductItem {
    const prodVars = variants.filter((v) => v.productId === p.productId);
    const defVar = prodVars.find((v) => v.isDefault) ?? prodVars[0];
    const fullDesc = [
      p.marketingSubtitle,
      p.description,
      p.tastingNotes ? `Hương vị: ${p.tastingNotes}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      id: String(p.productId),
      name: p.productName,
      brand: 'CÀ PHÊ FIIN',
      price: defVar && defVar.price > 0 ? defVar.price : p.basePrice,
      image: p.imageUrl || '',
      galleryImages:
        p.galleryImages && p.galleryImages.length > 0 ? p.galleryImages : undefined,
      badge: p.badgeText || (p.isFeatured ? 'BÁN CHẠY!' : undefined),
      category: p.categorySlug || String(p.categoryId),
      categoryName: p.categoryName,
      sku: defVar?.sku || '',
      inStock: p.isAvailable,
      servingType: 'both',
      description: p.description || '',
      detailedDescription: fullDesc || p.description || '',
    };
  }

  private async loadProduct(id: string): Promise<void> {
    this.isLoading.set(true);
    this.currentVariants.set([]);
    this.currentProduct.set(null);
    this.relatedProducts.set([]);
    this.pastryProducts.set([]);
    this.recentlyViewed.set([]);

    try {
      const menu = await this.orderService.getMenu();
      const numId = Number(id);
      const dbProd = menu.products.find(
        (p) => p.productId === numId || p.productSlug === id
      );
      if (!dbProd) {
        return;
      }

      const variants = menu.variants.filter((v) => v.productId === dbProd.productId);
      this.currentVariants.set(variants);
      this.availableToppings.set(menu.toppings ?? []);
      this.selectedToppingIds.set([]);
      const mapped = this.mapMenuProduct(dbProd, menu.variants);
      this.currentProduct.set(mapped);

      const defVar = variants.find((v) => v.isDefault) ?? variants[0];
      this.selectedVariantId.set(defVar?.variantId ?? null);
      this.selectedSize.set(defVar?.sizeName || 'Tiêu chuẩn');
      this.selectedSugar.set('100%');
      this.selectedIce.set('100%');
      this.customNote.set('');
      this.quantity.set(1);
      this.activeImageIndex.set(0);

      const allMapped = menu.products.map((p) => this.mapMenuProduct(p, menu.variants));
      const sameCategory = allMapped.filter(
        (p) => p.id !== mapped.id && p.category === mapped.category
      );
      this.relatedProducts.set(sameCategory.slice(0, 5));

      const pastries = allMapped.filter((p) => {
        const key = `${p.category} ${p.name}`.toLowerCase();
        return p.id !== mapped.id && (key.includes('banh') || key.includes('bánh'));
      });
      this.pastryProducts.set(pastries.slice(0, 6));

      this.trackAndLoadRecentlyViewed(mapped.id, allMapped);

      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      this.currentProduct.set(null);
    } finally {
      this.isLoading.set(false);
    }
  }

  private trackAndLoadRecentlyViewed(currentId: string, allItems: ProductItem[]): void {
    if (typeof localStorage === 'undefined') {
      this.recentlyViewed.set([]);
      return;
    }
    try {
      const stored = localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY);
      let ids: string[] = stored ? JSON.parse(stored) : [];
      ids = [currentId, ...ids.filter((i) => i !== currentId)].slice(0, 8);
      localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(ids));

      const mapById = new Map(allItems.map((item) => [item.id, item]));
      const list = ids
        .filter((i) => i !== currentId)
        .map((i) => mapById.get(i))
        .filter((p): p is ProductItem => !!p)
        .slice(0, 4);

      this.recentlyViewed.set(list);
    } catch {
      this.recentlyViewed.set([]);
    }
  }

  selectVariant(v: MenuVariantDto): void {
    this.selectedVariantId.set(v.variantId);
    this.selectedSize.set(v.sizeName);
  }

  toggleTopping(toppingId: number): void {
    this.selectedToppingIds.update((list) =>
      list.includes(toppingId) ? list.filter((id) => id !== toppingId) : [...list, toppingId],
    );
  }

  isToppingSelected(toppingId: number): boolean {
    return this.selectedToppingIds().includes(toppingId);
  }

  selectSugar(sugar: string): void {
    this.selectedSugar.set(sugar);
  }

  selectIce(ice: string): void {
    this.selectedIce.set(ice);
  }

  incrementQuantity(): void {
    this.quantity.update((q) => Math.min(q + 1, 99));
  }

  decrementQuantity(): void {
    this.quantity.update((q) => Math.max(q - 1, 1));
  }

  selectGalleryImage(index: number): void {
    this.activeImageIndex.set(index);
  }

  prevGalleryImage(): void {
    const total = this.galleryImages().length;
    if (total <= 1) return;
    this.activeImageIndex.update((cur) => (cur - 1 + total) % total);
  }

  nextGalleryImage(): void {
    const total = this.galleryImages().length;
    if (total <= 1) return;
    this.activeImageIndex.update((cur) => (cur + 1) % total);
  }

  async addToCart(): Promise<boolean> {
    const prod = this.currentProduct();
    if (!prod) return false;

    const user = await this.authService.ensureLoaded();
    if (!user) {
      await this.router.navigate(['/auth'], { queryParams: { returnUrl: this.router.url } });
      return false;
    }

    const vid = this.selectedVariantId();
    const variants = this.currentVariants();
    const matchedVar = variants.find((v) => v.variantId === vid) ?? variants[0];

    if (!matchedVar) {
      this.showToast('Không tìm thấy phiên bản kích cỡ của món.');
      return false;
    }

    const noteParts: string[] = [];
    if (this.isDrinkProduct()) {
      noteParts.push(`Đường: ${this.selectedSugar()}, Đá: ${this.selectedIce()}`);
      const chosenToppings = this.availableToppings()
        .filter((t) => this.selectedToppingIds().includes(t.toppingId))
        .map((t) => t.toppingName);
      if (chosenToppings.length > 0) {
        noteParts.push(`Topping: ${chosenToppings.join(', ')}`);
      }
    }
    if (this.customNote().trim()) {
      noteParts.push(this.customNote().trim());
    }
    const note = noteParts.join(' · ') || undefined;

    await this.orderService.addToCart(matchedVar.variantId, this.quantity(), note);
    await this.orderService.loadCart();

    this.showToast(
      `Đã thêm ${this.quantity()}x ${prod.name} (${matchedVar.sizeName}) vào giỏ!`
    );
    this.orderService.openCart();
    return true;
  }

  async buyNow(): Promise<void> {
    const added = await this.addToCart();
    if (!added) {
      return;
    }

    const created = await this.orderService.placeOrder('OnlineDelivery');
    await this.orderService.loadMyOrders();
    this.showToast(`Đặt hàng thành công! Mã đơn: ${created.orderCode}`);
    await this.router.navigate(['/tai-khoan'], { queryParams: { tab: 'orders' } });
  }

  async quickAdd(product: ProductItem, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const user = await this.authService.ensureLoaded();
    if (!user) {
      await this.router.navigate(['/auth'], { queryParams: { returnUrl: this.router.url } });
      return;
    }

    try {
      const menu = await this.orderService.getMenu();
      const prodId = Number(product.id);
      const prodVariants = menu.variants.filter((v) => v.productId === prodId);
      const targetVar = prodVariants.find((v) => v.isDefault) ?? prodVariants[0];

      if (!targetVar) {
        this.showToast('Không tìm thấy phiên bản kích cỡ của món.');
        return;
      }

      await this.orderService.addToCart(targetVar.variantId, 1);
      await this.orderService.loadCart();
      this.showToast(`Đã thêm ${product.name} vào giỏ hàng!`);
    } catch {
      this.showToast('Không thể thêm món. Vui lòng thử lại.');
    }
  }

  openProductDetail(productId: string): void {
    void this.router.navigate(['/san-pham', productId]);
  }

  showToast(message: string): void {
    this.toastMessage.set(message);
    setTimeout(() => {
      this.toastMessage.set(null);
    }, 2800);
  }

  formatPrice(price: number): string {
    return price.toLocaleString('vi-VN') + 'đ';
  }
}
