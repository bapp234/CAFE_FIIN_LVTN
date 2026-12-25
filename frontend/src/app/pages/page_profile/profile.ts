import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideArrowRight,
  LucideAward,
  LucideCoins,
  LucideKeyRound,
  LucideLogOut,
  LucideMapPin,
  LucidePackage,
  LucidePlus,
  LucideRefreshCw,
  LucideShieldCheck,
  LucideShoppingBag,
  LucideTicket,
  LucideTrash2,
  LucideUser,
} from '@lucide/angular';
import { ButtonOrderComponent } from '../../components/button_order/button_order';
import { ComboBoxDfComponent } from '../../components/combo_box_df/combo_box_df';
import { ComboBoxMultiComponent, ComboBoxOption } from '../../components/combo_box_multi/combo_box_multi';
import { InputFloatingComponent } from '../../components/input_floating/input_floating';
import {
  CustomerAuthApiError,
  CustomerAuthService,
  CustomerProfile,
} from '../../services/customer_auth_service';
import {
  CustomerOrderDto,
  CustomerOrderService,
} from '../../services/customer_order_service';
import { WidgetHeader } from '../../widgets/widget_header/header';
import { WidgetLandingFooter } from '../../widgets/widget_landingFooter/landingFooter';
import { WidgetOrderTracking } from '../../widgets/widget_order_tracking/orderTracking';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { API_ORIGIN, API_V1_URL } from '../../core/api_config';
import {
  AddressDraft,
  PROFILE_GENDER_OPTIONS,
  ProfileTab,
  ProvinceOption,
  TIER_LABELS,
  VALID_PROFILE_TABS,
  WardOption,
  canCancelOrderDirectly,
  canRequestOrderReturn,
  computeEstimatedDiscount,
  extractHttpErrorMessage,
  formatVoucherShort,
  formatVnd,
  getOrderStatusLabel,
  isPercentDiscount,
} from './profile.helpers';

@Component({
  selector: 'app-page-profile',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    WidgetHeader,
    WidgetLandingFooter,
    WidgetOrderTracking,
    MediaFrameComponent,
    InputFloatingComponent,
    ButtonOrderComponent,
    ComboBoxMultiComponent,
    ComboBoxDfComponent,
    LucideUser,
    LucideMapPin,
    LucideLogOut,
    LucideShoppingBag,
    LucideKeyRound,
    LucideTicket,
    LucideCoins,
    LucidePackage,
    LucidePlus,
    LucideTrash2,
    LucideArrowRight,
    LucideAward,
    LucideRefreshCw,
    LucideShieldCheck,
  ],
  templateUrl: './profile.html',
  styleUrls: ['./profile.css', './profile.forms.css', './profile.commerce.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageProfile implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(CustomerAuthService);
  private readonly orderService = inject(CustomerOrderService);

  readonly activeTab = signal<ProfileTab>('info');
  readonly profile = signal<CustomerProfile | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMsg = signal('');
  readonly successMsg = signal('');

  // Giỏ hàng, Voucher & Đơn hàng từ DB
  readonly cartCount = this.orderService.cartCount;
  readonly cartItems = this.orderService.cartItems;
  readonly cartSubtotal = this.orderService.cartSubtotal;
  readonly cartPairCount = this.orderService.cartPairCount;
  readonly cartPairDiscount = this.orderService.cartPairDiscount;
  readonly wallet = this.orderService.wallet;
  readonly myOrders = this.orderService.myOrders;
  readonly retailBranches = this.orderService.retailBranches;
  readonly selectedBranchId = signal<number>(1);
  readonly selectedOrderType = signal<'OnlineDelivery' | 'OnlinePickUp'>('OnlineDelivery');
  readonly selectedPaymentMethod = signal<'VietQR' | 'Cash'>('VietQR');
  readonly selectedCustomerVoucherId = signal<number | null>(null);
  readonly placingOrder = signal(false);
  readonly redeemingVoucherId = signal<number | null>(null);
  readonly cancellingOrderId = signal<number | null>(null);
  readonly payingOrder = signal<{ orderId: number; orderCode: string; totalAmount: number } | null>(null);
  readonly confirmingPayment = signal(false);

  readonly availableCustomerVouchers = computed(() =>
    this.wallet().myVouchers.filter((v) => v.status === 'Available')
  );

  readonly estimatedDiscount = computed(() =>
    computeEstimatedDiscount(
      this.selectedCustomerVoucherId(),
      this.cartSubtotal(),
      this.availableCustomerVouchers(),
    )
  );

  readonly estimatedShipping = computed(() =>
    this.selectedOrderType() === 'OnlineDelivery' &&
    this.cartSubtotal() > 0 &&
    this.cartSubtotal() < 200000
      ? 15000
      : 0
  );

  readonly estimatedTotal = computed(() =>
    Math.max(0, this.cartSubtotal() - this.cartPairDiscount() - this.estimatedDiscount() + this.estimatedShipping())
  );

  readonly addresses = signal<AddressDraft[]>([]);
  readonly isAddingAddress = signal(false);
  readonly isChangingPassword = signal(false);
  readonly provinces = signal<ProvinceOption[]>([]);
  readonly wards = signal<WardOption[]>([]);
  readonly selectedProvinceId = signal('');
  readonly selectedWardId = signal('');
  readonly openDropdown = signal<'province' | 'ward' | null>(null);

  readonly genderOptions: ComboBoxOption[] = PROFILE_GENDER_OPTIONS;

  readonly provinceOptions = computed<ComboBoxOption[]>(() =>
    this.provinces().map((p) => ({ value: p.provinceId, label: p.name })),
  );

  readonly wardOptions = computed<ComboBoxOption[]>(() =>
    this.wards().map((w) => ({ value: w.wardId, label: w.name })),
  );

  readonly selectedProvinceName = computed(() => {
    const id = this.selectedProvinceId();
    return this.provinces().find((p) => p.provinceId === id)?.name || '-- Chọn Tỉnh / Thành phố --';
  });

  readonly selectedWardName = computed(() => {
    const id = this.selectedWardId();
    return this.wards().find((w) => w.wardId === id)?.name || '-- Chọn Phường / Xã --';
  });

  readonly tierLabel = computed(() => {
    const tier = this.profile()?.membershipTier || 'Standard';
    return TIER_LABELS[tier] || tier;
  });

  readonly userInitials = computed(() => {
    const name = (this.profile()?.fullName || this.profile()?.username || 'F').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  readonly memberProgress = computed(() => {
    const p = this.profile();
    const spent = p?.totalSpent ?? 0;
    const thresholds = [
      { key: 'Standard', min: 0 },
      { key: 'Silver', min: 1_000_000 },
      { key: 'Gold', min: 5_000_000 },
      { key: 'VIP', min: 15_000_000 },
    ];
    let idx = 0;
    for (let i = thresholds.length - 1; i >= 0; i--) {
      if (spent >= thresholds[i].min) {
        idx = i;
        break;
      }
    }
    const cur = thresholds[idx];
    const next = idx < thresholds.length - 1 ? thresholds[idx + 1] : null;
    if (!next) {
      return { percent: 100, caption: 'Đã đạt hạng cao nhất' };
    }
    const pct = Math.min(100, Math.round(((spent - cur.min) / Math.max(1, next.min - cur.min)) * 100));
    const rem = Math.max(0, next.min - spent);
    return {
      percent: pct,
      caption: `Còn ${formatVnd(rem)} lên ${next.key}`,
    };
  });

  readonly profileForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    phoneNumber: [''],
    gender: [''],
    defaultAddress: [''],
  });

  readonly passwordForm = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(6)]],
    confirmPassword: ['', [Validators.required]],
  });

  readonly addressForm = this.fb.nonNullable.group({
    label: ['Nhà riêng', [Validators.required]],
    receiverName: ['', [Validators.required]],
    receiverPhone: ['', [Validators.required]],
    fullAddress: ['', [Validators.required, Validators.minLength(5)]],
    isDefault: [true],
  });

  ngOnInit(): void {
    const tabParam = this.route.snapshot.queryParamMap.get('tab') as ProfileTab | null;
    if (tabParam && VALID_PROFILE_TABS.includes(tabParam)) {
      this.activeTab.set(tabParam);
    }

    void this.loadProfile();
    void this.loadProvinces();
    void this.orderService.loadRetailBranches().then((list) => {
      if (list.length > 0 && !list.some((b) => b.branchId === this.selectedBranchId())) {
        this.selectedBranchId.set(list[0].branchId);
      }
    });

    const timer = setInterval(() => {
      if (this.activeTab() === 'orders' && this.profile()) {
        void this.orderService.loadMyOrders();
        void this.refreshProfileSilent();
      }
    }, 4000);
    this.destroyRef.onDestroy(() => clearInterval(timer));

    const pwToken = this.route.snapshot.queryParamMap.get('pwToken');
    if (pwToken) {
      void this.confirmPasswordToken(pwToken);
    }

    const vnpay = this.route.snapshot.queryParamMap.get('vnpay');
    const code = this.route.snapshot.queryParamMap.get('orderCode') ?? '';
    if (vnpay === 'success' || vnpay === 'failed') {
      this.activeTab.set('orders');
      if (vnpay === 'success') this.successMsg.set(`VNPay phản hồi thành công đơn ${code}. Đang đồng bộ trạng thái thanh toán.`);
      else this.errorMsg.set(`Giao dịch VNPay đơn ${code} chưa hoàn tất hoặc bị hủy.`);
    }
  }

  private async refreshProfileSilent(): Promise<void> {
    try {
      const p = await this.authService.getProfile();
      this.profile.set(p);
    } catch {
      // ignore silent refresh errors
    }
  }

  private async loadCustomerCommerceData(): Promise<void> {
    try {
      await Promise.all([
        this.orderService.loadCart(),
        this.orderService.loadVoucherWallet(),
        this.orderService.loadMyOrders(),
      ]);
    } catch {
      this.errorMsg.set('Phiên khách hàng chưa được xác thực hoặc đã hết hạn. Vui lòng đăng nhập lại.');
    }
  }

  async confirmPasswordToken(token: string): Promise<void> {
    this.activeTab.set('password');
    try {
      await firstValueFrom(
        this.http.get(`${API_V1_URL}/auth/change-password/confirm`, {
          params: { token },
          withCredentials: true,
        }),
      );
      this.successMsg.set('Đổi mật khẩu thành công!');
    } catch {
      this.errorMsg.set('Liên kết xác nhận đổi mật khẩu không hợp lệ hoặc đã hết hạn.');
    }
  }

  async loadProvinces(): Promise<void> {
    try {
      const list = await firstValueFrom(
        this.http.get<ProvinceOption[]>(`${API_ORIGIN}/api/locations/provinces`),
      );
      this.provinces.set(list ?? []);
    } catch {
      this.provinces.set([]);
    }
  }

  toggleDropdown(type: 'province' | 'ward'): void {
    if (type === 'ward' && !this.selectedProvinceId()) {
      return;
    }
    this.openDropdown.update((cur) => (cur === type ? null : type));
  }

  async onProvinceChange(provinceId: string | undefined): Promise<void> {
    const nextProvinceId = provinceId ?? '';
    this.selectedProvinceId.set(nextProvinceId);
    this.selectedWardId.set('');
    this.wards.set([]);
    this.openDropdown.set(null);
    if (!nextProvinceId) {
      return;
    }
    try {
      const list = await firstValueFrom(
        this.http.get<WardOption[]>(`${API_ORIGIN}/api/locations/wards`, {
          params: { provinceId: nextProvinceId },
        }),
      );
      this.wards.set(list ?? []);
    } catch {
      this.wards.set([]);
    }
  }

  onWardChange(wardId: string | undefined): void {
    this.selectedWardId.set(wardId ?? '');
    this.openDropdown.set(null);
  }

  onGenderChange(gender: string | undefined): void {
    this.profileForm.controls.gender.setValue(gender ?? '');
  }

  onOrderTypeChange(value: string | undefined): void {
    this.selectedOrderType.set(value === 'OnlinePickUp' ? 'OnlinePickUp' : 'OnlineDelivery');
  }

  onPaymentMethodChange(value: string | undefined): void {
    this.selectedPaymentMethod.set(value === 'Cash' ? 'Cash' : 'VietQR');
  }

  getVietQrUrl(orderCode: string, amount: number): string {
    const safeAmount = Math.max(0, Math.round(amount));
    const addInfo = encodeURIComponent(`FIIN ${orderCode}`);
    const accName = encodeURIComponent('CONG TY TNHH CA PHE FIIN SAI GON');
    return `https://img.vietqr.io/image/MB-0318999888-compact2.png?amount=${safeAmount}&addInfo=${addInfo}&accountName=${accName}`;
  }

  openPaymentModal(order: { orderId: number; orderCode: string; totalAmount: number }): void {
    this.errorMsg.set('');
    this.payingOrder.set({
      orderId: order.orderId,
      orderCode: order.orderCode,
      totalAmount: order.totalAmount,
    });
  }

  closePaymentModal(): void {
    if (this.confirmingPayment()) return;
    this.payingOrder.set(null);
  }

  async confirmOnlinePayment(): Promise<void> {
    const target = this.payingOrder();
    if (!target) return;
    this.confirmingPayment.set(true);
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      const refCode = `VQR-${target.orderCode}`;
      const res = await this.orderService.payOrder(target.orderId, 'VietQR', refCode);
      const cur = this.profile();
      if (cur && res.loyaltyPoints >= 0) {
        this.profile.set({ ...cur, loyaltyPoints: res.loyaltyPoints });
      }
      this.payingOrder.set(null);
      this.activeTab.set('orders');
      this.successMsg.set(
        `Thanh toán VietQR thành công cho đơn ${target.orderCode} (${formatVnd(target.totalAmount)})! Đơn đã đồng bộ trạng thái "Đã trả Online" xuống quầy POS.`
      );
    } catch (err: unknown) {
      this.errorMsg.set(extractHttpErrorMessage(err, 'Không thể xác nhận thanh toán. Vui lòng thử lại.'));
    } finally {
      this.confirmingPayment.set(false);
    }
  }

  setTab(tab: ProfileTab): void {
    this.activeTab.set(tab);
    this.errorMsg.set('');
    this.successMsg.set('');
    if (this.profile() && (tab === 'cart' || tab === 'orders' || tab === 'vouchers')) {
      void this.loadCustomerCommerceData();
    }
  }

  async loadProfile(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');
    try {
      const data = await this.authService.getProfile();
      this.applyProfile(data);
      await this.loadCustomerCommerceData();
    } catch {
      this.profile.set(null);
      this.errorMsg.set('Chưa có thông tin');
    } finally {
      this.loading.set(false);
    }
  }

  private applyProfile(data: CustomerProfile): void {
    this.profile.set(data);
    this.profileForm.patchValue({
      fullName: data.fullName || '',
      phoneNumber: data.phoneNumber || '',
      gender: data.gender || '',
      defaultAddress: data.defaultAddress || '',
    });
    this.addressForm.patchValue({
      receiverName: data.fullName || '',
      receiverPhone: data.phoneNumber || '',
    });
  }

  async onSaveProfile(): Promise<void> {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      const raw = this.profileForm.getRawValue();
      const updated = await this.authService.updateProfile({
        fullName: raw.fullName,
        phoneNumber: raw.phoneNumber || null,
        email: this.profile()?.email ?? null,
        dateOfBirth: this.profile()?.dateOfBirth ?? null,
        gender: raw.gender || null,
      });

      const savedStreet = raw.defaultAddress.trim();
      if (this.selectedProvinceId() && this.selectedWardId() && savedStreet) {
        await firstValueFrom(
          this.http.put(
            `${API_V1_URL}/customer/default-address`,
            {
              receiverName: raw.fullName,
              receiverPhone: raw.phoneNumber || '',
              provinceId: this.selectedProvinceId(),
              wardId: this.selectedWardId(),
              streetAddress: savedStreet,
            },
            { withCredentials: true },
          ),
        );
      }

      this.applyProfile(updated);
      if (savedStreet) {
        this.profileForm.controls.defaultAddress.setValue(savedStreet);
      }
      this.successMsg.set('Đã cập nhật thông tin hồ sơ thành công.');
    } catch (err) {
      if (err instanceof CustomerAuthApiError) {
        this.errorMsg.set(err.message);
      } else {
        this.errorMsg.set('Không thể cập nhật hồ sơ (hãy kiểm tra Backend API).');
      }
    } finally {
      this.saving.set(false);
    }
  }

  toggleChangePassword(): void {
    this.isChangingPassword.update((v) => !v);
    this.errorMsg.set('');
    this.successMsg.set('');
    if (!this.isChangingPassword()) {
      this.passwordForm.reset();
    }
  }

  async onSubmitChangePassword(): Promise<void> {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      this.errorMsg.set('Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới (tối thiểu 6 ký tự).');
      return;
    }
    const { currentPassword, newPassword, confirmPassword } = this.passwordForm.getRawValue();
    if (newPassword !== confirmPassword) {
      this.errorMsg.set('Mật khẩu xác nhận không khớp.');
      return;
    }
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      await firstValueFrom(
        this.http.post(
          `${API_V1_URL}/auth/change-password/request`,
          { currentPassword, newPassword },
          { withCredentials: true },
        ),
      );
      this.successMsg.set('Đã gửi email xác nhận đổi mật khẩu. Vui lòng kiểm tra hộp thư.');
      this.passwordForm.reset();
    } catch {
      this.errorMsg.set('Mật khẩu hiện tại không đúng hoặc không thể gửi email.');
    }
  }

  toggleAddAddress(): void {
    this.isAddingAddress.update((v) => !v);
  }

  onAddDraftAddress(): void {
    if (this.addressForm.invalid) {
      this.addressForm.markAllAsTouched();
      return;
    }
    const val = this.addressForm.getRawValue();
    const list = this.addresses();
    const shouldDefault = val.isDefault || list.length === 0;
    const nextList = list.map((a) => (shouldDefault ? { ...a, isDefault: false } : a));
    nextList.unshift({
      id: Date.now(),
      label: val.label,
      receiverName: val.receiverName,
      receiverPhone: val.receiverPhone,
      fullAddress: val.fullAddress,
      isDefault: shouldDefault,
    });
    this.addresses.set(nextList);
    this.isAddingAddress.set(false);
    this.addressForm.patchValue({ fullAddress: '' });
    this.successMsg.set('Đã thêm địa chỉ vào giao diện (sẽ lưu xuống DB khi nối API sổ địa chỉ).');
  }

  onRemoveDraftAddress(id: number): void {
    this.addresses.update((list) => list.filter((a) => a.id !== id));
  }

  async onLogout(): Promise<void> {
    await this.authService.logout();
    void this.router.navigateByUrl('/home');
  }

  navigateToHome(): void {
    void this.router.navigateByUrl('/home');
  }

  async refreshOrdersNow(): Promise<void> {
    await Promise.all([this.orderService.loadMyOrders(), this.refreshProfileSilent()]);
  }

  navigateToMenu(): void {
    void this.router.navigateByUrl('/san-pham');
  }

  applyVoucherToCart(customerVoucherId: number): void {
    this.selectedCustomerVoucherId.set(customerVoucherId);
    this.setTab('cart');
    this.successMsg.set('Đã chọn sẵn voucher cho giỏ hàng của bạn.');
  }

  async redeemVoucher(voucherId: number): Promise<void> {
    this.redeemingVoucherId.set(voucherId);
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      const remainingPoints = await this.orderService.redeemVoucher(voucherId);
      const cur = this.profile();
      if (cur) {
        this.profile.set({ ...cur, loyaltyPoints: remainingPoints });
      }
      this.successMsg.set('Đổi voucher thành công! Mã đã được lưu vào Ví Voucher.');
    } catch (err: unknown) {
      this.errorMsg.set(extractHttpErrorMessage(err, 'Không đủ Điểm Fiin hoặc voucher đã hết lượt.'));
    } finally {
      this.redeemingVoucherId.set(null);
    }
  }

  async removeCartItem(cartItemId: number): Promise<void> {
    this.errorMsg.set('');
    try {
      await this.orderService.removeCartItem(cartItemId);
    } catch {
      this.errorMsg.set('Không thể xóa món khỏi giỏ hàng.');
    }
  }

  async placeOrder(): Promise<void> {
    if (this.cartItems().length === 0) return;
    this.placingOrder.set(true);
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      const result = await this.orderService.placeOrder(
        this.selectedOrderType(),
        this.selectedCustomerVoucherId(),
        this.selectedBranchId() || 1
      );
      this.selectedCustomerVoucherId.set(null);
      await this.refreshProfileSilent();
      this.activeTab.set('orders');
      if (this.selectedPaymentMethod() === 'VietQR' && result.totalAmount > 0) {
        this.openPaymentModal({
          orderId: result.orderId,
          orderCode: result.orderCode,
          totalAmount: result.totalAmount,
        });
        this.successMsg.set(
          `Đã tạo đơn ${result.orderCode}. Vui lòng quét mã VietQR để hoàn tất thanh toán trực tuyến.`
        );
      } else {
        this.successMsg.set(
          `Đặt hàng thành công (Thanh toán khi nhận hàng)! Mã đơn ${result.orderCode} (${result.totalAmount.toLocaleString('vi-VN')}đ).`
        );
      }
    } catch (err: unknown) {
      this.errorMsg.set(extractHttpErrorMessage(err, 'Đặt hàng thất bại. Vui lòng thử lại.'));
    } finally {
      this.placingOrder.set(false);
    }
  }

  async cancelOrReturnOrder(order: CustomerOrderDto): Promise<void> {
    const isCancellable = order.orderStatus === 'Pending' || order.orderStatus === 'Confirmed';
    const promptLabel = isCancellable
      ? `Nhập lý do hủy đơn ${order.orderCode}:`
      : `Đơn ${order.orderCode} đã qua bước pha chế. Nhập lý do yêu cầu trả món:`;
    const reason = window.prompt(promptLabel, isCancellable ? 'Đổi ý đặt món' : 'Món chưa đúng yêu cầu');
    if (reason === null) return;

    this.cancellingOrderId.set(order.orderId);
    this.errorMsg.set('');
    this.successMsg.set('');
    try {
      const msg = await this.orderService.cancelOrReturnOrder(order.orderId, reason.trim() || 'Khách yêu cầu');
      await this.orderService.loadVoucherWallet();
      this.successMsg.set(msg);
    } catch (err: unknown) {
      this.errorMsg.set(extractHttpErrorMessage(err, 'Không thể xử lý yêu cầu hủy/trả món.'));
    } finally {
      this.cancellingOrderId.set(null);
    }
  }

  readonly confirmingReceivedId = signal<number | null>(null);

  async payWithVnPay(orderId: number): Promise<void> {
    this.errorMsg.set('');
    try {
      const url = await this.orderService.createVnPayUrl(orderId);
      if (url) window.location.href = url;
    } catch (err: unknown) { this.errorMsg.set(extractHttpErrorMessage(err, 'Không thể khởi tạo VNPay Sandbox.')); }
  }

  async confirmOrderReceived(orderId: number): Promise<void> {
    this.confirmingReceivedId.set(orderId);
    this.errorMsg.set('');
    try { this.successMsg.set(await this.orderService.confirmOrderReceived(orderId)); }
    catch (err: unknown) { this.errorMsg.set(extractHttpErrorMessage(err, 'Không thể xác nhận nhận hàng.')); }
    finally { this.confirmingReceivedId.set(null); }
  }

  readonly orderStatusLabel = getOrderStatusLabel;
  readonly isPercent = isPercentDiscount;
  readonly formatDiscountShort = formatVoucherShort;
  readonly canCancelDirectly = canCancelOrderDirectly;
  readonly canRequestReturn = canRequestOrderReturn;
  readonly formatCurrency = formatVnd;
}