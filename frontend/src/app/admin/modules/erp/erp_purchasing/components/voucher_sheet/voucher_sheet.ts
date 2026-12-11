import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import {
  LucideCheck,
  LucideCopy,
  LucideCreditCard,
  LucideDownload,
  LucideFileCode,
  LucidePackageCheck,
  LucidePlus,
  LucidePrinter,
  LucideSend,
  LucideShieldCheck,
  LucideTrash2,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { numberToVietnameseCurrency } from '../../utils/vietnamese_number.util';
import { downloadVoucherCsvTemplate, parseVietnameseTaxInvoiceXml, parseVoucherCsv } from '../../utils/voucher_io.util';

export interface VatRateItem {
  taxRateId: number;
  taxCode: string;
  taxName: string;
  ratePercent: number;
  isTaxExempt: boolean;
}

export interface SupplierOption {
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  taxCode?: string;
  address?: string;
  phone?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankAccountHolder?: string;
}

export interface VariantLookupOption {
  variantId: number;
  productCode: string;
  productName: string;
  sizeName: string;
  unit: string;
  canBePurchased: boolean;
  averageCost: number;
}

export interface VoucherLineForm {
  poItemId: number | null;
  variantId: number | null;
  itemName: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
  taxRateId: number | null;
  vatPercent: number;
  notes: string;
}

export interface PaymentHistoryRow {
  paymentId: number;
  amount: number;
  paymentMethod: string;
  paymentRefCode: string | null;
  paidAt: string;
  notes: string | null;
}

@Component({
  selector: 'app-voucher-sheet',
  templateUrl: './voucher_sheet.html',
  styleUrl: './voucher_sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    DecimalPipe,
    AdminButtonComponent,
    LucideCheck,
    LucideCopy,
    LucideCreditCard,
    LucideDownload,
    LucideFileCode,
    LucidePackageCheck,
    LucidePlus,
    LucidePrinter,
    LucideSend,
    LucideShieldCheck,
    LucideTrash2,
    LucideUpload,
    LucideX,
  ],
})
export class VoucherSheetComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);

  readonly poId = input<number | null>(null);
  readonly suppliers = input<SupplierOption[]>([]);
  readonly closed = output<boolean>();

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);

  // Kiểu liên chứng từ chuẩn Việt Nam: Liên 1 (Mực Xanh) | Liên 2 (Mực Đỏ) | Đen trắng
  readonly inkTheme = signal<'blue' | 'red' | 'mono'>('blue');

  readonly taxRates = signal<VatRateItem[]>([]);
  readonly purchasableVariants = signal<VariantLookupOption[]>([]);

  // Header fields
  readonly currentPoId = signal<number | null>(null);
  readonly poCode = signal('');
  readonly receiptCode = signal('');
  readonly status = signal('Draft');
  readonly paymentStatus = signal('Unpaid');
  readonly supplierId = signal<number>(0);
  readonly expectedDeliveryDate = signal('');
  readonly debitAccount = signal('152');
  readonly creditAccount = signal('331');
  readonly notes = signal('');

  // Timestamps for Digital Signature Stamps
  readonly createdAt = signal('');
  readonly quotedAt = signal('');
  readonly receivedAt = signal('');

  // B2B Magic Link info
  readonly quoteUrl = signal('');
  readonly quoteExpiresAt = signal('');
  readonly supplierQuoteCode = signal('');
  readonly supplierQuoteNote = signal('');

  // HĐĐT & Mẫu 01-VT fields
  readonly deliveryPersonName = signal('');
  readonly invoiceSerial = signal('');
  readonly invoiceNumber = signal('');
  readonly invoiceDate = signal(new Date().toISOString().slice(0, 10));
  readonly invoiceLookupCode = signal('');

  // Payment tracking
  readonly paidAmount = signal(0);
  readonly payments = signal<PaymentHistoryRow[]>([]);
  readonly showPayModal = signal(false);
  readonly payAmount = signal(0);
  readonly payMethod = signal<'BankTransfer' | 'Cash'>('BankTransfer');
  readonly payRefCode = signal('');
  readonly payNotes = signal('');

  readonly lines = signal<VoucherLineForm[]>([]);

  readonly selectedSupplier = computed(() =>
    this.suppliers().find((s) => s.supplierId === Number(this.supplierId())) ?? null,
  );

  // Phân tách giai đoạn chứng từ chuẩn B2B Việt Nam:
  // 1. Draft: Soạn RFQ (không có giá, không có HĐĐT, không có nút Duyệt PO)
  // 2. SentRfq: Đã gửi Magic Link, khóa chờ NCC phản hồi báo giá
  // 3. Quoted: Đã nhận báo giá NCC -> hiện giá readonly + Chữ ký điện tử NCC + nút Xác nhận Đặt hàng (PO)
  // 4. Ordered: Đã xác nhận PO -> chuyển sang mẫu 01-VT cho phép đối chiếu SL thực nhập & HĐĐT
  // 5. Received: Đã lập Phiếu nhập kho Mẫu 01-VT -> khóa chứng từ + đóng đủ Chữ ký điện tử 2 bên + Thanh toán NCC
  readonly isRfqStage = computed(() => this.status() === 'Draft' || this.status() === 'SentRfq');
  readonly isDraftEditable = computed(() => this.status() === 'Draft');
  readonly isQuotedStage = computed(() => this.status() === 'Quoted');
  readonly isVoucher01VT = computed(() => this.status() === 'Ordered' || this.status() === 'Received');
  readonly isReceivingMode = computed(() => this.status() === 'Ordered');
  readonly isLocked = computed(() => this.status() === 'Received' || this.status() === 'Cancelled');

  readonly computedTotals = computed(() => {
    const useReceived = this.isVoucher01VT();
    let subTotal = 0;
    let taxAmount = 0;
    for (const line of this.lines()) {
      const qty = useReceived ? Number(line.receivedQty || 0) : Number(line.orderedQty || 0);
      const net = Math.round(qty * Number(line.unitPrice || 0));
      const tax = Math.round((net * Number(line.vatPercent || 0)) / 100);
      subTotal += net;
      taxAmount += tax;
    }
    const totalAmount = subTotal + taxAmount;
    const remainingDebt = Math.max(0, totalAmount - this.paidAmount());
    return {
      subTotal,
      taxAmount,
      totalAmount,
      remainingDebt,
      requiresNonCash: totalAmount >= 5000000,
      amountInWords: numberToVietnameseCurrency(totalAmount),
    };
  });

  readonly documentTitle = computed(() => {
    switch (this.status()) {
      case 'Draft':
      case 'SentRfq':
        return 'PHIẾU YÊU CẦU BÁO GIÁ';
      case 'Quoted':
        return 'BẢNG BÁO GIÁ & XÁC NHẬN ĐẶT HÀNG';
      case 'Ordered':
      case 'Received':
        return 'PHIẾU NHẬP KHO';
      default:
        return 'PHIẾU MUA HÀNG (ĐÃ HỦY)';
    }
  });

  readonly copyLabel = computed(() => {
    if (this.inkTheme() === 'blue') return 'Liên 1: Lưu nội bộ (Kế toán / Thủ kho)';
    if (this.inkTheme() === 'red') return 'Liên 2: Giao Nhà cung cấp / Đối tác';
    return 'Bản in chuẩn đen trắng';
  });

  readonly todayFormatted = computed(() => {
    const raw = this.isVoucher01VT() && this.invoiceDate() ? this.invoiceDate() : new Date().toISOString().slice(0, 10);
    const d = new Date(raw);
    return `Ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}`;
  });

  formatStampDate(iso: string): string {
    if (!iso) {
      const n = new Date();
      return `${String(n.getDate()).padStart(2, '0')}/${String(n.getMonth() + 1).padStart(2, '0')}/${n.getFullYear()} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
    }
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  ngOnInit(): void {
    this.currentPoId.set(this.poId());
    void this.initLookupsAndData();
  }

  private async initLookupsAndData(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [taxRes, varRes] = await Promise.all([
        firstValueFrom(this.http.get<{ data?: VatRateItem[] }>(`${API_V1_URL}/erp/tax-rates`, { withCredentials: true })),
        firstValueFrom(this.http.get<{ data?: VariantLookupOption[] }>(`${API_V1_URL}/erp/variants`, { withCredentials: true })),
      ]);
      this.taxRates.set(taxRes.data ?? []);
      this.purchasableVariants.set((varRes.data ?? []).filter((v) => v.canBePurchased));

      if (this.currentPoId()) {
        await this.loadDetail(this.currentPoId()!);
      } else {
        const firstSup = this.suppliers()[0];
        if (firstSup) this.supplierId.set(firstSup.supplierId);
        this.addEmptyLine();
      }
    } catch {
      this.toast.error('Không thể tải danh mục thuế và hàng hóa kho.');
    } finally {
      this.isLoading.set(false);
    }
  }

  private defaultVatRate(): VatRateItem | undefined {
    return this.taxRates().find((t) => t.taxCode === 'VAT8') ?? this.taxRates()[0];
  }

  private async loadDetail(id: number): Promise<void> {
    const res = await firstValueFrom(
      this.http.get<{ data?: { header: Record<string, unknown>; items: Record<string, unknown>[]; payments: PaymentHistoryRow[] } }>(
        `${API_V1_URL}/erp/purchase-orders/${id}`,
        { withCredentials: true },
      ),
    );
    const d = res.data;
    if (!d) return;
    const h = d.header;
    this.currentPoId.set(Number(h['poId']));
    this.poCode.set(String(h['poCode'] ?? ''));
    this.receiptCode.set(String(h['receiptCode'] ?? ''));
    this.status.set(String(h['status'] ?? 'Draft'));
    this.paymentStatus.set(String(h['paymentStatus'] ?? 'Unpaid'));
    this.supplierId.set(Number(h['supplierId'] ?? 0));
    this.expectedDeliveryDate.set(h['expectedDeliveryDate'] ? String(h['expectedDeliveryDate']).slice(0, 10) : '');
    this.debitAccount.set(String(h['debitAccount'] ?? '152'));
    this.creditAccount.set(String(h['creditAccount'] ?? '331'));
    this.notes.set(String(h['notes'] ?? ''));
    this.createdAt.set(h['createdAt'] ? String(h['createdAt']) : '');
    this.quotedAt.set(h['quotedAt'] ? String(h['quotedAt']) : '');
    this.receivedAt.set(h['receivedAt'] ? String(h['receivedAt']) : '');
    this.supplierQuoteCode.set(String(h['supplierQuoteCode'] ?? ''));
    this.supplierQuoteNote.set(String(h['supplierQuoteNote'] ?? ''));
    this.deliveryPersonName.set(String(h['deliveryPersonName'] ?? ''));
    this.invoiceSerial.set(String(h['invoiceSerial'] ?? ''));
    this.invoiceNumber.set(String(h['invoiceNumber'] ?? ''));
    this.invoiceDate.set(h['invoiceDate'] ? String(h['invoiceDate']).slice(0, 10) : new Date().toISOString().slice(0, 10));
    this.invoiceLookupCode.set(String(h['invoiceLookupCode'] ?? ''));
    this.paidAmount.set(Number(h['paidAmount'] ?? 0));
    this.payments.set(d.payments ?? []);

    const tok = String(h['quoteToken'] ?? '');
    this.quoteUrl.set(tok ? `${window.location.origin}/supplier-quote/${tok}` : '');
    this.quoteExpiresAt.set(h['quoteTokenExpiresAt'] ? String(h['quoteTokenExpiresAt']) : '');

    const loadedLines: VoucherLineForm[] = (d.items ?? []).map((it) => {
      const ordered = Number(it['orderedQty'] ?? 0);
      const rec = Number(it['receivedQty'] ?? 0);
      return {
        poItemId: Number(it['poItemId']),
        variantId: it['variantId'] ? Number(it['variantId']) : null,
        itemName: String(it['itemName'] ?? ''),
        unit: String(it['unit'] ?? 'Cái'),
        orderedQty: ordered,
        receivedQty: rec > 0 || this.status() === 'Received' ? rec : ordered,
        unitPrice: Number(it['unitPrice'] ?? 0),
        taxRateId: it['taxRateId'] ? Number(it['taxRateId']) : (this.defaultVatRate()?.taxRateId ?? null),
        vatPercent: Number(it['vatRateSnapshot'] ?? 0),
        notes: String(it['notes'] ?? ''),
      };
    });
    this.lines.set(loadedLines);
  }

  addEmptyLine(): void {
    const defVat = this.defaultVatRate();
    this.lines.update((list) => [
      ...list,
      {
        poItemId: null,
        variantId: null,
        itemName: '',
        unit: 'Kg',
        orderedQty: 1,
        receivedQty: 1,
        unitPrice: 0,
        taxRateId: defVat?.taxRateId ?? null,
        vatPercent: defVat && !defVat.isTaxExempt ? defVat.ratePercent : 0,
        notes: '',
      },
    ]);
  }

  removeLine(index: number): void {
    this.lines.update((list) => list.filter((_, i) => i !== index));
  }

  onVariantSelect(index: number, rawVal: string | number | null): void {
    const vid = rawVal ? Number(rawVal) : null;
    const found = vid ? this.purchasableVariants().find((v) => v.variantId === vid) : null;
    this.lines.update((list) =>
      list.map((line, i) => {
        if (i !== index) return line;
        if (!found) return { ...line, variantId: null };
        const label = found.sizeName && found.sizeName !== 'Tiêu chuẩn'
          ? `${found.productName} (${found.sizeName})`
          : found.productName;
        return {
          ...line,
          variantId: found.variantId,
          itemName: label,
          unit: found.unit || line.unit,
        };
      }),
    );
  }

  onTaxChange(index: number, rawTaxId: string | number | null): void {
    const tid = rawTaxId ? Number(rawTaxId) : null;
    const tax = this.taxRates().find((t) => t.taxRateId === tid);
    this.lines.update((list) =>
      list.map((line, i) =>
        i === index
          ? { ...line, taxRateId: tid, vatPercent: tax && !tax.isTaxExempt ? tax.ratePercent : 0 }
          : line,
      ),
    );
  }

  touchLines(): void {
    this.lines.update((list) => [...list]);
  }

  getLineTotal(line: VoucherLineForm): number {
    const qty = this.isVoucher01VT() ? line.receivedQty : line.orderedQty;
    const net = Math.round(Number(qty || 0) * Number(line.unitPrice || 0));
    return net + Math.round((net * Number(line.vatPercent || 0)) / 100);
  }

  downloadSampleCsv(): void {
    downloadVoucherCsvTemplate('mau_phieu_yeu_cau_nhap_hang.csv');
  }

  async onImportCsv(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseVoucherCsv(text);
      if (parsed.length === 0) {
        this.toast.error('File CSV không có dòng hàng hợp lệ.');
        return;
      }
      const mapped = parsed.map((p) => this.mapImportedLine(p, true));
      this.lines.set(mapped);
      this.toast.success(`Đã nạp ${mapped.length} dòng hàng từ file CSV.`);
    } catch {
      this.toast.error('Không thể đọc file CSV.');
    }
  }

  async onImportTaxXml(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const xml = parseVietnameseTaxInvoiceXml(text);
      if (xml.invoiceSerial) this.invoiceSerial.set(xml.invoiceSerial);
      if (xml.invoiceNumber) this.invoiceNumber.set(xml.invoiceNumber);
      if (xml.invoiceDate) this.invoiceDate.set(xml.invoiceDate.slice(0, 10));
      if (xml.invoiceLookupCode) this.invoiceLookupCode.set(xml.invoiceLookupCode);
      if (xml.supplierTaxCode && this.isDraftEditable()) {
        const matchedSup = this.suppliers().find((s) => s.taxCode?.trim() === xml.supplierTaxCode?.trim());
        if (matchedSup) this.supplierId.set(matchedSup.supplierId);
      }
      if (xml.items.length > 0 && this.isReceivingMode()) {
        // Đối chiếu giá & SL thực nhập từ XML HĐĐT vào các dòng đã đặt hàng
        this.lines.update((existing) =>
          existing.map((line, i) => {
            const x = xml.items[i];
            if (!x) return line;
            const matchedTax = x.vatPercent === -1
              ? this.taxRates().find((t) => t.isTaxExempt)
              : x.vatPercent !== null
                ? this.taxRates().find((t) => !t.isTaxExempt && Number(t.ratePercent) === Number(x.vatPercent))
                : undefined;
            return {
              ...line,
              receivedQty: x.orderedQty,
              unitPrice: x.unitPrice > 0 ? x.unitPrice : line.unitPrice,
              taxRateId: matchedTax?.taxRateId ?? line.taxRateId,
              vatPercent: matchedTax ? (matchedTax.isTaxExempt ? 0 : matchedTax.ratePercent) : line.vatPercent,
            };
          }),
        );
      }
      this.toast.success(`Đã đọc Hóa đơn điện tử XML${xml.invoiceNumber ? ' số ' + xml.invoiceNumber : ''}.`);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Không thể đọc file XML Hóa đơn điện tử.');
    }
  }

  private mapImportedLine(
    p: { itemName: string; unit: string; orderedQty: number; unitPrice: number; vatPercent: number | null; notes?: string },
    zeroPriceForRfq = false,
  ): VoucherLineForm {
    const matchedTax = p.vatPercent === -1
      ? this.taxRates().find((t) => t.isTaxExempt)
      : p.vatPercent !== null
        ? this.taxRates().find((t) => !t.isTaxExempt && Number(t.ratePercent) === Number(p.vatPercent))
        : this.defaultVatRate();
    const tax = matchedTax ?? this.defaultVatRate();
    return {
      poItemId: null,
      variantId: null,
      itemName: p.itemName,
      unit: p.unit,
      orderedQty: p.orderedQty,
      receivedQty: p.orderedQty,
      unitPrice: zeroPriceForRfq ? 0 : p.unitPrice,
      taxRateId: tax?.taxRateId ?? null,
      vatPercent: tax && !tax.isTaxExempt ? tax.ratePercent : 0,
      notes: p.notes ?? '',
    };
  }

  async saveVoucher(): Promise<number | null> {
    if (!this.supplierId()) {
      this.toast.error('Vui lòng chọn Nhà cung cấp.');
      return null;
    }
    const validLines = this.lines().filter((l) => l.itemName.trim() && Number(l.orderedQty) > 0);
    if (validLines.length === 0) {
      this.toast.error('Phiếu cần ít nhất 1 dòng hàng hóa có tên và số lượng > 0.');
      return null;
    }

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { poId: number } }>(
          `${API_V1_URL}/erp/purchase-orders`,
          {
            poId: this.currentPoId(),
            poCode: this.poCode().trim() || null,
            supplierId: Number(this.supplierId()),
            status: this.status(),
            expectedDeliveryDate: this.expectedDeliveryDate() || null,
            debitAccount: this.debitAccount(),
            creditAccount: this.creditAccount(),
            notes: this.notes().trim() || null,
            items: validLines.map((l) => ({
              variantId: l.variantId,
              itemName: l.itemName.trim(),
              unit: l.unit.trim() || 'Cái',
              orderedQty: Number(l.orderedQty),
              unitPrice: this.isRfqStage() ? 0 : Number(l.unitPrice || 0),
              taxRateId: l.taxRateId,
              notes: l.notes.trim() || null,
            })),
          },
          { withCredentials: true },
        ),
      );
      const id = res.data?.poId ?? this.currentPoId();
      if (id) {
        this.currentPoId.set(id);
        await this.loadDetail(id);
      }
      this.toast.success('Đã lưu nháp Phiếu yêu cầu báo giá.');
      return id ?? null;
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Lỗi lưu phiếu.');
      return null;
    } finally {
      this.isSaving.set(false);
    }
  }

  async sendMagicLink(): Promise<void> {
    const id = await this.saveVoucher();
    if (!id) return;
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { quoteUrl: string; expiresAt: string } }>(
          `${API_V1_URL}/erp/purchase-orders/${id}/send-rfq`,
          { expireHours: 72 },
          { withCredentials: true },
        ),
      );
      if (res.data?.quoteUrl) {
        this.quoteUrl.set(res.data.quoteUrl);
        this.quoteExpiresAt.set(res.data.expiresAt);
      }
      await this.loadDetail(id);
      this.toast.success('Đã gửi Yêu cầu Báo giá (Magic Link hiệu lực 72h). Hãy copy link gửi NCC phản hồi đơn giá!');
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Không thể phát hành Magic Link.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async copyMagicLink(): Promise<void> {
    const url = this.quoteUrl();
    if (!url) return;
    await navigator.clipboard.writeText(url);
    this.toast.success('Đã copy Magic Link báo giá để gửi NCC qua Email / Zalo.');
  }

  async approveOrder(action: 'Approve' | 'Cancel'): Promise<void> {
    const id = this.currentPoId();
    if (!id) return;
    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${API_V1_URL}/erp/purchase-orders/${id}/approve`,
          { action, notes: this.notes().trim() || null },
          { withCredentials: true },
        ),
      );
      await this.loadDetail(id);
      this.toast.success(
        action === 'Cancel'
          ? 'Đã hủy phiếu mua hàng.'
          : 'Đã ký điện tử & Xác nhận Đặt hàng (PO)! Khi xe NCC giao hàng kèm HĐĐT, thủ kho tiến hành Kiểm nhận Mẫu 01-VT.',
      );
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Thao tác thất bại.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async confirmReceive01VT(): Promise<void> {
    const id = this.currentPoId();
    if (!id) return;
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { receiptCode: string; queuedItemsCount: number } }>(
          `${API_V1_URL}/erp/purchase-orders/${id}/receive`,
          {
            deliveryPersonName: this.deliveryPersonName().trim() || null,
            invoiceSerial: this.invoiceSerial().trim() || null,
            invoiceNumber: this.invoiceNumber().trim() || null,
            invoiceDate: this.invoiceDate() || null,
            invoiceLookupCode: this.invoiceLookupCode().trim() || null,
            debitAccount: this.debitAccount(),
            creditAccount: this.creditAccount(),
            items: this.lines()
              .filter((l) => l.poItemId !== null)
              .map((l) => ({
                poItemId: l.poItemId!,
                receivedQty: Number(l.receivedQty || 0),
                unitPrice: Number(l.unitPrice || 0),
                taxRateId: l.taxRateId,
              })),
          },
          { withCredentials: true },
        ),
      );
      await this.loadDetail(id);
      this.toast.success(
        `Đã ký số & lập Phiếu nhập kho ${res.data?.receiptCode ?? ''} (01-VT) — chuyển ${res.data?.queuedItemsCount ?? 0} dòng sang Chờ phân loại kho!`,
      );
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Không thể kiểm nhận phiếu.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openPaymentBox(): void {
    const rem = this.computedTotals().remainingDebt;
    this.payAmount.set(rem);
    this.payMethod.set(this.computedTotals().requiresNonCash ? 'BankTransfer' : 'Cash');
    this.payRefCode.set('');
    this.payNotes.set('');
    this.showPayModal.set(true);
  }

  async submitPayment(): Promise<void> {
    const id = this.currentPoId();
    if (!id) return;
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { nonCashTaxWarning?: number } }>(
          `${API_V1_URL}/erp/purchase-orders/${id}/payments`,
          {
            amount: Number(this.payAmount()),
            paymentMethod: this.payMethod(),
            paymentRefCode: this.payRefCode().trim() || null,
            notes: this.payNotes().trim() || null,
          },
          { withCredentials: true },
        ),
      );
      this.showPayModal.set(false);
      await this.loadDetail(id);
      if (res.data?.nonCashTaxWarning) {
        this.toast.error('Cảnh báo thuế: Hóa đơn ≥ 5 triệu thanh toán tiền mặt không đủ điều kiện khấu trừ VAT!');
      } else {
        this.toast.success('Đã ghi nhận thanh toán công nợ Nhà cung cấp.');
      }
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Lỗi ghi nhận thanh toán.');
    } finally {
      this.isSaving.set(false);
    }
  }

  printVoucher(): void {
    window.print();
  }

  close(refresh = true): void {
    this.closed.emit(refresh);
  }
}
