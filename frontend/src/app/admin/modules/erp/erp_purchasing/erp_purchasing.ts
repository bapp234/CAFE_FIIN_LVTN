import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-erp-purchasing',
  templateUrl: './erp_purchasing.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpPurchasing {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Phiếu nhập hàng (PO)', route: 'phieu-nhap-hang' },
    { label: 'Nhà cung cấp', route: 'nha-cung-cap' },
  ];
}
