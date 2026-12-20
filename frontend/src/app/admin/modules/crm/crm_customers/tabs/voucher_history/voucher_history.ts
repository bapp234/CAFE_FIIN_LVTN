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
  selector: 'app-voucher-history',
  templateUrl: './voucher_history.html',
  styleUrl: './voucher_history.css',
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
export class VoucherHistoryTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/crm/customers/voucher-history`;

  readonly searchQuery = signal('');
  readonly sortOrder = signal('newest');
  readonly statusFilter = signal('');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly columns: GridColumn[] = [
    { key: 'customerVoucherId', label: 'Mã ví', type: 'code', width: '90px' },
    { key: 'customerName', label: 'Khách hàng', minWidth: '180px', bold: true },
    { key: 'phoneNumber', label: 'Số điện thoại', width: '130px', mono: true },
    { key: 'voucherCode', label: 'Mã Voucher', type: 'code', width: '130px' },
    { key: 'voucherName', label: 'Tên chương trình', minWidth: '200px' },
    {
      key: 'status',
      label: 'Trạng thái',
      type: 'badge',
      width: '135px',
      align: 'center',
      filterable: true,
      filterSingle: true,
      filterOptions: ['Available', 'Used', 'Expired'],
      badgeMap: {
        Available: { label: 'Chưa dùng', variant: 'info' },
        Used: { label: 'Đã sử dụng', variant: 'success' },
        Expired: { label: 'Hết hạn', variant: 'neutral' },
      },
    },
    { key: 'redeemedAt', label: 'Ngày nhận/đổi', type: 'datetime', width: '160px', align: 'center', sortable: true },
    { key: 'usedAt', label: 'Ngày sử dụng', type: 'datetime', width: '150px', align: 'center' },
  ];

  readonly activeTableFilters = computed<GridColumnFilters>(() => {
    const map: GridColumnFilters = {};
    const val = this.statusFilter();
    if (val) map['status'] = [val];
    return map;
  });

  readonly activeSortOrder = computed<'asc' | 'desc'>(() =>
    this.sortOrder() === 'oldest' ? 'asc' : 'desc',
  );

  // ---- Bộ lọc Bottom Sheet Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftStatusFilter = signal('');

  readonly mobileStatusOptions: ComboOption[] = [
    { value: '', label: 'Tất cả trạng thái' },
    { value: 'Available', label: 'Chưa dùng' },
    { value: 'Used', label: 'Đã sử dụng' },
    { value: 'Expired', label: 'Hết hạn' },
  ];

  readonly activeMobileFilterCount = computed(() => (this.statusFilter() ? 1 : 0));

  openMobileFilter(): void {
    this.draftStatusFilter.set(this.statusFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftStatusFilter.set('');
  }

  applyMobileFilter(): void {
    this.statusFilter.set(this.draftStatusFilter());
    this.isMobileFilterOpen.set(false);
    void this.refreshTab();
  }

  getStatusLabel(status: unknown): string {
    switch (String(status || '')) {
      case 'Available':
        return 'Chưa dùng';
      case 'Used':
        return 'Đã sử dụng';
      case 'Expired':
        return 'Hết hạn';
      default:
        return String(status || '—');
    }
  }

  ngOnInit(): void {
    void this.refreshTab();
  }

  onTableFilterChange(filters: GridColumnFilters): void {
    this.statusFilter.set(filters['status']?.[0] ?? '');
    void this.refreshTab();
  }

  onTableSortChange(sort: GridSort): void {
    this.sortOrder.set(sort.order === 'asc' ? 'oldest' : 'newest');
    void this.refreshTab();
  }

  resetFiltersAndRefresh(): void {
    if (this.isLoading()) return;
    this.statusFilter.set('');
    this.sortOrder.set('newest');
    void this.refreshTab();
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams().set('sortOrder', this.sortOrder());
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      if (this.statusFilter()) params = params.set('statusFilter', this.statusFilter());

      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, { params, withCredentials: true }),
      );
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải lịch sử Voucher.');
    } finally {
      this.isLoading.set(false);
    }
  }
}
