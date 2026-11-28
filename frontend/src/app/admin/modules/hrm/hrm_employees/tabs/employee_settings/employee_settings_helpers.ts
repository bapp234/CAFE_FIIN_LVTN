import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import {
  EmployeePermissionSettingItem,
  PermissionItem,
} from '../../../services/hrm_api_models';

export const APPROVAL_LEVEL_OPTIONS: ComboOption[] = [
  { value: 'all', label: 'Tất cả cấp duyệt' },
  { value: '0', label: 'Không có quyền duyệt' },
  { value: '1', label: 'Cấp 1' },
  { value: '2', label: 'Cấp 2' },
  { value: '3', label: 'Cấp 3' },
];

export const ROW_APPROVAL_LEVEL_OPTIONS = [
  { value: 0, label: '0 - Không duyệt' },
  { value: 1, label: 'Cấp 1' },
  { value: 2, label: 'Cấp 2' },
  { value: 3, label: 'Cấp 3' },
];

export const EMPLOYEE_SETTINGS_COLUMNS: GridColumn[] = [
  { key: 'employeeCode', label: 'MÃ NV', type: 'code', align: 'center', width: '7.5rem', sortable: true, mono: true },
  { key: 'fullName', label: 'HỌ VÀ TÊN', type: 'text', align: 'left', width: '14rem', sortable: true, bold: true },
  { key: 'position', label: 'CHỨC VỤ / VỊ TRÍ', type: 'text', align: 'left', width: '12.5rem', sortable: true },
  { key: 'branchName', label: 'CHI NHÁNH', type: 'pill', align: 'left', width: '11.5rem', sortable: true },
  { key: 'roles', label: 'QUYỀN HẠN (VAI TRÒ)', align: 'left', width: '18rem', editable: true },
  { key: 'approvalLevel', label: 'CẤP DUYỆT (APPROVAL LEVEL)', align: 'center', width: '15.5rem', editable: true },
];

export function filterEmployeePermissionSettings(
  list: EmployeePermissionSettingItem[],
  branchId: string,
  levelFilter: string,
  searchQuery: string
): EmployeePermissionSettingItem[] {
  const q = searchQuery.toLowerCase().trim();
  return list.filter((emp) => {
    if (branchId && branchId !== 'all' && emp.branchId !== Number(branchId)) return false;
    if (levelFilter !== 'all' && emp.approvalLevel !== Number(levelFilter)) return false;
    if (q) {
      const match =
        (emp.employeeCode || '').toLowerCase().includes(q) ||
        (emp.fullName || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q) ||
        (emp.username || '').toLowerCase().includes(q) ||
        (emp.roleNames || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

export function mapEmployeePermissionRows(items: EmployeePermissionSettingItem[]): GridRow[] {
  return items.map((emp) => ({
    id: emp.employeeId,
    employeeId: emp.employeeId,
    employeeCode: emp.employeeCode,
    code: emp.employeeCode,
    fullName: emp.fullName,
    position: emp.position || '—',
    branchName: emp.branchName || 'Toàn hệ thống',
    roles: emp.roleNames || '',
    roleNames: emp.roleNames || '',
    approvalLevel: emp.approvalLevel,
    approvalLevelName: emp.approvalLevelName,
    _raw: emp,
  }));
}

export function groupPermissionsByModule(perms: PermissionItem[]): { moduleName: string; items: PermissionItem[] }[] {
  const groups: { moduleName: string; items: PermissionItem[] }[] = [];
  for (const p of perms) {
    let g = groups.find((x) => x.moduleName === p.moduleName);
    if (!g) {
      g = { moduleName: p.moduleName, items: [] };
      groups.push(g);
    }
    g.items.push(p);
  }
  return groups;
}

export function parseRoleList(roleNames: string | undefined): string[] {
  if (!roleNames) return [];
  return roleNames.split(',').map((r) => r.trim()).filter((r) => r.length > 0);
}

export function getRoleDisplayLabel(roleName: string): string {
  switch ((roleName || '').trim()) {
    case 'Admin': return 'Quản trị hệ thống';
    case 'HRManager': return 'Nhân sự & Tiền lương';
    case 'StoreManager': return 'Quản lý chi nhánh';
    case 'ShiftLeader': return 'Trưởng ca vận hành';
    case 'Accountant': return 'Kế toán & Kho';
    case 'Cashier': return 'Thu ngân POS';
    case 'ServiceStaff': return 'Phục vụ (Order & Ca)';
    case 'Barista': return 'Pha chế (Quầy & Ca)';
    default: return roleName;
  }
}

export function getRoleBadgeClass(roleName: string): string {
  const r = roleName.toLowerCase();
  if (r.includes('admin') || r.includes('giám đốc')) return 'role-pill-red';
  if (r.includes('hrm') || r.includes('nhân sự')) return 'role-pill-blue';
  if (r.includes('manager') || r.includes('quản lý') || r.includes('cửa hàng trưởng')) return 'role-pill-amber';
  if (r.includes('cashier') || r.includes('thu ngân')) return 'role-pill-emerald';
  if (r.includes('leader') || r.includes('trưởng ca')) return 'role-pill-cyan';
  if (r.includes('accountant') || r.includes('kế toán')) return 'role-pill-indigo';
  if (r.includes('service') || r.includes('phục vụ')) return 'role-pill-amber';
  return 'role-pill-gray';
}

export function getLevelBadgeClass(level: number): string {
  return level >= 1 && level <= 5 ? `level-badge-${level}` : 'level-badge-0';
}
