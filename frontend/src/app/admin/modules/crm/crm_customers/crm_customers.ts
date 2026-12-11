import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-crm-customers',
  templateUrl: './crm_customers.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class CrmCustomers {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách khách hàng', route: 'danh-sach-khach-hang', permission: 'CRM_CUSTOMERS_LIST' },
    { label: 'Lịch sử Điểm Fiin', route: 'lich-su-diem-fiin', permission: 'CRM_CUSTOMERS_POINTS' },
    { label: 'Lịch sử Voucher', route: 'lich-su-voucher', permission: 'CRM_CUSTOMERS_VOUCHERS' },
    { label: 'Lịch sử chỉnh sửa', route: 'lich-su-chinh-sua', permission: 'CRM_CUSTOMERS_AUDIT' },
  ];
}
