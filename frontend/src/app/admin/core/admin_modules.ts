/**
 * Nguồn dữ liệu duy nhất cho 4 module của trang quản trị và phân quyền 2 lớp (Module + Menu).
 */
export type AdminModuleKey = 'cms' | 'crm' | 'hrm' | 'erp';

export type AdminIconKey =
  | 'mod-cms'
  | 'mod-crm'
  | 'mod-hrm'
  | 'mod-erp'
  | 'dashboard'
  | 'article'
  | 'image'
  | 'folder-tree'
  | 'product'
  | 'customers'
  | 'orders'
  | 'voucher'
  | 'star'
  | 'staff'
  | 'shield'
  | 'user-profile'
  | 'shift'
  | 'timekeeping'
  | 'payroll'
  | 'warehouse'
  | 'supplier'
  | 'purchase'
  | 'report';

export interface AdminMenuItem {
  label: string;
  /** Đường dẫn tương đối trong module, ví dụ 'bai-viet' -> /admin/cms/bai-viet */
  path: string;
  icon: AdminIconKey;
  /** Yêu cầu đúng 1 mã quyền trong dbo.Permissions */
  permission?: string;
  /** Yêu cầu có ít nhất 1 trong các mã quyền */
  anyPermissions?: readonly string[];
  /** Cấp phả hệ tối thiểu (nếu cần) */
  minLevel?: number;
}

export interface AdminModule {
  key: AdminModuleKey;
  label: string;
  title: string;
  icon: AdminIconKey;
  /** Màu nhấn của module (dùng cho tab, sidebar, chấm active) */
  accent: string;
  menu: readonly AdminMenuItem[];
}

export const ADMIN_MODULES: readonly AdminModule[] = [
  {
    key: 'cms',
    label: 'CMS',
    title: 'Quản lý nội dung',
    icon: 'mod-cms',
    accent: 'var(--color-do)',
    menu: [
      { label: 'Tổng quan', path: 'tong-quan', icon: 'dashboard', permission: 'CMS_DASHBOARD' },
      { label: 'Bài viết', path: 'bai-viet', icon: 'article', anyPermissions: ['CMS_ARTICLES_KANBAN', 'CMS_ARTICLES_CATEGORY'] },
      { label: 'Trang & Section', path: 'trang-va-section', icon: 'folder-tree', permission: 'CMS_PAGES' },
      { label: 'Sản phẩm hiển thị', path: 'san-pham', icon: 'product', permission: 'CMS_PRODUCTS' },
      { label: 'Kho', path: 'kho', icon: 'folder-tree', anyPermissions: ['CMS_VAULT_MEDIA', 'CMS_VAULT_ARTICLES', 'CMS_VAULT_DRAFTS'] },
    ],
  },
  {
    key: 'crm',
    label: 'CRM',
    title: 'Chăm sóc khách hàng',
    icon: 'mod-crm',
    accent: 'var(--color-xanh-duong)',
    menu: [
      { label: 'Tổng quan', path: 'tong-quan', icon: 'dashboard', permission: 'CRM_DASHBOARD' },
      {
        label: 'Khách hàng',
        path: 'khach-hang',
        icon: 'customers',
        anyPermissions: ['CRM_CUSTOMERS_LIST', 'CRM_CUSTOMERS_POINTS', 'CRM_CUSTOMERS_VOUCHERS', 'CRM_CUSTOMERS_AUDIT'],
      },
      { label: 'Đơn hàng', path: 'don-hang', icon: 'orders', anyPermissions: ['CRM_ORDERS_LIST', 'CRM_ORDERS_CARTS'] },
      { label: 'Voucher', path: 'voucher', icon: 'voucher', anyPermissions: ['CRM_VOUCHER_LOYALTY', 'CRM_VOUCHER_LIST'] },
      { label: 'Đánh giá', path: 'danh-gia', icon: 'star', permission: 'CRM_REVIEWS' },
    ],
  },
  {
    key: 'hrm',
    label: 'HRM',
    title: 'Quản lý nhân sự',
    icon: 'mod-hrm',
    accent: 'var(--color-xanh-dam)',
    menu: [
      { label: 'Tổng quan', path: 'tong-quan', icon: 'dashboard', permission: 'HRM_DASHBOARD' },
      { label: 'Danh sách nhân viên', path: 'nhan-vien', icon: 'staff', anyPermissions: ['HRM_EMP_LIST', 'HRM_EMP_UNPROVISIONED'] },
      { label: 'Phân quyền', path: 'phan-quyen', icon: 'shield', anyPermissions: ['HRM_RBAC_GROUPS', 'HRM_RBAC_ASSIGN', 'HRM_RBAC_RECOVERY'] },
      { label: 'Hồ sơ nhân viên', path: 'ho-so-nhan-vien', icon: 'user-profile', permission: 'HRM_PROFILE' },
      {
        label: 'Hợp đồng',
        path: 'hop-dong',
        icon: 'article',
        anyPermissions: ['HRM_CONTRACT_CURRENT', 'HRM_CONTRACT_EXPIRING', 'HRM_CONTRACT_HISTORY', 'HRM_CONTRACT_SETTINGS'],
      },
      { label: 'Ca làm', path: 'ca-lam', icon: 'shift', anyPermissions: ['HRM_SHIFT_SCHEDULE', 'HRM_SHIFT_TEMPLATES'] },
      {
        label: 'Chấm công',
        path: 'cham-cong',
        icon: 'timekeeping',
        anyPermissions: ['HRM_ATT_MONTHLY', 'HRM_ATT_PERSONAL', 'HRM_ATT_LEAVE', 'HRM_ATT_SETTINGS'],
      },
      {
        label: 'Đơn từ',
        path: 'don-tu',
        icon: 'article',
        anyPermissions: ['HRM_REQ_OVERTIME', 'HRM_REQ_CORRECTION', 'HRM_REQ_LEAVE'],
      },
      {
        label: 'Lương',
        path: 'luong',
        icon: 'payroll',
        anyPermissions: ['HRM_PAYROLL_PAYOUT', 'HRM_PAYROLL_SALARY', 'HRM_PAYROLL_ADVANCE', 'HRM_PAYROLL_SETTINGS'],
      },
    ],
  },
  {
    key: 'erp',
    label: 'ERP',
    title: 'Vận hành và tài chính',
    icon: 'mod-erp',
    accent: 'var(--color-nau-dat)',
    menu: [
      { label: 'Tổng quan', path: 'tong-quan', icon: 'dashboard', permission: 'ERP_DASHBOARD' },
      {
        label: 'Sản phẩm',
        path: 'thuc-don',
        icon: 'product',
        anyPermissions: ['ERP_PRODUCTS_LIST', 'ERP_PRODUCTS_CATEGORY', 'ERP_PRODUCTS_RECIPES'],
      },
      { label: 'Kho tổng', path: 'kho', icon: 'warehouse', anyPermissions: ['ERP_INV_STOCK', 'ERP_INV_APPROVALS', 'ERP_INV_LEDGER'] },
      {
        label: 'Chi nhánh',
        path: 'chi-nhanh',
        icon: 'supplier',
        anyPermissions: ['ERP_BRANCH_STOCK', 'ERP_BRANCH_REQUESTS', 'ERP_BRANCH_DELIVERY'],
      },
      { label: 'Nhập hàng & NCC', path: 'nhap-hang-ncc', icon: 'purchase', anyPermissions: ['ERP_PURCHASE_PO', 'ERP_PURCHASE_SUPPLIERS'] },
      {
        label: 'Giám sát đơn & Trả món',
        path: 'giam-sat-don',
        icon: 'orders',
        anyPermissions: ['ERP_LIVE_ORDERS', 'ERP_LIVE_DISPOSAL', 'ERP_LIVE_HISTORY'],
      },
      {
        label: 'Thiết bị & Kết nối POS',
        path: 'thiet-bi-pos',
        icon: 'folder-tree',
        anyPermissions: ['ERP_POS_TERMINALS', 'ERP_POS_CONFIG', 'ERP_POS_PINS'],
      },
      { label: 'Báo cáo doanh thu', path: 'bao-cao-doanh-thu', icon: 'report', permission: 'ERP_REPORTS' },
    ],
  },
];

export const STAFF_PORTAL_MODULE: AdminModule = {
  key: 'hrm',
  label: 'Nhân viên',
  title: 'Cổng tự phục vụ (Staff Portal)',
  icon: 'mod-hrm',
  accent: 'var(--color-xanh-dam)',
  menu: [
    { label: 'Hồ sơ cá nhân', path: 'ho-so-nhan-vien', icon: 'user-profile', permission: 'HRM_PROFILE' },
    { label: 'Ca làm', path: 'ca-lam', icon: 'shift', anyPermissions: ['HRM_SHIFT_SCHEDULE', 'HRM_SHIFT_TEMPLATES'] },
    { label: 'Chấm công', path: 'cham-cong', icon: 'timekeeping', anyPermissions: ['HRM_ATT_MONTHLY', 'HRM_ATT_PERSONAL'] },
    { label: 'Đơn từ', path: 'don-tu', icon: 'article', anyPermissions: ['HRM_REQ_OVERTIME', 'HRM_REQ_CORRECTION', 'HRM_REQ_LEAVE'] },
  ],
};

export function getAdminModule(key: string | null | undefined): AdminModule | null {
  return ADMIN_MODULES.find((m) => m.key === key) ?? null;
}
