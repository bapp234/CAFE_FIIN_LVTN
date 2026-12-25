import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideDownload, LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../core/api_config';
import { AdminButtonComponent } from '../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSubHeaderComponent } from '../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminYearPickerComponent } from '../../../shared/components/admin_year_picker/admin_year_picker';
import { AdminBranchService } from '../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../shared/services/admin_toast_service';

type ReportTab = 'pnl' | 'branches';

@Component({
  selector: 'app-erp-reports',
  standalone: true,
  imports: [
    CommonModule,
    LucideDownload,
    LucideRotateCcw,
    AdminFolderShellComponent,
    AdminSubHeaderComponent,
    AdminComboBoxComponent,
    AdminYearPickerComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
  ],
  templateUrl: './erp_reports.html',
  styleUrl: './erp_reports.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErpReports implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  readonly branchService = inject(AdminBranchService);

  private readonly apiUrl = `${API_V1_URL}/erp/reports`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly reportTabs: readonly AdminFolderTab[] = [
    { id: 'pnl', label: 'Doanh thu & Lợi nhuận' },
    { id: 'branches', label: 'So sánh Chi nhánh' },
  ];

  readonly activeTab = signal<ReportTab>('pnl');
  readonly selectedYear = signal<number | null>(new Date().getFullYear());
  readonly selectedBranchId = signal<string>('all');
  readonly isLoading = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(false);
  private nextCursorYm: number | null = null;
  private readonly pageSize = 12;

  readonly pnlRows = signal<GridRow[]>([]);
  readonly branchRows = signal<GridRow[]>([]);

  readonly branchOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: `Tất cả chi nhánh (${this.branchService.realBranches().length})` },
    ...this.branchService.realBranches().map((b) => ({
      value: b.id,
      label: b.name,
    })),
  ]);

  readonly pnlColumns: GridColumn[] = [
    { key: 'monthLabel', label: 'KỲ BÁO CÁO', type: 'code', width: '9.5rem', align: 'center', sortable: true, filterable: true },
    { key: 'orderCount', label: 'SỐ ĐƠN', type: 'number', align: 'right', width: '7.5rem', sortable: true, summary: 'sum' },
    { key: 'grossRevenue', label: 'TỔNG TIỀN BÁN', type: 'currency', align: 'right', width: '10.5rem', sortable: true, summary: 'sum' },
    { key: 'discountTotal', label: 'GIẢM GIÁ', type: 'currency', align: 'right', width: '9.5rem', sortable: true, summary: 'sum' },
    { key: 'shippingTotal', label: 'PHÍ GIAO HÀNG', type: 'currency', align: 'right', width: '9.5rem', sortable: true, summary: 'sum' },
    { key: 'netRevenue', label: 'THỰC THU', type: 'currency', align: 'right', width: '11rem', bold: true, sortable: true, summary: 'sum' },
    { key: 'cogsAmount', label: 'TIỀN NGUYÊN LIỆU', type: 'currency', align: 'right', width: '11rem', sortable: true, summary: 'sum' },
    { key: 'grossProfit', label: 'TIỀN LÃI', type: 'currency', align: 'right', width: '11rem', bold: true, sortable: true, summary: 'sum' },
    { key: 'purchaseCost', label: 'TIỀN NHẬP HÀNG', type: 'currency', align: 'right', width: '11rem', sortable: true, summary: 'sum' },
  ];

  readonly branchColumns: GridColumn[] = [
    { key: 'branchCode', label: 'MÃ CN', type: 'code', width: '8rem', align: 'center', sortable: true },
    { key: 'branchName', label: 'TÊN CỬA HÀNG', minWidth: '14rem', bold: true, sortable: true },
    { key: 'roleLabel', label: 'VAI TRÒ', width: '9rem', align: 'center', filterable: true },
    { key: 'orderCount', label: 'SỐ ĐƠN', type: 'number', align: 'right', width: '7.5rem', sortable: true, summary: 'sum' },
    { key: 'netRevenue', label: 'THỰC THU', type: 'currency', align: 'right', width: '11.5rem', bold: true, sortable: true, summary: 'sum' },
    { key: 'sharePercent', label: 'TỶ LỆ ĐÓNG GÓP', width: '10.5rem', sortable: true },
    { key: 'cogsAmount', label: 'TIỀN NGUYÊN LIỆU', type: 'currency', align: 'right', width: '11rem', sortable: true, summary: 'sum' },
    { key: 'grossProfit', label: 'TIỀN LÃI', type: 'currency', align: 'right', width: '11rem', bold: true, sortable: true, summary: 'sum' },
    { key: 'avgOrderValue', label: 'TB MỖI ĐƠN', type: 'currency', align: 'right', width: '10rem', sortable: true },
  ];

  ngOnInit(): void {
    void this.branchService.loadFromApi();
    void this.loadData();
  }

  setTab(tab: ReportTab): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    void this.loadData();
  }

  onYearChange(year: number | null): void {
    this.selectedYear.set(year);
    void this.loadData();
  }

  onBranchChange(branchId: string): void {
    this.selectedBranchId.set(branchId || 'all');
    void this.loadData();
  }

  resetFilters(): void {
    this.selectedYear.set(null);
    this.selectedBranchId.set('all');
    void this.loadData();
  }

  private buildParams(includeBranch: boolean, cursorYm: number | null = null): HttpParams {
    let params = new HttpParams();
    const y = this.selectedYear();
    if (y !== null) params = params.set('year', String(y));
    if (includeBranch) {
      const bId = Number(this.selectedBranchId());
      if (bId > 0) params = params.set('branchId', String(bId));
      params = params.set('pageSize', String(this.pageSize));
      if (cursorYm !== null) params = params.set('cursorYm', String(cursorYm));
    }
    return params;
  }

  private async fetchPnlPage(cursorYm: number | null): Promise<GridRow[]> {
    const params = this.buildParams(true, cursorYm);
    const [revRes, profRes] = await Promise.all([
      firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(`${this.apiUrl}/revenue`, { params, withCredentials: true })),
      firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(`${this.apiUrl}/profit`, { params, withCredentials: true })),
    ]);
    const revList = revRes.data ?? [];
    const profMap = new Map<string, Record<string, unknown>>();
    for (const p of profRes.data ?? []) {
      profMap.set(String(p['monthLabel'] ?? ''), p);
    }

    return revList.map((r) => {
      const label = String(r['monthLabel'] ?? '');
      const p = profMap.get(label);
      const net = Math.round(Number(r['netRevenue'] ?? p?.['netRevenue'] ?? 0));
      const cogs = Math.round(Number(p?.['cogsAmount'] ?? 0));
      return {
        ymKey: Number(r['ymKey'] ?? p?.['ymKey'] ?? 0),
        monthLabel: label,
        orderCount: Number(r['orderCount'] ?? 0),
        grossRevenue: Math.round(Number(r['grossRevenue'] ?? 0)),
        discountTotal: Math.round(Number(r['discountTotal'] ?? 0)),
        shippingTotal: Math.round(Number(r['shippingTotal'] ?? 0)),
        netRevenue: net,
        cogsAmount: cogs,
        grossProfit: Math.round(Number(p?.['grossProfit'] ?? net - cogs)),
        purchaseCost: Math.round(Number(p?.['purchaseCost'] ?? 0)),
      };
    });
  }

  async loadData(): Promise<void> {
    this.isLoading.set(true);
    this.nextCursorYm = null;
    this.hasMore.set(false);
    try {
      if (this.activeTab() === 'pnl') {
        const merged = await this.fetchPnlPage(null);
        this.pnlRows.set(merged);
        const lastYm = merged.length > 0 ? Number(merged[merged.length - 1]['ymKey'] ?? 0) : 0;
        this.nextCursorYm = lastYm > 0 ? lastYm : null;
        this.hasMore.set(this.selectedYear() === null && merged.length === this.pageSize && this.nextCursorYm !== null);
      } else {
        const params = this.buildParams(false);
        const res = await firstValueFrom(
          this.http.get<{ data?: Record<string, unknown>[] }>(`${this.apiUrl}/branches`, { params, withCredentials: true }),
        );
        const raw = res.data ?? [];
        const totalNet = raw.reduce((sum, r) => sum + Number(r['netRevenue'] ?? 0), 0);

        const mapped: GridRow[] = raw.map((r) => {
          const net = Math.round(Number(r['netRevenue'] ?? 0));
          const pct = totalNet > 0 ? Math.round((net / totalNet) * 1000) / 10 : 0;
          return {
            branchId: Number(r['branchId'] ?? 0),
            branchCode: String(r['branchCode'] ?? ''),
            branchName: String(r['branchName'] ?? ''),
            roleLabel: String(r['roleLabel'] ?? 'Chi nhánh'),
            isMainBranch: Boolean(r['isMainBranch'] ?? false),
            orderCount: Number(r['orderCount'] ?? 0),
            netRevenue: net,
            sharePercent: pct,
            cogsAmount: Math.round(Number(r['cogsAmount'] ?? 0)),
            grossProfit: Math.round(Number(r['grossProfit'] ?? 0)),
            avgOrderValue: Math.round(Number(r['avgOrderValue'] ?? 0)),
          };
        });
        this.branchRows.set(mapped);
      }
    } catch {
      this.toast.error('Không thể tải báo cáo doanh thu.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (this.activeTab() !== 'pnl' || this.loadingMore() || this.isLoading() || !this.hasMore() || this.nextCursorYm === null) {
      return;
    }
    this.loadingMore.set(true);
    try {
      const next = await this.fetchPnlPage(this.nextCursorYm);
      if (next.length > 0) {
        this.pnlRows.update((curr) => [...curr, ...next]);
        const lastYm = Number(next[next.length - 1]['ymKey'] ?? 0);
        this.nextCursorYm = lastYm > 0 ? lastYm : null;
      }
      this.hasMore.set(next.length === this.pageSize && this.nextCursorYm !== null);
    } catch {
      this.toast.error('Không thể tải thêm kỳ báo cáo.');
    } finally {
      this.loadingMore.set(false);
    }
  }

  async exportExcel(): Promise<void> {
    const tab = this.activeTab();
    const yearTag = this.selectedYear() == null ? 'TatCaNam' : String(this.selectedYear());
    let templateKey = 'ERP_Profit_Loss';
    let reportTitle = `BÁO CÁO DOANH THU & LỢI NHUẬN (${this.selectedYear() ?? 'TẤT CẢ NĂM'})`;
    let fileSuffix = `DoanhThu_LoiNhuan_${yearTag}`;
    let headers: string[] = [];
    let exportRows: Record<string, unknown>[] = [];

    if (tab === 'pnl') {
      const data = this.pnlRows();
      if (data.length === 0) return;
      headers = ['Kỳ báo cáo', 'Số đơn', 'Tổng tiền bán (VND)', 'Giảm giá (VND)', 'Phí giao hàng (VND)', 'Thực thu (VND)', 'Tiền nguyên liệu (VND)', 'Tiền lãi (VND)', 'Tiền nhập hàng (VND)'];
      exportRows = data.map((r) => ({
        'Kỳ báo cáo': r['monthLabel'],
        'Số đơn': r['orderCount'],
        'Tổng tiền bán (VND)': Math.round(Number(r['grossRevenue'] ?? 0)),
        'Giảm giá (VND)': Math.round(Number(r['discountTotal'] ?? 0)),
        'Phí giao hàng (VND)': Math.round(Number(r['shippingTotal'] ?? 0)),
        'Thực thu (VND)': Math.round(Number(r['netRevenue'] ?? 0)),
        'Tiền nguyên liệu (VND)': Math.round(Number(r['cogsAmount'] ?? 0)),
        'Tiền lãi (VND)': Math.round(Number(r['grossProfit'] ?? 0)),
        'Tiền nhập hàng (VND)': Math.round(Number(r['purchaseCost'] ?? 0)),
      }));
    } else {
      const data = this.branchRows();
      if (data.length === 0) return;
      templateKey = 'ERP_Branch_Revenue';
      reportTitle = `BÁO CÁO SO SÁNH CHI NHÁNH (${this.selectedYear() ?? 'TẤT CẢ NĂM'})`;
      fileSuffix = `SoSanh_ChiNhanh_${yearTag}`;
      headers = ['Mã CN', 'Tên cửa hàng', 'Vai trò', 'Số đơn', 'Thực thu (VND)', 'Tỷ lệ đóng góp (%)', 'Tiền nguyên liệu (VND)', 'Tiền lãi (VND)', 'TB mỗi đơn (VND)'];
      exportRows = data.map((r) => ({
        'Mã CN': r['branchCode'],
        'Tên cửa hàng': r['branchName'],
        'Vai trò': r['roleLabel'],
        'Số đơn': r['orderCount'],
        'Thực thu (VND)': Math.round(Number(r['netRevenue'] ?? 0)),
        'Tỷ lệ đóng góp (%)': r['sharePercent'],
        'Tiền nguyên liệu (VND)': Math.round(Number(r['cogsAmount'] ?? 0)),
        'Tiền lãi (VND)': Math.round(Number(r['grossProfit'] ?? 0)),
        'TB mỗi đơn (VND)': Math.round(Number(r['avgOrderValue'] ?? 0)),
      }));
    }

    const fileName = `BaoCao_${fileSuffix}.xlsx`;
    try {
      const blob = await firstValueFrom(
        this.http.post(
          this.excelUrl,
          {
            templateKey,
            sheetName: 'Báo cáo',
            reportTitle,
            summaryLabel: 'Tổng dòng:',
            fileName,
            headers,
            rows: exportRows,
          },
          { responseType: 'blob', withCredentials: true },
        ),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      this.toast.error('Không thể xuất tệp Excel.');
    }
  }
}
