import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
  OnInit,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  LucideArrowRight,
  LucideArrowUpRight,
  LucideCheck,
  LucideCoffee,
  LucideMapPin,
  LucidePhone,
  LucideReceipt,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { WidgetLandingHeader } from '../../widgets/widget_landingHeader/landingHeader';
import { WidgetDiaryBook3d } from '../../widgets/widget_diary_book_3d/diaryBook3d';
import { resolveBackendUrl } from '../../core/api_config';
import {
  CmsPublicService,
  PublicCmsArticleListItemDto,
  PublicCmsSectionDto,
} from '../../services/cms_public_service';
import { AppLoaderService } from '../../services/app_loader_service';
import { CustomerAuthService } from '../../services/customer_auth_service';
import { CustomerOrderService } from '../../services/customer_order_service';
import {
  CMS_DIARY_BOOK_PAGE_CODE,
  DEFAULT_DIARY_BOOK_CONFIG,
  DiaryBookConfig,
  cloneDiaryBookConfig,
  parseDiaryBookJson,
} from '../../entities/diary_book_models';
import {
  LANDING_V2_BRANCHES_MOCK,
  LANDING_V2_COMBO_DRINKS_MOCK,
  LANDING_V2_COMBO_PASTRIES_MOCK,
  LANDING_V2_HERO_MEDIA_MOCK,
  LANDING_V2_JOURNAL_HIGHLIGHTS_MOCK,
  LANDING_V2_ROAST_METRICS_MOCK,
  LANDING_V2_SIGNATURES_MOCK,
} from '../../entities/landing_v2_mock';

export type SignatureFilterTag = 'ALL' | 'PHIN' | 'DAC_SAN' | 'SANG_TAO';
export type LandingNewsFilter = 'MIXED' | 'FEATURED' | 'LATEST';

export interface LandingNewsItem {
  readonly articleId: number;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly categoryName: string;
  readonly thumbnailUrl: string;
  readonly authorName: string;
  readonly readTimeMinutes: number;
  readonly isFeatured: boolean;
  readonly dateLabel: string;
}

export interface RealComboOption {
  readonly id: string;
  readonly productId: number;
  readonly variantId: number;
  readonly categoryId: number;
  readonly sku: string;
  readonly name: string;
  readonly shortNote: string;
  readonly price: number;
  readonly image: string;
}

export interface ComboDrinkCategoryTab {
  readonly categoryId: number;
  readonly label: string;
}

export interface ComboReceiptSummary {
  readonly subtotal: number;
  readonly discountAmount: number;
  readonly finalTotal: number;
  readonly stampLabel: string;
}

export interface LiveShopStatus {
  readonly isOpen: boolean;
  readonly isClosingSoon: boolean;
  readonly badgeText: string;
  readonly hoursText: string;
}

export interface SlideRailItem {
  readonly index: number;
  readonly number: string;
  readonly label: string;
  readonly labelKey: string;
  readonly anchorId: string;
}

const SLIDE_RAIL: readonly SlideRailItem[] = [
  { index: 0, number: '01', label: 'Trang bìa 10 năm', labelKey: 'slide-0', anchorId: 'section-1' },
  { index: 1, number: '02', label: 'Hành trình 2016–2026', labelKey: 'slide-1', anchorId: 'about-title' },
  { index: 2, number: '03', label: 'Tin tức nổi bật', labelKey: 'slide-2', anchorId: 'journal-title' },
  { index: 3, number: '04', label: 'Sáu ly phin thập kỷ', labelKey: 'slide-3', anchorId: 'signature-title' },
  { index: 4, number: '05', label: 'Ưu đãi bữa sáng', labelKey: 'slide-4', anchorId: 'newsletter-title' },
  { index: 5, number: '06', label: 'Chi nhánh & Liên hệ', labelKey: 'slide-5', anchorId: 'branches-title' },
];

@Component({
  selector: 'app-page-landing-v2',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    WidgetLandingHeader,
    WidgetDiaryBook3d,
    LucideArrowRight,
    LucideArrowUpRight,
    LucideCheck,
    LucideCoffee,
    LucideMapPin,
    LucidePhone,
    LucideReceipt,
  ],
  templateUrl: './landingV2.html',
  styleUrl: './landingV2.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageLandingV2 implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ngZone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly cmsPublicService = inject(CmsPublicService);
  private readonly orderService = inject(CustomerOrderService);
  private readonly customerAuth = inject(CustomerAuthService);
  private readonly appLoader = inject(AppLoaderService);

  readonly pageRoot = viewChild<ElementRef<HTMLElement>>('pageRoot');
  readonly diaryBook3dRef = viewChild(WidgetDiaryBook3d);

  // Dữ liệu cuốn sổ Nhật ký 3D lấy động từ CMS (CmsStaticPages -> CMS_DIARY_BOOK)
  readonly diaryBook = signal<DiaryBookConfig>(cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG));
  readonly diaryPages = computed(() => this.diaryBook().pages);

  // Dữ liệu Tin tức Mới & Nổi bật từ CMS (CmsPlacements.LANDING_FEATURED_NEWS + CmsArticles.IsFeatured)
  readonly newsSectionVisible = signal<boolean>(true);
  readonly newsSectionTitle = signal<string>('Tạp chí & Câu chuyện nổi bật');
  readonly newsSectionSubtitle = signal<string>(
    'Cập nhật tin mới nhất và những bài viết được đánh dấu nổi bật từ hệ thống CMS Cà Phê Fiin.',
  );
  readonly newsSectionCtaLabel = signal<string>('Xem tất cả tin tức');
  readonly newsSectionCtaLink = signal<string>('/tin-tuc');
  readonly newsFilter = signal<LandingNewsFilter>('MIXED');
  readonly newsLoading = signal<boolean>(true);
  readonly featuredArticles = signal<LandingNewsItem[]>([]);
  readonly latestArticles = signal<LandingNewsItem[]>([]);

  readonly displayNewsItems = computed<LandingNewsItem[]>(() => {
    const mode = this.newsFilter();
    const featured = this.featuredArticles();
    const latest = this.latestArticles();

    if (mode === 'FEATURED') {
      return featured.slice(0, 4);
    }
    if (mode === 'LATEST') {
      return latest.slice(0, 4);
    }

    // Chế độ mặc định: ưu tiên bài Nổi bật mới nhất làm tiêu điểm, bổ sung tin Mới nhất (không trùng)
    const merged: LandingNewsItem[] = [];
    const seen = new Set<number>();
    for (const item of [...featured, ...latest]) {
      if (seen.has(item.articleId)) continue;
      seen.add(item.articleId);
      merged.push(item);
      if (merged.length >= 4) break;
    }
    return merged;
  });

  readonly leadNewsItem = computed<LandingNewsItem | null>(() => this.displayNewsItems()[0] ?? null);
  readonly sideNewsItems = computed<LandingNewsItem[]>(() => this.displayNewsItems().slice(1, 4));

  // Dữ liệu mock tầng FSD entities cho các slide còn lại
  readonly slideRail = SLIDE_RAIL;
  readonly heroMedia = LANDING_V2_HERO_MEDIA_MOCK;
  readonly roastMetrics = LANDING_V2_ROAST_METRICS_MOCK;
  readonly allSignatures = LANDING_V2_SIGNATURES_MOCK.map((item) => ({
    ...item,
    image: resolveBackendUrl(item.image),
  }));
  readonly realBranches = signal<
    Array<{ code: string; name: string; address: string; phone: string; isMain: boolean }>
  >(
    LANDING_V2_BRANCHES_MOCK.map((b, idx) => ({
      code: b.code,
      name: b.name,
      address: b.address,
      phone: b.phone,
      isMain: idx === 0,
    })),
  );

  // Dữ liệu THẬT từ Storefront Menu API cho Slide 05 (Ghép Cặp Nước + Bánh giảm 10.000đ)
  readonly comboMenuLoaded = signal(false);
  readonly comboDrinkCategories = signal<ComboDrinkCategoryTab[]>([
    { categoryId: 1, label: 'Cà Phê' },
  ]);
  readonly activeComboDrinkCatId = signal<number>(1);
  readonly allRealDrinks = signal<RealComboOption[]>(
    LANDING_V2_COMBO_DRINKS_MOCK.map((d, idx) => ({
      id: d.id,
      productId: 0,
      variantId: 0,
      categoryId: 1,
      sku: d.sku,
      name: d.name,
      shortNote: d.shortNote,
      price: d.price,
      image: resolveBackendUrl(
        ['/assets/images/products/cf-sua.png', '/assets/images/products/cf-den.png', '/assets/images/products/cf-kemuoi.png'][idx % 3],
      ),
    })),
  );
  readonly allRealPastries = signal<RealComboOption[]>(
    LANDING_V2_COMBO_PASTRIES_MOCK.map((p, idx) => ({
      id: p.id,
      productId: 0,
      variantId: 0,
      categoryId: 5,
      sku: p.sku,
      name: p.name,
      shortNote: p.shortNote,
      price: p.price,
      image: resolveBackendUrl(
        ['/assets/images/products/sp-b-flan.png', '/assets/images/products/sp-bm-que.png', '/assets/images/products/sp-b-crois.png'][idx % 3],
      ),
    })),
  );
  readonly pastryPageOffset = signal<number>(0);
  readonly isAddingCombo = signal(false);
  readonly comboFeedback = signal<string | null>(null);

  readonly visibleComboDrinks = computed<RealComboOption[]>(() => {
    const catId = this.activeComboDrinkCatId();
    const list = this.allRealDrinks().filter((d) => d.categoryId === catId);
    return (list.length > 0 ? list : this.allRealDrinks()).slice(0, 3);
  });

  readonly visibleComboPastries = computed<RealComboOption[]>(() => {
    const all = this.allRealPastries();
    if (all.length <= 3) return all;
    const start = this.pastryPageOffset() % all.length;
    const slice: RealComboOption[] = [];
    for (let i = 0; i < 3; i++) {
      slice.push(all[(start + i) % all.length]);
    }
    return slice;
  });

  // Trạng thái sân khấu trình diễn 1 khung duy nhất (Angular Signals)
  readonly activeSlideIndex = signal(0);
  readonly activeMilestoneIndex = signal(0);
  readonly activeFilter = signal<SignatureFilterTag>('ALL');
  readonly selectedDrinkId = signal<string>(LANDING_V2_COMBO_DRINKS_MOCK[0].id);
  readonly selectedPastryId = signal<string>(LANDING_V2_COMBO_PASTRIES_MOCK[0].id);
  readonly currentTime = signal(new Date());

  private masterTrigger: ScrollTrigger | null = null;
  private slideLabelProgress: number[] = [0, 0.14, 0.56, 0.7, 0.88, 1];
  private diarySegmentStart = 0.14;
  private diarySegmentEnd = 0.54;

  readonly activeMilestone = computed(() => {
    const pages = this.diaryPages();
    const idx = Math.max(0, Math.min(pages.length - 1, this.activeMilestoneIndex()));
    return pages[idx] ?? pages[0];
  });

  readonly selectedDrink = computed<RealComboOption>(() => {
    const all = this.allRealDrinks();
    return all.find((d) => d.id === this.selectedDrinkId()) ?? this.visibleComboDrinks()[0] ?? all[0];
  });

  readonly selectedPastry = computed<RealComboOption>(() => {
    const all = this.allRealPastries();
    return (
      all.find((p) => p.id === this.selectedPastryId()) ?? this.visibleComboPastries()[0] ?? all[0]
    );
  });

  /** Khớp 100% logic ưu đãi ghép cặp tự chọn phía Server (dbo.sp_CUST_PlaceOrder: -10.000đ/cặp Nước lẻ + Bánh lẻ) */
  readonly comboReceipt = computed<ComboReceiptSummary>(() => {
    const safePrice = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);
    const drink = this.selectedDrink();
    const pastry = this.selectedPastry();
    const subtotal = safePrice(drink?.price ?? 0) + safePrice(pastry?.price ?? 0);
    const discountAmount = subtotal > 0 ? Math.min(subtotal, 10_000) : 0;
    const finalTotal = Math.max(0, subtotal - discountAmount);

    return {
      subtotal,
      discountAmount,
      finalTotal,
      stampLabel: 'GIẢM 10K / CẶP',
    };
  });

  readonly shopStatus = computed<LiveShopStatus>(() => {
    const pad = (n: number): string => String(n).padStart(2, '0');
    const hoursText = `${pad(this.heroMedia.openHour)}:${pad(this.heroMedia.openMinute)} – ${pad(this.heroMedia.closeHour)}:${pad(this.heroMedia.closeMinute)}`;

    const now = this.currentTime();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const openMin = this.heroMedia.openHour * 60 + this.heroMedia.openMinute;
    const closeMin = this.heroMedia.closeHour * 60 + this.heroMedia.closeMinute;

    if (nowMin < openMin || nowMin >= closeMin) {
      return {
        isOpen: false,
        isClosingSoon: false,
        badgeText: 'HẸN 06:30 SÁNG MAI',
        hoursText,
      };
    }

    if (nowMin >= closeMin - 30) {
      return {
        isOpen: true,
        isClosingSoon: true,
        badgeText: 'SẮP ĐÓNG QUẦY',
        hoursText,
      };
    }

    return {
      isOpen: true,
      isClosingSoon: false,
      badgeText: 'ĐANG PHA PHIN',
      hoursText,
    };
  });

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;

      const clockTimer = window.setInterval(() => {
        this.currentTime.set(new Date());
      }, 60_000);

      // Chuyển hướng các nút anchor trên <app-widget-landing-header> thẳng tới Slide tương ứng
      const onAnchorClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a[href^="#"]') as HTMLAnchorElement | null;
        if (!anchor) return;
        const hash = anchor.getAttribute('href')?.slice(1);
        if (!hash) return;
        const matched = this.slideRail.find((s) => s.anchorId === hash);
        if (matched && this.masterTrigger) {
          event.preventDefault();
          this.goToSlide(matched.index);
        }
      };
      document.addEventListener('click', onAnchorClick);

      const animCleanup = this.ngZone.runOutsideAngular(() => this.initSingleStageCinemaDeck());

      this.destroyRef.onDestroy(() => {
        window.clearInterval(clockTimer);
        document.removeEventListener('click', onAnchorClick);
        animCleanup?.();
      });
    });
  }

  ngOnInit(): void {
    this.titleService.setTitle('Cà Phê Fiin · Tri Ân 10 Năm (2016 – 2026)');
    this.metaService.updateTag({
      name: 'description',
      content:
        'Trình diễn tương tác toàn màn hình kỷ niệm 10 năm Cà Phê Fiin Sài Gòn (2016 – 2026) với GSAP và Three.js.',
    });
    void this.preloadLandingExperience();
  }

  /**
   * Preload thật toàn bộ dữ liệu + font + ảnh trọng yếu trong lúc Mẫu 1 (Phin Nhỏ Giọt) hiển thị
   * để khi vén màn lên, Landing Page mượt 60fps ngay lập tức không giật lag hay nhảy ảnh.
   */
  private async preloadLandingExperience(): Promise<void> {
    this.appLoader.setProgress(24, 'Đang tải phông chữ & ảnh nhận diện...');

    const criticalImages = [
      this.heroMedia.coverIllustration,
      this.heroMedia.roasteryBackdrop,
      ...this.allSignatures.map((s) => s.image),
    ];

    const fontsReady =
      isPlatformBrowser(this.platformId) && document.fonts?.ready
        ? Promise.race([
            document.fonts.ready.then(() => undefined),
            new Promise<void>((r) => setTimeout(r, 800)),
          ])
        : Promise.resolve();

    await Promise.allSettled([
      fontsReady,
      this.appLoader.preloadImages(criticalImages, 1500),
    ]);

    this.appLoader.setProgress(62, 'Đang tải Sổ Nhật Ký 3D, Tin tức & Thực đơn...');

    await Promise.allSettled([
      this.loadDiaryBookFromCms(),
      this.loadLandingNewsFromCms(),
      this.loadRealComboMenu(),
      this.loadRealBranches(),
    ]);

    this.appLoader.setProgress(92, 'Đang hoàn tất sân khấu 10 năm...');
    // Chờ thêm 1 nhịp ảnh trang đầu cuốn sổ 3D nếu vừa lấy từ CMS
    const firstDiaryImg = this.diaryBook().pages[0]?.imageUrl;
    if (firstDiaryImg) {
      await this.appLoader.preloadImages([resolveBackendUrl(firstDiaryImg)], 500);
    }

    this.appLoader.completeOverlay('Sẵn sàng thưởng thức vị phin!');
  }

  private async loadRealBranches(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsPublicService.getFooterData());
      if (res?.success && Array.isArray(res.data?.branches) && res.data.branches.length > 0) {
        this.realBranches.set(
          res.data.branches.map((b, idx) => ({
            code: b.branchCode || `CN-0${idx + 1}`,
            name: b.branchName,
            address: b.address || 'TP. Hồ Chí Minh',
            phone: b.phoneNumber || '028 3822 1975',
            isMain: idx === 0 || (b.branchCode || '').toUpperCase() === 'CN-Q1',
          })),
        );
      }
    } catch {
      // Giữ danh sách dự phòng nếu chưa kết nối được Backend
    }
  }

  private async loadRealComboMenu(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
      const defaultVariantByProduct = new Map<
        number,
        { variantId: number; variantName: string; sku: string; price: number }
      >();

      for (const v of menu.variants) {
        if (v.isDefault || !defaultVariantByProduct.has(v.productId)) {
          defaultVariantByProduct.set(v.productId, {
            variantId: v.variantId,
            variantName: v.sizeName || 'Tiêu chuẩn',
            sku: v.sku || `SP-${v.productId}`,
            price: v.price,
          });
        }
      }

      const drinks: RealComboOption[] = [];
      const pastries: RealComboOption[] = [];

      for (const p of menu.products) {
        if (!p.isAvailable) continue;
        if ((p.productType || '').toUpperCase() === 'COMBO') continue;
        const variant = defaultVariantByProduct.get(p.productId);
        if (!variant || variant.price <= 0) continue;

        const option: RealComboOption = {
          id: `prod-${p.productId}`,
          productId: p.productId,
          variantId: variant.variantId,
          categoryId: p.categoryId,
          sku: variant.sku,
          name: p.productName,
          shortNote: `${variant.variantName}${p.description ? ' · ' + p.description.slice(0, 42) : ''}`,
          price: variant.price,
          image: p.imageUrl ? resolveBackendUrl(p.imageUrl) : '',
        };

        if (p.categoryId === 5) {
          pastries.push(option);
        } else if (p.categoryId >= 1 && p.categoryId <= 4) {
          drinks.push(option);
        }
      }

      if (drinks.length > 0) {
        this.allRealDrinks.set(drinks);
        const catIds = new Set(drinks.map((d) => d.categoryId));
        const tabs: ComboDrinkCategoryTab[] = menu.categories
          .filter((c) => catIds.has(c.categoryId))
          .map((c) => ({ categoryId: c.categoryId, label: c.categoryName }));
        if (tabs.length > 0) {
          this.comboDrinkCategories.set(tabs);
          this.activeComboDrinkCatId.set(tabs[0].categoryId);
        }
        const firstDrink = drinks.find((d) => d.categoryId === this.activeComboDrinkCatId()) ?? drinks[0];
        this.selectedDrinkId.set(firstDrink.id);
      }

      if (pastries.length > 0) {
        this.allRealPastries.set(pastries);
        this.selectedPastryId.set(pastries[0].id);
      }

      this.comboMenuLoaded.set(true);
    } catch {
      // Giữ danh sách dự phòng nếu chưa kết nối được Backend
    }
  }

  selectComboDrinkCategory(categoryId: number): void {
    this.activeComboDrinkCatId.set(categoryId);
    const first = this.allRealDrinks().find((d) => d.categoryId === categoryId);
    if (first) {
      this.selectedDrinkId.set(first.id);
    }
    this.comboFeedback.set(null);
  }

  cyclePastries(): void {
    const total = this.allRealPastries().length;
    if (total <= 3) return;
    this.pastryPageOffset.update((v) => (v + 3) % total);
  }

  async addSelectedComboToCart(): Promise<void> {
    const drink = this.selectedDrink();
    const pastry = this.selectedPastry();
    if (!drink || !pastry) return;

    if (!this.customerAuth.isAuthenticated()) {
      void this.router.navigate(['/dang-nhap'], {
        queryParams: { returnUrl: '/gioi-thieu' },
      });
      return;
    }

    if (drink.variantId <= 0 || pastry.variantId <= 0) {
      void this.router.navigate(['/san-pham']);
      return;
    }

    this.isAddingCombo.set(true);
    this.comboFeedback.set(null);
    try {
      await this.orderService.addToCart(drink.variantId, 1);
      await this.orderService.addToCart(pastry.variantId, 1);
      this.comboFeedback.set('Đã thêm 2 món vào giỏ · Tự động giảm 10.000đ!');
      this.orderService.openCart();
    } catch {
      this.comboFeedback.set('Không thêm được vào giỏ lúc này. Vui lòng thử lại.');
    } finally {
      this.isAddingCombo.set(false);
    }
  }

  setNewsFilter(mode: LandingNewsFilter): void {
    this.newsFilter.set(mode);
  }

  private async loadLandingNewsFromCms(): Promise<void> {
    this.newsLoading.set(true);
    try {
      const [sectionsRes, featuredRes, latestRes] = await Promise.all([
        firstValueFrom(this.cmsPublicService.getPageSections('LANDING')).catch(() => null),
        firstValueFrom(
          this.cmsPublicService.getArticles({ isFeatured: true, page: 1, pageSize: 4 }),
        ).catch(() => null),
        firstValueFrom(this.cmsPublicService.getArticles({ page: 1, pageSize: 6 })).catch(() => null),
      ]);

      if (sectionsRes?.success && Array.isArray(sectionsRes.data)) {
        const newsSection: PublicCmsSectionDto | undefined = sectionsRes.data.find(
          (s) => s.placementCode === 'LANDING_FEATURED_NEWS',
        );
        if (newsSection) {
          this.newsSectionVisible.set(Boolean(newsSection.isVisible));
          if (newsSection.title?.trim()) this.newsSectionTitle.set(newsSection.title.trim());
          if (newsSection.description?.trim() || newsSection.subtitle?.trim()) {
            this.newsSectionSubtitle.set(
              (newsSection.description || newsSection.subtitle || '').trim(),
            );
          }
          if (newsSection.ctaLabel?.trim()) this.newsSectionCtaLabel.set(newsSection.ctaLabel.trim());
          if (newsSection.ctaLink?.trim()) this.newsSectionCtaLink.set(newsSection.ctaLink.trim());
        }
      }

      if (featuredRes?.success && Array.isArray(featuredRes.data?.items)) {
        this.featuredArticles.set(featuredRes.data.items.map((a) => this.mapArticleDto(a)));
      }
      if (latestRes?.success && Array.isArray(latestRes.data?.items)) {
        this.latestArticles.set(latestRes.data.items.map((a) => this.mapArticleDto(a)));
      }
    } finally {
      this.newsLoading.set(false);
    }
  }

  private mapArticleDto(a: PublicCmsArticleListItemDto): LandingNewsItem {
    const rawDate = a.publishedAt || a.createdAt;
    let dateLabel = 'Mới đăng';
    if (rawDate) {
      const d = new Date(rawDate);
      if (!Number.isNaN(d.getTime())) {
        dateLabel = d.toLocaleDateString('vi-VN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
      }
    }

    return {
      articleId: a.articleId,
      slug: a.slug,
      title: a.title,
      summary: a.summary || '',
      categoryName: (a.categoryName || 'Tin tức').toUpperCase(),
      thumbnailUrl: a.thumbnailUrl ? resolveBackendUrl(a.thumbnailUrl) : '',
      authorName: a.authorName || 'Ban Biên Tập Fiin',
      readTimeMinutes: Math.max(1, a.readTimeMinutes || 3),
      isFeatured: Boolean(a.isFeatured),
      dateLabel,
    };
  }

  private async loadDiaryBookFromCms(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.cmsPublicService.getStaticPageByCode(CMS_DIARY_BOOK_PAGE_CODE),
      );
      if (res?.success && res.data?.contentJson) {
        this.diaryBook.set(parseDiaryBookJson(res.data.contentJson));
      }
    } catch {
      // Giữ cấu hình mặc định nếu Backend chưa khởi chạy hoặc mất mạng
    }
  }

  setFilter(tag: SignatureFilterTag): void {
    this.activeFilter.set(tag);
  }

  isSignatureHighlighted(tag: 'PHIN' | 'DAC_SAN' | 'SANG_TAO'): boolean {
    const active = this.activeFilter();
    return active === 'ALL' || active === tag;
  }

  /** Chỉ giữ GPU render slide hiện tại và 2 slide kế cận để chống lag trên laptop 8 GB RAM */
  isSlideVisible(index: number): boolean {
    return Math.abs(this.activeSlideIndex() - index) <= 1;
  }

  goToDiaryPage(pageIndex: number): void {
    const total = Math.max(1, this.diaryPages().length);
    const clamped = Math.max(0, Math.min(total - 1, pageIndex));
    this.activeMilestoneIndex.set(clamped);

    if (isPlatformBrowser(this.platformId) && this.masterTrigger) {
      const ratio = total > 1 ? clamped / (total - 1) : 0;
      const progress = this.diarySegmentStart + (this.diarySegmentEnd - this.diarySegmentStart) * ratio;
      const targetY =
        this.masterTrigger.start +
        (this.masterTrigger.end - this.masterTrigger.start) * progress;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  }

  onDiaryBookPageChange(pageIndex: number): void {
    const total = Math.max(1, this.diaryPages().length);
    const clamped = Math.max(0, Math.min(total - 1, pageIndex));
    this.activeMilestoneIndex.set(clamped);

    // Khi người dùng tự cầm tay lật sổ: đồng bộ ngay vị trí cuộn (instant) để tránh smooth-scroll kéo ngược sổ gây nhảy lặp
    if (isPlatformBrowser(this.platformId) && this.masterTrigger) {
      const ratio = total > 1 ? clamped / (total - 1) : 0;
      const progress =
        this.diarySegmentStart + (this.diarySegmentEnd - this.diarySegmentStart) * ratio;
      const targetY =
        this.masterTrigger.start +
        (this.masterTrigger.end - this.masterTrigger.start) * progress;
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
    }
  }

  selectDrink(id: string): void {
    this.selectedDrinkId.set(id);
    this.comboFeedback.set(null);
  }

  selectPastry(id: string): void {
    this.selectedPastryId.set(id);
    this.comboFeedback.set(null);
  }

  goToSlide(slideIndex: number): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const clamped = Math.max(0, Math.min(this.slideRail.length - 1, slideIndex));

    if (this.masterTrigger) {
      const progress = this.slideLabelProgress[clamped] ?? 0;
      const targetY =
        this.masterTrigger.start +
        (this.masterTrigger.end - this.masterTrigger.start) * progress;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
      return;
    }

    const slide = this.slideRail[clamped];
    const el = slide ? document.getElementById(slide.anchorId) : null;
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  formatVnd(value: number): string {
    return `${value.toLocaleString('vi-VN')}đ`;
  }

  private initSingleStageCinemaDeck(): (() => void) | undefined {
    const root = this.pageRoot()?.nativeElement;
    if (!root) return undefined;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return undefined;

    gsap.registerPlugin(ScrollTrigger);

    // Nhịp dán mảnh Cắt dán Sài Gòn cho Slide 1 (đúng góc xoay của Catdan.dc.html)
    const introCtx = gsap.context(() => {
      const introTl = gsap.timeline({ defaults: { ease: 'back.out(1.2)' } });
      introTl
        .from('.v2-cd-muoi, .v2-cd-nam, .v2-cd-motchat, .v2-cd-phin', {
          y: -26,
          scale: 0.92,
          opacity: 0,
          stagger: 0.08,
          duration: 0.55,
        })
        .from(
          '.v2-cd-pink-card, .v2-cd-phin-img, .v2-cd-tape-top',
          { y: 34, scale: 0.94, opacity: 0, stagger: 0.07, duration: 0.6 },
          '-=0.4',
        )
        .from(
          '.v2-cd-note, .v2-cd-arrow, .v2-cd-desc, .v2-cd-ticket, .v2-cd-tape-ticket, .v2-cd-btn, .v2-cd-menu-link',
          { y: 18, opacity: 0, stagger: 0.05, duration: 0.45, ease: 'power2.out' },
          '-=0.35',
        )
        .from('.v2-cd-stamp', { scale: 0.65, opacity: 0, duration: 0.55 }, '-=0.45');
    }, root);

    // SÂN KHẤU ĐƠN 100SVH CHO DESKTOP (>= 1024px):
    // Toàn bộ 6 Slide xếp chồng trên cùng 1 màn hình, 1 Master GSAP Timeline điều khiển lật/phóng/trượt đè liên tục!
    const mm = gsap.matchMedia();

    mm.add('(min-width: 1024px)', () => {
      const stage = root.querySelector<HTMLElement>('.v2-cinema-stage');
      const deckTrack = root.querySelector<HTMLElement>('.v2-decade-track');
      const deckViewport = root.querySelector<HTMLElement>('.v2-decade-viewport');
      const globalBar = root.querySelector<HTMLElement>('.v2-global-progress-fill');
      if (!stage) return;

      // Trạng thái khởi đầu hoàn toàn bằng GPU Transform (KHÔNG dùng clip-path để tránh repaint giật trên card onboard!)
      gsap.set('.v2-panel-2', { yPercent: 100 });
      gsap.set('.v2-panel-3', { yPercent: 100 });
      gsap.set('.v2-panel-4', { xPercent: 100 });
      gsap.set('.v2-panel-5', { yPercent: 100 });
      gsap.set('.v2-panel-6', { xPercent: 100 });

      const getHorizontalShift = (): number => {
        if (!deckTrack || !deckViewport) return 760;
        return Math.max(420, deckTrack.scrollWidth - deckViewport.clientWidth + 40);
      };

      const masterTl = gsap.timeline({ defaults: { ease: 'none' } });

      // ── SLIDE 01: TRANG BÌA CẮT DÁN 10 NĂM ────────────────────────────
      masterTl.addLabel('slide-0', 0);

      // Chuyển cảnh 01 -> 02: Pure GPU transform (KHÔNG scale vỏ WebGL canvas để tránh cấp phát lại swapchain)
      masterTl
        .to('.v2-cd-muoi, .v2-cd-phin', { x: -48, y: -24, duration: 0.9 }, 'slide-0')
        .to('.v2-cd-phin-img, .v2-cd-pink-card', { y: 24, duration: 0.9 }, 'slide-0')
        .to('.v2-panel-1', { yPercent: -18, opacity: 0.35, duration: 0.9 }, 'slide-0')
        .to('.v2-panel-2', { yPercent: 0, duration: 0.9, ease: 'power2.out' }, 'slide-0');

      // ── SLIDE 02: CUỐN NHẬT KÝ 3D THREE.JS (TỰ CO GIÃN THEO N TRANG CMS) ──
      const diaryProxy = { progress: 0 };
      masterTl.addLabel('slide-1');
      masterTl.to({}, { duration: 0.25 });
      masterTl.addLabel('diary-start');
      masterTl.to(diaryProxy, {
        progress: 1,
        duration: 4.2,
        ease: 'none',
      });
      masterTl.addLabel('diary-end');
      masterTl.to({}, { duration: 0.3 });

      // Chuyển cảnh 02 -> 03: Pure GPU yPercent vào khối Tin tức CMS
      masterTl
        .to('.v2-panel-2', { yPercent: -16, opacity: 0.35, duration: 0.9 }, '>')
        .to('.v2-panel-3', { yPercent: 0, duration: 0.9, ease: 'power2.out' }, '<')
        .fromTo(
          '.v2-roastery-bg-media',
          { scale: 1.08, yPercent: -4 },
          { scale: 1.01, yPercent: 2, duration: 1.1 },
          '<',
        );

      // ── SLIDE 03: TRÁI TIM XƯỞNG RANG ─────────────────────────────────
      masterTl.addLabel('slide-2');
      masterTl.to({}, { duration: 0.4 }, 'slide-2');

      // Chuyển cảnh 03 -> 04: Lật ngang mượt vào Bộ sưu tập thập kỷ (không dùng gsap.from đụng CSS transition trên .v2-decade-card)
      masterTl
        .to('.v2-panel-3', { xPercent: -18, opacity: 0.35, duration: 0.9 }, '>')
        .to('.v2-panel-4', { xPercent: 0, duration: 0.9, ease: 'power2.out' }, '<');

      // ── SLIDE 04: 6 LY PHIN THẬP KỶ (TRƯỢT NGANG + PARALLAX CHỮ NỀN + THANH TIẾN ĐỘ) ──
      masterTl.addLabel('slide-3');
      masterTl
        .to('.v2-decade-track', { x: () => -getHorizontalShift(), duration: 1.6 }, 'slide-3')
        .fromTo(
          '.v2-decade-rail-fill',
          { scaleX: 0.16 },
          { scaleX: 1, duration: 1.6 },
          'slide-3',
        )
        .fromTo(
          '.v2-decade-watermark',
          { x: -45 },
          { x: 55, duration: 1.6 },
          'slide-3',
        );

      // Chuyển cảnh 04 -> 05: Trượt mượt từ dưới + mở phiếu 3D nhẹ
      masterTl
        .to('.v2-panel-4', { yPercent: -16, opacity: 0.35, duration: 0.9 }, '>')
        .to('.v2-panel-5', { yPercent: 0, duration: 0.9, ease: 'power2.out' }, '<')
        .fromTo(
          '.v2-receipt-paper',
          { rotationX: -12, y: 36 },
          { rotationX: 0, y: 0, duration: 0.85, ease: 'power2.out' },
          '<+=0.15',
        );

      // ── SLIDE 05: QUÀ TRI ÂN 10 NĂM ───────────────────────────────────
      masterTl.addLabel('slide-4');
      masterTl.to({}, { duration: 0.45 }, 'slide-4');

      // Chuyển cảnh 05 -> 06: Trượt ngang mượt phủ sân khấu xanh ngọc
      masterTl
        .to('.v2-panel-5', { xPercent: -18, opacity: 0.35, duration: 0.9 }, '>')
        .to('.v2-panel-6', { xPercent: 0, duration: 0.9, ease: 'power2.out' }, '<')
        .from(
          '.v2-finale-letter, .v2-finale-branches',
          { y: 24, opacity: 0, stagger: 0.1, duration: 0.6 },
          '<+=0.25',
        );

      // ── SLIDE 06: THƯ CẢM ƠN & GHÉ QUÁN ───────────────────────────────
      masterTl.addLabel('slide-5');

      const totalDur = masterTl.duration();
      const labelPositions = this.slideRail.map((s) =>
        totalDur > 0 ? (masterTl.labels[s.labelKey] ?? 0) / totalDur : 0,
      );
      this.slideLabelProgress = labelPositions;

      this.diarySegmentStart =
        totalDur > 0 ? (masterTl.labels['diary-start'] ?? labelPositions[1]) / totalDur : 0.14;
      this.diarySegmentEnd =
        totalDur > 0 ? (masterTl.labels['diary-end'] ?? labelPositions[2]) / totalDur : 0.54;

      // Tính mốc ranh giới chính xác giữa các slide để activeSlideIndex & pointer-events luôn khớp 100%
      const slideSwitchThresholds = labelPositions.map((pos, idx) =>
        idx === 0 ? 0 : (labelPositions[idx - 1] + pos) / 2,
      );
      slideSwitchThresholds[2] = (this.diarySegmentEnd + labelPositions[2]) / 2;

      let lastTurnedCount = -1;
      let lastActiveSlide = -1;

      const st = ScrollTrigger.create({
        animation: masterTl,
        trigger: '.v2-cinema-pin-wrapper',
        start: 'top top',
        end: '+=680%',
        pin: stage,
        scrub: 0.4,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;

          if (globalBar) {
            gsap.set(globalBar, { scaleX: Math.max(0.02, p) });
          }

          // Đồng bộ tiến độ lật liên tục thẳng vào Three.js hoàn toàn ngoài NgZone (0% tải Angular CD!)
          const maxSheetIdx = Math.max(0, this.diaryPages().length - 1);
          const floatPage = diaryProxy.progress * maxSheetIdx;
          this.diaryBook3dRef()?.setScrollProgress(floatPage);

          const turnedCount = Math.round(floatPage);
          if (turnedCount !== lastTurnedCount) {
            lastTurnedCount = turnedCount;
            this.ngZone.run(() => this.activeMilestoneIndex.set(turnedCount));
          }

          // Xác định đúng slide đang chiếm sân khấu để bật pointer-events chính xác
          let activeIdx = 0;
          for (let i = slideSwitchThresholds.length - 1; i >= 0; i--) {
            if (p >= slideSwitchThresholds[i]) {
              activeIdx = i;
              break;
            }
          }
          if (activeIdx !== lastActiveSlide) {
            lastActiveSlide = activeIdx;
            this.ngZone.run(() => this.activeSlideIndex.set(activeIdx));
          }
        },
      });

      this.masterTrigger = st;

      return () => {
        this.masterTrigger = null;
        this.diaryBook3dRef()?.setScrollProgress(null);
        st.kill();
        masterTl.kill();
      };
    }, root);

    return () => {
      introCtx.revert();
      mm.revert();
    };
  }
}
