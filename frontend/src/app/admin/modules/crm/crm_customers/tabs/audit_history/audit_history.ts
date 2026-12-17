import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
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
  selector: 'app-audit-history',
  templateUrl: './audit_history.html',
  styleUrl: './audit_history.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LucideRotateCcw,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
  ],
})
export class AuditHistoryTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/crm/customers/audit-logs`;

  readonly searchQuery = signal('');
  readonly sortOrder = signal('newest');
  readonly actionFilter = signal('');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly columns: GridColumn[] = [
    { key: 'auditId', label: 'Mã log', type: 'code', width: '90px' },
    { key: 'customerName', label: 'Khách hàng', minWidth: '180px', bold: true },
    { key: 'phoneNumber', label: 'Số điện thoại', width: '130px', mono: true },
    {
      key: 'actionType',
      label: 'Loại thay đổi',
      type: 'badge',
      width: '150px',
      align: 'center',
      filterable: true,
      filterSingle: true,
      filterOptions: ['ProfileUpdate', 'AddressUpdate', 'PasswordChange'],
      badgeMap: {
        ProfileUpdate: { label: 'Sửa thông tin', variant: 'info' },
        AddressUpdate: { label: 'Đổi địa chỉ', variant: 'warning' },
        PasswordChange: { label: 'Đổi mật khẩu', variant: 'neutral' },
      },
    },
    { key: 'fieldChanged', label: 'Trường dữ liệu', width: '140px' },
    { key: 'oldValue', label: 'Giá trị cũ', minWidth: '180px', tone: 'muted' },
    { key: 'newValue', label: 'Giá trị mới', minWidth: '180px' },
    { key: 'changedAt', label: 'Thời gian', type: 'datetime', width: '160px', align: 'center', sortable: true },
  ];

  readonly activeTableFilters = computed<GridColumnFilters>(() => {
    const map: GridColumnFilters = {};
    const val = this.actionFilter();
    if (val) map['actionType'] = [val];
    return map;
  });

  readonly activeSortOrder = computed<'asc' | 'desc'>(() =>
    this.sortOrder() === 'oldest' ? 'asc' : 'desc',
  );

  ngOnInit(): void {
    void this.refreshTab();
  }

  onTableFilterChange(filters: GridColumnFilters): void {
    this.actionFilter.set(filters['actionType']?.[0] ?? '');
    void this.refreshTab();
  }

  onTableSortChange(sort: GridSort): void {
    this.sortOrder.set(sort.order === 'asc' ? 'oldest' : 'newest');
    void this.refreshTab();
  }

  resetFiltersAndRefresh(): void {
    this.actionFilter.set('');
    this.sortOrder.set('newest');
    void this.refreshTab();
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams().set('sortOrder', this.sortOrder());
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      if (this.actionFilter()) params = params.set('actionFilter', this.actionFilter());

      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, { params, withCredentials: true }),
      );
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải lịch sử chỉnh sửa khách hàng.');
    } finally {
      this.isLoading.set(false);
    }
  }
}
