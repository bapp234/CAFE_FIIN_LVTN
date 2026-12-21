import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-attendance',
  templateUrl: './hrm_attendance.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmAttendance {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Chấm công', route: 'cham-cong-di-dong', permission: 'HRM_ATT_PERSONAL', mobileOnly: true },
    { label: 'Danh sách công tổng hợp theo tháng', route: 'tong-hop-thang', permission: 'HRM_ATT_MONTHLY' },
    { label: 'Danh sách công tháng cá nhân', route: 'cong-ca-nhan', permission: 'HRM_ATT_PERSONAL' },
    { label: 'Danh sách phép năm nhân viên', route: 'phep-nam', permission: 'HRM_ATT_LEAVE' },
    { label: 'Thiết lập tăng ca - nghỉ phép', route: 'thiet-lap', permission: 'HRM_ATT_SETTINGS' },
  ];
}
