import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  AdminFolderShellComponent,
  AdminFolderTab,
} from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-erp-pos-devices',
  templateUrl: './erp_pos_devices.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpPosDevices {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Máy bán hàng (POS)', route: 'may-ban-hang', permission: 'ERP_POS_TERMINALS' },
    { label: 'Cấu hình vận hành quầy', route: 'cau-hinh-quay', permission: 'ERP_POS_CONFIG' },
    { label: 'Quyền & Mã PIN POS', route: 'cap-pin-nhan-vien', permission: 'ERP_POS_PINS' },
  ];
}
