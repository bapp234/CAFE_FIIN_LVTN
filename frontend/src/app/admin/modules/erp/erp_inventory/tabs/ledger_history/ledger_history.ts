import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { LucideDownload, LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';

const TX_TYPE_LABELS: Record<string, string> = {
  StockIn: 'Nhập kho',
  OrderDeduct: 'Trừ theo đơn',
  WasteLoss: 'Hao hụt / Hủy',
  Adjustment: 'Kiểm kê',
};

@Component({
  selector: 'app-ledger-history',
  templateUrl: './ledger_history.html',
  styleUrl: './ledger_history.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LucideDownload, LucideRotateCcw, AdminButtonComponent, AdminMobileCardListComponent, AdminGridTableComponent],
})
export class LedgerHistoryTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/inventory/transactions`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly columns: GridColumn[] = [
    { key: 'transactionId', label: 'Mã giao dịch', type: 'code', width: '115px', align: 'center', sortable: true },
    { key: 'branchName', label: 'Kho / Chi nhánh', width: '165px', bold: true, sortable: true, filterable: true },
    { key: 'ingredientName', label: 'Nguyên vật liệu', minWidth: '185px', sortable: true },
    {
      key: 'transactionType',
      label: 'Loại giao dịch',
      type: 'badge',
      width: '150px',
      align: 'center',
      sortable: true,
      filterable: true,
      filterKey: 'txTypeLabel',
      filterOptions: ['Nhập kho', 'Trừ theo đơn', 'Hao hụt / Hủy', 'Kiểm kê'],
      badgeMap: {
        StockIn: { label: 'Nhập kho', variant: 'success' },
        OrderDeduct: { label: 'Trừ theo đơn', variant: 'info' },
        WasteLoss: { label: 'Hao hụt / Hủy', variant: 'danger' },
        Adjustment: { label: 'Kiểm kê', variant: 'warning' },
      },
    },
    { key: 'quantity', label: 'Số lượng', type: 'number', align: 'right', width: '115px', sortable: true },
    { key: 'balanceAfter', label: 'Tồn sau giao dịch', type: 'number', align: 'right', width: '145px', sortable: true },
    { key: 'notes', label: 'Ghi chú', minWidth: '200px' },
    { key: 'createdAt', label: 'Thời gian', type: 'datetime', width: '155px', align: 'center', sortable: true },
  ];

  ngOnInit(): void {
    void this.refreshTab();
  }

  async refreshTab(): Promise<void> {
    if (this.isLoading()) return;
    this.gridTable()?.clearAllFilters();
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: GridRow[] }>(this.apiUrl, { withCredentials: true }),
      );
      this.rows.set(
        (res.data ?? []).map((r) => {
          const typeKey = String(r['transactionType'] ?? '');
          return {
            ...r,
            txTypeLabel: TX_TYPE_LABELS[typeKey] ?? typeKey,
          };
        }),
      );
    } catch {
      this.toast.error('Không thể tải sổ cái kho.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async exportExcel(): Promise<void> {
    const data = this.rows();
    if (data.length === 0) return;
    const headers = [
      'Mã giao dịch',
      'Kho / Chi nhánh',
      'Nguyên vật liệu',
      'Loại giao dịch',
      'Số lượng',
      'Tồn sau giao dịch',
      'Thời gian',
    ];
    const exportRows = data.map((r) => ({
      'Mã giao dịch': r['transactionId'],
      'Kho / Chi nhánh': r['branchName'],
      'Nguyên vật liệu': r['ingredientName'],
      'Loại giao dịch': r['txTypeLabel'] ?? r['transactionType'],
      'Số lượng': r['quantity'],
      'Tồn sau giao dịch': r['balanceAfter'],
      'Thời gian': r['createdAt'] ? String(r['createdAt']).replace('T', ' ').slice(0, 19) : '',
    }));
    const blob = await firstValueFrom(
      this.http.post(
        this.excelUrl,
        {
          templateKey: 'ERP_Ledger',
          sheetName: 'Sổ cái kho',
          reportTitle: 'SỔ CÁI NHẬP XUẤT TỒN KHO FIIN COFFEE',
          summaryLabel: 'Tổng giao dịch:',
          fileName: 'SoCaiKho_Fiin.xlsx',
          headers,
          rows: exportRows,
        },
        { responseType: 'blob', withCredentials: true },
      ),
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SoCaiKho_Fiin.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }
}
