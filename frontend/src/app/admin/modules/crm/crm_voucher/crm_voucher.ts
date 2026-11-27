import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-crm-voucher',
  templateUrl: './crm_voucher.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class CrmVoucher {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Quy tắc Điểm Fiin', route: 'quy-tac-diem-fiin' },
    { label: 'Danh sách Voucher', route: 'danh-sach-voucher' },
  ];
}
