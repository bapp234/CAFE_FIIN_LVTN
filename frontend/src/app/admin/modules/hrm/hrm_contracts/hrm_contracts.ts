import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AdminSession } from '../../../core/admin_session';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-hrm-contracts',
  templateUrl: './hrm_contracts.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class HrmContracts {
  private readonly session = inject(AdminSession);

  readonly canManageSettings = computed(() => this.session.hierarchyLevel() >= 4);

  readonly tabs = computed<readonly AdminFolderTab[]>(() => {
    const base: AdminFolderTab[] = [
      { label: 'Hợp đồng hiện tại', route: 'hien-tai' },
      { label: 'Danh sách đến hạn ký hợp đồng', route: 'den-han-ky' },
      { label: 'Lịch sử ký hợp đồng', route: 'lich-su' },
    ];
    if (this.canManageSettings()) {
      base.push({ label: 'Thiết lập hợp đồng', route: 'thiet-lap' });
    }
    return base;
  });
}
