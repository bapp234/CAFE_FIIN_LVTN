import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-permissions',
  templateUrl: './hrm_permissions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmPermissions {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Nhóm quyền', route: 'nhom-quyen', permission: 'HRM_RBAC_GROUPS' },
    { label: 'Phân quyền nhân sự', route: 'phan-quyen-nhan-su', permission: 'HRM_RBAC_ASSIGN' },
    { label: 'Khôi phục mật khẩu', route: 'khoi-phuc-mat-khau', permission: 'HRM_RBAC_RECOVERY' },
  ];
}
