import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  LucideArrowRight,
  LucideCheckCircle2,
  LucideCoffee,
  LucidePlus,
  LucideSparkles,
} from '@lucide/angular';
import {
  CmsComponentNode,
  CmsSectionNode,
  resolveCmsMediaUrl,
} from '../../core/cms_builder_schema';
import {
  attachCmsScrollMotion,
  refreshGsapScrollTriggers,
} from '../../core/cms_gsap_motion';
import { Product, Voucher } from '../../pages/page_home/home';
import { WidgetHomeVouchers } from '../widget_home_vouchers/vouchers';
import {
  PairingComboSelection,
  WidgetHomePairing,
} from '../widget_home_pairing/pairing';
import { WidgetLandingNews } from '../widget_landingNews/widget_landingNews';
import { WidgetLandingNewsletter } from '../widget_landingNewsletter/widget_landingNewsletter';

interface MenuTabItem {
  key: string;
  label: string;
}

@Component({
  selector: 'app-widget-cms-block-renderer',
  standalone: true,
  imports: [
    RouterLink,
    LucideArrowRight,
    LucideCheckCircle2,
    LucideCoffee,
    LucidePlus,
    LucideSparkles,
    WidgetHomeVouchers,
    WidgetHomePairing,
    WidgetLandingNews,
    WidgetLandingNewsletter,
  ],
  templateUrl: './cmsBlockRenderer.html',
  styleUrl: './cmsBlockRenderer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetCmsBlockRenderer {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly sections = input.required<CmsSectionNode[]>();
  readonly drinkProducts = input<Product[]>([]);
  readonly pastryProducts = input<Product[]>([]);
  readonly vouchers = input<Voucher[]>([]);
  readonly isPreviewMode = input<boolean>(false);
  readonly selectedSectionId = input<string>('');
  readonly selectedComponentId = input<string>('');

  readonly selectProduct = output<Product>();
  readonly copyVoucher = output<string>();
  readonly addPairingCombo = output<PairingComboSelection>();
  readonly selectPreviewNode = output<{ sectionId: string; componentId?: string }>();

  readonly rendererRoot = viewChild<ElementRef<HTMLElement>>('rendererRoot');

  // Active category tab per PRODUCT_MENU component ID
  readonly activeTabByComponent = signal<Record<string, string>>({});

  readonly visibleSections = computed<CmsSectionNode[]>(() =>
    this.sections().filter((s) => s.isVisible),
  );

  readonly allProducts = computed<Product[]>(() => [
    ...this.drinkProducts(),
    ...this.pastryProducts(),
  ]);

  readonly defaultMenuTabs: readonly MenuTabItem[] = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'ca-phe', label: 'Cà Phê Phin' },
    { key: 'tra', label: 'Trà & Ô Long' },
    { key: 'banh', label: 'Bánh Nóng' },
  ];

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const rootEl = this.rendererRoot()?.nativeElement;
      if (rootEl) {
        attachCmsScrollMotion(rootEl, this.destroyRef);
      }
    });

    effect(() => {
      this.visibleSections();
      if (isPlatformBrowser(this.platformId)) {
        refreshGsapScrollTriggers();
      }
    });
  }

  resolveImage(raw?: string): string {
    return resolveCmsMediaUrl(raw);
  }

  isDarkSection(sec: CmsSectionNode): boolean {
    return (
      sec.settings.surface === 'nau-dam' ||
      sec.settings.surface === 'xanh-dam' ||
      (!!sec.settings.backgroundImage && (sec.settings.overlayOpacity ?? 0) >= 30)
    );
  }

  getActiveMenuTab(componentId: string): string {
    return this.activeTabByComponent()[componentId] || 'ALL';
  }

  setActiveMenuTab(componentId: string, tabKey: string): void {
    this.activeTabByComponent.update((prev) => ({ ...prev, [componentId]: tabKey }));
  }

  getFilteredProducts(comp: CmsComponentNode): Product[] {
    const all = this.allProducts();
    const activeTab = this.getActiveMenuTab(comp.id);
    const presetFilter = (comp.props.categoryFilter || '').trim().toLowerCase();
    const limit = comp.props.limit ?? 8;

    let filtered = all;

    if (presetFilter) {
      filtered = filtered.filter((p) =>
        `${p.category} ${p.name}`.toLowerCase().includes(presetFilter),
      );
    }

    if (activeTab !== 'ALL') {
      const needle = activeTab.toLowerCase();
      filtered = filtered.filter((p) => {
        const hay = `${p.category} ${p.name}`.toLowerCase();
        if (needle === 'ca-phe') return hay.includes('ca-phe') || hay.includes('cà phê') || hay.includes('phin') || hay.includes('bạc xỉu');
        if (needle === 'tra') return hay.includes('tra') || hay.includes('trà') || hay.includes('oolong') || hay.includes('ô long');
        if (needle === 'banh') return hay.includes('banh') || hay.includes('bánh');
        return hay.includes(needle);
      });
    }

    if (comp.props.featuredOnly) {
      const featured = filtered.filter((p) => !!p.badge);
      if (featured.length > 0) filtered = featured;
    }

    return filtered.slice(0, limit);
  }

  onSectionClick(event: MouseEvent, sectionId: string): void {
    if (!this.isPreviewMode()) return;
    event.stopPropagation();
    this.selectPreviewNode.emit({ sectionId });
  }

  onComponentClick(event: MouseEvent, sectionId: string, componentId: string): void {
    if (!this.isPreviewMode()) return;
    event.preventDefault();
    event.stopPropagation();
    this.selectPreviewNode.emit({ sectionId, componentId });
  }

  formatPrice(price: number): string {
    return `${price.toLocaleString('vi-VN')}đ`;
  }
}
