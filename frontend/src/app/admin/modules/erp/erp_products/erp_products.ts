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
    { label: 'Danh sách sản phẩm', route: 'Thuc-don-fiin', permission: 'ERP_PRODUCTS_LIST' },
    { label: 'Danh mục sản phẩm', route: 'danh-sach-loai-mon', permission: 'ERP_PRODUCTS_CATEGORY' },
    { label: 'Định mức vật tư', route: 'dinh-muc-vat-tu', permission: 'ERP_PRODUCTS_RECIPES' },
  ];
} 