import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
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
import type { CartItem, Category, Product, Voucher } from './home_models';

export type { CartItem, Category, Product, Voucher } from './home_models';

export interface HomeMobileQuickTab {
  id: string;
  label: string;
  sectionId: string | null;
}

const BUILT_IN_HOME_CODES = new Set([
  'HOME_SLIDER',
  'HOME_VOUCHERS',
  'HOME_SHELF_COFFEE',
  'HOME_PAIRING_BANNER',
  'HOME_SHELF_TEA',
  'HOME_SHELF_COMBO',
]);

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
  readonly showVouchers = signal<boolean>(true);
  readonly showCoffeeShelf = signal<boolean>(true);
  readonly coffeeShelfTitle = signal<string>('MỘT CHẤT PHIN TỪ 2016');
  readonly showPairingBanner = signal<boolean>(true);
  readonly pairingTitle = signal<string>('GÓC ĐIỂM TÂM SÀI GÒN');
  readonly pairingSubtitle = signal<string>(
    'Ghép bất kỳ 1 ly nước lẻ + 1 bánh ngọt — Tự động giảm ngay 10.000đ trong giỏ hàng',
  );
  readonly showTeaShelf = signal<boolean>(true);
  readonly teaShelfTitle = signal<string>('TRÀ SỮA & TRÀ TRÁI CÂY TƯƠI MÁT');
  readonly showComboShelf = signal<boolean>(true);
  readonly comboShelfTitle = signal<string>('COMBO BỮA SÁNG & TIẾT KIỆM');
  readonly showFooter = signal<boolean>(true);
  readonly pairingHeroImage = signal<string>('');
  readonly customHomeSections = signal<PublicCmsSectionDto[]>([]);

  readonly isDesktopViewport = signal<boolean>(
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );
  readonly isSidebarOpen = signal<boolean>(
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );
  readonly activeMobileTab = signal<string>('all');
  readonly currentSlide = signal<number>(0);

  readonly selectedProduct = signal<Product | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly categories = signal<Category[]>([]);
  private readonly cmsVouchers = signal<Voucher[]>([]);
  private readonly walletVouchers = signal<Voucher[]>([]);
  private readonly copiedVoucherCode = signal<string | null>(null);
  private readonly defaultVariantByProductId = new Map<number, number>();

  readonly vouchers = computed<Voucher[]>(() => {
    const copiedCode = this.copiedVoucherCode();
    const seen = new Set<string>();
    const merged: Voucher[] = [];

    for (const item of [...this.walletVouchers(), ...this.cmsVouchers()]) {
      const key = item.code.trim().toUpperCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push({ ...item, copied: copiedCode === item.code });
    }
    return merged;
  });

  readonly phinProducts = signal<Product[]>([]);
  readonly pastryProducts = signal<Product[]>([]);
  readonly teaProducts = signal<Product[]>([]);
  readonly comboProducts = signal<Product[]>([]);
  readonly heroSlides = signal<HeroSlideItem[]>([]);

  /** Thanh tab danh mục nhanh ghim cố định trên mobile/tablet giống thanh lọc trang Thực đơn */
  readonly mobileQuickTabs = computed<HomeMobileQuickTab[]>(() => {
    const tabs: HomeMobileQuickTab[] = [{ id: 'all', label: 'Tất cả', sectionId: null }];
    if (this.showCoffeeShelf()) {
      tabs.push({ id: 'ca-phe', label: 'Cà phê', sectionId: 'ca-phe' });
    }
    if (this.showPairingBanner()) {
      tabs.push({ id: 'banh-mi-que', label: 'Điểm tâm', sectionId: 'banh-mi-que' });
    }
    if (this.showTeaShelf() && this.teaProducts().length > 0) {
      tabs.push({ id: 'tra-trai-cay', label: 'Trà', sectionId: 'tra-trai-cay' });
    }
    if (this.showComboShelf() && this.comboProducts().length > 0) {
      tabs.push({ id: 'combo-uu-dai', label: 'Combo', sectionId: 'combo-uu-dai' });
    }
    return tabs;
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      const mq = window.matchMedia('(min-width: 1024px)');
      const onViewportChange = (ev: MediaQueryListEvent) => {
        this.isDesktopViewport.set(ev.matches);
        this.isSidebarOpen.set(ev.matches);
      };
      mq.addEventListener('change', onViewportChange);
      this.destroyRef.onDestroy(() => mq.removeEventListener('change', onViewportChange));
    }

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
        this.applyHomeSections(home);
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

      const variantsPriceMap = new Map<number, number>();
      this.defaultVariantByProductId.clear();
      for (const v of menu.variants) {
        if (v.isDefault || !variantsPriceMap.has(v.productId)) {
          variantsPriceMap.set(v.productId, v.price);
          this.defaultVariantByProductId.set(v.productId, v.variantId);
        }
      }

      const toCard = (p: (typeof menu.products)[number]): Product => ({
        id: String(p.productId),
        name: p.productName,
        brand: 'CÀ PHÊ FIIN',
        price: variantsPriceMap.get(p.productId) ?? p.basePrice,
        image: p.imageUrl ? resolveBackendUrl(p.imageUrl) : '',
        badge: p.badgeText || (p.isFeatured ? 'BÁN CHẠY!' : undefined),
        category: p.categorySlug || String(p.categoryId),
      });

      const isCombo = (p: (typeof menu.products)[number]) =>
        (p.productType || '').toUpperCase() === 'COMBO' || p.categoryId === 6;

      const isPastry = (p: (typeof menu.products)[number]) => {
        if (isCombo(p)) return false;
        if (p.categoryId === 5) return true;
        const key = `${p.categorySlug} ${p.productName}`.toLowerCase();
        return key.includes('banh') || key.includes('bánh');
      };

      const coffees = menu.products.filter((p) => !isCombo(p) && p.categoryId === 1).map(toCard);
      const teas = menu.products
        .filter((p) => !isCombo(p) && (p.categoryId === 2 || p.categoryId === 3))
        .map(toCard);
      const pastries = menu.products.filter(isPastry).map(toCard);
      const combos = menu.products.filter(isCombo).map(toCard);

      this.phinProducts.set(coffees.slice(0, 8));
      this.pastryProducts.set(pastries.slice(0, 4));
      this.teaProducts.set(teas.slice(0, 8));
      this.comboProducts.set(combos.slice(0, 4));
    } catch {
      this.categories.set([]);
      this.phinProducts.set([]);
      this.pastryProducts.set([]);
      this.teaProducts.set([]);
      this.comboProducts.set([]);
    }
  }

  private async loadVouchers(): Promise<void> {
    try {
      const user = await this.authService.ensureLoaded();
      if (!user) {
        this.walletVouchers.set([]);
        return;
      }
      const wallet = await this.orderService.loadVoucherWallet();
      const mapped: Voucher[] = wallet.availableVouchers.map((v) => {
        const isPercent = (v.discountType || '').toLowerCase().startsWith('percent');
        return {
          code: v.voucherCode,
          discount: isPercent
            ? `GIẢM ${v.discountValue}%`
            : `GIẢM ${v.discountValue.toLocaleString('vi-VN')}đ`,
          condition:
            v.description || `Đơn tối thiểu ${v.minOrderAmount.toLocaleString('vi-VN')}đ`,
        };
      });
      this.walletVouchers.set(mapped);
    } catch {
      this.walletVouchers.set([]);
    }
  }

  private applyHomeSections(list: PublicCmsSectionDto[]): void {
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

    const voucherSec = list.find((s) => s.placementCode === 'HOME_VOUCHERS');
    this.showVouchers.set(!!voucherSec);
    if (voucherSec?.banners?.length) {
      this.cmsVouchers.set(
        voucherSec.banners.map((b) => ({
          code: (b.contentText || b.title || '').trim(),
          discount: (b.subtitle || 'ƯU ĐÃI').trim(),
          condition: (b.description || voucherSec.subtitle || 'Áp dụng tại Cà Phê Fiin').trim(),
        })),
      );
    } else {
      this.cmsVouchers.set([]);
    }

    const coffeeSec = list.find((s) => s.placementCode === 'HOME_SHELF_COFFEE');
    this.showCoffeeShelf.set(!!coffeeSec);
    if (coffeeSec?.title?.trim()) {
      this.coffeeShelfTitle.set(coffeeSec.title.trim());
    }

    const pairingSec = list.find((s) => s.placementCode === 'HOME_PAIRING_BANNER');
    this.showPairingBanner.set(!!pairingSec);
    if (pairingSec?.title?.trim()) {
      this.pairingTitle.set(pairingSec.title.trim());
    }
    if (pairingSec?.subtitle?.trim()) {
      this.pairingSubtitle.set(pairingSec.subtitle.trim());
    }
    const pairingImg = pairingSec?.banners?.[0]?.imageUrl || pairingSec?.imageUrl || '';
    this.pairingHeroImage.set(pairingImg ? resolveBackendUrl(pairingImg) : '');

    const teaSec = list.find((s) => s.placementCode === 'HOME_SHELF_TEA');
    this.showTeaShelf.set(!!teaSec);
    if (teaSec?.title?.trim()) {
      this.teaShelfTitle.set(teaSec.title.trim());
    }

    const comboSec = list.find((s) => s.placementCode === 'HOME_SHELF_COMBO');
    this.showComboShelf.set(!!comboSec);
    if (comboSec?.title?.trim()) {
      this.comboShelfTitle.set(comboSec.title.trim());
    }

    this.customHomeSections.set(
      list.filter((s) => !BUILT_IN_HOME_CODES.has(s.placementCode)),
    );
  }

  private async loadDynamicHomeSections(): Promise<void> {
    try {
      const [homeRes, globalRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getPageSections('HOME')),
        firstValueFrom(this.cmsPublicService.getPageSections('GLOBAL')),
      ]);

      if (homeRes.success && Array.isArray(homeRes.data)) {
        this.applyHomeSections(homeRes.data);
      } else {
        this.heroSlides.set([]);
        this.cmsVouchers.set([]);
        this.pairingHeroImage.set('');
        this.customHomeSections.set([]);
      }

      if (globalRes.success && Array.isArray(globalRes.data)) {
        this.showFooter.set(globalRes.data.some((s) => s.placementCode === 'GLOBAL_FOOTER'));
      }
    } catch {
      this.heroSlides.set([]);
      this.cmsVouchers.set([]);
      this.pairingHeroImage.set('');
      this.customHomeSections.set([]);
    } finally {
      this.homeSectionsLoaded.set(true);
    }
  }

  toggleSidebar(): void { this.isSidebarOpen.update((v) => !v); }

  onMobileQuickTabSelect(tab: HomeMobileQuickTab): void {
    this.activeMobileTab.set(tab.id);
    if (!this.isDesktopViewport() && this.isSidebarOpen()) {
      this.isSidebarOpen.set(false);
    }
    if (typeof window === 'undefined') return;
    if (!tab.sectionId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.getElementById(tab.sectionId);
    if (!target) return;
    const stickyChrome = document.querySelector('.home-sticky-chrome');
    const offset = (stickyChrome?.getBoundingClientRect().height ?? 136) + 12;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
    window.scrollTo({ top, behavior: 'smooth' });
  }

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
    const slide = this.heroSlides()[index];
    if (slide?.link?.startsWith('/')) {
      void this.router.navigateByUrl(slide.link);
      return;
    }
    const product = this.phinProducts()[index] ?? this.phinProducts()[0];
    if (product) {
      this.openProductModal(product);
    }
  }

  copyVoucher(code: string): void {
    navigator.clipboard?.writeText(code);
    this.copiedVoucherCode.set(code);
    this.triggerToast(`Đã sao chép mã: ${code}`);
    setTimeout(() => {
      if (this.copiedVoucherCode() === code) {
        this.copiedVoucherCode.set(null);
      }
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

  async onPairingComboAdded(combo: PairingComboSelection): Promise<void> {
    const foodVariantId = this.defaultVariantByProductId.get(Number(combo.food.id));
    const drinkVariantId = this.defaultVariantByProductId.get(Number(combo.drink.id));
    if (foodVariantId && drinkVariantId) {
      try {
        await this.orderService.addToCart(drinkVariantId, 1, 'Ghép Điểm Tâm Sài Gòn (-10.000đ)');
        await this.orderService.addToCart(foodVariantId, 1, 'Ghép Điểm Tâm Sài Gòn (-10.000đ)');
        this.orderService.openCart();
        this.triggerToast(`Đã thêm ${combo.drink.name} + ${combo.food.name} (giảm 10.000đ)`);
        return;
      } catch {
        // Khách chưa đăng nhập hoặc hết phiên -> chuyển sang trang Thực đơn
      }
    }
    void this.router.navigate(['/san-pham']);
    this.triggerToast(`Combo ${combo.food.name} + ${combo.drink.name} có sẵn trên Thực đơn!`);
  }
}
