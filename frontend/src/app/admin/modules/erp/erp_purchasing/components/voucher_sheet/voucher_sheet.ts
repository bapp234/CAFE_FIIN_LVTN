import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import {
  LucideCheck,
  LucideCopy,
  LucideCreditCard,
  LucideDownload,
  LucideExternalLink,
  LucideFileCode,
  LucideFileText,
  LucideMail,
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
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { VietnamBankService } from '../../../../../shared/services/vietnam_bank_service';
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
  categoryGroup?: string;
  email?: string;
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
  inventoryGroup?: string;
}

export interface SupplierCatalogOption {
  supplierItemId: number;
  supplierId: number;
  variantId: number | null;
  variantCode: string;
  itemName: string;
  unit: string;
  notes: string;
  isActive: boolean;
}

export interface VoucherLineForm {
  _key: number;
  poItemId: number | null;
  variantId: number | null;
  variantCode: string;
  itemName: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
  taxRateId: number | null;
  vatPercent: number;
  notes: string;
  isUnavailable: boolean;
  unavailableReason: string;
}

export interface PaymentHistoryRow {
  paymentId: number;
  voucherCode: string;
  amount: number;
  paymentMethod: string;
  paymentRefCode: string | null;
  proofUrl: string | null;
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
    AdminComboBoxComponent,
    AdminModal,
    LucideCheck,
    LucideCopy,
    LucideCreditCard,
    LucideDownload,
    LucideExternalLink,
    LucideFileCode,
    LucideFileText,
    LucideMail,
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
  private readonly bankService = inject(VietnamBankService);

  readonly poId = input<number | null>(null);
  readonly suppliers = input<SupplierOption[]>([]);
  readonly closed = output<boolean>();

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);

  readonly taxRates = signal<VatRateItem[]>([]);
  readonly purchasableVariants = signal<VariantLookupOption[]>([]);
  readonly supplierItems = signal<SupplierCatalogOption[]>([]);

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

  // Payment tracking + VietQR + Phiếu chi 02-TT / UNC
  readonly paidAmount = signal(0);
  readonly payments = signal<PaymentHistoryRow[]>([]);
  readonly showPayModal = signal(false);
  readonly payAmount = signal(0);
  readonly payMethod = signal<'BankTransfer' | 'Cash'>('BankTransfer');
  readonly payRefCode = signal('');
  readonly payProofUrl = signal('');
  readonly payProofFileName = signal('');
  readonly isUploadingProof = signal(false);
  readonly payNotes = signal('');
  readonly cashRiskConfirmed = signal(false);
  readonly activePrintPayment = signal<PaymentHistoryRow | null>(null);

  readonly lines = signal<VoucherLineForm[]>([]);
  readonly customItemOptions = signal<string[]>([]);
  readonly pendingSupplierId = signal<number | null>(null);
  private readonly supplierCombo = viewChild<AdminComboBoxComponent>('supplierCombo');
  private lineSeq = 0;

  readonly pendingSupplierName = computed(() => {
    const pid = this.pendingSupplierId();
    if (!pid) return '';
    return this.suppliers().find((s) => s.supplierId === pid)?.supplierName ?? '';
  });

  readonly enteredLineCount = computed(() =>
    this.lines().filter((l) => l.itemName.trim().length > 0 || l.variantId !== null).length,
  );

  readonly supplierSwitchConfirmMessage = computed(() => {
    const count = this.enteredLineCount();
    const nextName = this.pendingSupplierName();
    return `Mỗi phiếu yêu cầu báo giá chỉ áp dụng cho 1 nhà cung cấp. Đổi sang "${nextName}" sẽ xóa toàn bộ ${count} dòng mặt hàng đã chọn bên dưới. Bạn có muốn tiếp tục không?`;
  });

  readonly itemComboOptions = computed<ComboOption[]>(() => {
    // Ưu tiên 1: Mặt hàng trong danh mục chào bán của NCC đang chọn (Day 0 kho rỗng vẫn chọn được ngay)
    const supVariantIds = new Set<number>();
    const supNameKeys = new Set<string>();
    const supplierOpts: ComboOption[] = this.supplierItems().map((s) => {
      if (s.variantId) supVariantIds.add(s.variantId);
      supNameKeys.add(s.itemName.trim().toLowerCase());
      const codePart = s.variantCode ? `[${s.variantCode}] ` : '';
      return {
        value: `si:${s.supplierItemId}`,
        label: `[NCC] ${codePart}${s.itemName} (${s.unit})`,
      };
    });

    // Ưu tiên 2: Mặt hàng mua được trong Kho tổng khớp nhóm đối tác của NCC (tránh lẫn đá viên/phin vào NCC cà phê)
    const supGroup = (this.selectedSupplier()?.categoryGroup ?? '').toLowerCase();
    const matchesSupplierGroup = (v: VariantLookupOption): boolean => {
      if (!supGroup) return true;
      const code = (v.productCode ?? '').toUpperCase();
      const inv = (v.inventoryGroup ?? '').toLowerCase();
      if (supGroup.includes('vật tư')) return code.startsWith('VT') || inv.includes('vật tư') || inv.includes('bao bì');
      if (supGroup.includes('sản phẩm')) return code.startsWith('SP') || inv.includes('hàng bán');
      if (supGroup.includes('nguyên liệu')) return code.startsWith('NL') || inv.includes('nguyên liệu') || (!code.startsWith('VT') && !code.startsWith('SP'));
      return true;
    };

    const variantOpts: ComboOption[] = this.purchasableVariants()
      .filter((v) => !supVariantIds.has(v.variantId) && !supNameKeys.has(v.productName.trim().toLowerCase()) && matchesSupplierGroup(v))
      .map((v) => {
        const sizePart = v.sizeName && v.sizeName !== 'Tiêu chuẩn' ? ` (${v.sizeName})` : '';
        return {
          value: `v:${v.variantId}`,
          label: `[Kho · ${v.productCode}] ${v.productName}${sizePart} (${v.unit})`,
        };
      });

    // Ưu tiên 3: Món phát sinh gõ tay lần đầu chưa có ở cả 2 nguồn trên
    const customNames = new Set<string>(this.customItemOptions());
    for (const l of this.lines()) {
      const trimmed = l.itemName.trim();
      if (!l.variantId && trimmed && !supNameKeys.has(trimmed.toLowerCase())) {
        customNames.add(trimmed);
      }
    }

    const customOpts: ComboOption[] = Array.from(customNames)
      .filter((name) => !supNameKeys.has(name.trim().toLowerCase()))
      .map((name) => ({
        value: `c:${name}`,
        label: name,
      }));

    return [...supplierOpts, ...variantOpts, ...customOpts];
  });

  readonly selectedSupplier = computed(() =>
    this.suppliers().find((s) => s.supplierId === Number(this.supplierId())) ?? null,
  );

  readonly supplierComboOptions = computed<ComboOption[]>(() =>
    this.suppliers().map((s) => ({
      value: String(s.supplierId),
      label: [
        s.supplierName,
        s.categoryGroup ? `[${s.categoryGroup}]` : '',
        s.taxCode ? `MST: ${s.taxCode}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  readonly selectedSupplierValue = computed(() =>
    this.supplierId() ? String(this.supplierId()) : '',
  );

  onSupplierSelected(rawId: string): void {
    const id = Number(rawId);
    if (Number.isNaN(id) || id <= 0 || id === this.supplierId()) return;

    // Nếu đã có mặt hàng được chọn/nhập -> giữ nguyên NCC cũ trên ComboBox và bật AdminModal xác nhận
    if (this.enteredLineCount() > 0) {
      this.supplierCombo()?.value.set(String(this.supplierId()));
      this.pendingSupplierId.set(id);
      return;
    }

    this.applySupplierSwitch(id);
  }

  confirmSupplierSwitch(): void {
    const nextId = this.pendingSupplierId();
    this.pendingSupplierId.set(null);
    if (!nextId || nextId === this.supplierId()) return;
    this.applySupplierSwitch(nextId);
  }

  cancelSupplierSwitch(): void {
    this.pendingSupplierId.set(null);
    this.supplierCombo()?.value.set(String(this.supplierId()));
  }

  private defaultDebitAccountForGroup(group?: string): string {
    const g = (group ?? '').toLowerCase();
    if (g.includes('vật tư')) return '153';
    if (g.includes('sản phẩm')) return '156';
    return '152';
  }

  private applySupplierSwitch(nextId: number): void {
    this.supplierId.set(nextId);
    const sup = this.suppliers().find((s) => s.supplierId === nextId);
    this.debitAccount.set(this.defaultDebitAccountForGroup(sup?.categoryGroup));
    this.supplierCombo()?.value.set(String(nextId));
    this.customItemOptions.set([]);
    this.lines.set([]);
    this.addEmptyLine();
    void this.loadSupplierItems(nextId);
  }

  private async loadSupplierItems(supId: number): Promise<void> {
    if (!supId || supId <= 0) {
      this.supplierItems.set([]);
      return;
    }
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(
          `${API_V1_URL}/erp/suppliers/${supId}/items`,
          { params: { includeInactive: 'false' }, withCredentials: true },
        ),
      );
      this.supplierItems.set(
        (res.data ?? []).map((it) => ({
          supplierItemId: Number(it['supplierItemId']),
          supplierId: Number(it['supplierId']),
          variantId: it['variantId'] ? Number(it['variantId']) : null,
          variantCode: String(it['variantCode'] ?? ''),
          itemName: String(it['itemName'] ?? ''),
          unit: String(it['unit'] ?? 'Kg'),
          notes: String(it['notes'] ?? ''),
          isActive: Boolean(it['isActive']),
        })),
      );
    } catch {
      this.supplierItems.set([]);
    }
  }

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
  readonly canRecordPayment = computed(
    () => (this.status() === 'Ordered' || this.status() === 'Received') && this.computedTotals().remainingDebt > 0,
  );

  readonly payTransferMemo = computed(() => {
    const doc = this.receiptCode() || this.poCode() || `PO-${this.currentPoId() ?? ''}`;
    const sup = this.selectedSupplier()?.supplierCode || '';
    return `TT ${doc}${sup ? ' ' + sup : ''}`.trim();
  });

  readonly vietQrUrl = computed(() => {
    if (this.payMethod() !== 'BankTransfer') return null;
    const sup = this.selectedSupplier();
    if (!sup?.bankAccountNo) return null;
    return this.bankService.buildVietQrUrl(
      sup.bankName,
      sup.bankAccountNo,
      Number(this.payAmount() || 0),
      this.payTransferMemo(),
      sup.bankAccountHolder || sup.supplierName,
    );
  });

  readonly canSubmitPayment = computed(() => {
    const amt = Number(this.payAmount() || 0);
    const rem = this.computedTotals().remainingDebt;
    if (amt <= 0 || amt > rem) return false;
    if (this.payMethod() === 'Cash' && this.computedTotals().requiresNonCash && !this.cashRiskConfirmed()) return false;
    return !this.isSaving() && !this.isUploadingProof();
  });

  readonly computedTotals = computed(() => {
    const useReceived = this.isVoucher01VT();
    let subTotal = 0;
    let taxAmount = 0;
    for (const line of this.lines()) {
      if (line.isUnavailable) continue;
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

  readonly todayFormatted = computed(() => {
    const raw = this.isVoucher01VT() && this.invoiceDate() ? this.invoiceDate() : new Date().toISOString().slice(0, 10);
    const d = new Date(raw);
    return `Ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}`;
  });

  formatStampDate(iso: string, isUtc = true): string {
    if (!iso) {
      const n = new Date();
      return `${String(n.getDate()).padStart(2, '0')}/${String(n.getMonth() + 1).padStart(2, '0')}/${n.getFullYear()} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
    }
    const normalized = isUtc && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? `${iso}Z` : iso;
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  ngOnInit(): void {
    this.currentPoId.set(this.poId());
    void this.bankService.ensureLoaded();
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
        if (firstSup) {
          this.supplierId.set(firstSup.supplierId);
          this.debitAccount.set(this.defaultDebitAccountForGroup(firstSup.categoryGroup));
          await this.loadSupplierItems(firstSup.supplierId);
        }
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
    if (this.supplierId() > 0) {
      void this.loadSupplierItems(this.supplierId());
    }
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
    this.payments.set(
      (d.payments ?? []).map((p) => {
        const raw = p as unknown as Record<string, unknown>;
        return {
          paymentId: Number(raw['paymentId'] ?? 0),
          voucherCode: String(raw['voucherCode'] ?? ''),
          amount: Number(raw['amount'] ?? 0),
          paymentMethod: String(raw['paymentMethod'] ?? 'BankTransfer'),
          paymentRefCode: raw['paymentRefCode'] ? String(raw['paymentRefCode']) : null,
          proofUrl: raw['proofUrl'] ? String(raw['proofUrl']) : null,
          paidAt: String(raw['paidAt'] ?? ''),
          notes: raw['notes'] ? String(raw['notes']) : null,
        };
      }),
    );

    const tok = String(h['quoteToken'] ?? '');
    this.quoteUrl.set(tok ? `${window.location.origin}/supplier-quote/${tok}` : '');
    this.quoteExpiresAt.set(h['quoteTokenExpiresAt'] ? String(h['quoteTokenExpiresAt']) : '');

    const loadedLines: VoucherLineForm[] = (d.items ?? []).map((it) => {
      const ordered = Number(it['orderedQty'] ?? 0);
      const rec = Number(it['receivedQty'] ?? 0);
      return {
        _key: ++this.lineSeq,
        poItemId: Number(it['poItemId']),
        variantId: it['variantId'] ? Number(it['variantId']) : null,
        variantCode: String(it['variantCode'] ?? ''),
        itemName: String(it['itemName'] ?? ''),
        unit: String(it['unit'] ?? 'Cái'),
        orderedQty: ordered,
        receivedQty: rec > 0 || this.status() === 'Received' ? rec : ordered,
        unitPrice: Number(it['unitPrice'] ?? 0),
        taxRateId: it['taxRateId'] ? Number(it['taxRateId']) : (this.defaultVatRate()?.taxRateId ?? null),
        vatPercent: Number(it['vatRateSnapshot'] ?? 0),
        notes: String(it['notes'] ?? ''),
        isUnavailable: Boolean(it['isUnavailable']),
        unavailableReason: String(it['unavailableReason'] ?? ''),
      };
    });
    this.lines.set(loadedLines);
  }

  addEmptyLine(): void {
    const defVat = this.defaultVatRate();
    this.lines.update((list) => [
      ...list,
      {
        _key: ++this.lineSeq,
        poItemId: null,
        variantId: null,
        variantCode: '',
        itemName: '',
        unit: 'Kg',
        orderedQty: 1,
        receivedQty: 1,
        unitPrice: 0,
        taxRateId: defVat?.taxRateId ?? null,
        vatPercent: defVat && !defVat.isTaxExempt ? defVat.ratePercent : 0,
        notes: '',
        isUnavailable: false,
        unavailableReason: '',
      },
    ]);
  }

  removeLine(index: number): void {
    this.lines.update((list) => list.filter((_, i) => i !== index));
  }

  getLineComboValue(line: VoucherLineForm): string {
    const matchedSup = this.supplierItems().find(
      (s) => s.itemName.trim().toLowerCase() === line.itemName.trim().toLowerCase() && s.unit.trim().toLowerCase() === line.unit.trim().toLowerCase(),
    );
    if (matchedSup) return `si:${matchedSup.supplierItemId}`;
    if (line.variantId) return `v:${line.variantId}`;
    const trimmed = line.itemName.trim();
    return trimmed ? `c:${trimmed}` : '';
  }

  onLineItemSelected(index: number, rawVal: string): void {
    if (!rawVal) {
      this.onVariantSelect(index, null);
      return;
    }
    if (rawVal.startsWith('si:')) {
      const supItemId = Number(rawVal.slice(3));
      const found = this.supplierItems().find((s) => s.supplierItemId === supItemId);
      if (found) {
        this.lines.update((list) =>
          list.map((line, i) =>
            i === index
              ? {
                  ...line,
                  variantId: found.variantId,
                  variantCode: found.variantCode || '',
                  itemName: found.itemName,
                  unit: found.unit || line.unit,
                  notes: line.notes || found.notes || '',
                }
              : line,
          ),
        );
      }
      return;
    }
    if (rawVal.startsWith('v:')) {
      this.onVariantSelect(index, Number(rawVal.slice(2)));
      return;
    }
    const name = rawVal.startsWith('c:') ? rawVal.slice(2).trim() : rawVal.trim();
    if (!name) return;
    this.customItemOptions.update((prev) => (prev.includes(name) ? prev : [...prev, name]));
    this.lines.update((list) =>
      list.map((line, i) =>
        i === index ? { ...line, variantId: null, variantCode: '', itemName: name } : line,
      ),
    );
  }

  onLineItemAdded(index: number, opt: ComboOption): void {
    const name = opt.label.trim();
    if (!name) return;
    this.customItemOptions.update((prev) => (prev.includes(name) ? prev : [...prev, name]));
    this.lines.update((list) =>
      list.map((line, i) =>
        i === index ? { ...line, variantId: null, variantCode: '', itemName: name } : line,
      ),
    );
  }

  onVariantSelect(index: number, rawVal: string | number | null): void {
    const vid = rawVal ? Number(rawVal) : null;
    const found = vid ? this.purchasableVariants().find((v) => v.variantId === vid) : null;
    this.lines.update((list) =>
      list.map((line, i) => {
        if (i !== index) return line;
        if (!found) return { ...line, variantId: null, variantCode: '' };
        const label = found.sizeName && found.sizeName !== 'Tiêu chuẩn'
          ? `${found.productName} (${found.sizeName})`
          : found.productName;
        return {
          ...line,
          variantId: found.variantId,
          variantCode: found.productCode || '',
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

  getLineNetTotal(line: VoucherLineForm): number {
    if (line.isUnavailable) return 0;
    const qty = this.isVoucher01VT() ? line.receivedQty : line.orderedQty;
    return Math.round(Number(qty || 0) * Number(line.unitPrice || 0));
  }

  getLineTotal(line: VoucherLineForm): number {
    if (line.isUnavailable) return 0;
    const net = this.getLineNetTotal(line);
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
      _key: ++this.lineSeq,
      poItemId: null,
      variantId: null,
      variantCode: '',
      itemName: p.itemName,
      unit: p.unit,
      orderedQty: p.orderedQty,
      receivedQty: p.orderedQty,
      unitPrice: zeroPriceForRfq ? 0 : p.unitPrice,
      taxRateId: tax?.taxRateId ?? null,
      vatPercent: tax && !tax.isTaxExempt ? tax.ratePercent : 0,
      notes: p.notes ?? '',
      isUnavailable: false,
      unavailableReason: '',
    };
  }

  async saveVoucher(silent = false): Promise<number | null> {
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
      if (!silent) {
        this.toast.success('Đã lưu nháp Phiếu yêu cầu báo giá.');
      }
      return id ?? null;
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Lỗi lưu phiếu.');
      return null;
    } finally {
      this.isSaving.set(false);
    }
  }

  async sendMagicLink(): Promise<void> {
    const id = await this.saveVoucher(true);
    if (!id) return;
    await this.dispatchQuoteLink(id);
  }

  async resendMagicLink(): Promise<void> {
    const id = this.currentPoId();
    if (!id) return;
    await this.dispatchQuoteLink(id);
  }

  private async dispatchQuoteLink(id: number): Promise<void> {
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{
          message?: string;
          data?: { quoteUrl: string; expiresAt: string; supplierEmail?: string; emailSent?: boolean };
        }>(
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
      if (res.data?.emailSent && res.data.supplierEmail) {
        this.toast.success(`Đã gửi Gmail báo giá tới ${res.data.supplierEmail} (link hiệu lực 72h)!`);
      } else {
        this.toast.info(res.message || 'Đã tạo liên kết báo giá hiệu lực 72h.');
      }
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Không thể phát hành liên kết báo giá.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async copyMagicLink(): Promise<void> {
    const url = this.quoteUrl();
    if (!url) return;
    await navigator.clipboard.writeText(url);
    this.toast.success('Đã sao chép liên kết báo giá gửi Nhà cung cấp.');
  }

  async approveOrder(action: 'Approve' | 'Cancel'): Promise<void> {
    const id = this.currentPoId();
    if (!id) return;
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ message?: string; data?: { emailSent?: boolean } }>(
          `${API_V1_URL}/erp/purchase-orders/${id}/approve`,
          { action, notes: this.notes().trim() || null },
          { withCredentials: true },
        ),
      );
      await this.loadDetail(id);
      this.toast.success(
        res.message ||
          (action === 'Cancel'
            ? 'Đã hủy phiếu mua hàng.'
            : 'Đã ký điện tử & Xác nhận Đặt hàng! Khi xe NCC giao hàng kèm HĐĐT, thủ kho tiến hành Kiểm nhận Mẫu 01-VT.'),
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
        `Đã xác nhận Nhập kho ${res.data?.receiptCode ?? ''} (01-VT) — chuyển ${res.data?.queuedItemsCount ?? 0} dòng sang Chờ phân loại kho!`,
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
    this.payMethod.set(this.computedTotals().requiresNonCash || this.selectedSupplier()?.bankAccountNo ? 'BankTransfer' : 'Cash');
    this.payRefCode.set('');
    this.payProofUrl.set('');
    this.payProofFileName.set('');
    this.payNotes.set('');
    this.cashRiskConfirmed.set(false);
    this.showPayModal.set(true);
  }

  async copyPaymentText(text: string | undefined | null, label: string): Promise<void> {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    this.toast.success(`Đã sao chép ${label}.`);
  }

  async onUploadPaymentProof(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.isUploadingProof.set(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await firstValueFrom(
        this.http.post<{ data?: { url: string; fileName?: string } }>(
          `${API_V1_URL}/erp/purchase-orders/payment-proof`,
          form,
          { withCredentials: true },
        ),
      );
      if (res.data?.url) {
        this.payProofUrl.set(res.data.url);
        this.payProofFileName.set(res.data.fileName || file.name);
        this.toast.success('Đã đính kèm ảnh/PDF chứng từ thanh toán.');
      }
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Tải lên chứng từ thất bại.');
    } finally {
      this.isUploadingProof.set(false);
    }
  }

  clearPaymentProof(): void {
    this.payProofUrl.set('');
    this.payProofFileName.set('');
  }

  isPdfUrl(url: string | null | undefined): boolean {
    return Boolean(url && url.toLowerCase().split('?')[0].endsWith('.pdf'));
  }

  async submitPayment(): Promise<void> {
    const id = this.currentPoId();
    if (!id || this.isSaving() || this.isUploadingProof()) return;

    const amt = Number(this.payAmount() || 0);
    const rem = this.computedTotals().remainingDebt;
    if (amt <= 0) {
      this.toast.error('Số tiền thanh toán phải lớn hơn 0.');
      return;
    }
    if (amt > rem) {
      this.toast.error('Số tiền thanh toán vượt quá công nợ còn lại của phiếu.');
      return;
    }
    if (this.payMethod() === 'Cash' && this.computedTotals().requiresNonCash && !this.cashRiskConfirmed()) {
      this.toast.error('Hóa đơn ≥ 5 triệu: vui lòng tick xác nhận rủi ro thuế GTGT trước khi lập Phiếu chi tiền mặt.');
      return;
    }

    const autoNotes = this.payMethod() === 'BankTransfer'
      ? this.payTransferMemo()
      : `Thanh toán tiền mặt phiếu ${this.receiptCode() || this.poCode()}`;

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { voucherCode?: string; nonCashTaxWarning?: number } }>(
          `${API_V1_URL}/erp/purchase-orders/${id}/payments`,
          {
            amount: Number(this.payAmount()),
            paymentMethod: this.payMethod(),
            paymentRefCode: null,
            proofUrl: this.payProofUrl().trim() || null,
            notes: autoNotes,
          },
          { withCredentials: true },
        ),
      );
      this.showPayModal.set(false);
      await this.loadDetail(id);
      const vc = res.data?.voucherCode ? ` (${res.data.voucherCode})` : '';
      if (res.data?.nonCashTaxWarning) {
        this.toast.error(`Đã lưu Phiếu chi${vc}. Cảnh báo: HĐ ≥ 5tr trả tiền mặt không đủ điều kiện khấu trừ VAT!`);
      } else {
        this.toast.success(`Đã lập chứng từ thanh toán${vc} và cập nhật công nợ NCC.`);
      }
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Lỗi ghi nhận thanh toán.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openPaymentVoucher(payment: PaymentHistoryRow): void {
    this.activePrintPayment.set(payment);
  }

  closePaymentVoucher(): void {
    this.activePrintPayment.set(null);
  }

  paymentAmountInWords(amount: number): string {
    return numberToVietnameseCurrency(amount);
  }

  printVoucher(): void {
    const activePayment = this.activePrintPayment();
    const sourceId = activePayment ? 'fiin-payment-voucher-a4' : 'fiin-voucher-a4';
    const sourceEl = document.getElementById(sourceId);
    if (!sourceEl) {
      window.print();
      return;
    }

    // Clone đúng tờ A4 ra cổng in trực tiếp dưới <body> để ẩn hoàn toàn Admin layout khi in
    const clone = sourceEl.cloneNode(true) as HTMLElement;

    const srcInputs = sourceEl.querySelectorAll('input');
    const dstInputs = clone.querySelectorAll('input');
    srcInputs.forEach((inp, i) => {
      const target = dstInputs[i];
      if (!target) return;
      if (inp.type === 'checkbox' || inp.type === 'radio') {
        if (inp.checked) target.setAttribute('checked', 'checked');
        else target.removeAttribute('checked');
      } else {
        target.setAttribute('value', inp.value);
      }
    });

    const srcSelects = sourceEl.querySelectorAll('select');
    const dstSelects = clone.querySelectorAll('select');
    srcSelects.forEach((sel, i) => {
      const target = dstSelects[i];
      if (!target) return;
      Array.from(target.options).forEach((opt, optIdx) => {
        if (optIdx === sel.selectedIndex) opt.setAttribute('selected', 'selected');
        else opt.removeAttribute('selected');
      });
    });

    let portal = document.getElementById('fiin-print-portal');
    if (!portal) {
      portal = document.createElement('div');
      portal.id = 'fiin-print-portal';
      document.body.appendChild(portal);
    }
    portal.innerHTML = '';
    portal.appendChild(clone);

    const prevTitle = document.title;
    const docName = activePayment
      ? (activePayment.voucherCode || `PhieuChi_${activePayment.paymentId}`)
      : (this.receiptCode() || this.poCode() || 'Phieu_Mua_Hang');
    document.title = docName;
    document.body.classList.add('fiin-print-mode');

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove('fiin-print-mode');
      document.title = prevTitle;
      const p = document.getElementById('fiin-print-portal');
      if (p) p.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    window.print();
  }

  close(refresh = true): void {
    this.closed.emit(refresh);
  }
}
