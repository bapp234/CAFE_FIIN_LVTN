import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-employees',
  templateUrl: './hrm_employees.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmEmployees {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách nhân sự', route: 'danh-sach', permission: 'HRM_EMP_LIST' },
    { label: 'Tài khoản chưa thiết lập', route: 'chua-thiet-lap', permission: 'HRM_EMP_UNPROVISIONED' },
  ];
}
