import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, ViewChild, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PosOrderItem, PosPaymentEntry } from '../../models/pos.models';
import { PosStateService } from '../../services/pos_state.service';
import { AdminComboBoxComponent, ComboOption } from '../../../../admin/shared/components/admin_combo_box/admin_combo_box';
import { AdminCheckboxComponent } from '../../../../admin/shared/components/admin_checkbox/admin_checkbox';
import { VietnamBankService } from '../../../../admin/shared/services/vietnam_bank_service';

export type PaymentTabMode = 'cash' | 'qr' | 'split';

@Component({
  selector: 'app-pos-payment-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminComboBoxComponent, AdminCheckboxComponent],
  templateUrl: './pos_payment_modal.html',
  styleUrl: './pos_payment_modal.css',
})
export class PosPaymentModalComponent implements OnChanges {
  readonly pos = inject(PosStateService);
  private readonly bankService = inject(VietnamBankService);

  @Input() open = false;
  @Output() closed = new EventEmitter<void>();
  @ViewChild('cashInputEl') cashInputEl?: ElementRef<HTMLInputElement>;

  paymentMode: PaymentTabMode = 'cash';
  payCashAmount = 0;
  payQrAmount = 0;
  qrConfirmedMode: 'Auto' | 'Manual' | null = null;
  customerTipChange = false;
  printReceipt = true;
  showPromotions = false;
  qrImageFailed = false;

  selectedVoucherCode = '';
  selectedCustomerPhone = '';

  readonly quickAddDenoms = [5000, 10000, 20000, 50000, 100000];

  readonly voucherOptions = computed<ComboOption[]>(() => [
    { value: '', label: 'Không áp dụng mã giảm giá' },
    ...this.pos.availableVouchers().map((v) => ({
      value: v.code,
      label: v.label,
    })),
  ]);

  readonly customerOptions = computed<ComboOption[]>(() =>
    this.pos.crmCustomers().map((c) => ({
      value: c.phone,
      label: `${c.phone} · ${c.fullName} (${c.points} điểm)`,
    }))
  );

  ngOnChanges() {
    if (this.open) {
      const order = this.pos.activeOrder();
      this.paymentMode = 'cash';
      this.payCashAmount = this.pos.activeTotals().finalTotal;
      this.payQrAmount = 0;
      this.qrConfirmedMode = null;
      this.customerTipChange = false;
      this.printReceipt = this.pos.boundTerminal()?.autoPrintReceipt ?? true;
      this.showPromotions = false;
      this.qrImageFailed = false;
      this.selectedVoucherCode = order?.voucherCode ?? '';
      this.selectedCustomerPhone = order?.customerPhone ?? '';
      void this.bankService.ensureLoaded();
    }
  }

  get vietQrBankBin(): string {
    return this.pos.boundTerminal()?.vietQrBankBin?.trim() || '970422';
  }

  get vietQrAccountNo(): string {
    return this.pos.boundTerminal()?.vietQrAccountNo?.trim() || '0318999888';
  }

  get vietQrAccountName(): string {
    return this.pos.boundTerminal()?.vietQrAccountName?.trim() || 'CONG TY TNHH CA PHE FIIN SAI GON';
  }

  get vietQrBankShortName(): string {
    const bin = this.vietQrBankBin;
    const found = this.bankService.directory().find((b) => b.bin === bin);
    return found?.shortName || (bin === '970422' ? 'MBBank' : `BIN ${bin}`);
  }

  get vietQrTransferNote(): string {
    const order = this.pos.activeOrder();
    return `FC ${order?.orderCode || order?.draftLabel || 'POS'}`;
  }

  get vietQrImageUrl(): string | null {
    if (!this.pos.isOnline() || this.qrImageFailed || this.payQrAmount <= 0) return null;
    return this.bankService.buildVietQrUrl(
      this.vietQrBankBin,
      this.vietQrAccountNo,
      this.payQrAmount,
      this.vietQrTransferNote,
      this.vietQrAccountName,
    );
  }

  get vietQrBankSummary(): string {
    return `${this.vietQrBankShortName} · ${this.vietQrAccountNo} · ${this.vietQrAccountName}`;
  }

  get estimatedEarnPoints(): number {
    return Math.floor(this.pos.activeTotals().finalTotal / 10000);
  }

  onVoucherSelect(code: string) {
    this.pos.applyVoucher(code);
    this.selectedVoucherCode = this.pos.activeOrder()?.voucherCode ?? '';
    const updatedTotal = this.pos.activeTotals().finalTotal;
    if (this.paymentMode === 'cash') {
      this.payCashAmount = updatedTotal;
      this.payQrAmount = 0;
    } else if (this.paymentMode === 'qr') {
      this.payCashAmount = 0;
      this.payQrAmount = updatedTotal;
    } else {
      this.syncSplitQrFromCash();
    }
  }

  onCustomerSelect(phone: string) {
    this.pos.selectLoyaltyCustomer(phone);
    this.selectedCustomerPhone = this.pos.activeOrder()?.customerPhone ?? '';
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (!this.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closed.emit();
    } else if (event.key === 'F8') {
      event.preventDefault();
      this.setMode('cash');
      setTimeout(() => {
        this.cashInputEl?.nativeElement.focus();
        this.cashInputEl?.nativeElement.select();
      });
    }
  }

  get activeItems(): PosOrderItem[] {
    return (this.pos.activeOrder()?.items ?? []).filter((i) => i.kdsStatus !== 'Voided');
  }

  get totalDiscount(): number {
    const totals = this.pos.activeTotals();
    return totals.orderDiscountTotal + totals.loyaltyDiscount;
  }

  get hasPendingDraftItems(): boolean {
    return this.activeItems.some((i) => i.kdsStatus === 'Draft');
  }

  get smartCashSuggestions(): number[] {
    const total = this.pos.activeTotals().finalTotal;
    if (total <= 0) return [50000, 100000, 200000, 500000];

    const candidates = new Set<number>([total]);
    const steps = [10000, 50000, 100000, 200000, 500000];
    for (const step of steps) {
      const rounded = Math.ceil(total / step) * step;
      if (rounded > total) candidates.add(rounded);
    }
    for (const bill of [50000, 100000, 200000, 500000]) {
      if (bill > total) candidates.add(bill);
    }

    return Array.from(candidates)
      .sort((a, b) => a - b)
      .slice(0, 4);
  }

  isDrinkItem(item: PosOrderItem): boolean {
    const product = this.pos.products().find((p) => p.productId === item.productId);
    return product ? product.categoryId === 1 || product.categoryId === 2 : item.isPerishable;
  }

  formatItemMeta(item: PosOrderItem): string {
    const parts: string[] = [];
    if (this.isDrinkItem(item)) {
      if (item.sugarPercent !== 100) parts.push(`${item.sugarPercent}% đường`);
      if (item.icePercent === 0) parts.push('Không đá');
      else if (item.icePercent === 50) parts.push('Ít đá');
      else if (item.icePercent === -1) parts.push('Đá riêng');
      else if (item.icePercent !== 100) parts.push(`${item.icePercent}% đá`);
    }
    for (const tp of item.toppings) parts.push(`+${tp.toppingName}`);
    if (item.notes?.trim()) parts.push(`"${item.notes.trim()}"`);
    return parts.join(' · ');
  }

  setMode(mode: PaymentTabMode) {
    const total = this.pos.activeTotals().finalTotal;
    this.paymentMode = mode;
    this.qrImageFailed = false;
    if (mode === 'cash') {
      this.payCashAmount = total;
      this.payQrAmount = 0;
      this.qrConfirmedMode = null;
    } else if (mode === 'qr') {
      this.payCashAmount = 0;
      this.payQrAmount = total;
      this.qrConfirmedMode = null;
      this.customerTipChange = false;
    } else {
      this.payCashAmount = 0;
      this.payQrAmount = total;
      this.qrConfirmedMode = null;
      this.customerTipChange = false;
    }
  }

  setExactCash(amount: number) {
    this.payCashAmount = amount;
    if (this.paymentMode === 'split') {
      this.payQrAmount = Math.max(0, this.pos.activeTotals().finalTotal - amount);
    } else {
      this.payQrAmount = 0;
    }
  }

  addCashDenom(denom: number) {
    this.payCashAmount = (Number(this.payCashAmount) || 0) + denom;
    if (this.paymentMode === 'split') {
      this.payQrAmount = Math.max(0, this.pos.activeTotals().finalTotal - this.payCashAmount);
    }
  }

  clearCash() {
    this.payCashAmount = 0;
    if (this.paymentMode === 'split') {
      this.payQrAmount = this.pos.activeTotals().finalTotal;
    }
  }

  syncSplitQrFromCash() {
    const total = this.pos.activeTotals().finalTotal;
    const cash = Math.max(0, Number(this.payCashAmount) || 0);
    this.payQrAmount = Math.max(0, total - cash);
    if (this.payQrAmount === 0) this.qrConfirmedMode = null;
  }

  formatShortK(amount: number): string {
    return amount >= 1000 && amount % 1000 === 0 ? `${amount / 1000}k` : this.pos.fmt(amount);
  }

  get changeAmount(): number {
    const paid = (Number(this.payCashAmount) || 0) + (Number(this.payQrAmount) || 0);
    return Math.max(0, paid - this.pos.activeTotals().finalTotal);
  }

  get remainingDue(): number {
    const paid = (Number(this.payCashAmount) || 0) + (Number(this.payQrAmount) || 0);
    return Math.max(0, this.pos.activeTotals().finalTotal - paid);
  }

  simulateQrWebhook() {
    this.qrConfirmedMode = 'Auto';
    this.pos.notify('VietQR Pro đã tự động khớp giao dịch chuyển khoản!');
  }

  confirmQrManual() {
    this.qrConfirmedMode = 'Manual';
    this.pos.notify('Thu ngân đã xác nhận tay giao dịch VietQR (đã ghi log).');
  }

  confirmPayment() {
    const total = this.pos.activeTotals().finalTotal;
    const cash = Math.max(0, Number(this.payCashAmount) || 0);
    let qr = Math.max(0, Number(this.payQrAmount) || 0);

    if (this.paymentMode === 'split') {
      if (cash <= 0 || cash >= total) {
        this.pos.notify('Nhập tiền mặt lớn hơn 0 và nhỏ hơn tổng đơn để thanh toán kết hợp.', 'warning');
        return;
      }
      qr = total - cash;
    } else {
      if (cash + qr < total) {
        this.pos.notify(`Chưa đủ tiền thanh toán (còn thiếu ${this.pos.fmt(this.remainingDue)}).`, 'warning');
        return;
      }
      if (qr > 0 && !this.qrConfirmedMode) {
        this.pos.notify('Vui lòng xác nhận VietQR (Tự động hoặc Xác nhận tay) trước khi hoàn tất.', 'warning');
        return;
      }
    }

    const now = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const entries: PosPaymentEntry[] = [];
    const effectiveCash = Math.max(0, total - qr);

    if (effectiveCash > 0) {
      entries.push({ method: 'Cash', amount: effectiveCash, verificationMode: 'Manual', paidAt: now });
    }
    if (qr > 0) {
      entries.push({
        method: 'VietQR',
        amount: qr,
        verificationMode: this.paymentMode === 'split' ? 'Auto' : (this.qrConfirmedMode ?? 'Manual'),
        referenceCode: `VQR-${Date.now().toString().slice(-6)}`,
        paidAt: now,
      });
    }

    // TODO [Middle Drill]: Khi nối Backend/Ca làm việc, truyền thêm tipAmount = (customerTipChange ? changeAmount : 0)
    // để ghi riêng vào sổ tiền Tip thay vì tính vào tiền thối két.
    if (this.customerTipChange && this.changeAmount > 0) {
      this.pos.notify(`Đã ghi nhận khách tip tiền thừa ${this.pos.fmt(this.changeAmount)}.`);
    }

    this.pos.completePayment(entries, this.printReceipt);
    this.closed.emit();
  }
}
