import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { resolveBackendUrl } from '../../core/api_config';
import { initCmsPreviewBridge, loadAndApplyPageOverrides } from '../../core/cms_inline_editor';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { WidgetHeader } from '../../widgets/widget_header/header';
import {
  WidgetHomeSidebar,
  buildCategoryTreeFromDb,
} from '../../widgets/widget_home_sidebar/sidebar';
import { WidgetHomeHero, HeroSlideItem } from '../../widgets/widget_home_hero/hero';
import { WidgetHomeVouchers } from '../../widgets/widget_home_vouchers/vouchers';
import { WidgetHomeShelf } from '../../widgets/widget_home_shelf/shelf';
import { WidgetProductModal, CustomizedItem } from '../../widgets/widget_product_modal/modal';
import { WidgetHomePairing, PairingComboSelection } from '../../widgets/widget_home_pairing/pairing';
import { WidgetCmsDynamicSection } from '../../widgets/widget_cms_dynamic_section/cms_dynamic_section';
import { CustomerOrderService } from '../../services/customer_order_service';
import { CustomerAuthService } from '../../services/customer_auth_service';
import { CmsPublicService, PublicCmsSectionDto } from '../../services/cms_public_service';

export interface Product {
  id: string;
  name: string;
  brand: string;
  price: number;
  image: string;
  badge?: 'BÁN CHẠY!' | 'THỬ NGAY!' | 'MỚI' | 'GIÁ MỚI' | '-50%' | string;
  category: string;
}

export interface Voucher {
  code: string;
  discount: string;
  condition: string;
  copied?: boolean;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  children?: Category[];
}

export interface CartItem {
  product: Product;
  size: 'S' | 'M' | 'L';
  sugar: string;
  ice: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

@Component({
  selector: 'app-page-home',
  imports: [
    CommonModule,
    WidgetLandingFooter,
    WidgetHeader,
    WidgetHomeSidebar,
    WidgetHomeHero,
    WidgetHomeVouchers,
    WidgetHomeShelf,
    WidgetProductModal,
    WidgetHomePairing,
    WidgetCmsDynamicSection,
  ],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHome implements OnInit {
  private readonly router = inject(Router);
  private readonly orderService = inject(CustomerOrderService);
  private readonly authService = inject(CustomerAuthService);
  private readonly cmsPublicService = inject(CmsPublicService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  readonly homeSectionsLoaded = signal<boolean>(false);
  readonly showHomeSlider = signal<boolean>(true);
  readonly showPairingBanner = signal<boolean>(true);
  readonly showFooter = signal<boolean>(true);
  readonly pairingHeroImage = signal<string>('');
  readonly customHomeSections = signal<PublicCmsSectionDto[]>([]);

  readonly isSidebarOpen = signal<boolean>(true);
  readonly currentSlide = signal<number>(0);

  readonly selectedProduct = signal<Product | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly categories = signal<Category[]>([]);
  readonly vouchers = signal<Voucher[]>([]);
  readonly phinProducts = signal<Product[]>([]);
  readonly pastryProducts = signal<Product[]>([]);
  readonly heroSlides = signal<HeroSlideItem[]>([]);

  ngOnInit(): void {
    void this.loadDynamicHomeSections();
    void this.loadMenuData();
    void this.loadVouchers();
    void loadAndApplyPageOverrides(this.http, 'HOME');

    initCmsPreviewBridge({
      http: this.http,
      destroyRef: this.destroyRef,
      pageGroup: 'HOME',
      onReloadSections: () => this.loadDynamicHomeSections(),
      onApplyDraftSections: (all) => {
        const home = (all as PublicCmsSectionDto[])
          .filter((s) => s.pageGroup === 'HOME' && s.isVisible)
          .sort((a, b) => a.displayOrder - b.displayOrder);
        this.showHomeSlider.set(home.some((s) => s.placementCode === 'HOME_SLIDER'));
        const pairingSec = home.find((s) => s.placementCode === 'HOME_PAIRING_BANNER');
        this.showPairingBanner.set(!!pairingSec);
        this.pairingHeroImage.set(
          pairingSec?.imageUrl ? resolveBackendUrl(pairingSec.imageUrl) : '',
        );
        this.customHomeSections.set(
          home.filter(
            (s) => s.placementCode !== 'HOME_SLIDER' && s.placementCode !== 'HOME_PAIRING_BANNER',
          ),
        );
        this.showFooter.set(
          (all as PublicCmsSectionDto[]).some((s) => s.placementCode === 'GLOBAL_FOOTER' && s.isVisible),
        );
      },
    });
  }

  private async loadMenuData(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
      this.categories.set(buildCategoryTreeFromDb(menu.categories));

      const variantsMap = new Map<number, number>();
      for (const v of menu.variants) {
        if (v.isDefault || !variantsMap.has(v.productId)) {
          variantsMap.set(v.productId, v.price);
        }
      }

      const mapped: Product[] = menu.products.map((p) => ({
        id: String(p.productId),
        name: p.productName,
        brand: 'CÀ PHÊ FIIN',
        price: variantsMap.get(p.productId) ?? p.basePrice,
        image: p.imageUrl || '',
        badge: p.badgeText || (p.isFeatured ? 'BÁN CHẠY!' : undefined),
        category: p.categorySlug || String(p.categoryId),
      }));

      const pastries = mapped.filter((p) => {
        const key = `${p.category} ${p.name}`.toLowerCase();
        return key.includes('banh') || key.includes('bánh');
      });
      const drinks = mapped.filter((p) => !pastries.some((x) => x.id === p.id));

      this.phinProducts.set(drinks.slice(0, 8));
      this.pastryProducts.set(pastries.slice(0, 4));
    } catch {
      this.categories.set([]);
      this.phinProducts.set([]);
      this.pastryProducts.set([]);
    }
  }

  private async loadVouchers(): Promise<void> {
    try {
      const user = await this.authService.ensureLoaded();
      if (!user) {
        this.vouchers.set([]);
        return;
      }
      const wallet = await this.orderService.loadVoucherWallet();
      const mapped: Voucher[] = wallet.availableVouchers.map((v) => ({
        code: v.voucherCode,
        discount:
          v.discountType === 'Percentage'
            ? `GIẢM ${v.discountValue}%`
            : `GIẢM ${v.discountValue.toLocaleString('vi-VN')}đ`,
        condition:
          v.description || `Đơn tối thiểu ${v.minOrderAmount.toLocaleString('vi-VN')}đ`,
      }));
      this.vouchers.set(mapped);
    } catch {
      this.vouchers.set([]);
    }
  }

  private async loadDynamicHomeSections(): Promise<void> {
    try {
      const [homeRes, globalRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getPageSections('HOME')),
        firstValueFrom(this.cmsPublicService.getPageSections('GLOBAL')),
      ]);

      if (homeRes.success && Array.isArray(homeRes.data)) {
        const list = homeRes.data;

        const sliderSec = list.find((s) => s.placementCode === 'HOME_SLIDER');
        this.showHomeSlider.set(!!sliderSec);
        if (sliderSec?.banners?.length) {
          this.heroSlides.set(
            sliderSec.banners.map((b) => ({
              title: b.title,
              subtitle: b.subtitle || '',
              desc: b.description || '',
              image: b.imageUrl ? resolveBackendUrl(b.imageUrl) : '',
              link: b.targetUrl || undefined,
            })),
          );
        } else {
          this.heroSlides.set([]);
        }

        const pairingSec = list.find((s) => s.placementCode === 'HOME_PAIRING_BANNER');
        this.showPairingBanner.set(!!pairingSec);
        const pairingImg = pairingSec?.banners?.[0]?.imageUrl || pairingSec?.imageUrl || '';
        this.pairingHeroImage.set(pairingImg ? resolveBackendUrl(pairingImg) : '');

        this.customHomeSections.set(
          list.filter(
            (s) =>
              s.placementCode !== 'HOME_SLIDER' &&
              s.placementCode !== 'HOME_PAIRING_BANNER',
          ),
        );
      } else {
        this.heroSlides.set([]);
        this.pairingHeroImage.set('');
        this.customHomeSections.set([]);
      }

      if (globalRes.success && Array.isArray(globalRes.data)) {
        this.showFooter.set(globalRes.data.some((s) => s.placementCode === 'GLOBAL_FOOTER'));
      }
    } catch {
      this.heroSlides.set([]);
      this.pairingHeroImage.set('');
      this.customHomeSections.set([]);
    } finally {
      this.homeSectionsLoaded.set(true);
    }
  }

  toggleSidebar(): void { this.isSidebarOpen.update((v) => !v); }

  nextSlide(): void {
    const len = this.heroSlides().length;
    if (len === 0) return;
    this.currentSlide.update((i) => (i + 1) % len);
  }

  prevSlide(): void {
    const len = this.heroSlides().length;
    if (len === 0) return;
    this.currentSlide.update((i) => (i - 1 + len) % len);
  }

  goToSlide(index: number): void { this.currentSlide.set(index); }

  onHeroSlideClick(index: number): void {
    const product = this.phinProducts()[index] ?? this.phinProducts()[0];
    if (product) {
      this.openProductModal(product);
    }
  }

  copyVoucher(code: string): void {
    navigator.clipboard?.writeText(code);
    this.vouchers.update((list) => list.map((v) => (v.code === code ? { ...v, copied: true } : v)));
    this.triggerToast(`Đã sao chép mã: ${code}`);
    setTimeout(() => {
      this.vouchers.update((list) => list.map((v) => (v.code === code ? { ...v, copied: false } : v)));
    }, 2500);
  }

  openProductModal(product: Product): void {
    this.router.navigate(['/san-pham', product.id]);
  }
  closeProductModal(): void { this.selectedProduct.set(null); }

  onProductCustomized(item: CustomizedItem): void {
    this.closeProductModal();
    this.router.navigate(['/san-pham', item.product.id]);
  }

  scrollToTop(): void { window.scrollTo({ top: 0, behavior: 'smooth' }); }

  private triggerToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 2800);
  }

  formatPrice(price: number): string {
    return price.toLocaleString('vi-VN') + 'đ';
  }

  onPairingComboAdded(combo: PairingComboSelection): void {
    this.router.navigate(['/san-pham']);
    this.triggerToast(`Combo ${combo.food.name} + ${combo.drink.name} có sẵn trên Thực đơn!`);
  }
}
