import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-shifts',
  templateUrl: './hrm_shifts.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmShifts {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Lưới xếp lịch tuần', route: 'lich-tuan', permission: 'HRM_SHIFT_SCHEDULE' },
    { label: 'Danh mục mẫu ca', route: 'mau-ca', permission: 'HRM_SHIFT_TEMPLATES' },
  ];
}
