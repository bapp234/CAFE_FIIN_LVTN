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
    { label: 'Tồn kho chi nhánh', route: 'ton-kho-chi-nhanh', permission: 'ERP_BRANCH_STOCK' },
    { label: 'Đơn xin nhập kho', route: 'don-xin-nhap-kho', permission: 'ERP_BRANCH_REQUESTS' },
    { label: 'Giao hàng & Phí ship', route: 'giao-hang-phi-ship', permission: 'ERP_BRANCH_DELIVERY' },
  ];
}
