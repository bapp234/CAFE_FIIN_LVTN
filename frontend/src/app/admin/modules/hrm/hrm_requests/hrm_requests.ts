import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-requests',
  templateUrl: './hrm_requests.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmRequests {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Đơn xin tăng ca', route: 'don-tang-ca', permission: 'HRM_REQ_OVERTIME' },
    { label: 'Đơn bù công', route: 'don-bu-cong', permission: 'HRM_REQ_CORRECTION' },
    { label: 'Đơn nghỉ phép', route: 'don-nghi-phep', permission: 'HRM_REQ_LEAVE' },
    { label: 'Đơn đăng ký ca', route: 'don-dang-ky-ca', permission: 'HRM_REQ_SHIFT' },
  ];
}
