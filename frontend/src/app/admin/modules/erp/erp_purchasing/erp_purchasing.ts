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
    { label: 'Nhà cung cấp', route: 'nha-cung-cap', permission: 'ERP_PURCHASE_SUPPLIERS' },
    { label: 'Phiếu mua hàng (RFQ/PO)', route: 'phieu-nhap-hang', permission: 'ERP_PURCHASE_PO' },
    { label: 'Nhập định kỳ', route: 'nhap-dinh-ky', permission: 'ERP_PURCHASE_PERIODIC' },
    { label: 'Chờ phân loại kho', route: 'cho-phan-loai', permission: 'ERP_PURCHASE_STAGING' },
  ];
}
