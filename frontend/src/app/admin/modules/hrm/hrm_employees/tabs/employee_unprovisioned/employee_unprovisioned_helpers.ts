import { RoleSummary, UnprovisionedEmployee } from '../../../services/hrm_api_models';

export interface InlineAccountDraft {
  username: string;
  password: string;
  roleId: number;
  showPassword?: boolean;
  isSubmitting?: boolean;
}

export const DEFAULT_UNPROVISIONED_ROLES: RoleSummary[] = [
  { roleId: 1, roleName: 'Admin', description: 'Quản trị viên toàn hệ thống', hierarchyLevel: 5, memberCount: 0, badgeColor: 'red' },
  { roleId: 2, roleName: 'HRM', description: 'Quản trị nhân sự & Chấm công', hierarchyLevel: 4, memberCount: 0, badgeColor: 'blue' },
  { roleId: 3, roleName: 'Manager', description: 'Cửa hàng trưởng & Quản lý ca', hierarchyLevel: 3, memberCount: 0, badgeColor: 'amber' },
  { roleId: 4, roleName: 'Cashier', description: 'Nhân viên thu ngân & POS', hierarchyLevel: 2, memberCount: 0, badgeColor: 'emerald' },
  { roleId: 5, roleName: 'Barista', description: 'Nhân viên pha chế & phục vụ', hierarchyLevel: 1, memberCount: 0, badgeColor: 'cyan' },
];

export function getSuggestedRole(position: string): { roleId: number; roleName: string; badgeColor: string } {
  const p = (position || '').toLowerCase();
  if (p.includes('quản trị') || p.includes('admin') || p.includes('giám đốc')) {
    return { roleId: 1, roleName: 'Admin', badgeColor: 'red' };
  }
  if (p.includes('nhân sự') || p.includes('hrm')) {
    return { roleId: 2, roleName: 'HRM', badgeColor: 'blue' };
  }
  if (p.includes('quản lý') || p.includes('cửa hàng trưởng') || p.includes('trưởng ca') || p.includes('giám sát')) {
    return { roleId: 3, roleName: 'Manager', badgeColor: 'amber' };
  }
  if (p.includes('thu ngân') || p.includes('cashier')) {
    return { roleId: 4, roleName: 'Cashier', badgeColor: 'emerald' };
  }
  return { roleId: 5, roleName: 'Barista', badgeColor: 'cyan' };
}

export function createDefaultAccountDraft(emp: any): InlineAccountDraft {
  const suggested = getSuggestedRole(emp?.position || '');
  const cleanCode = (emp?.employeeCode || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return {
    username: `nv_${cleanCode}`,
    password: 'Fiin@2026',
    roleId: suggested.roleId,
    showPassword: false,
    isSubmitting: false,
  };
}

export function buildUnprovisionedExportPayload(list: UnprovisionedEmployee[]) {
  const headers = [
    'Mã nhân viên',
    'Họ và tên',
    'Vị trí chức danh',
    'Chi nhánh',
    'Trạng thái hồ sơ',
    'Vai trò đề xuất',
    'Trạng thái tài khoản',
  ];

  const rows = list.map((e) => ({
    'Mã nhân viên': e.employeeCode ?? '',
    'Họ và tên': e.fullName ?? '',
    'Vị trí chức danh': e.position ?? '',
    'Chi nhánh': e.branchName ?? '',
    'Trạng thái hồ sơ': e.status === 'active' ? 'Đang làm việc' : (e.status ?? ''),
    'Vai trò đề xuất': getSuggestedRole(e.position).roleName,
    'Trạng thái tài khoản': 'Chưa cấp tài khoản',
  }));

  return {
    templateKey: 'Fiin_HRM_Unprovisioned',
    sheetName: 'Chưa thiết lập TK',
    reportTitle: 'DANH SÁCH NHÂN SỰ CHƯA THIẾT LẬP TÀI KHOẢN',
    summaryLabel: 'Tổng số nhân sự:',
    fileName: `Fiin_HRM_Nhan_Su_Chua_Cap_Tai_Khoan_${new Date().toISOString().slice(0, 10)}.xlsx`,
    headers,
    rows,
  };
}
