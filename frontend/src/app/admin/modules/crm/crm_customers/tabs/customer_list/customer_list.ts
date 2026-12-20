import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideDownload, LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import {
  AdminGridTableComponent,
  GridColumn,
  GridColumnFilters,
  GridRow,
  GridSort,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';

interface ApiResponseDto<T> {
  success: boolean;
  message?: string;
  data?: T;
}

interface FilterOptionsResponse {
  tiers: ComboOption[];
  segments: ComboOption[];
  joinOrders: ComboOption[];
  provinces: ComboOption[];
}

@Component({
  selector: 'app-customer-list',
  templateUrl: './customer_list.html',
  styleUrl: './customer_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideDownload,
    LucideRotateCcw,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminModal,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
  ],
})
export class CustomerListTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/crm/customers`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly searchQuery = signal('');
  readonly tierFilter = signal('');
  readonly joinOrderFilter = signal('newest');
  readonly segmentFilter = signal('');
  readonly provinceFilter = signal('');

  readonly tierOptions = signal<ComboOption[]>([]);
  readonly segmentOptions = signal<ComboOption[]>([]);
  readonly joinOrderOptions = signal<ComboOption[]>([]);
  readonly provinceOptions = signal<ComboOption[]>([]);

  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(true);
  readonly isExporting = signal(false);

  readonly columns = computed<GridColumn[]>(() => {
    const provinces = this.provinceOptions().filter((o) => !!o.value);
    const provinceLabels: Record<string, string> = {};
    for (const p of provinces) provinceLabels[p.value] = p.label;

    const segments = this.segmentOptions().filter((o) => !!o.value);
    const segmentLabels: Record<string, string> = {};
    for (const s of segments) segmentLabels[s.value] = s.label;

    return [
      { key: 'customerCode', label: 'Mã KH', type: 'code', width: '125px' },
      { key: 'fullName', label: 'Họ tên khách hàng', minWidth: '180px', bold: true },
      { key: 'phoneNumber', label: 'Số điện thoại', width: '130px', mono: true },
      { key: 'email', label: 'Email', minWidth: '190px' },
      {
        key: 'membershipTier',
        label: 'Hạng',
        type: 'badge',
        width: '140px',
        align: 'center',
        filterable: true,
        filterSingle: true,
        filterOptions: ['Standard', 'Silver', 'Gold', 'VIP'],
        badgeMap: {
          Standard: { label: 'Đồng Điệu', variant: 'neutral' },
          Silver: { label: 'Hạng Bạc', variant: 'info' },
          Gold: { label: 'Hạng Vàng', variant: 'warning' },
          VIP: { label: 'Thượng Khách', variant: 'success' },
        },
      },
      { key: 'loyaltyPoints', label: 'Điểm Fiin', type: 'number', align: 'right', width: '110px' },
      {
        key: 'totalOrders',
        label: 'Số đơn',
        type: 'number',
        align: 'right',
        width: '105px',
        filterable: true,
        filterKey: 'segment',
        filterSingle: true,
        filterOptions: segments.length ? segments.map((s) => s.value) : ['new', 'loyal', 'high_spend'],
        filterOptionLabels: Object.keys(segmentLabels).length
          ? segmentLabels
          : {
              new: 'Khách mới (0 đơn)',
              loyal: 'Thân thiết (>= 3 đơn)',
              high_spend: 'Chi tiêu cao (>= 500k)',
            },
      },
      { key: 'totalSpent', label: 'Tổng chi tiêu', type: 'currency', align: 'right', width: '140px' },
      {
        key: 'defaultAddress',
        label: 'Địa chỉ mặc định',
        minWidth: '240px',
        filterable: provinces.length > 0,
        filterKey: 'provinceId',
        filterSingle: true,
        filterOptions: provinces.map((p) => p.value),
        filterOptionLabels: provinceLabels,
      },
      {
        key: 'createdAt',
        label: 'Ngày tham gia',
        type: 'date',
        width: '135px',
        align: 'center',
        sortable: true,
      },
    ];
  });

  readonly activeTableFilters = computed<GridColumnFilters>(() => {
    const map: GridColumnFilters = {};
    if (this.tierFilter()) map['membershipTier'] = [this.tierFilter()];
    if (this.segmentFilter()) map['segment'] = [this.segmentFilter()];
    if (this.provinceFilter()) map['provinceId'] = [this.provinceFilter()];
    return map;
  });

  readonly activeSortOrder = computed<'asc' | 'desc'>(() =>
    this.joinOrderFilter() === 'oldest' ? 'asc' : 'desc',
  );

  // ---- Bộ lọc Bottom Sheet Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftTierFilter = signal('');
  readonly draftSegmentFilter = signal('');
  readonly draftProvinceFilter = signal('');

  readonly mobileTierOptions = computed<ComboOption[]>(() => [
    { value: '', label: 'Tất cả hạng thành viên' },
    { value: 'Standard', label: 'Đồng Điệu' },
    { value: 'Silver', label: 'Hạng Bạc' },
    { value: 'Gold', label: 'Hạng Vàng' },
    { value: 'VIP', label: 'Thượng Khách' },
  ]);

  readonly mobileSegmentOptions = computed<ComboOption[]>(() => {
    const segs = this.segmentOptions().filter((o) => !!o.value);
    if (segs.length > 0) return [{ value: '', label: 'Tất cả phân khúc' }, ...segs];
    return [
      { value: '', label: 'Tất cả phân khúc' },
      { value: 'new', label: 'Khách mới (0 đơn)' },
      { value: 'loyal', label: 'Thân thiết (>= 3 đơn)' },
      { value: 'high_spend', label: 'Chi tiêu cao (>= 500k)' },
    ];
  });

  readonly mobileProvinceOptions = computed<ComboOption[]>(() => [
    { value: '', label: 'Tất cả tỉnh / thành' },
    ...this.provinceOptions().filter((o) => !!o.value),
  ]);

  readonly activeMobileFilterCount = computed(() => {
    let count = 0;
    if (this.tierFilter()) count++;
    if (this.segmentFilter()) count++;
    if (this.provinceFilter()) count++;
    return count;
  });

  openMobileFilter(): void {
    this.draftTierFilter.set(this.tierFilter());
    this.draftSegmentFilter.set(this.segmentFilter());
    this.draftProvinceFilter.set(this.provinceFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftTierFilter.set('');
    this.draftSegmentFilter.set('');
    this.draftProvinceFilter.set('');
  }

  applyMobileFilter(): void {
    this.tierFilter.set(this.draftTierFilter());
    this.segmentFilter.set(this.draftSegmentFilter());
    this.provinceFilter.set(this.draftProvinceFilter());
    this.isMobileFilterOpen.set(false);
    void this.refreshTab();
  }

  getTierLabel(tier: unknown): string {
    switch (String(tier || '')) {
      case 'VIP':
        return 'Thượng Khách';
      case 'Gold':
        return 'Hạng Vàng';
      case 'Silver':
        return 'Hạng Bạc';
      default:
        return 'Đồng Điệu';
    }
  }

  ngOnInit(): void {
    void this.loadFilterOptions();
    void this.refreshTab();
  }

  async loadFilterOptions(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<FilterOptionsResponse>>(`${this.apiUrl}/filter-options`, {
          withCredentials: true,
        }),
      );
      const data = res.data;
      if (data) {
        this.tierOptions.set(data.tiers ?? []);
        this.segmentOptions.set(data.segments ?? []);
        this.joinOrderOptions.set(data.joinOrders ?? []);
        this.provinceOptions.set(data.provinces ?? []);
      }
    } catch {
      this.toast.error('Không thể tải danh mục bộ lọc khách hàng.');
    }
  }

  onFilterChange(): void {
    void this.refreshTab();
  }

  onTableFilterChange(filters: GridColumnFilters): void {
    this.tierFilter.set(filters['membershipTier']?.[0] ?? '');
    this.segmentFilter.set(filters['segment']?.[0] ?? '');
    this.provinceFilter.set(filters['provinceId']?.[0] ?? '');
    void this.refreshTab();
  }

  onTableSortChange(sort: GridSort): void {
    this.joinOrderFilter.set(sort.order === 'asc' ? 'oldest' : 'newest');
    void this.refreshTab();
  }

  resetFiltersAndRefresh(): void {
    if (this.isLoading()) return;
    this.tierFilter.set('');
    this.segmentFilter.set('');
    this.provinceFilter.set('');
    this.joinOrderFilter.set('newest');
    void this.refreshTab();
  }

  private buildParams(offset: number, limit: number): HttpParams {
    let params = new HttpParams()
      .set('offset', String(offset))
      .set('limit', String(limit))
      .set('joinOrder', this.joinOrderFilter() || 'newest');

    if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
    if (this.tierFilter()) params = params.set('tier', this.tierFilter());
    if (this.segmentFilter()) params = params.set('segment', this.segmentFilter());
    if (this.provinceFilter()) params = params.set('provinceId', this.provinceFilter());
    return params;
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    this.hasMore.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, {
          params: this.buildParams(0, 50),
          withCredentials: true,
        }),
      );
      const list = res.data ?? [];
      this.rows.set(list);
      this.hasMore.set(list.length === 50);
    } catch {
      this.toast.error('Không thể tải danh sách khách hàng.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore() || this.isLoading()) return;
    this.loadingMore.set(true);
    try {
      const currentCount = this.rows().length;
      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, {
          params: this.buildParams(currentCount, 10),
          withCredentials: true,
        }),
      );
      const next = res.data ?? [];
      this.rows.update((list) => [...list, ...next]);
      this.hasMore.set(next.length === 10);
    } catch {
      this.toast.error('Không thể tải thêm khách hàng.');
    } finally {
      this.loadingMore.set(false);
    }
  }

  async exportExcel(): Promise<void> {
    const data = this.rows();
    if (data.length === 0) {
      this.toast.error('Không có dữ liệu để xuất Excel.');
      return;
    }

    this.isExporting.set(true);
    try {
      const headers = [
        'Mã KH',
        'Họ tên khách hàng',
        'Số điện thoại',
        'Email',
        'Hạng',
        'Điểm Fiin',
        'Số đơn',
        'Tổng chi tiêu',
        'Địa chỉ mặc định',
        'Ngày tham gia',
      ];
      const tierLabelMap: Record<string, string> = {
        Standard: 'Đồng Điệu',
        Silver: 'Hạng Bạc',
        Gold: 'Hạng Vàng',
        VIP: 'Thượng Khách',
      };

      const exportRows = data.map((r) => ({
        'Mã KH': r['customerCode'] || r['customerId'],
        'Họ tên khách hàng': r['fullName'] ?? '',
        'Số điện thoại': r['phoneNumber'] ?? '',
        Email: r['email'] ?? '',
        'Hạng': tierLabelMap[String(r['membershipTier'] ?? '')] ?? r['membershipTier'] ?? '',
        'Điểm Fiin': Number(r['loyaltyPoints'] ?? 0),
        'Số đơn': Number(r['totalOrders'] ?? 0),
        'Tổng chi tiêu': Number(r['totalSpent'] ?? 0),
        'Địa chỉ mặc định': r['defaultAddress'] ?? '',
        'Ngày tham gia': r['createdAt'] ? String(r['createdAt']).slice(0, 10) : '',
      }));

      const blob = await firstValueFrom(
        this.http.post(
          this.excelUrl,
          {
            templateKey: 'CRM_Customers',
            sheetName: 'Khách hàng',
            reportTitle: 'BÁO CÁO DANH SÁCH KHÁCH HÀNG FIIN COFFEE',
            summaryLabel: 'Tổng số khách hàng:',
            fileName: `BaoCao_KhachHang_${new Date().toISOString().slice(0, 10)}.xlsx`,
            headers,
            rows: exportRows,
          },
          { responseType: 'blob', withCredentials: true },
        ),
      );

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `BaoCao_KhachHang_${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      this.toast.success(`Đã xuất báo cáo Excel (${data.length} khách hàng).`);
    } catch {
      this.toast.error('Xuất báo cáo Excel thất bại.');
    } finally {
      this.isExporting.set(false);
    }
  }
}
