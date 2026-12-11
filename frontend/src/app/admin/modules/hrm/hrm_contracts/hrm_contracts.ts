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

  readonly tabs = computed<readonly AdminFolderTab[]>(() => [
    { label: 'Hợp đồng hiện tại', route: 'hien-tai', permission: 'HRM_CONTRACT_CURRENT' },
    { label: 'Danh sách đến hạn ký hợp đồng', route: 'den-han-ky', permission: 'HRM_CONTRACT_EXPIRING' },
    { label: 'Lịch sử ký hợp đồng', route: 'lich-su', permission: 'HRM_CONTRACT_HISTORY' },
    { label: 'Thiết lập hợp đồng', route: 'thiet-lap', permission: 'HRM_CONTRACT_SETTINGS' },
  ]);
}
