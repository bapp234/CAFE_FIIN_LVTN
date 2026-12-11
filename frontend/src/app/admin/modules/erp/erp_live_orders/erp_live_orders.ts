import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-erp-live-orders',
  templateUrl: './erp_live_orders.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpLiveOrders {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Phiên đơn hàng (Real-time)', route: 'phien-don-hang', permission: 'ERP_LIVE_ORDERS' },
    { label: 'Duyệt trả món & Hao hụt', route: 'duyet-tra-mon', permission: 'ERP_LIVE_DISPOSAL' },
    { label: 'Lịch sử đơn hàng', route: 'lich-su-don-hang', permission: 'ERP_LIVE_HISTORY' },
  ];
}
