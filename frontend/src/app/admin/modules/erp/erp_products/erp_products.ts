import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';
@Component({
  selector: 'app-erp-products',
  templateUrl: './erp_products.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class ErpProducts {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Danh sách món', route: 'Thuc-don-fiin' },
    { label: 'Danh mục món', route: 'danh-sach-loai-mon' }
  ];
} 