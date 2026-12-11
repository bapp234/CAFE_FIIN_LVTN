import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-erp-inventory',
  templateUrl: './erp_inventory.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpInventory {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Tồn kho tổng & Vật tư', route: 'ton-kho-tong', permission: 'ERP_INV_STOCK' },
    { label: 'Duyệt cấp hàng & Định kỳ', route: 'duyet-cap-hang', permission: 'ERP_INV_APPROVALS' },
    { label: 'Sổ cái nhập – xuất tổng', route: 'so-cai-kho', permission: 'ERP_INV_LEDGER' },
  ];
}
