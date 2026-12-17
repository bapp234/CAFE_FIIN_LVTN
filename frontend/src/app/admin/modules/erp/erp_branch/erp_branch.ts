import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-erp-branch',
  templateUrl: './erp_branch.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpBranch {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách chi nhánh', route: 'danh-sach', permission: 'ERP_BRANCH_STOCK' },
    { label: 'Kho chi nhánh & Cấp hàng', route: 'kho-chi-nhanh', permission: 'ERP_BRANCH_REQUESTS' },
    {
      label: 'Thiết lập bán hàng',
      route: 'thiet-lap-ban-hang',
      anyPermissions: ['ERP_POS_TERMINALS', 'ERP_POS_CONFIG', 'ERP_POS_PINS', 'ERP_BRANCH_DELIVERY'],
    },
  ];
}
