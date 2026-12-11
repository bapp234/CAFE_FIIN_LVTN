import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideFileText, LucidePlus, LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { SupplierOption, VoucherSheetComponent } from '../../components/voucher_sheet/voucher_sheet';

export interface PoSummaryRow {
  poId: number;
  poCode: string;
  receiptCode: string;
  supplierId: number;
  supplierName: string;
  supplierTaxCode: string;
  status: string;
  paymentStatus: string;
  subTotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingDebt: number;
  requiresNonCashPayment: boolean;
  itemCount: number;
  pendingStagingCount: number;
  invoiceNumber: string;
  notes: string;
}

@Component({
  selector: 'app-po-list',
  templateUrl: './po_list.html',
  styleUrl: './po_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    DecimalPipe,
    LucideFileText,
    LucidePlus,
    LucideRotateCcw,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
    VoucherSheetComponent,
  ],
})
export class PoListTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/purchase-orders`;
  private readonly supUrl = `${API_V1_URL}/erp/suppliers`;

  readonly searchQuery = signal('');
  readonly statusFilter = signal('');
  readonly rows = signal<PoSummaryRow[]>([]);
  readonly suppliers = signal<SupplierOption[]>([]);
  readonly isLoading = signal(false);

  // Tờ phiếu sống A4 đang mở
  readonly isSheetOpen = signal(false);
  readonly activePoId = signal<number | null>(null);

  readonly statusOptions: ComboOption[] = [
    { value: '', label: 'Tất cả trạng thái' },
    { value: 'Draft', label: 'Nháp (RFQ)' },
    { value: 'SentRfq', label: 'Đã gửi Link NCC' },
    { value: 'Quoted', label: 'NCC đã báo giá' },
    { value: 'Ordered', label: 'Đã đặt hàng (PO)' },
    { value: 'Received', label: 'Đã kiểm nhận (01-VT)' },
    { value: 'Cancelled', label: 'Đã hủy' },
  ];

  readonly columns: GridColumn[] = [
    { key: 'poCode', label: 'Mã phiếu / 01-VT', width: '165px' },
    { key: 'supplierName', label: 'Nhà cung cấp', minWidth: '200px' },
    { key: 'status', label: 'Giai đoạn B2B', width: '155px' },
    { key: 'itemCount', label: 'Số dòng', align: 'center', width: '75px' },
    { key: 'totalAmount', label: 'Tổng (gồm VAT)', align: 'right', width: '140px' },
    { key: 'remainingDebt', label: 'Còn nợ NCC', align: 'right', width: '130px' },
    { key: 'paymentStatus', label: 'Thanh toán & Thuế', width: '160px' },
    { key: 'pendingStagingCount', label: 'Chờ phân loại', align: 'center', width: '110px' },
  ];

  readonly gridRows = computed(() => this.rows().map((item) => ({ ...item, _raw: item }) as GridRow));

  ngOnInit(): void {
    void this.loadSuppliers();
    void this.refreshTab();
  }

  getRaw(row: GridRow): PoSummaryRow {
    return row['_raw'] as PoSummaryRow;
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Draft': return 'Nháp (RFQ)';
      case 'SentRfq': return 'Chờ NCC báo giá';
      case 'Quoted': return 'Đã nhận báo giá';
      case 'Ordered': return 'Đã đặt hàng (PO)';
      case 'Received': return 'Đã kiểm nhận 01-VT';
      case 'Cancelled': return 'Đã hủy';
      default: return status;
    }
  }

  payLabel(p: string): string {
    if (p === 'Paid') return 'Đã thanh toán';
    if (p === 'Partial') return 'Trả một phần';
    return 'Chưa thanh toán';
  }

  async loadSuppliers(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<{ data?: SupplierOption[] }>(this.supUrl, { withCredentials: true }));
      this.suppliers.set(res.data ?? []);
    } catch { /* ignore */ }
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      if (this.statusFilter()) params = params.set('status', this.statusFilter());
      const res = await firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(this.apiUrl, { params, withCredentials: true }));
      this.rows.set(
        (res.data ?? []).map((r) => ({
          poId: Number(r['poId']),
          poCode: String(r['poCode'] ?? ''),
          receiptCode: String(r['receiptCode'] ?? ''),
          supplierId: Number(r['supplierId'] ?? 0),
          supplierName: String(r['supplierName'] ?? ''),
          supplierTaxCode: String(r['supplierTaxCode'] ?? ''),
          status: String(r['status'] ?? 'Draft'),
          paymentStatus: String(r['paymentStatus'] ?? 'Unpaid'),
          subTotal: Number(r['subTotal'] ?? 0),
          taxAmount: Number(r['taxAmount'] ?? 0),
          totalAmount: Number(r['totalAmount'] ?? 0),
          paidAmount: Number(r['paidAmount'] ?? 0),
          remainingDebt: Number(r['remainingDebt'] ?? 0),
          requiresNonCashPayment: Boolean(r['requiresNonCashPayment']),
          itemCount: Number(r['itemCount'] ?? 0),
          pendingStagingCount: Number(r['pendingStagingCount'] ?? 0),
          invoiceNumber: String(r['invoiceNumber'] ?? ''),
          notes: String(r['notes'] ?? ''),
        })),
      );
    } catch {
      this.toast.error('Không thể tải danh sách phiếu mua hàng.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openNewVoucher(): void {
    if (this.suppliers().length === 0) {
      this.toast.error('Vui lòng thêm ít nhất 1 Nhà cung cấp ở tab Nhà cung cấp trước.');
      return;
    }
    this.activePoId.set(null);
    this.isSheetOpen.set(true);
  }

  openVoucher(row: GridRow): void {
    const item = this.getRaw(row);
    this.activePoId.set(item.poId);
    this.isSheetOpen.set(true);
  }

  onSheetClosed(shouldRefresh: boolean): void {
    this.isSheetOpen.set(false);
    this.activePoId.set(null);
    if (shouldRefresh) {
      void this.refreshTab();
    }
  }
}
