import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import {
  AdminGridTableComponent,
  GridColumn,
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
  selector: 'app-abandoned-carts',
  templateUrl: './abandoned_carts.html',
  styleUrl: './abandoned_carts.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideRotateCcw,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
  ],
})
export class AbandonedCartsTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/crm/orders/abandoned-carts`;

  readonly searchQuery = signal('');
  readonly sortOrder = signal('newest');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly columns: GridColumn[] = [
    { key: 'cartItemId', label: 'Mã mục', type: 'code', width: '90px' },
    { key: 'customerName', label: 'Khách hàng', minWidth: '180px', bold: true },
    { key: 'phoneNumber', label: 'Số điện thoại', width: '130px', mono: true },
    { key: 'productName', label: 'Món đang chọn', minWidth: '200px', filterable: true },
    { key: 'sizeName', label: 'Size / Biến thể', width: '135px', filterable: true },
    { key: 'quantity', label: 'Số lượng', type: 'number', align: 'center', width: '95px' },
    { key: 'notes', label: 'Ghi chú', minWidth: '180px', tone: 'muted' },
    { key: 'updatedAt', label: 'Cập nhật lúc', type: 'datetime', width: '160px', align: 'center', sortable: true },
  ];

  readonly activeSortOrder = computed<'asc' | 'desc'>(() =>
    this.sortOrder() === 'oldest' ? 'asc' : 'desc',
  );

  ngOnInit(): void {
    void this.refreshTab();
  }

  onTableSortChange(sort: GridSort): void {
    this.sortOrder.set(sort.order === 'asc' ? 'oldest' : 'newest');
    void this.refreshTab();
  }

  async refreshTab(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    try {
      let params = new HttpParams().set('sortOrder', this.sortOrder());
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());

      const res = await firstValueFrom(
        this.http.get<ApiResponseDto<GridRow[]>>(this.apiUrl, { params, withCredentials: true }),
      );
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải danh sách giỏ hàng đang chọn.');
    } finally {
      this.isLoading.set(false);
    }
  }
}
