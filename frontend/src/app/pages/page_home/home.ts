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
  DEFAULT_CATEGORY_TREE,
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
  readonly pairingHeroImage = signal<string>('/assets/images/newsletter/fiin-newsletter.png');
  readonly customHomeSections = signal<PublicCmsSectionDto[]>([]);

  readonly isSidebarOpen = signal<boolean>(true);
  readonly currentSlide = signal<number>(0);

  readonly selectedProduct = signal<Product | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly categories: Category[] = DEFAULT_CATEGORY_TREE;

  readonly vouchers = signal<Voucher[]>([
    { code: 'BIGORDER20%', discount: 'GIẢM 20%', condition: 'Giảm 20% cho hóa đơn từ 8 triệu' },
    { code: 'BIGORDER15%', discount: 'GIẢM 15%', condition: 'Giảm 15% cho hóa đơn từ 5 triệu' },
    { code: 'BIGORDER10%', discount: 'GIẢM 10%', condition: 'Giảm 10% cho hóa đơn từ 2.5 triệu' },
    { code: 'BIGORDER5%', discount: 'GIẢM 5%', condition: 'Giảm 5% cho hóa đơn từ 1 triệu' },
  ]);

  readonly phinProducts: Product[] = [
    { id: 'p1', name: 'Phin Sữa Đá', brand: 'CÀ PHÊ FIIN', price: 29000, image: '/assets/images/hero/slide-01-desktop.webp', badge: 'BÁN CHẠY!', category: 'ca-phe' },
    { id: 'p2', name: 'Phin Đen Đá', brand: 'CÀ PHÊ FIIN', price: 29000, image: '/assets/images/hero/slide-02-desktop.webp', badge: 'BÁN CHẠY!', category: 'ca-phe' },
    { id: 'p3', name: 'Bạc Xỉu Đá', brand: 'CÀ PHÊ FIIN', price: 29000, image: '/assets/images/hero/slide-03-desktop.webp', badge: 'THỬ NGAY!', category: 'ca-phe' },
    { id: 'p4', name: 'Phin Sữa Nóng', brand: 'CÀ PHÊ FIIN', price: 29000, image: '/assets/images/hero/slide-01-desktop.webp', category: 'ca-phe' },
    { id: 'p5', name: 'Phin Đen Nóng', brand: 'CÀ PHÊ FIIN', price: 29000, image: '/assets/images/hero/slide-02-desktop.webp', category: 'ca-phe' },
  ];

  readonly memoryBanner = {
    badge: 'Mới',
    sub: 'BÁNH MÌ QUE',
    title: 'CHẤM',
    desc: 'SỮA ĐẶC, PHIN SỮA NÓNG, BẠC XỈU NÓNG',
    image: '/assets/images/newsletter/fiin-newsletter.png',
  };

  readonly pastryProducts: Product[] = [
    { id: 'm1', name: 'Bánh Mì Que Chấm Sữa', brand: 'HIGHLANDS COFFEE', price: 14000, image: '/assets/images/newsletter/fiin-newsletter.png', badge: 'MỚI', category: 'banh-mi-que' },
    { id: 'm2', name: 'Bánh Mì Que Pate Truyền Thống', brand: 'HIGHLANDS COFFEE', price: 19000, image: '/assets/images/hero/slide-03-desktop.webp', badge: 'BÁN CHẠY!', category: 'banh-mi-que' },
  ];

  readonly heroSlides = signal<HeroSlideItem[]>([
    { title: 'MỘT CHẤT PHIN TỪ 1999', subtitle: 'PHIN SỮA ĐÁ', desc: 'Hương vị cà phê đậm đà kết hợp cùng sữa đặc béo ngậy truyền thống.', image: '/assets/images/hero/slide-01-desktop.webp' },
    { title: 'HƯƠNG VỊ VỢT XƯA', subtitle: 'BẠC XỈU BA TẦNG', desc: 'Nét tinh tế giao thoa giữa văn hoá cà phê Sài Gòn và phong cách hiện đại.', image: '/assets/images/hero/slide-02-desktop.webp', link: '/uu-dai' },
    { title: 'ĐẬM ĐÀ NGUYÊN BẢN', subtitle: 'PHIN ĐEN ĐÁ', desc: 'Nguyên chất vị đắng mộc mạc của hạt Robusta & Arabica chọn lọc.', image: '/assets/images/hero/slide-03-desktop.webp' },
  ]);

  ngOnInit(): void {
    void this.loadDynamicHomeSections();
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
        if (pairingSec?.imageUrl) {
          this.pairingHeroImage.set(resolveBackendUrl(pairingSec.imageUrl));
        }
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

  private async loadDynamicHomeSections(): Promise<void> {
    try {
      const [homeRes, globalRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getPageSections('HOME')),
        firstValueFrom(this.cmsPublicService.getPageSections('GLOBAL')),
      ]);

      if (homeRes.success && homeRes.data) {
        const list = homeRes.data;
        this.homeSectionsLoaded.set(true);

        const sliderSec = list.find((s) => s.placementCode === 'HOME_SLIDER');
        this.showHomeSlider.set(!!sliderSec);
        if (sliderSec?.banners?.length) {
          this.heroSlides.set(
            sliderSec.banners.map((b) => ({
              title: b.title,
              subtitle: b.subtitle || '',
              desc: b.description || '',
              image: resolveBackendUrl(b.imageUrl || '/assets/images/hero/slide-01-desktop.webp'),
              link: b.targetUrl || undefined,
            })),
          );
        }

        const pairingSec = list.find((s) => s.placementCode === 'HOME_PAIRING_BANNER');
        this.showPairingBanner.set(!!pairingSec);
        const pairingImg = pairingSec?.banners?.[0]?.imageUrl || pairingSec?.imageUrl;
        if (pairingImg) {
          this.pairingHeroImage.set(resolveBackendUrl(pairingImg));
        }

        this.customHomeSections.set(
          list.filter(
            (s) =>
              s.placementCode !== 'HOME_SLIDER' &&
              s.placementCode !== 'HOME_PAIRING_BANNER',
          ),
        );
      }

      if (globalRes.success && globalRes.data) {
        this.showFooter.set(globalRes.data.some((s) => s.placementCode === 'GLOBAL_FOOTER'));
      }
    } catch {
      // Giữ cấu hình mặc định nếu API chưa sẵn sàng
    }
  }

  toggleSidebar(): void { this.isSidebarOpen.update((v) => !v); }
  nextSlide(): void { this.currentSlide.update((i) => (i + 1) % this.heroSlides().length); }
  prevSlide(): void { this.currentSlide.update((i) => (i - 1 + this.heroSlides().length) % this.heroSlides().length); }
  goToSlide(index: number): void { this.currentSlide.set(index); }

  onHeroSlideClick(index: number): void {
    const heroProductMap: Record<number, Product> = {
      0: this.phinProducts[0], // Phin Sữa Đá
      1: this.phinProducts[2], // Bạc Xỉu Đá
      2: this.phinProducts[1], // Phin Đen Đá
    };
    const product = heroProductMap[index] ?? this.phinProducts[0];
    this.openProductModal(product);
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