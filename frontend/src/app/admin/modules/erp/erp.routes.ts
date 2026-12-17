import { Routes } from '@angular/router';
import { adminPermissionGuard, firstAllowedTabGuard } from '../../core/admin_guards';

export const ERP_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [
      firstAllowedTabGuard([
        { path: 'tong-quan', permission: 'ERP_DASHBOARD' },
        { path: 'thuc-don', permission: 'ERP_PRODUCTS_LIST' },
        { path: 'kho', permission: 'ERP_INV_STOCK' },
        { path: 'chi-nhanh', permission: 'ERP_BRANCH_STOCK' },
        { path: 'nhap-hang-ncc', permission: 'ERP_PURCHASE_PO' },
        { path: 'giam-sat-don', permission: 'ERP_LIVE_ORDERS' },
        { path: 'bao-cao-doanh-thu', permission: 'ERP_REPORTS' },
      ]),
    ],
    children: [],
  },
  {
    path: 'tong-quan',
    canActivate: [adminPermissionGuard],
    data: { permission: 'ERP_DASHBOARD' },
    loadComponent: () =>
      import('./erp_dashboard/erp_dashboard').then((m) => m.ErpDashboard),
    title: 'Tổng quan Vận hành & Kho · ERP · Cà Phê Fiin',
  },
  {
    path: 'thuc-don',
    title: 'Thực đơn & Sản phẩm · ERP · Cà Phê Fiin',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['ERP_PRODUCTS_LIST', 'ERP_PRODUCTS_CATEGORY', 'ERP_PRODUCTS_RECIPES'] },
    loadComponent: () =>
      import('./erp_products/erp_products').then((m) => m.ErpProducts),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'Thuc-don-fiin', permission: 'ERP_PRODUCTS_LIST' },
            { path: 'danh-sach-loai-mon', permission: 'ERP_PRODUCTS_CATEGORY' },
            { path: 'dinh-muc-vat-tu', permission: 'ERP_PRODUCTS_RECIPES' },
          ]),
        ],
        children: [],
      },
      {
        path: 'Thuc-don-fiin',
        title: 'Thực đơn đồ uống Fiin · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PRODUCTS_LIST' },
        loadComponent: () =>
          import('./erp_products/tabs/products_list/products_list').then(
            (m) => m.ProductsListTab,
          ),
      },
      {
        path: 'danh-sach-loai-mon',
        title: 'Danh mục sản phẩm · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PRODUCTS_CATEGORY' },
        loadComponent: () =>
          import('./erp_products/tabs/categorys_list/categorys_list').then(
            (m) => m.CategorysListTab,
          ),
      },
      {
        path: 'dinh-muc-vat-tu',
        title: 'Định mức vật tư · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PRODUCTS_RECIPES' },
        loadComponent: () =>
          import('./erp_products/tabs/material_recipes/material_recipes').then(
            (m) => m.MaterialRecipesTab,
          ),
      },
    ],
  },
  {
    path: 'kho',
    title: 'Kho tổng · ERP · Cà Phê Fiin',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['ERP_INV_STOCK', 'ERP_INV_APPROVALS', 'ERP_INV_LEDGER'] },
    loadComponent: () =>
      import('./erp_inventory/erp_inventory').then((m) => m.ErpInventory),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'ton-kho-tong', permission: 'ERP_INV_STOCK' },
            { path: 'duyet-cap-hang', permission: 'ERP_INV_APPROVALS' },
            { path: 'so-cai-kho', permission: 'ERP_INV_LEDGER' },
          ]),
        ],
        children: [],
      },
      {
        path: 'ton-kho-tong',
        title: 'Tồn kho tổng & Vật tư · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_INV_STOCK' },
        loadComponent: () =>
          import('./erp_inventory/tabs/central_stock/central_stock').then(
            (m) => m.CentralStockTab,
          ),
      },
      {
        path: 'duyet-cap-hang',
        title: 'Duyệt cấp hàng & Định kỳ · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_INV_APPROVALS' },
        loadComponent: () =>
          import('./erp_inventory/tabs/transfer_approvals/transfer_approvals').then(
            (m) => m.TransferApprovalsTab,
          ),
      },
      {
        path: 'so-cai-kho',
        title: 'Sổ cái nhập – xuất tổng · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_INV_LEDGER' },
        loadComponent: () =>
          import('./erp_inventory/tabs/ledger_history/ledger_history').then(
            (m) => m.LedgerHistoryTab,
          ),
      },
    ],
  },
  {
    path: 'chi-nhanh',
    title: 'Chi nhánh · ERP · Cà Phê Fiin',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['ERP_BRANCH_STOCK', 'ERP_BRANCH_REQUESTS', 'ERP_POS_TERMINALS', 'ERP_POS_CONFIG', 'ERP_POS_PINS', 'ERP_BRANCH_DELIVERY'] },
    loadComponent: () =>
      import('./erp_branch/erp_branch').then((m) => m.ErpBranch),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'danh-sach', permission: 'ERP_BRANCH_STOCK' },
            { path: 'kho-chi-nhanh', permission: 'ERP_BRANCH_REQUESTS' },
            { path: 'thiet-lap-ban-hang', permission: 'ERP_POS_TERMINALS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'danh-sach',
        title: 'Danh sách chi nhánh · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_BRANCH_STOCK' },
        loadComponent: () =>
          import('./erp_branch/tabs/branch_list/branch_list').then(
            (m) => m.BranchListTab,
          ),
      },
      {
        path: 'kho-chi-nhanh',
        title: 'Kho chi nhánh & Cấp hàng · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_BRANCH_REQUESTS' },
        loadComponent: () =>
          import('./erp_branch/tabs/branch_inventory/branch_inventory').then(
            (m) => m.BranchInventoryTab,
          ),
      },
      {
        path: 'thiet-lap-ban-hang',
        title: 'Thiết lập bán hàng · ERP',
        canActivate: [adminPermissionGuard],
        data: { anyPermissions: ['ERP_POS_TERMINALS', 'ERP_POS_CONFIG', 'ERP_POS_PINS', 'ERP_BRANCH_DELIVERY'] },
        loadComponent: () =>
          import('./erp_branch/tabs/branch_sales_setup/branch_sales_setup').then(
            (m) => m.BranchSalesSetupTab,
          ),
      },
      {
        path: 'thiet-bi-pos',
        redirectTo: 'thiet-lap-ban-hang',
        pathMatch: 'full',
      },
      {
        path: 'thiet-lap',
        redirectTo: 'thiet-lap-ban-hang',
        pathMatch: 'full',
      },
      {
        path: 'cong-thuc-mon',
        redirectTo: '/admin/erp/thuc-don/dinh-muc-vat-tu',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: 'nhap-hang-ncc',
    title: 'Nhập hàng & NCC · ERP · Cà Phê Fiin',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['ERP_PURCHASE_SUPPLIERS', 'ERP_PURCHASE_PO', 'ERP_PURCHASE_STAGING'] },
    loadComponent: () =>
      import('./erp_purchasing/erp_purchasing').then((m) => m.ErpPurchasing),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'nha-cung-cap', permission: 'ERP_PURCHASE_SUPPLIERS' },
            { path: 'phieu-nhap-hang', permission: 'ERP_PURCHASE_PO' },
            { path: 'cho-phan-loai', permission: 'ERP_PURCHASE_STAGING' },
          ]),
        ],
        children: [],
      },
      {
        path: 'nha-cung-cap',
        title: 'Nhà cung cấp · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PURCHASE_SUPPLIERS' },
        loadComponent: () =>
          import('./erp_purchasing/tabs/supplier_list/supplier_list').then(
            (m) => m.SupplierListTab,
          ),
      },
      {
        path: 'phieu-nhap-hang',
        title: 'Phiếu mua hàng · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PURCHASE_PO' },
        loadComponent: () =>
          import('./erp_purchasing/tabs/po_list/po_list').then(
            (m) => m.PoListTab,
          ),
      },
      {
        path: 'cho-phan-loai',
        title: 'Chờ phân loại kho · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_PURCHASE_STAGING' },
        loadComponent: () =>
          import('./erp_purchasing/tabs/incoming_queue/incoming_queue').then(
            (m) => m.IncomingQueueTab,
          ),
      },
    ],
  },
  {
    path: 'giam-sat-don',
    title: 'Giám sát đơn & Trả món · ERP · Cà Phê Fiin',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['ERP_LIVE_ORDERS', 'ERP_LIVE_DISPOSAL', 'ERP_LIVE_HISTORY'] },
    loadComponent: () =>
      import('./erp_live_orders/erp_live_orders').then((m) => m.ErpLiveOrders),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'phien-don-hang', permission: 'ERP_LIVE_ORDERS' },
            { path: 'duyet-tra-mon', permission: 'ERP_LIVE_DISPOSAL' },
            { path: 'lich-su-don-hang', permission: 'ERP_LIVE_HISTORY' },
          ]),
        ],
        children: [],
      },
      {
        path: 'phien-don-hang',
        title: 'Phiên đơn hàng (Real-time) · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_LIVE_ORDERS' },
        loadComponent: () =>
          import('./erp_live_orders/tabs/live_orders/live_orders').then(
            (m) => m.LiveOrdersTab,
          ),
      },
      {
        path: 'duyet-tra-mon',
        title: 'Duyệt trả món & Hao hụt · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_LIVE_DISPOSAL' },
        loadComponent: () =>
          import('./erp_live_orders/tabs/disposal_reviews/disposal_reviews').then(
            (m) => m.DisposalReviewsTab,
          ),
      },
      {
        path: 'lich-su-don-hang',
        title: 'Lịch sử đơn hàng · ERP',
        canActivate: [adminPermissionGuard],
        data: { permission: 'ERP_LIVE_HISTORY' },
        loadComponent: () =>
          import('./erp_live_orders/tabs/order_history/order_history').then(
            (m) => m.OrderHistoryTab,
          ),
      },
    ],
  },
  {
    path: 'thiet-bi-pos',
    redirectTo: '/admin/erp/chi-nhanh/thiet-lap-ban-hang',
    pathMatch: 'prefix',
  },
  {
    path: 'bao-cao-doanh-thu',
    canActivate: [adminPermissionGuard],
    data: { permission: 'ERP_REPORTS' },
    loadComponent: () =>
      import('./erp_reports/erp_reports').then((m) => m.ErpReports),
    title: 'Báo cáo Doanh thu & Lợi nhuận · ERP · Cà Phê Fiin',
  },
];
