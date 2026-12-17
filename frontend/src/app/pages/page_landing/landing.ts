import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Title, Meta } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  CmsPageBlueprint,
  createStarterSaigonBlueprint,
  parseCmsBlueprintJson,
} from '../../core/cms_builder_schema';
import { applyCmsThemePreset } from '../../core/cms_theme_engine';
import { initCmsPreviewBridge, loadAndApplyPageOverrides } from '../../core/cms_inline_editor';
import { WidgetLandingHeader } from '../../widgets/widget_landingHeader/landingHeader';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { WidgetCmsBlockRenderer } from '../../widgets/widget_cms_block_renderer/cmsBlockRenderer';
import { PairingComboSelection } from '../../widgets/widget_home_pairing/pairing';
import { CmsPublicService } from '../../services/cms_public_service';
import { CustomerOrderService } from '../../services/customer_order_service';
import { CustomerAuthService } from '../../services/customer_auth_service';
import { Product, Voucher } from '../page_home/home';

@Component({
  selector: 'app-page-landing',
  standalone: true,
  imports: [
    WidgetLandingHeader,
    WidgetCmsBlockRenderer,
    WidgetLandingFooter,
  ],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageLanding implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly cmsPublicService = inject(CmsPublicService);
  private readonly orderService = inject(CustomerOrderService);
  private readonly authService = inject(CustomerAuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageWrapper = viewChild<ElementRef<HTMLElement>>('pageWrapper');

  readonly blueprint = signal<CmsPageBlueprint>(createStarterSaigonBlueprint('LANDING'));
  readonly showFooter = signal<boolean>(true);
  readonly isPreviewMode = signal<boolean>(false);
  readonly selectedSectionId = signal<string>('');
  readonly selectedComponentId = signal<string>('');

  readonly drinkProducts = signal<Product[]>([]);
  readonly pastryProducts = signal<Product[]>([]);
  readonly vouchers = signal<Voucher[]>([]);
  readonly toastMessage = signal<string | null>(null);

  constructor() {
    effect(() => {
      const theme = this.blueprint().theme;
      const el = this.pageWrapper()?.nativeElement ?? null;
      if (isPlatformBrowser(this.platformId) && el) {
        applyCmsThemePreset(el, theme);
      }
    });

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const params = new URLSearchParams(window.location.search);
      const preview = params.get('cmsPreview') === '1';
      this.isPreviewMode.set(preview);
      applyCmsThemePreset(this.pageWrapper()?.nativeElement ?? null, this.blueprint().theme);

      if (preview) {
        const onBuilderMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (event.data?.type === 'CMS_APPLY_BLUEPRINT' && event.data?.blueprint) {
            const incoming = event.data.blueprint as CmsPageBlueprint;
            if (incoming.version === 2 && Array.isArray(incoming.sections)) {
              this.blueprint.set(incoming);
            }
          } else if (event.data?.type === 'CMS_HIGHLIGHT_NODE') {
            this.selectedSectionId.set(String(event.data.sectionId || ''));
            this.selectedComponentId.set(String(event.data.componentId || ''));
          }
        };
        window.addEventListener('message', onBuilderMessage);
        this.destroyRef.onDestroy(() => window.removeEventListener('message', onBuilderMessage));
      }
    });
  }

  ngOnInit(): void {
    this.titleService.setTitle('Cà Phê Fiin Sài Gòn - Hương Vị Phin Truyền Thống');

    this.metaService.updateTag({
      name: 'description',
      content: 'Thưởng thức cà phê phin rang mộc Sài Gòn từ 1999 và đặt giao nóng hổi tận tay.',
    });

    void this.loadPublishedBlueprint();
    void this.loadMenuData();
    void this.loadVouchers();
    void loadAndApplyPageOverrides(this.http, 'LANDING');

    initCmsPreviewBridge({
      http: this.http,
      destroyRef: this.destroyRef,
      pageGroup: 'LANDING',
      onReloadSections: () => this.loadPublishedBlueprint(),
      onApplyDraftSections: () => {
        // Blueprint v2 đồng bộ trực tiếp qua thông điệp CMS_APPLY_BLUEPRINT
      },
    });
  }

  onSelectProduct(product: Product): void {
    if (this.isPreviewMode()) return;
    void this.router.navigate(['/san-pham', product.id]);
  }

  onCopyVoucher(code: string): void {
    navigator.clipboard?.writeText(code);
    this.vouchers.update((list) =>
      list.map((v) => (v.code === code ? { ...v, copied: true } : v)),
    );
    this.triggerToast(`Đã sao chép mã ưu đãi: ${code}`);
    setTimeout(() => {
      this.vouchers.update((list) =>
        list.map((v) => (v.code === code ? { ...v, copied: false } : v)),
      );
    }, 2400);
  }

  onPairingComboAdded(combo: PairingComboSelection): void {
    if (this.isPreviewMode()) return;
    void this.router.navigate(['/san-pham']);
    this.triggerToast(`Combo ${combo.food.name} + ${combo.drink.name} đã sẵn sàng trên thực đơn!`);
  }

  onPreviewNodeSelected(selection: { sectionId: string; componentId?: string }): void {
    this.selectedSectionId.set(selection.sectionId);
    this.selectedComponentId.set(selection.componentId || '');
    if (isPlatformBrowser(this.platformId) && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'CMS_SELECT_NODE',
          sectionId: selection.sectionId,
          componentId: selection.componentId || '',
        },
        window.location.origin,
      );
    }
  }

  private async loadPublishedBlueprint(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.cmsPublicService.getStaticPageByCode('CMS_BLUEPRINT_LANDING'),
      );
      if (res.success && res.data?.contentJson) {
        const parsed = parseCmsBlueprintJson(res.data.contentJson, 'LANDING');
        if (parsed && parsed.sections.length > 0) {
          this.blueprint.set(parsed);
          return;
        }
      }
    } catch {
      // Dùng mẫu khởi đầu Sài Gòn nếu Admin chưa xuất bản Blueprint v2
    }
    this.blueprint.set(createStarterSaigonBlueprint('LANDING'));
  }

  private async loadMenuData(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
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
        badge: p.badgeText || (p.isFeatured ? 'BÁN CHẠY' : undefined),
        category: p.categorySlug || String(p.categoryId),
      }));

      const pastries = mapped.filter((p) => {
        const key = `${p.category} ${p.name}`.toLowerCase();
        return key.includes('banh') || key.includes('bánh');
      });
      const drinks = mapped.filter((p) => !pastries.some((x) => x.id === p.id));

      this.drinkProducts.set(drinks);
      this.pastryProducts.set(pastries.slice(0, 4));
    } catch {
      this.drinkProducts.set([]);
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
      this.vouchers.set(
        wallet.availableVouchers.map((v) => ({
          code: v.voucherCode,
          discount:
            v.discountType === 'Percentage'
              ? `GIẢM ${v.discountValue}%`
              : `GIẢM ${v.discountValue.toLocaleString('vi-VN')}đ`,
          condition:
            v.description || `Đơn tối thiểu ${v.minOrderAmount.toLocaleString('vi-VN')}đ`,
        })),
      );
    } catch {
      this.vouchers.set([]);
    }
  }

  private triggerToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 2600);
  }
}
