import { Routes } from '@angular/router';
import { adminPermissionGuard, firstAllowedTabGuard } from '../../core/admin_guards';

export const CRM_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [
      firstAllowedTabGuard([
        { path: 'tong-quan', permission: 'CRM_DASHBOARD' },
        { path: 'khach-hang', permission: 'CRM_CUSTOMERS_LIST' },
        { path: 'don-hang', permission: 'CRM_ORDERS_LIST' },
        { path: 'voucher', permission: 'CRM_VOUCHER_LOYALTY' },
        { path: 'danh-gia', permission: 'CRM_REVIEWS' },
      ]),
    ],
    children: [],
  },
  {
    path: 'tong-quan',
    title: 'Tổng quan · CRM',
    canActivate: [adminPermissionGuard],
    data: { module: 'crm', menuPath: 'tong-quan', permission: 'CRM_DASHBOARD' },
    loadComponent: () =>
      import('./crm_dashboard/crm_dashboard').then((m) => m.CrmDashboard),
  },
  {
    path: 'danh-gia',
    title: 'Đánh giá · CRM',
    canActivate: [adminPermissionGuard],
    data: { module: 'crm', menuPath: 'danh-gia', permission: 'CRM_REVIEWS' },
    loadComponent: () =>
      import('./crm_reviews/crm_reviews').then((m) => m.CrmReviews),
  },
  {
    path: 'don-hang',
    title: 'Đơn hàng · CRM',
    canActivate: [adminPermissionGuard],
    data: { module: 'crm', menuPath: 'don-hang', anyPermissions: ['CRM_ORDERS_LIST', 'CRM_ORDERS_CARTS'] },
    loadComponent: () =>
      import('./crm_orders/crm_orders').then((m) => m.CrmOrders),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'danh-sach-don-hang', permission: 'CRM_ORDERS_LIST' },
            { path: 'gio-hang-dang-chon', permission: 'CRM_ORDERS_CARTS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'danh-sach-don-hang',
        title: 'Danh sách đơn hàng · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_ORDERS_LIST' },
        loadComponent: () =>
          import('./crm_orders/tabs/order_list/order_list').then(
            (m) => m.OrderListTab,
          ),
      },
      {
        path: 'gio-hang-dang-chon',
        title: 'Giỏ hàng đang chọn · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_ORDERS_CARTS' },
        loadComponent: () =>
          import('./crm_orders/tabs/abandoned_carts/abandoned_carts').then(
            (m) => m.AbandonedCartsTab,
          ),
      },
    ],
  },
  {
    path: 'khach-hang',
    title: 'Khách hàng · CRM',
    canActivate: [adminPermissionGuard],
    data: {
      module: 'crm',
      menuPath: 'khach-hang',
      anyPermissions: ['CRM_CUSTOMERS_LIST', 'CRM_CUSTOMERS_POINTS', 'CRM_CUSTOMERS_VOUCHERS', 'CRM_CUSTOMERS_AUDIT'],
    },
    loadComponent: () =>
      import('./crm_customers/crm_customers').then((m) => m.CrmCustomers),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'danh-sach-khach-hang', permission: 'CRM_CUSTOMERS_LIST' },
            { path: 'lich-su-diem-fiin', permission: 'CRM_CUSTOMERS_POINTS' },
            { path: 'lich-su-voucher', permission: 'CRM_CUSTOMERS_VOUCHERS' },
            { path: 'lich-su-chinh-sua', permission: 'CRM_CUSTOMERS_AUDIT' },
          ]),
        ],
        children: [],
      },
      {
        path: 'danh-sach-khach-hang',
        title: 'Danh sách khách hàng · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_CUSTOMERS_LIST' },
        loadComponent: () =>
          import('./crm_customers/tabs/customer_list/customer_list').then(
            (m) => m.CustomerListTab,
          ),
      },
      {
        path: 'lich-su-diem-fiin',
        title: 'Lịch sử Điểm Fiin · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_CUSTOMERS_POINTS' },
        loadComponent: () =>
          import('./crm_customers/tabs/point_history/point_history').then(
            (m) => m.PointHistoryTab,
          ),
      },
      {
        path: 'lich-su-voucher',
        title: 'Lịch sử Voucher · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_CUSTOMERS_VOUCHERS' },
        loadComponent: () =>
          import('./crm_customers/tabs/voucher_history/voucher_history').then(
            (m) => m.VoucherHistoryTab,
          ),
      },
      {
        path: 'lich-su-chinh-sua',
        title: 'Lịch sử chỉnh sửa · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_CUSTOMERS_AUDIT' },
        loadComponent: () =>
          import('./crm_customers/tabs/audit_history/audit_history').then(
            (m) => m.AuditHistoryTab,
          ),
      },
    ],
  },
  {
    path: 'voucher',
    title: 'Voucher & Điểm Fiin · CRM',
    canActivate: [adminPermissionGuard],
    data: { module: 'crm', menuPath: 'voucher', anyPermissions: ['CRM_VOUCHER_LOYALTY', 'CRM_VOUCHER_LIST'] },
    loadComponent: () =>
      import('./crm_voucher/crm_voucher').then((m) => m.CrmVoucher),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'quy-tac-diem-fiin', permission: 'CRM_VOUCHER_LOYALTY' },
            { path: 'danh-sach-voucher', permission: 'CRM_VOUCHER_LIST' },
          ]),
        ],
        children: [],
      },
      {
        path: 'quy-tac-diem-fiin',
        title: 'Quy tắc Điểm Fiin · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_VOUCHER_LOYALTY' },
        loadComponent: () =>
          import('./crm_voucher/tabs/loyalty_settings/loyalty_settings').then(
            (m) => m.LoyaltySettingsTab,
          ),
      },
      {
        path: 'danh-sach-voucher',
        title: 'Danh sách Voucher · CRM',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CRM_VOUCHER_LIST' },
        loadComponent: () =>
          import('./crm_voucher/tabs/voucher_list/voucher_list').then(
            (m) => m.VoucherListTab,
          ),
      },
    ],
  },
];
