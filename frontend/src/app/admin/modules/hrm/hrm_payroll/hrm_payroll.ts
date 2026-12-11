import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-payroll',
  templateUrl: './hrm_payroll.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmPayroll {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách trả lương', route: 'danh-sach-tra-luong', permission: 'HRM_PAYROLL_PAYOUT' },
    { label: 'Danh sách lương nhân viên', route: 'luong-nhan-vien', permission: 'HRM_PAYROLL_SALARY' },
    { label: 'Danh sách tạm ứng lương', route: 'tam-ung-luong', permission: 'HRM_PAYROLL_ADVANCE' },
    { label: 'Thiết lập lương', route: 'thiet-lap-luong', permission: 'HRM_PAYROLL_SETTINGS' },
  ];
}
