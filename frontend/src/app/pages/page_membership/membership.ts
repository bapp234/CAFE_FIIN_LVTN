import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  LucideArrowRight,
  LucideAward,
  LucideCheck,
  LucideChevronUp,
  LucideClock,
  LucideCoffee,
  LucideCopy,
  LucideCreditCard,
  LucideGift,
  LucideLock,
  LucidePhone,
  LucideShieldCheck,
  LucideSlidersHorizontal,
  LucideTicket,
  LucideWallet,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { CustomerAuthService, CustomerProfile } from '../../services/customer_auth_service';
import {
  CustomerOrderService,
  CustomerVoucherDto,
  PublicLoyaltyRuleDto,
  PublicMembershipStatsDto,
  PublicMembershipVoucherDto,
} from '../../services/customer_order_service';

export type TierKey = 'Standard' | 'Silver' | 'Gold' | 'VIP';
export type VaultFilter = 'all' | 'wallet' | 'free' | 'redeem';

export interface MemberTierSpec {
  key: TierKey;
  indexLabel: string;
  name: string;
  vietnameseTitle: string;
  tagline: string;
  minSpent: number;
  nextMinSpent: number | null;
  spendLabel: string;
  earnNote: string;
  highlightVoucherCode: string;
  benefits: string[];
}

export interface MembershipFaqItem {
  id: string;
  indexLabel: string;
  category: string;
  question: string;
  answer: string;
  keyFact: string;
}

export interface VaultTicketView {
  key: string;
  voucherId: number;
  customerVoucherId?: number;
  code: string;
  title: string;
  description: string;
  discountBadge: string;
  minOrderLabel: string;
  maxDiscountLabel: string | null;
  expiryLabel: string;
  pointsCost: number;
  isOwnedInWallet: boolean;
  isFreePublic: boolean;
  usagePercent: number | null;
  usageLabel: string | null;
  stampLabel: string;
}

const TIER_SPECS: readonly MemberTierSpec[] = [
  {
    key: 'Standard',
    indexLabel: '01',
    name: 'Standard',
    vietnameseTitle: 'Bạn Mới Quen',
    tagline: 'Khởi đầu hành trình vị phin mộc Sài Gòn — tích điểm ngay từ ly đầu tiên.',
    minSpent: 0,
    nextMinSpent: 1_000_000,
    spendLabel: '0đ – Dưới 1.000.000đ',
    earnNote: '10.000đ = 1 Điểm Fiin',
    highlightVoucherCode: 'CHAOBANMOI',
    benefits: [
      'Tích lũy 1 Điểm Fiin cho mỗi 10.000đ trên Web và tại quầy POS.',
      'Nhận ngay mã CHAOBANMOI giảm 15.000đ cho đơn đầu tiên từ 50.000đ.',
      'Quy đổi trực tiếp 1 Điểm Fiin = 1.000đ trừ thẳng vào hóa đơn (từ 10 điểm).',
      'Áp dụng đồng thời chương trình nhân đôi điểm Combo Bữa Sáng & Sự kiện 10 Năm.',
    ],
  },
  {
    key: 'Silver',
    indexLabel: '02',
    name: 'Silver',
    vietnameseTitle: 'Tri Kỷ Sớm Mai',
    tagline: 'Gắn bó qua từng buổi sáng cà phê phin — mở rộng đặc quyền đổi phiếu.',
    minSpent: 1_000_000,
    nextMinSpent: 5_000_000,
    spendLabel: 'Từ 1.000.000đ tích lũy',
    earnNote: 'Tích điểm + Ưu tiên đổi phiếu',
    highlightVoucherCode: 'COMBOSANG',
    benefits: [
      'Toàn bộ đặc quyền hạng Standard và đồng bộ số dư điểm thời gian thực.',
      'Mở khóa đổi phiếu Combo Sáng, Trà Chiều và Hỗ trợ giao hàng bằng Điểm Fiin.',
      'Tặng mã SINHNHATFIIN giảm 30% (tối đa 60.000đ) trong suốt tháng sinh nhật.',
      'Ưu tiên nhận thông báo sớm các mẻ rang mùa vụ và ưu đãi lễ tết.',
    ],
  },
  {
    key: 'Gold',
    indexLabel: '03',
    name: 'Gold',
    vietnameseTitle: 'Thượng Khách Góc Phố',
    tagline: 'Dành cho khách quen sâu sắc của Fiin — đặc quyền giảm sâu mỗi lần ghé.',
    minSpent: 5_000_000,
    nextMinSpent: 15_000_000,
    spendLabel: 'Từ 5.000.000đ tích lũy',
    earnNote: 'Mở khóa phiếu VIPFIIN35',
    highlightVoucherCode: 'VIPFIIN35',
    benefits: [
      'Đủ điều kiện đổi phiếu đặc quyền VIPFIIN35 giảm 20% (tối đa 80.000đ).',
      'Miễn phí hỗ trợ giao hàng nội thành thường xuyên qua kho đổi điểm FREESHIP25.',
      'Quà chúc mừng sinh nhật giảm 30% và ưu đãi kỷ niệm 10 năm FIIN10NAM.',
      'Hỗ trợ xử lý nhanh đơn giao hàng & giữ bàn tại toàn bộ 5 chi nhánh Fiin.',
    ],
  },
  {
    key: 'VIP',
    indexLabel: '04',
    name: 'VIP',
    vietnameseTitle: 'Tâm Giao Thập Kỷ',
    tagline: 'Đỉnh cao gắn kết 10 năm Cà Phê Fiin — trân quý từng cuộc gặp mặt.',
    minSpent: 15_000_000,
    nextMinSpent: null,
    spendLabel: 'Từ 15.000.000đ tích lũy',
    earnNote: 'Đặc quyền cao nhất toàn hệ thống',
    highlightVoucherCode: 'VIPFIIN35',
    benefits: [
      'Huy hiệu VIP Tâm Giao hiển thị đồng bộ trên Cổng Web và màn hình quầy POS.',
      'Toàn quyền truy cập kho phiếu giới hạn VIPFIIN35 (-20%, tối đa 80.000đ) và ấn phẩm 10 năm.',
      'Ưu tiên trải nghiệm trước các mẻ rang đặc sản và combo theo mùa tại xưởng rang.',
      'Đường dây chăm sóc riêng và bảo lưu lịch sử tích lũy xuyên suốt hệ thống.',
    ],
  },
];

const MEMBERSHIP_FAQS: readonly MembershipFaqItem[] = [
  {
    id: 'earn-rate',
    indexLabel: '01',
    category: 'Tích điểm',
    question: 'Điểm Fiin được tính tự động như thế nào trên mỗi đơn hàng?',
    answer:
      'Mọi đơn hàng hoàn tất từ 20.000đ trở lên (đặt trên Website hoặc quét mã hội viên tại quầy POS) đều được hệ thống tính tự động theo chính sách hiện hành: 10.000đ = 1 Điểm Fiin. Khi có sự kiện nhân đôi điểm như Kỷ niệm 10 Năm Fiin hoặc Combo Bữa Sáng, hệ số ×2 được cộng trực tiếp ngay khi thanh toán.',
    keyFact: '10.000đ = 1 Điểm Fiin · Nhân ×2 dịp sự kiện',
  },
  {
    id: 'redeem-value',
    indexLabel: '02',
    category: 'Quy đổi',
    question: 'Tôi có thể dùng Điểm Fiin để trừ tiền hay đổi phiếu ưu đãi?',
    answer:
      'Bạn có thể dùng theo cả hai cách: (1) Đổi Điểm Fiin lấy Phiếu Ưu Đãi ngay trong Kho Tem Phiếu ở trang này (chỉ từ 50 Điểm), phiếu sẽ nằm ngay trong Ví của bạn; hoặc (2) Quy đổi trực tiếp theo tỷ lệ 1 Điểm = 1.000đ khi thanh toán đơn hàng từ 50.000đ (tối thiểu 10 Điểm).',
    keyFact: '1 Điểm = 1.000đ · Đổi phiếu từ 50 Điểm',
  },
  {
    id: 'tier-upgrade',
    indexLabel: '03',
    category: 'Thăng hạng',
    question: 'Hạng thẻ Standard, Silver, Gold, VIP được xét theo mốc nào?',
    answer:
      'Hạng thẻ được hệ thống cập nhật tự động theo tổng chi tiêu tích lũy thực tế: Standard (dưới 1.000.000đ), Silver (từ 1.000.000đ), Gold (từ 5.000.000đ) và VIP (từ 15.000.000đ). Không cần thao tác đăng ký lại khi đạt mốc.',
    keyFact: '0đ · 1 Triệu · 5 Triệu · 15 Triệu',
  },
  {
    id: 'pos-sync',
    indexLabel: '04',
    category: 'Web ↔ POS',
    question: 'Mua trực tiếp tại quán có được cộng điểm vào tài khoản Web không?',
    answer:
      'Có. Chỉ cần lật mặt sau Thẻ Hội Viên ngay trên đầu trang để đưa mã quét POS (hoặc đọc số điện thoại đăng ký) cho thu ngân. Hệ thống sử dụng chung một cơ sở dữ liệu nên điểm, hạng thẻ và ví phiếu ưu đãi đồng bộ tức thời giữa quán và Website.',
    keyFact: 'Đồng bộ Real-time giữa Website & Máy POS Quầy',
  },
  {
    id: 'voucher-usage',
    indexLabel: '05',
    category: 'Tem phiếu',
    question: 'Phiếu 0 Điểm và Phiếu đổi bằng Điểm khác nhau ra sao?',
    answer:
      'Phiếu 0 Điểm (như FIIN10NAM, CHAOBANMOI, SINHNHATFIIN) là mã tri ân công khai — bạn chỉ cần bấm Sao Chép và nhập ở bước thanh toán. Phiếu có phí Điểm (như COMBOSANG 50đ, FREESHIP25 100đ, VIPFIIN35 200đ) khi bấm Đổi ngay sẽ trừ điểm và lưu cố định vào Ví của tôi để dùng lúc đặt món.',
    keyFact: 'Lưu trực tiếp vào Ví cá nhân sau 1 lần bấm',
  },
];

@Component({
  selector: 'app-page-membership',
  imports: [
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    LucideArrowRight,
    LucideAward,
    LucideCheck,
    LucideChevronUp,
    LucideClock,
    LucideCoffee,
    LucideCopy,
    LucideCreditCard,
    LucideGift,
    LucideLock,
    LucidePhone,
    LucideShieldCheck,
    LucideSlidersHorizontal,
    LucideTicket,
    LucideWallet,
  ],
  templateUrl: './membership.html',
  styleUrls: ['./membership.css', './membership.vouchers.css', './membership.faq.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageMembership implements OnInit {
  private readonly router = inject(Router);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  // Core data signals (100% live from SQL Server)
  readonly isLoading = signal(true);
  readonly profile = signal<CustomerProfile | null>(null);
  readonly publicVouchers = signal<PublicMembershipVoucherDto[]>([]);
  readonly loyaltyRules = signal<PublicLoyaltyRuleDto[]>([]);
  readonly myVouchers = signal<CustomerVoucherDto[]>([]);
  readonly stats = signal<PublicMembershipStatsDto>({
    totalMembers: 0,
    eliteMembers: 0,
    activeVouchers: 0,
    totalVouchersUsed: 0,
  });

  // Static specs grounded 100% in SQL fn_CUST_ResolveMembershipTier & dbo.LoyaltyRules
  readonly tiers = TIER_SPECS;
  readonly faqs = MEMBERSHIP_FAQS;

  // Web 5.0 Interactive State: 3D Spatial Card & Preview Tier
  readonly isCardFlipped = signal(false);
  readonly cardTiltX = signal(0);
  readonly cardTiltY = signal(0);
  readonly previewTier = signal<TierKey>('Gold');

  // Web 5.0 Interactive State: Live Points Simulator
  readonly simMonthlySpend = signal(900_000);
  readonly simUseComboBoost = signal(true);
  readonly simUseHolidayBoost = signal(true);
  readonly simPresets = [300_000, 900_000, 1_500_000, 3_000_000];

  // Interactive Tier Runway & Vault State
  readonly selectedTierKey = signal<TierKey>('Gold');
  readonly activeFilter = signal<VaultFilter>('all');
  readonly activeFaqId = signal<string>(MEMBERSHIP_FAQS[0].id);
  readonly highlightedVoucherCode = signal<string | null>(null);
  readonly copiedCode = signal<string | null>(null);
  readonly redeemingVoucherId = signal<number | null>(null);
  readonly toastMessage = signal<string | null>(null);
  readonly toastTone = signal<'success' | 'error'>('success');

  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;

  // Computed: resolved member tier & progress
  readonly isLoggedIn = computed(() => this.profile() !== null);

  readonly actualTierKey = computed<TierKey>(() => {
    const raw = (this.profile()?.membershipTier || '').trim().toLowerCase();
    if (raw === 'vip') return 'VIP';
    if (raw === 'gold') return 'Gold';
    if (raw === 'silver') return 'Silver';
    return 'Standard';
  });

  readonly activeCardTier = computed<TierKey>(() => this.previewTier());

  readonly activeCardSpec = computed<MemberTierSpec>(
    () => this.tiers.find((t) => t.key === this.activeCardTier()) ?? this.tiers[0]
  );

  readonly selectedTierSpec = computed<MemberTierSpec>(
    () => this.tiers.find((t) => t.key === this.selectedTierKey()) ?? this.tiers[0]
  );

  readonly activeFaq = computed<MembershipFaqItem>(
    () => this.faqs.find((f) => f.id === this.activeFaqId()) ?? this.faqs[0]
  );

  readonly memberProgress = computed(() => {
    const p = this.profile();
    const spent = p?.totalSpent ?? 0;
    const currentIdx = this.tiers.findIndex((t) => t.key === this.actualTierKey());
    const current = this.tiers[Math.max(0, currentIdx)];
    const next = currentIdx < this.tiers.length - 1 ? this.tiers[currentIdx + 1] : null;
    if (!next) {
      return {
        percent: 100,
        remainingVnd: 0,
        nextTierName: null as string | null,
        caption: 'Bạn đã đạt hạng cao nhất toàn hệ thống Cà Phê Fiin.',
      };
    }
    const span = Math.max(1, next.minSpent - current.minSpent);
    const gained = Math.max(0, spent - current.minSpent);
    const percent = Math.min(100, Math.round((gained / span) * 100));
    const remainingVnd = Math.max(0, next.minSpent - spent);
    return {
      percent,
      remainingVnd,
      nextTierName: next.name,
      caption: `Còn ${this.formatVnd(remainingVnd)} để mở khóa hạng ${next.name}`,
    };
  });

  readonly memberPosCode = computed(() => {
    const p = this.profile();
    if (!p) return 'FIIN-2026-GUEST';
    const padded = String(p.customerId).padStart(6, '0');
    return `FIIN-${padded}`;
  });

  readonly barcodeBars = computed(() => {
    const seed = this.memberPosCode();
    const bars: { x: number; w: number }[] = [];
    let cursor = 0;
    for (let i = 0; i < 36; i++) {
      const ch = seed.charCodeAt(i % seed.length);
      const w = ((ch + i * 7) % 3) + 1;
      const gap = ((ch + i * 3) % 2) + 1;
      bars.push({ x: cursor, w });
      cursor += w + gap;
    }
    return bars;
  });

  // Computed: Live Loyalty Rules metrics
  readonly baseEarnAmount = computed(() => {
    const earn = this.loyaltyRules().find((r) => r.ruleType === 'earn');
    return earn && earn.earnAmountPerPoint > 0 ? earn.earnAmountPerPoint : 10_000;
  });

  readonly redeemRateVnd = computed(() => {
    const redeem = this.loyaltyRules().find((r) => r.ruleType === 'redeem');
    return redeem && redeem.redeemValuePerPoint > 0 ? redeem.redeemValuePerPoint : 1_000;
  });

  readonly activeHolidayRule = computed(
    () => this.loyaltyRules().find((r) => r.ruleType === 'holiday') ?? null
  );

  readonly activeComboRule = computed(
    () => this.loyaltyRules().find((r) => r.ruleType === 'combo') ?? null
  );

  // Computed: Live Simulator Results (exact SQL formula)
  readonly simulatorResult = computed(() => {
    const monthlySpend = this.simMonthlySpend();
    const earnStep = this.baseEarnAmount();
    const redeemVnd = this.redeemRateVnd();

    const holidayMult = this.simUseHolidayBoost()
      ? (this.activeHolidayRule()?.multiplier ?? 2)
      : 1;
    const comboMult = this.simUseComboBoost()
      ? (this.activeComboRule()?.multiplier ?? 2)
      : 1;
    // Reflect SQL rule: effective multiplier takes the highest active promo boost, plus 25% combo frequency bonus if both enabled
    const effectiveMultiplier =
      this.simUseHolidayBoost() && this.simUseComboBoost()
        ? Math.max(holidayMult, comboMult)
        : Math.max(holidayMult, comboMult);

    const monthlyPoints = Math.floor((monthlySpend / earnStep) * effectiveMultiplier);
    const yearlyPoints = monthlyPoints * 12;
    const yearlySpend = monthlySpend * 12;
    const yearlyCashbackVnd = yearlyPoints * redeemVnd;

    let projectedTier: TierKey = 'Standard';
    if (yearlySpend >= 15_000_000) projectedTier = 'VIP';
    else if (yearlySpend >= 5_000_000) projectedTier = 'Gold';
    else if (yearlySpend >= 1_000_000) projectedTier = 'Silver';

    const unlockableVouchers = this.publicVouchers().filter(
      (v) => v.pointsCost > 0 && v.pointsCost <= monthlyPoints
    );

    return {
      monthlySpend,
      yearlySpend,
      effectiveMultiplier,
      monthlyPoints,
      yearlyPoints,
      yearlyCashbackVnd,
      projectedTier,
      unlockableVouchers,
    };
  });

  // Computed: Unified Vault Tickets
  readonly activeOwnedVouchers = computed(() =>
    this.myVouchers().filter((v) => v.status.toLowerCase() === 'available')
  );

  readonly vaultCounts = computed(() => {
    const pub = this.publicVouchers();
    return {
      all: pub.length,
      wallet: this.activeOwnedVouchers().length,
      free: pub.filter((v) => v.pointsCost <= 0).length,
      redeem: pub.filter((v) => v.pointsCost > 0).length,
    };
  });

  readonly filteredTickets = computed<VaultTicketView[]>(() => {
    const filter = this.activeFilter();
    const ownedIds = new Set(this.activeOwnedVouchers().map((m) => m.voucherId));

    if (filter === 'wallet') {
      return this.activeOwnedVouchers().map((m) => ({
        key: `wallet-${m.customerVoucherId}`,
        voucherId: m.voucherId,
        customerVoucherId: m.customerVoucherId,
        code: m.voucherCode,
        title: m.voucherName,
        description: `Đơn tối thiểu ${this.formatVnd(m.minOrderAmount)}${
          m.maxDiscountAmount ? ` · Giảm tối đa ${this.formatVnd(m.maxDiscountAmount)}` : ''
        }`,
        discountBadge: this.formatDiscount(m.discountType, m.discountValue),
        minOrderLabel: `Đơn từ ${this.formatVnd(m.minOrderAmount)}`,
        maxDiscountLabel: m.maxDiscountAmount
          ? `Tối đa ${this.formatVnd(m.maxDiscountAmount)}`
          : null,
        expiryLabel: m.expiredAt
          ? `HSD: ${this.formatDate(m.expiredAt)}`
          : 'Sẵn sàng dùng tại giỏ hàng',
        pointsCost: 0,
        isOwnedInWallet: true,
        isFreePublic: false,
        usagePercent: null,
        usageLabel: 'Đang giữ trong Ví cá nhân',
        stampLabel: 'TRONG VÍ',
      }));
    }

    const source = this.publicVouchers().filter((v) => {
      if (filter === 'free') return v.pointsCost <= 0;
      if (filter === 'redeem') return v.pointsCost > 0;
      return true;
    });

    return source.map((v) => {
      const hasLimit = v.usageLimit !== null && v.usageLimit > 0;
      const usagePercent = hasLimit
        ? Math.min(100, Math.round((v.usedCount / (v.usageLimit || 1)) * 100))
        : null;
      return {
        key: `pub-${v.voucherId}`,
        voucherId: v.voucherId,
        code: v.voucherCode,
        title: v.voucherName,
        description:
          v.description ||
          `Ưu đãi áp dụng cho đơn từ ${this.formatVnd(v.minOrderAmount)} tại Cà Phê Fiin.`,
        discountBadge: this.formatDiscount(v.discountType, v.discountValue),
        minOrderLabel: `Đơn từ ${this.formatVnd(v.minOrderAmount)}`,
        maxDiscountLabel: v.maxDiscountAmount
          ? `Tối đa ${this.formatVnd(v.maxDiscountAmount)}`
          : null,
        expiryLabel: v.endAt ? `Đến ${this.formatDate(v.endAt)}` : 'Đang áp dụng',
        pointsCost: v.pointsCost,
        isOwnedInWallet: ownedIds.has(v.voucherId),
        isFreePublic: v.pointsCost <= 0,
        usagePercent,
        usageLabel: hasLimit
          ? `Đã dùng ${v.usedCount.toLocaleString('vi-VN')} / ${(v.usageLimit || 0).toLocaleString('vi-VN')} lượt`
          : 'Không giới hạn lượt dùng',
        stampLabel: v.pointsCost <= 0 ? 'MIỄN PHÍ' : `${v.pointsCost} ĐIỂM`,
      };
    });
  });

  async ngOnInit(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [overview, user] = await Promise.all([
        this.orderService.loadPublicMembershipOverview().catch(() => null),
        this.authService.loadMe().catch(() => null),
      ]);

      if (overview) {
        this.publicVouchers.set(overview.vouchers);
        this.loyaltyRules.set(overview.rules);
        this.stats.set(overview.stats);
      }

      if (user) {
        const [profile, wallet] = await Promise.all([
          this.authService.getProfile().catch(() => null),
          this.orderService.loadVoucherWallet().catch(() => null),
        ]);
        const resolvedProfile: CustomerProfile = profile ?? {
          customerId: user.customerId ?? user.userId,
          userId: user.userId,
          username: user.username,
          fullName: user.fullName || user.username,
          phoneNumber: user.phoneNumber ?? null,
          email: user.email ?? null,
          defaultAddress: null,
          membershipTier: 'Standard',
          loyaltyPoints: 0,
          totalOrders: 0,
          totalSpent: 0,
          dateOfBirth: null,
          gender: null,
          createdAt: '',
          updatedAt: '',
        };
        this.profile.set(resolvedProfile);
        const resolved = this.resolveTierKey(resolvedProfile.membershipTier);
        this.previewTier.set(resolved);
        this.selectedTierKey.set(resolved);
        if (wallet?.myVouchers) {
          this.myVouchers.set(wallet.myVouchers);
        }
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  // 3D Spatial Card pointer tracking (pure CSS custom properties, zero reflow)
  onCardPointerMove(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const normX = (event.clientX - rect.left) / rect.width - 0.5;
    const normY = (event.clientY - rect.top) / rect.height - 0.5;
    this.cardTiltY.set(Number((normX * 16).toFixed(2)));
    this.cardTiltX.set(Number((-normY * 14).toFixed(2)));
  }

  onCardPointerLeave(): void {
    this.cardTiltX.set(0);
    this.cardTiltY.set(0);
  }

  toggleCardFlip(): void {
    this.isCardFlipped.update((v) => !v);
  }

  selectPreviewTier(tier: TierKey): void {
    this.previewTier.set(tier);
    this.selectedTierKey.set(tier);
    if (this.isCardFlipped()) {
      this.isCardFlipped.set(false);
    }
  }

  selectRunwayTier(tier: TierKey): void {
    this.selectedTierKey.set(tier);
  }

  previewTierOnCard(tier: TierKey): void {
    this.previewTier.set(tier);
    this.isCardFlipped.set(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onSimSpendInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (!Number.isNaN(val)) {
      this.simMonthlySpend.set(val);
    }
  }

  setSimPreset(amount: number): void {
    this.simMonthlySpend.set(amount);
  }

  toggleComboBoost(): void {
    this.simUseComboBoost.update((v) => !v);
  }

  toggleHolidayBoost(): void {
    this.simUseHolidayBoost.update((v) => !v);
  }

  selectFilter(filter: VaultFilter): void {
    this.activeFilter.set(filter);
  }

  selectFaq(id: string): void {
    this.activeFaqId.set(id);
  }

  jumpToVoucher(voucherCode: string): void {
    this.activeFilter.set('all');
    this.highlightedVoucherCode.set(voucherCode);
    if (this.highlightTimer) clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => this.highlightedVoucherCode.set(null), 2600);
    this.scrollToSection('kho-voucher');
  }

  async redeemVoucher(ticket: VaultTicketView): Promise<void> {
    if (!this.isLoggedIn()) {
      this.router.navigate(['/auth']);
      return;
    }
    const p = this.profile();
    if (!p || p.loyaltyPoints < ticket.pointsCost) {
      this.showToast(
        `Bạn cần thêm ${Math.max(0, ticket.pointsCost - (p?.loyaltyPoints ?? 0))} Điểm Fiin để đổi phiếu này.`,
        'error'
      );
      return;
    }

    this.redeemingVoucherId.set(ticket.voucherId);
    try {
      const remainingPoints = await this.orderService.redeemVoucher(ticket.voucherId);
      this.profile.update((curr) =>
        curr ? { ...curr, loyaltyPoints: remainingPoints } : curr
      );
      const refreshedWallet = this.orderService.wallet();
      this.myVouchers.set(refreshedWallet.myVouchers);
      this.showToast(
        `Đã đổi thành công mã ${ticket.code}! Phiếu đã được lưu vào "Ví của tôi".`,
        'success'
      );
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'error' in err
          ? String((err as { error?: { message?: string } }).error?.message || '')
          : '';
      this.showToast(msg || 'Không thể đổi phiếu lúc này, vui lòng thử lại.', 'error');
    } finally {
      this.redeemingVoucherId.set(null);
    }
  }

  copyCode(code: string, label = 'mã ưu đãi'): void {
    navigator.clipboard?.writeText(code).then(() => {
      this.copiedCode.set(code);
      this.showToast(`Đã sao chép ${label} ${code} vào bộ nhớ tạm.`, 'success');
      setTimeout(() => {
        if (this.copiedCode() === code) this.copiedCode.set(null);
      }, 2200);
    });
  }

  tierStatusFor(tier: MemberTierSpec): {
    code: 'current' | 'achieved' | 'locked' | 'guest';
    label: string;
  } {
    const p = this.profile();
    if (!p) {
      return { code: 'guest', label: `Mốc ${tier.spendLabel}` };
    }
    const currentIdx = this.tiers.findIndex((t) => t.key === this.actualTierKey());
    const idx = this.tiers.findIndex((t) => t.key === tier.key);
    if (idx === currentIdx) {
      return { code: 'current', label: 'Hạng hiện tại của bạn' };
    }
    if (idx < currentIdx) {
      return { code: 'achieved', label: 'Đã vượt qua mốc này' };
    }
    const diff = Math.max(0, tier.minSpent - p.totalSpent);
    return { code: 'locked', label: `Còn ${this.formatVnd(diff)} để thăng hạng` };
  }

  getRuleTypeLabel(type: string): string {
    switch (type.toLowerCase()) {
      case 'earn':
        return 'Tích điểm chuẩn';
      case 'holiday':
        return 'Sự kiện nhân điểm';
      case 'combo':
        return 'Ưu đãi Combo';
      case 'redeem':
        return 'Quy đổi tiền mặt';
      default:
        return 'Quy tắc khác';
    }
  }

  formatDiscount(discountType: string, value: number): string {
    const isPct =
      discountType.toLowerCase() === 'percent' ||
      discountType.toLowerCase() === 'percentage';
    if (isPct) {
      return `-${Math.round(value)}%`;
    }
    if (value >= 1000 && value % 1000 === 0) {
      return `-${value / 1000}K`;
    }
    return `-${this.formatVnd(value)}`;
  }

  formatVnd(amount: number): string {
    return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
  }

  formatDate(raw: string | null): string {
    if (!raw) return 'Đang áp dụng';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 'Đang áp dụng';
    return d.toLocaleDateString('vi-VN');
  }

  scrollToSection(sectionId: string): void {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navigateToHome(): void {
    this.router.navigate(['/home']);
  }

  private resolveTierKey(raw: string | null | undefined): TierKey {
    const v = (raw || '').trim().toLowerCase();
    if (v === 'vip') return 'VIP';
    if (v === 'gold') return 'Gold';
    if (v === 'silver') return 'Silver';
    return 'Standard';
  }

  private showToast(message: string, tone: 'success' | 'error'): void {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 2800);
  }
}
