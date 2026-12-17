import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  LucideAlertTriangle,
  LucideArrowRight,
  LucideCheck,
  LucideChevronUp,
  LucideClock,
  LucideCoffee,
  LucideCopy,
  LucideCreditCard,
  LucideFileText,
  LucideLock,
  LucideMapPin,
  LucidePhone,
  LucideShieldCheck,
  LucideSlidersHorizontal,
  LucideSparkles,
  LucideTruck,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import {
  CmsPublicService,
  PublicCmsFooterBranchDto,
} from '../../services/cms_public_service';
import { CustomerAuthService } from '../../services/customer_auth_service';
import {
  CustomerOrderDto,
  CustomerOrderService,
} from '../../services/customer_order_service';

export type ProductGroupKey = 'drink_bakery' | 'packaged' | 'merchandise';
export type ElapsedWindowKey = 'same_day' | 'within_24h' | 'over_24h';
export type IssueTypeKey = 'delivery_damage' | 'quality_defect' | 'subjective';

export interface ProductGroupSpec {
  key: ProductGroupKey;
  indexLabel: string;
  label: string;
  shortLabel: string;
  windowLabel: string;
  guaranteeRule: string;
  evidenceNote: string;
}

export interface PolicyClauseItem {
  id: string;
  indexLabel: string;
  category: string;
  title: string;
  summary: string;
  highlights: string[];
  warningNote?: string;
}

const PRODUCT_GROUPS: readonly ProductGroupSpec[] = [
  {
    key: 'drink_bakery',
    indexLabel: '01',
    label: 'Thức uống & Bánh ngọt',
    shortLabel: 'Thức uống / Bánh',
    windowLabel: 'Trong ngày (trước hết ca quán)',
    guaranteeRule: 'Thu hồi & 1 đổi 1 ngay tại chi nhánh đã xuất món, hoặc đổi món tương đương / hoàn tiền.',
    evidenceNote: 'Giữ lại hóa đơn / mã đơn hàng cùng ảnh chụp hiện trạng ly hoặc bánh.',
  },
  {
    key: 'packaged',
    indexLabel: '02',
    label: 'Trà & Cà phê đóng gói',
    shortLabel: 'Trà / Cà phê gói',
    windowLabel: 'Trong vòng 24 giờ kể từ lúc nhận',
    guaranteeRule: 'Đổi mới 1:1 sản phẩm nguyên bao bì cùng loại khi rách niêm phong, ẩm mốc hoặc sai quy cách.',
    evidenceNote: 'Cung cấp mã đơn online hoặc bill giấy cùng tình trạng bao bì khi mở kiện.',
  },
  {
    key: 'merchandise',
    indexLabel: '03',
    label: 'Ly & Bình giữ nhiệt lưu niệm',
    shortLabel: 'Ly / Bình giữ nhiệt',
    windowLabel: 'Trong vòng 24 giờ kể từ lúc nhận',
    guaranteeRule: 'Đổi sản phẩm mới 1:1 khi móp méo, nứt vỡ do vận chuyển hoặc lỗi nắp/khớp giữ nhiệt.',
    evidenceNote: 'Sản phẩm giữ nguyên hiện trạng lúc nhận kèm hóa đơn hoặc mã giao dịch.',
  },
];

const POLICY_CLAUSES: readonly PolicyClauseItem[] = [
  {
    id: 'pham-vi',
    indexLabel: '01',
    category: 'Vận chuyển',
    title: 'Phạm vi giao hàng & khu vực phục vụ',
    summary:
      'Cà Phê Fiin hỗ trợ đặt món trực tuyến trên Website và giao hàng tận nơi trên toàn địa bàn TP. Hồ Chí Minh từ hệ thống 5 chi nhánh hoạt động đồng bộ.',
    highlights: [
      'Đóng gói tách đá, niêm phong nắp chống tràn để bảo toàn nhiệt độ và vị phin mộc.',
      'Tuyến giao hàng linh hoạt điều chỉnh theo thời tiết hoặc giờ cao điểm lễ hội và luôn hiển thị rõ trước khi đặt.',
      'Hỗ trợ cả hai hình thức: Giao tận nơi (OnlineDelivery) và Đến lấy tại quầy (OnlinePickUp).',
    ],
  },
  {
    id: 'hoan-tra',
    indexLabel: '02',
    category: 'Điều kiện',
    title: 'Chính sách hoàn trả hàng & hoàn tiền',
    summary:
      'Áp dụng cho Thức uống, Bánh ngọt, Trà/Cà phê đóng gói và Ly/Bình giữ nhiệt khi phát sinh lỗi khách quan thuộc một trong hai nhóm sau:',
    highlights: [
      '(1) Hư hỏng trong quá trình vận chuyển: đổ vỡ, tràn đổ, móp méo, rách niêm phong không còn nguyên vẹn.',
      '(2) Sự cố chất lượng sản phẩm: mùi vị bất thường, sai món, sai kết cấu hoặc nguyên liệu không đạt chuẩn đã được xác thực.',
      'Thời hạn phản ánh: trong ngày (đến hết ca quán) với Thức uống/Bánh ngọt; trong vòng 24 giờ với Trà/Cà phê gói và Ly/Bình.',
    ],
    warningNote:
      'Chưa hỗ trợ hoàn trả vì lý do cảm quan cá nhân, đổi ý sau khi nhận hoặc không có hóa đơn/mã đơn và hiện trạng sản phẩm để đối soát.',
  },
  {
    id: 'doi-tra',
    indexLabel: '03',
    category: 'Đền bù',
    title: 'Chính sách 1 đổi 1 & phương án thay thế',
    summary:
      'Mọi đơn đủ điều kiện được Cà Phê Fiin thu hồi và thực hiện 1 đổi 1 sản phẩm cùng loại ngay tại chi nhánh xuất món.',
    highlights: [
      'Nếu sản phẩm cùng loại tạm hết tại chi nhánh: linh hoạt đổi sang món có giá trị tương đương.',
      'Hoặc hoàn trả tiền mặt / chuyển khoản trực tiếp sau khi đối chiếu khấu hao thực tế (nếu sản phẩm không còn nguyên hiện trạng ban đầu).',
      'Quý khách cần cung cấp mã đơn trực tuyến hoặc hóa đơn mua hàng khi đối soát.',
    ],
  },
  {
    id: 'quy-trinh',
    indexLabel: '04',
    category: 'Thủ tục',
    title: 'Quy trình xử lý đổi trả 3 bước chuẩn',
    summary:
      'Mọi khiếu nại đều đi qua 3 bước minh bạch, có mã theo dõi và cam kết phản hồi trong tối đa 24 giờ.',
    highlights: [
      'Bước 1 — Gửi phản ánh: gửi trực tiếp ngay tại mục Trạm Yêu Cầu trên trang này, gọi Hotline 1900 1755 hoặc ghé chi nhánh kèm mã đơn & ảnh/video hiện trạng.',
      'Bước 2 — Thẩm định ≤ 24 giờ: bộ phận CSKH đối soát dữ liệu đơn Web/POS và xác thực tình trạng sản phẩm.',
      'Bước 3 — Bàn giao phương án: liên hệ trực tiếp xác nhận đổi 1:1, đổi món tương đương hoặc hoàn tiền.',
    ],
  },
  {
    id: 'nguoi-dung',
    indexLabel: '05',
    category: 'Tài khoản',
    title: 'Chính sách tài khoản & minh bạch giao dịch',
    summary:
      'Mỗi số điện thoại tạo duy nhất 01 tài khoản thành viên đồng bộ Web ↔ POS nhằm bảo vệ điểm thưởng và lịch sử đơn hàng.',
    highlights: [
      'Không chia sẻ mật khẩu hoặc chuyển nhượng tài khoản cho bên thứ ba khi chưa có xác nhận từ Cà Phê Fiin.',
      'Hệ thống có quyền tạm khóa tài khoản nếu phát hiện đặt đơn ảo, đánh giá giả mạo hoặc lạm dụng mã khuyến mãi.',
      'Tài khoản tạm ngưng sẽ được mở lại sau khi khách hàng cung cấp chứng từ mua hàng hợp lệ để xác minh.',
    ],
  },
  {
    id: 'thanh-toan',
    indexLabel: '06',
    category: 'Thanh toán',
    title: 'Phương thức thanh toán được hỗ trợ',
    summary:
      'Hỗ trợ thanh toán linh hoạt, an toàn và đồng bộ trạng thái ngay lập tức giữa Website và quầy POS.',
    highlights: [
      'Thanh toán tiền mặt trực tiếp (COD khi nhận món hoặc thanh toán tại quầy thu ngân).',
      'Thanh toán chuyển khoản quét mã VietQR tự động xác nhận trạng thái trên hệ thống đơn hàng trực tuyến.',
      'Mọi đơn hoàn tất thanh toán từ 20.000đ trở lên đều tự động tích Điểm Fiin vào tài khoản.',
    ],
  },
  {
    id: 'phi-van-chuyen',
    indexLabel: '07',
    category: 'Giao hàng',
    title: 'Biểu phí vận chuyển minh bạch',
    summary:
      'Phí giao hàng tính rõ ràng theo giá trị hóa đơn và bán kính từ chi nhánh gần nhất (không ẩn phụ phí).',
    highlights: [
      'Miễn phí giao hàng (0đ) cho hóa đơn từ 99.000đ trở lên trong bán kính 0km – 5km.',
      'Phí tiêu chuẩn cố định 10.000đ cho đơn dưới 99.000đ trong bán kính 0km – 5km.',
      'Đơn ngoài bán kính 5km được báo cước cụ thể theo khoảng cách thực tế trước khi khách xác nhận đặt.',
    ],
  },
  {
    id: 'hinh-thuc-dat-hang',
    indexLabel: '08',
    category: 'Hỗ trợ',
    title: 'Kênh đặt hàng & tổng đài chăm sóc',
    summary:
      'Hai kênh tiếp nhận đồng bộ phục vụ từ 06:30 đến 22:30 mỗi ngày trên toàn hệ thống TP.HCM.',
    highlights: [
      'Đặt trực tuyến trên Website Cà Phê Fiin: chọn món, tùy chỉnh đá/đường, áp mã ưu đãi và theo dõi trạng thái trực tiếp.',
      'Đặt qua Tổng đài Hotline 1900 1755: tiếp nhận nhanh đơn giao tận nơi hoặc hỗ trợ xử lý khiếu nại tức thời.',
      'Tiếp nhận đổi trả trực tiếp tại toàn bộ 5 chi nhánh đang hoạt động của Cà Phê Fiin.',
    ],
  },
];

const QUICK_CLAIM_REASONS = [
  'Sản phẩm bị đổ vỡ / rách niêm phong khi giao hàng',
  'Giao sai món hoặc thiếu món so với đơn đặt',
  'Sự cố chất lượng / mùi vị bất thường',
  'Khách hàng yêu cầu hủy đơn trước khi giao',
];

@Component({
  selector: 'app-page-policy',
  imports: [
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    LucideAlertTriangle,
    LucideArrowRight,
    LucideCheck,
    LucideChevronUp,
    LucideClock,
    LucideCoffee,
    LucideCopy,
    LucideCreditCard,
    LucideFileText,
    LucideLock,
    LucideMapPin,
    LucidePhone,
    LucideShieldCheck,
    LucideSlidersHorizontal,
    LucideSparkles,
    LucideTruck,
  ],
  templateUrl: './policy.html',
  styleUrls: ['./policy.css', './policy.clauses.css', './policy.commitments.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PagePolicy implements OnInit {
  private readonly router = inject(Router);
  private readonly cmsPublic = inject(CmsPublicService);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  // Live data from SQL Server (CMS + Branches + Customer Orders)
  readonly cmsPolicyTitle = signal<string>('CHÍNH SÁCH ĐẶT HÀNG & ĐỔI TRẢ');
  readonly branches = signal<PublicCmsFooterBranchDto[]>([]);
  readonly myOrders = signal<CustomerOrderDto[]>([]);
  readonly isLoggedIn = computed(() => this.authService.isAuthenticated());

  // Static specs & clauses
  readonly productGroups = PRODUCT_GROUPS;
  readonly clauses = POLICY_CLAUSES;
  readonly quickClaimReasons = QUICK_CLAIM_REASONS;

  // Web 5.0 3D Guarantee Seal state
  readonly isSealFlipped = signal(false);
  readonly sealTiltX = signal(0);
  readonly sealTiltY = signal(0);
  readonly activeSealGroup = signal<ProductGroupKey>('drink_bakery');

  // Web 5.0 Eligibility Diagnostic Engine state
  readonly diagGroup = signal<ProductGroupKey>('drink_bakery');
  readonly diagWindow = signal<ElapsedWindowKey>('same_day');
  readonly diagIssue = signal<IssueTypeKey>('delivery_damage');
  readonly diagHasEvidence = signal(true);

  // Web 5.0 Express Order Claim Console state
  readonly selectedOrderId = signal<number | null>(null);
  readonly claimReason = signal<string>(QUICK_CLAIM_REASONS[0]);
  readonly claimNote = signal<string>('');
  readonly isSubmittingClaim = signal(false);

  // Web 5.0 Shipping Fee Estimator state
  readonly shipOrderAmount = signal(85_000);
  readonly shipWithin5Km = signal(true);

  // Interactive 8-Clause Explorer state
  readonly activeClauseId = signal<string>(POLICY_CLAUSES[0].id);
  readonly showAllClauses = signal(false);

  // Feedback state
  readonly copiedText = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);
  readonly toastTone = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly activeSealSpec = computed<ProductGroupSpec>(
    () => this.productGroups.find((g) => g.key === this.activeSealGroup()) ?? this.productGroups[0]
  );

  readonly activeClause = computed<PolicyClauseItem>(
    () => this.clauses.find((c) => c.id === this.activeClauseId()) ?? this.clauses[0]
  );

  // Diagnostic Engine Live Verdict
  readonly diagnosticVerdict = computed(() => {
    const group = this.diagGroup();
    const win = this.diagWindow();
    const issue = this.diagIssue();
    const hasEvidence = this.diagHasEvidence();

    if (issue === 'subjective') {
      return {
        eligible: false,
        badge: 'CHƯA ĐỦ ĐIỀU KIỆN',
        headline: 'Lý do cảm quan cá nhân nằm ngoài phạm vi hoàn trả',
        detail:
          'Theo Điều 2, Cà Phê Fiin chưa áp dụng đổi trả cho trường hợp thay đổi quyết định mua hàng hoặc chưa hợp khẩu vị chủ quan. Tuy nhiên đội ngũ quán vẫn sẵn sàng hỗ trợ điều chỉnh lượng đá/đường cho lần đặt kế tiếp.',
        resolution: 'Tư vấn công thức phù hợp qua 1900 1755',
        sla: 'Hỗ trợ tư vấn ngay',
        suggestedReason: QUICK_CLAIM_REASONS[2],
      };
    }

    if (!hasEvidence) {
      return {
        eligible: false,
        badge: 'THIẾU CHỨNG TỪ ĐỐI SOÁT',
        headline: 'Cần bổ sung mã đơn / hóa đơn và ảnh hiện trạng',
        detail:
          'Để đối soát chính xác giữa quầy pha chế và đối tác giao hàng, Quý khách cần giữ mã đơn trực tuyến (hoặc hóa đơn giấy) kèm hình ảnh/video hiện trạng sản phẩm.',
        resolution: 'Mở lịch sử đơn hàng để lấy lại mã đơn',
        sla: 'Xác minh ngay khi đủ thông tin',
        suggestedReason:
          issue === 'delivery_damage' ? QUICK_CLAIM_REASONS[0] : QUICK_CLAIM_REASONS[2],
      };
    }

    if (win === 'over_24h') {
      return {
        eligible: false,
        badge: 'QUÁ THỜI HẠN QUY ĐỊNH',
        headline: 'Đã vượt quá khung thời gian 24 giờ kể từ lúc nhận',
        detail:
          'Thời hạn tiếp nhận đổi trả tối đa là trong ngày đối với Thức uống/Bánh ngọt và trong 24 giờ đối với Trà/Cà phê gói hoặc Ly/Bình giữ nhiệt.',
        resolution: 'Liên hệ Tổng đài 1900 1755 để kiểm tra trường hợp đặc biệt',
        sla: 'Phản hồi trong 24 giờ',
        suggestedReason: QUICK_CLAIM_REASONS[2],
      };
    }

    if (group === 'drink_bakery' && win === 'within_24h') {
      return {
        eligible: false,
        badge: 'LƯU Ý THỜI HẠN TRONG NGÀY',
        headline: 'Thức uống & Bánh ngọt cần phản ánh trong cùng ngày nhận',
        detail:
          'Do đặc thù thực phẩm tươi pha chế trong ngày, yêu cầu đổi trả cho Thức uống & Bánh ngọt chỉ áp dụng từ lúc nhận hàng đến khi kết thúc ca làm việc cuối ngày của chi nhánh.',
        resolution: 'Gửi ngay trong ngày nếu chi nhánh còn mở (đến 22:30)',
        sla: 'Hạn cuối 22:30 cùng ngày',
        suggestedReason:
          issue === 'delivery_damage' ? QUICK_CLAIM_REASONS[0] : QUICK_CLAIM_REASONS[2],
      };
    }

    return {
      eligible: true,
      badge: 'ĐỦ ĐIỀU KIỆN 100%',
      headline:
        issue === 'delivery_damage'
          ? 'Áp dụng 1 Đổi 1 ngay do hư hỏng vận chuyển'
          : 'Áp dụng 1 Đổi 1 hoặc Hoàn tiền do lỗi chất lượng',
      detail:
        'Đơn hàng của bạn thỏa mãn đầy đủ Điều 2 & Điều 3. Cà Phê Fiin thu hồi và đổi mới 1:1 sản phẩm cùng loại (hoặc đổi món tương đương / hoàn tiền nếu tạm hết hàng).',
      resolution: '1 Đổi 1 cùng loại · Dự phòng: Đổi tương đương / Hoàn tiền',
      sla: 'Tiếp nhận & thẩm định tối đa 24 giờ',
      suggestedReason:
        issue === 'delivery_damage' ? QUICK_CLAIM_REASONS[0] : QUICK_CLAIM_REASONS[2],
    };
  });

  // Eligible orders for direct cancel/return console
  readonly claimableOrders = computed(() =>
    this.myOrders()
      .filter((o) => {
        const st = o.orderStatus.toLowerCase();
        return st !== 'cancelled' && st !== 'canceled' && st !== 'returned';
      })
      .slice(0, 6)
  );

  // Live Shipping Fee Estimator
  readonly shippingEstimate = computed(() => {
    const amount = this.shipOrderAmount();
    const within5 = this.shipWithin5Km();
    const freeThreshold = 99_000;
    const shortfall = Math.max(0, freeThreshold - amount);
    const progressPct = Math.min(100, Math.round((amount / freeThreshold) * 100));

    if (!within5) {
      return {
        feeLabel: 'Báo trước khi đặt',
        badge: 'NGOÀI BÁN KÍNH 5KM',
        isFree: false,
        note: 'Biểu phí đối tác vận chuyển ngoài 5km sẽ hiển thị minh bạch tại giỏ hàng trước khi bạn xác nhận.',
        shortfall,
        progressPct,
      };
    }

    if (amount >= freeThreshold) {
      return {
        feeLabel: '0đ',
        badge: 'MIỄN PHÍ GIAO HÀNG',
        isFree: true,
        note: 'Đơn hàng đạt mốc từ 99.000đ trong bán kính 0km – 5km — được miễn 100% phí vận chuyển.',
        shortfall: 0,
        progressPct: 100,
      };
    }

    return {
      feeLabel: '10.000đ',
      badge: 'PHÍ CHUẨN NỘI THÀNH',
      isFree: false,
      note: `Thêm ${this.formatVnd(shortfall)} nữa vào giỏ hàng để mở khóa Miễn Phí Giao Hàng (0đ).`,
      shortfall,
      progressPct,
    };
  });

  async ngOnInit(): Promise<void> {
    const [pageRes, footerRes, user] = await Promise.all([
      firstValueFrom(this.cmsPublic.getStaticPageByCode('RETURN_POLICY')).catch(() => null),
      firstValueFrom(this.cmsPublic.getFooterData()).catch(() => null),
      this.authService.ensureLoaded().catch(() => null),
    ]);

    if (pageRes?.success && pageRes.data?.title) {
      this.cmsPolicyTitle.set(pageRes.data.title);
    }

    if (footerRes?.success && footerRes.data?.branches?.length) {
      this.branches.set(footerRes.data.branches);
    }

    if (user) {
      const orders = await this.orderService.loadMyOrders().catch(() => []);
      this.myOrders.set(orders);
      const firstOpen = orders.find((o) => {
        const st = o.orderStatus.toLowerCase();
        return st !== 'cancelled' && st !== 'canceled' && st !== 'returned';
      });
      if (firstOpen) {
        this.selectedOrderId.set(firstOpen.orderId);
      }
    }
  }

  // 3D Guarantee Seal pointer tilt
  onSealPointerMove(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const normX = (event.clientX - rect.left) / rect.width - 0.5;
    const normY = (event.clientY - rect.top) / rect.height - 0.5;
    this.sealTiltY.set(Number((normX * 15).toFixed(2)));
    this.sealTiltX.set(Number((-normY * 13).toFixed(2)));
  }

  onSealPointerLeave(): void {
    this.sealTiltX.set(0);
    this.sealTiltY.set(0);
  }

  toggleSealFlip(): void {
    this.isSealFlipped.update((v) => !v);
  }

  selectSealGroup(group: ProductGroupKey): void {
    this.activeSealGroup.set(group);
    this.diagGroup.set(group);
    if (this.isSealFlipped()) {
      this.isSealFlipped.set(false);
    }
  }

  // Diagnostic controls
  setDiagGroup(group: ProductGroupKey): void {
    this.diagGroup.set(group);
    this.activeSealGroup.set(group);
  }

  setDiagWindow(win: ElapsedWindowKey): void {
    this.diagWindow.set(win);
  }

  setDiagIssue(issue: IssueTypeKey): void {
    this.diagIssue.set(issue);
  }

  toggleDiagEvidence(): void {
    this.diagHasEvidence.update((v) => !v);
  }

  applyVerdictToClaim(): void {
    this.claimReason.set(this.diagnosticVerdict().suggestedReason);
    this.scrollToSection('tram-yeu-cau');
  }

  // Claim Console handlers
  selectOrder(orderId: number): void {
    this.selectedOrderId.set(orderId);
  }

  selectQuickReason(reason: string): void {
    this.claimReason.set(reason);
  }

  onClaimNoteInput(event: Event): void {
    this.claimNote.set((event.target as HTMLTextAreaElement).value);
  }

  async submitOrderClaim(): Promise<void> {
    if (!this.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    const orderId = this.selectedOrderId();
    if (!orderId) {
      this.showToast('Vui lòng chọn một đơn hàng để gửi yêu cầu.', 'error');
      return;
    }
    const extra = this.claimNote().trim();
    const finalReason = extra ? `${this.claimReason()} — ${extra}` : this.claimReason();

    this.isSubmittingClaim.set(true);
    try {
      const msg = await this.orderService.cancelOrReturnOrder(orderId, finalReason);
      const updated = this.orderService.myOrders();
      this.myOrders.set(updated);
      this.claimNote.set('');
      const nextOpen = this.claimableOrders()[0];
      this.selectedOrderId.set(nextOpen ? nextOpen.orderId : null);
      this.showToast(msg || 'Đã gửi yêu cầu xử lý đơn hàng thành công!', 'success');
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'error' in err
          ? String((err as { error?: { message?: string } }).error?.message || '')
          : '';
      this.showToast(msg || 'Không thể gửi yêu cầu lúc này, vui lòng gọi 1900 1755.', 'error');
    } finally {
      this.isSubmittingClaim.set(false);
    }
  }

  // Shipping Estimator handlers
  onShipAmountInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (!Number.isNaN(val)) {
      this.shipOrderAmount.set(val);
    }
  }

  setShipRadius(within5Km: boolean): void {
    this.shipWithin5Km.set(within5Km);
  }

  // Clause explorer handlers
  selectClause(id: string): void {
    this.activeClauseId.set(id);
    if (this.showAllClauses()) {
      const el = document.getElementById(`clause-${id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  toggleAllClauses(): void {
    this.showAllClauses.update((v) => !v);
  }

  copyValue(value: string, label: string): void {
    navigator.clipboard?.writeText(value).then(() => {
      this.copiedText.set(value);
      this.showToast(`Đã sao chép ${label}: ${value}`, 'success');
      setTimeout(() => {
        if (this.copiedText() === value) this.copiedText.set(null);
      }, 2200);
    });
  }

  formatVnd(amount: number): string {
    return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
  }

  formatDate(raw: string): string {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('vi-VN');
  }

  getOrderStatusLabel(status: string): string {
    switch (status.toLowerCase()) {
      case 'pending':
        return 'Chờ xác nhận';
      case 'preparing':
      case 'processing':
        return 'Đang pha chế';
      case 'delivering':
      case 'shipping':
        return 'Đang giao';
      case 'completed':
      case 'delivered':
        return 'Đã giao';
      case 'cancelled':
      case 'canceled':
        return 'Đã hủy';
      default:
        return status;
    }
  }

  scrollToSection(sectionId: string): void {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navigateToHome(): void {
    this.router.navigate(['/home']);
  }

  private showToast(message: string, tone: 'success' | 'error'): void {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 2800);
  }
}
