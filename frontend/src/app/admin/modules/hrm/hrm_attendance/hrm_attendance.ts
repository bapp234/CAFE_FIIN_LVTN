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
    { label: 'Danh sách công tổng hợp theo tháng', route: 'tong-hop-thang' },
    { label: 'Danh sách công tháng cá nhân', route: 'cong-ca-nhan' },
    { label: 'Danh sách phép năm nhân viên', route: 'phep-nam' },
    { label: 'Thiết lập tăng ca - nghỉ phép', route: 'thiet-lap' },
  ];
}
