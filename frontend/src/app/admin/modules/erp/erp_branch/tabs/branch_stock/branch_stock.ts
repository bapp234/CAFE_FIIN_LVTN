import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { LucideDownload, LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';
import { getItemTypeLabel, getStockStatusLabel } from '../../../erp_inventory/tabs/central_stock/central_stock';

@Component({
  selector: 'app-branch-stock',
  templateUrl: './branch_stock.html',
  styleUrl: './branch_stock.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LucideDownload,
    LucideRotateCcw,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
  ],
})
export class BranchStockTab implements OnInit {
  readonly branchService = inject(AdminBranchService);
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/branch/inventory`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly gridTable = viewChild(AdminGridTableComponent);

  readonly searchQuery = signal('');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly branchOptions = computed<ComboOption[]>(() =>
    this.branchService.branches().map((b) => ({ value: String(b.id), label: b.name })),
  );

  readonly columns: GridColumn[] = [
    { key: 'ingredientCode', label: 'MÃ KHO', type: 'code', width: '7.5rem', align: 'center', sortable: true, mono: true },
    { key: 'ingredientName', label: 'TÊN HÀNG HÓA / VẬT TƯ', minWidth: '14rem', sortable: true, bold: true },
    { key: 'itemTypeLabel', label: 'LOẠI HÀNG', width: '11.5rem', align: 'center', sortable: true, filterable: true },
    { key: 'categoryGroup', label: 'NHÓM', width: '9.5rem', sortable: true, filterable: true },
    { key: 'unit', label: 'ĐVT', width: '5.5rem', align: 'center', filterable: true },
    { key: 'currentStock', label: 'TỒN CHI NHÁNH', type: 'number', align: 'right', width: '8.5rem', sortable: true, bold: true },
    { key: 'reorderLevel', label: 'ĐỊNH MỨC', type: 'number', align: 'right', width: '7.5rem', sortable: true },
    {
      key: 'status',
      label: 'TÌNH TRẠNG',
      type: 'badge',
      width: '8rem',
      align: 'center',
      filterable: true,
      filterKey: 'statusLabel',
      badgeMap: {
        in_stock: { label: 'Đủ hàng', variant: 'success' },
        low_stock: { label: 'Sắp hết', variant: 'warning' },
        out_of_stock: { label: 'Hết hàng', variant: 'danger' },
      },
    },
  ];

  ngOnInit(): void {
    void this.loadData();
  }

  onBranchChange(val: string): void {
    this.branchService.selectBranch(val);
    void this.loadData();
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.gridTable()?.clearAllFilters();
    void this.loadData();
  }

  async loadData(): Promise<void> {
    const selected = Number(this.branchService.selectedBranchId());
    const fallbackBranch = Number(this.branchService.branches()[0]?.id ?? 0);
    const bId = selected > 0 ? selected : fallbackBranch;
    if (!bId) {
      this.rows.set([]);
      return;
    }

    this.isLoading.set(true);
    try {
      let params = new HttpParams().set('branchId', String(bId));
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      const res = await firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(this.apiUrl, { params, withCredentials: true }));
      this.rows.set(
        (res.data ?? []).map((r) => {
          const itemType = String(r['itemType'] ?? 'MATERIAL').toUpperCase() === 'GOODS' ? 'GOODS' : 'MATERIAL';
          const status = String(r['status'] ?? 'in_stock');
          return {
            ...r,
            itemType,
            itemTypeLabel: getItemTypeLabel(itemType),
            statusLabel: getStockStatusLabel(status),
          } as GridRow;
        }),
      );
    } catch {
      this.toast.error('Không thể tải tồn kho chi nhánh.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async exportExcel(): Promise<void> {
    const data = this.rows();
    if (data.length === 0) return;
    const headers = ['Mã kho', 'Tên hàng / vật tư', 'Loại hàng', 'Nhóm', 'ĐVT', 'Tồn Chi nhánh', 'Định mức', 'Tình trạng'];
    const exportRows = data.map((r) => ({
      'Mã kho': r['ingredientCode'],
      'Tên hàng / vật tư': r['ingredientName'],
      'Loại hàng': r['itemTypeLabel'],
      'Nhóm': r['categoryGroup'],
      'ĐVT': r['unit'],
      'Tồn Chi nhánh': r['currentStock'],
      'Định mức': r['reorderLevel'],
      'Tình trạng': r['statusLabel'],
    }));
    const blob = await firstValueFrom(
      this.http.post(
        this.excelUrl,
        {
          templateKey: 'ERP_Branch_Stock',
          sheetName: 'Tồn chi nhánh',
          reportTitle: 'BÁO CÁO TỒN KHO CHI NHÁNH FIIN',
          summaryLabel: 'Tổng mã kho:',
          fileName: 'TonKhoChiNhanh_Fiin.xlsx',
          headers,
          rows: exportRows,
        },
        { responseType: 'blob', withCredentials: true },
      ),
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TonKhoChiNhanh_Fiin.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }
}
