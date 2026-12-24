import { GridColumn } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { RoleSummary, UnprovisionedEmployee } from '../../../services/hrm_api_models';

export const UNPROVISIONED_GRID_COLUMNS: GridColumn[] = [
  { key: 'employeeCode', label: 'Mã NV', type: 'code', width: '7.5rem', align: 'center', sortable: true },
  { key: 'fullName', label: 'Họ và tên nhân sự', width: '15rem', bold: true, sortable: true },
  { key: 'position', label: 'Chức vụ / Vị trí', type: 'pill', width: '12rem', sortable: true, filterable: true },
  { key: 'branchName', label: 'Chi nhánh', type: 'pill', width: '13rem', sortable: true, filterable: true },
  { key: 'username', label: 'Tài khoản cấp', width: '13.5rem', editable: true },
  { key: 'password', label: 'Mật khẩu cấp', width: '12.5rem', editable: true },
  { key: 'actions', label: 'Thao tác', width: '7.5rem', align: 'center', editable: true },
];

export function filterUnprovisionedEmployees(opts: {
  list: UnprovisionedEmployee[];
  query: string;
  branchId: string;
  branches: readonly { id: string | number; name: string }[];
  position: string;
}): UnprovisionedEmployee[] {
  const q = opts.query.toLowerCase().trim();
  const branchObj =
    opts.branchId && opts.branchId !== 'all'
      ? opts.branches.find((br) => String(br.id) === opts.branchId)
      : undefined;

  return opts.list.filter((emp) => {
    if (branchObj && emp.branchName && !emp.branchName.toLowerCase().includes(branchObj.name.toLowerCase())) {
      return false;
    }
    if (opts.position !== 'all' && emp.position !== opts.position) {
      return false;
    }
    if (q) {
      const match =
        (emp.employeeCode || '').toLowerCase().includes(q) ||
        (emp.fullName || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q) ||
        (emp.branchName || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

export function findModifiedUnprovisionedIds(
  list: UnprovisionedEmployee[],
  drafts: Record<number, InlineAccountDraft>
): number[] {
  const modified: number[] = [];
  for (const emp of list) {
    const d = drafts[emp.employeeId];
    if (!d) continue;
    const def = createDefaultAccountDraft(emp);
    if (d.username !== def.username || d.password !== def.password || d.roleId !== def.roleId) {
      modified.push(emp.employeeId);
    }
  }
  return modified;
}

export function isDraftFieldModified(
  emp: any,
  drafts: Record<number, InlineAccountDraft>,
  field: 'username' | 'password' | 'roleId'
): boolean {
  const empId = Number(emp?.employeeId || emp?.id || 0);
  const d = drafts[empId];
  if (!d) return false;
  return d[field] !== createDefaultAccountDraft(emp)[field];
}

export function validateProvisionTargets(
  list: UnprovisionedEmployee[],
  getDraft: (emp: UnprovisionedEmployee) => InlineAccountDraft
): string | null {
  for (const emp of list) {
    const draft = getDraft(emp);
    if (!draft.username.trim()) {
      return `Vui lòng nhập tên tài khoản cho nhân sự ${emp.fullName}.`;
    }
    if (!draft.password || draft.password.length < 6) {
      return `Mật khẩu cho nhân sự ${emp.fullName} phải từ 6 ký tự trở lên.`;
    }
  }
  return null;
}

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

export function generateTempPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$';
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Math.random() * chars.length);
  }
  return Array.from(buf, (v) => chars[v % chars.length]).join('');
}

export function createDefaultAccountDraft(emp: any): InlineAccountDraft {
  const suggested = getSuggestedRole(emp?.position || '');
  const cleanCode = (emp?.employeeCode || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return {
    username: `nv_${cleanCode}`,
    password: generateTempPassword(),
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
