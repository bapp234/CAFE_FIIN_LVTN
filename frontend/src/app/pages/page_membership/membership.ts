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
  LucideChevronDown,
  LucideChevronUp,
  LucideClock,
  LucideCopy,
  LucideCreditCard,
  LucideGift,
  LucidePhone,
  LucideSparkles,
  LucideStar,
} from '@lucide/angular';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { CustomerAuthService, CustomerProfile } from '../../services/customer_auth_service';
import { CustomerOrderService } from '../../services/customer_order_service';

export interface MemberTier {
  id: string;
  name: string;
  tagline: string;
  spendRequirement: string;
  earnRate: string;
  badgeLabel: string;
  isFeatured: boolean;
  benefits: string[];
}

export interface LoyaltyVoucher {
  id: string;
  code: string;
  discountDisplay: string;
  title: string;
  condition: string;
  expiry: string;
  category: 'all' | 'discount' | 'shipping' | 'special';
  stampText: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  isOpen: boolean;
}

@Component({
  selector: 'app-page-membership',
  imports: [
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    LucideAward,
    LucideGift,
    LucideStar,
    LucideSparkles,
    LucideCopy,
    LucideCheck,
    LucideChevronDown,
    LucideChevronUp,
    LucideCreditCard,
    LucideArrowRight,
    LucideClock,
    LucidePhone,
  ],
  templateUrl: './membership.html',
  styleUrls: ['./membership.css', './membership.vouchers.css', './membership.faq.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageMembership implements OnInit {
  private readonly router = inject(Router);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  readonly activeCategory = signal<'all' | 'discount' | 'shipping' | 'special'>('all');
  readonly copiedCode = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);

  readonly profile = signal<CustomerProfile | null>(null);
  readonly tiers = signal<MemberTier[]>([]);
  readonly vouchers = signal<LoyaltyVoucher[]>([]);
  readonly faqs = signal<FaqItem[]>([]);

  readonly filteredVouchers = computed(() => {
    const cat = this.activeCategory();
    const list = this.vouchers();
    if (cat === 'all') {
      return list;
    }
    return list.filter((v) => v.category === cat);
  });

  async ngOnInit(): Promise<void> {
    try {
      const user = await this.authService.ensureLoaded();
      if (!user) return;
      const [profile, wallet] = await Promise.all([
        this.authService.getProfile().catch(() => null),
        this.orderService.loadVoucherWallet().catch(() => null),
      ]);
      this.profile.set(profile);
      if (wallet?.availableVouchers?.length) {
        this.vouchers.set(
          wallet.availableVouchers.map((v) => ({
            id: String(v.voucherId),
            code: v.voucherCode,
            discountDisplay:
              v.discountType === 'Percentage'
                ? `GIẢM ${v.discountValue}%`
                : `GIẢM ${v.discountValue.toLocaleString('vi-VN')}đ`,
            title: v.voucherName,
            condition:
              v.description || `Đơn tối thiểu ${v.minOrderAmount.toLocaleString('vi-VN')}đ`,
            expiry: v.endDate
              ? `Hạn dùng: ${new Date(v.endDate).toLocaleDateString('vi-VN')}`
              : 'Đang áp dụng',
            category: 'discount',
            stampText: 'ƯU ĐÃI',
          })),
        );
      } else {
        this.vouchers.set([]);
      }
    } catch {
      this.profile.set(null);
      this.vouchers.set([]);
    }
  }

  selectCategory(cat: 'all' | 'discount' | 'shipping' | 'special'): void {
    this.activeCategory.set(cat);
  }

  toggleFaq(id: string): void {
    this.faqs.update((items) =>
      items.map((item) =>
        item.id === id ? { ...item, isOpen: !item.isOpen } : item
      )
    );
  }

  copyVoucherCode(code: string): void {
    navigator.clipboard?.writeText(code).then(() => {
      this.copiedCode.set(code);
      this.toastMessage.set(`Đã sao chép mã ${code} vào bộ nhớ tạm!`);
      setTimeout(() => {
        this.copiedCode.set(null);
        this.toastMessage.set(null);
      }, 2500);
    });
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
}
