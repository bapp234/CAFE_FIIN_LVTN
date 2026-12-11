import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-crm-orders',
  templateUrl: './crm_orders.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class CrmOrders {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách đơn hàng', route: 'danh-sach-don-hang', permission: 'CRM_ORDERS_LIST' },
    { label: 'Giỏ hàng đang chọn', route: 'gio-hang-dang-chon', permission: 'CRM_ORDERS_CARTS' },
  ];
}
