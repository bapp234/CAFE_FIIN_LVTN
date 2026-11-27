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
    { label: 'Tồn kho chi nhánh', route: 'ton-kho-chi-nhanh' },
    { label: 'Đơn xin nhập kho', route: 'don-xin-nhap-kho' },
    { label: 'Công thức món (BOM)', route: 'cong-thuc-mon' },
    { label: 'Giao hàng & Phí ship', route: 'giao-hang-phi-ship' },
  ];
}
