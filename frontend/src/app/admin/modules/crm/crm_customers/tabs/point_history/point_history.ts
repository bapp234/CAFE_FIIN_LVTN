import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideRotateCcw } from '@lucide/angular';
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
  data?: T;
}

@Component({
  selector: 'app-point-history',
  templateUrl: './point_history.html',
  styleUrl: './point_history.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideRotateCcw,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminModal,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
  ],
})
export class PointHistoryTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/crm/customers/point-transactions`;

  readonly searchQuery = signal('');
  readonly sortOrder = signal('newest');
  readonly balanceFilter = signal('');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly columns: GridColumn[] = [
    { key: 'pointTxId', label: 'Mã GD', type: 'code', width: '90px' },
    { key: 'customerName', label: 'Khách hàng', minWidth: '180px', bold: true },
    { key: 'phoneNumber', label: 'Số điện thoại', width: '130px', mono: true },
    {
      key: 'transactionType',
      label: 'Loại giao dịch',
      type: 'badge',
      width: '145px',
      align: 'center',
      filterable: true,
      filterKey: 'balanceFilter',
      filterSingle: true,
      filterOptions: ['earn', 'redeem', 'positive'],
      filterOptionLabels: {
        earn: 'Cộng điểm (+)',
        redeem: 'Tiêu / Trừ điểm (-)',
        positive: 'Số dư sau GD > 0',
      },
      badgeMap: {
        Earn: { label: 'Cộng điểm', variant: 'success' },
        Redeem: { label: 'Đổi / Tiêu điểm', variant: 'warning' },
        Adjust: { label: 'Điều chỉnh', variant: 'info' },
        Expire: { label: 'Hết hạn', variant: 'neutral' },
      },
    },
    { key: 'points', label: 'Điểm biến động', type: 'number', align: 'right', width: '130px' },
    { key: 'balanceAfter', label: 'Số dư sau GD', type: 'number', align: 'right', width: '130px' },
    { key: 'description', label: 'Diễn giải', minWidth: '220px' },
    { key: 'createdAt', label: 'Thời gian', type: 'datetime', width: '160px', align: 'center', sortable: true },
  ];

  readonly activeTableFilters = computed<GridColumnFilters>(() => {
    const map: GridColumnFilters = {};
    const val = this.balanceFilter();
    if (val) map['balanceFilter'] = [val];
    return map;
  });

  readonly activeSortOrder = computed<'asc' | 'desc'>(() =>
    this.sortOrder() === 'oldest' ? 'asc' : 'desc',
  );

  // ---- Bộ lọc Bottom Sheet Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftBalanceFilter = signal('');

  readonly mobileBalanceOptions: ComboOption[] = [
    { value: '', label: 'Tất cả loại giao dịch' },
    { value: 'earn', label: 'Cộng điểm (+)' },
    { value: 'redeem', label: 'Tiêu / Trừ điểm (-)' },
    { value: 'positive', label: 'Số dư sau GD > 0' },
  ];

  readonly activeMobileFilterCount = computed(() => (this.balanceFilter() ? 1 : 0));

  openMobileFilter(): void {
    this.draftBalanceFilter.set(this.balanceFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftBalanceFilter.set('');
  }

  applyMobileFilter(): void {
    this.balanceFilter.set(this.draftBalanceFilter());
    this.isMobileFilterOpen.set(false);
    void this.refreshTab();
  }

  getTxTypeLabel(type: unknown): string {
    switch (String(type || '')) {
      case 'Earn':
        return 'Cộng điểm';
      case 'Redeem':
        return 'Đổi / Tiêu điểm';
      case 'Adjust':
        return 'Điều chỉnh';
      case 'Expire':
        return 'Hết hạn';
      default:
        return String(type || '—');
    }
  }

  ngOnInit(): void {
    void this.refreshTab();
  }

  onTableFilterChange(filters: GridColumnFilters): void {
    this.balanceFilter.set(filters['balanceFilter']?.[0] ?? '');
    void this.refreshTab();
  }

  onTableSortChange(sort: GridSort): void {
    this.sortOrder.set(sort.order === 'asc' ? 'oldest' : 'newest');
    void this.refreshTab();
  }

  resetFiltersAndRefresh(): void {
    if (this.isLoading()) return;
    this.balanceFilter.set('');
    this.sortOrder.set('newest');
    void this.refreshTab();
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams().set('sortOrder', this.sortOrder());
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      if (this.balanceFilter()) params = params.set('balanceFilter', this.balanceFilter());

      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, { params, withCredentials: true }),
      );
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải lịch sử Điểm Fiin.');
    } finally {
      this.isLoading.set(false);
    }
  }
}
