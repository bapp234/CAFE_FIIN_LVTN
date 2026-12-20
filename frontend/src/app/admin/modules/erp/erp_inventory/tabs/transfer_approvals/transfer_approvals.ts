import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { LucideCheck, LucideRotateCcw, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';

@Component({
  selector: 'app-transfer-approvals',
  templateUrl: './transfer_approvals.html',
  styleUrl: './transfer_approvals.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LucideCheck, LucideRotateCcw, LucideX, AdminComboBoxComponent, AdminButtonComponent, AdminMobileCardListComponent, AdminGridTableComponent],
})
export class TransferApprovalsTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/transfers`;

  readonly statusFilter = signal('');
  readonly rows = signal<GridRow[]>([]);
  readonly isLoading = signal(false);

  readonly statusOptions: ComboOption[] = [
    { value: '', label: 'Tất cả trạng thái' },
    { value: 'Requested', label: 'Chờ duyệt' },
    { value: 'Approved', label: 'Đã xuất kho' },
    { value: 'Received', label: 'Đã nhận' },
    { value: 'Rejected', label: 'Từ chối' },
  ];

  readonly columns: GridColumn[] = [
    { key: 'transferCode', label: 'Mã phiếu', type: 'code', width: '140px' },
    { key: 'toBranchName', label: 'Chi nhánh nhận', minWidth: '170px', bold: true },
    {
      key: 'transferType',
      label: 'Loại phiếu',
      type: 'badge',
      width: '125px',
      align: 'center',
      badgeMap: {
        Periodic: { label: 'Định kỳ', variant: 'info' },
        ExtraRequest: { label: 'Xin thêm', variant: 'warning' },
      },
    },
    { key: 'summaryItem', label: 'Chi tiết vật tư', minWidth: '210px' },
    {
      key: 'status',
      label: 'Trạng thái',
      type: 'badge',
      width: '125px',
      align: 'center',
      badgeMap: {
        Requested: { label: 'Chờ duyệt', variant: 'warning' },
        Approved: { label: 'Đã xuất kho', variant: 'info' },
        Received: { label: 'Đã nhận', variant: 'success' },
        Rejected: { label: 'Từ chối', variant: 'danger' },
      },
    },
    { key: 'createdAt', label: 'Ngày tạo', type: 'datetime', width: '150px', align: 'center' },
  ];

  ngOnInit(): void {
    void this.refreshTab();
  }

  getStatusLabel(v: unknown): string {
    switch (String(v || '')) {
      case 'Requested': return 'Chờ duyệt';
      case 'Approved': return 'Đã xuất kho';
      case 'Received': return 'Đã nhận';
      case 'Rejected': return 'Từ chối';
      default: return String(v || '—');
    }
  }

  async refreshTab(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.statusFilter()) params = params.set('status', this.statusFilter());
      const res = await firstValueFrom(this.http.get<{ data?: GridRow[] }>(this.apiUrl, { params, withCredentials: true }));
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải phiếu điều chuyển.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async approve(row: GridRow): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${this.apiUrl}/${row['transferId']}/approve`, {}, { withCredentials: true }));
      this.toast.success('Đã duyệt xuất kho tổng.');
      await this.refreshTab();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message || 'Duyệt thất bại.');
    }
  }

  async reject(row: GridRow): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${this.apiUrl}/${row['transferId']}/reject`, {}, { withCredentials: true }));
      this.toast.success('Đã từ chối phiếu.');
      await this.refreshTab();
    } catch {
      this.toast.error('Từ chối thất bại.');
    }
  }
}
