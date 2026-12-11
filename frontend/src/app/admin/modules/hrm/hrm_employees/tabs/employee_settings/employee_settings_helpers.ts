import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { EmployeePermissionSettingItem } from '../../../services/hrm_api_models';

export const ROW_APPROVAL_LEVEL_OPTIONS = [
  { value: 0, label: '0 - Không duyệt' },
  { value: 1, label: 'Cấp 1' },
  { value: 2, label: 'Cấp 2' },
  { value: 3, label: 'Cấp 3' },
  { value: 4, label: 'Cấp 4' },
  { value: 5, label: 'Cấp 5 - Quản trị' },
];

export const EMPLOYEE_SETTINGS_COLUMNS: GridColumn[] = [
  { key: 'employeeCode', label: 'MÃ NV', type: 'code', align: 'center', width: '7.5rem', sortable: true, mono: true },
  { key: 'fullName', label: 'HỌ VÀ TÊN', type: 'text', align: 'left', width: '13.5rem', sortable: true, bold: true },
  { key: 'position', label: 'CHỨC VỤ', type: 'text', align: 'left', width: '12rem', sortable: true, filterable: true },
  { key: 'branchName', label: 'CHI NHÁNH', type: 'pill', align: 'left', width: '11rem', sortable: true, filterable: true },
  {
    key: 'primaryRoleName',
    label: 'NHÓM QUYỀN',
    align: 'left',
    width: '13rem',
    sortable: true,
    filterable: true,
  },
  {
    key: 'overrideSummary',
    label: 'QUYỀN RIÊNG',
    align: 'center',
    width: '11rem',
    sortable: true,
    filterable: true,
  },
  {
    key: 'approvalLevel',
    label: 'CẤP DUYỆT',
    align: 'center',
    width: '11.5rem',
    editable: true,
    filterable: true,
    filterKey: 'approvalLevelName',
  },
];

export function filterEmployeePermissionSettings(
  list: EmployeePermissionSettingItem[],
  branchId: string,
  searchQuery: string,
): EmployeePermissionSettingItem[] {
  const q = searchQuery.toLowerCase().trim();
  return list.filter((emp) => {
    if (branchId && branchId !== 'all' && emp.branchId !== Number(branchId)) return false;
    if (q) {
      const match =
        (emp.employeeCode || '').toLowerCase().includes(q) ||
        (emp.fullName || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q) ||
        (emp.username || '').toLowerCase().includes(q) ||
        (emp.primaryRoleName || emp.roleNames || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

export function formatOverrideSummary(granted: number, revoked: number, isCustomGroup = false): string {
  if (isCustomGroup) {
    return granted > 0 ? `${granted} quyền riêng` : 'Chưa chọn quyền';
  }
  const parts: string[] = [];
  if (granted > 0) parts.push(`+${granted} cấp thêm`);
  if (revoked > 0) parts.push(`-${revoked} thu hồi`);
  return parts.length > 0 ? parts.join(' · ') : 'Mặc định';
}

export function mapEmployeePermissionRows(items: EmployeePermissionSettingItem[]): GridRow[] {
  return items.map((emp) => {
    const primaryName = (emp.primaryRoleName || emp.roleNames || '').trim() || 'Chưa gắn nhóm';
    const isCustomGroup = primaryName.toLowerCase() === 'tự thiết lập' || primaryName.toLowerCase() === 'custom';
    const granted = emp.grantedOverrideCount ?? 0;
    const revoked = emp.revokedOverrideCount ?? 0;
    return {
      id: emp.employeeId,
      employeeId: emp.employeeId,
      employeeCode: emp.employeeCode,
      code: emp.employeeCode,
      fullName: emp.fullName,
      position: emp.position || '—',
      branchName: emp.branchName || 'Toàn hệ thống',
      primaryRoleId: emp.primaryRoleId ?? null,
      primaryRoleName: primaryName,
      isCustomGroup,
      grantedOverrideCount: granted,
      revokedOverrideCount: revoked,
      overrideSummary: formatOverrideSummary(granted, revoked, isCustomGroup),
      approvalLevel: emp.approvalLevel,
      approvalLevelName:
        emp.approvalLevelName || (emp.approvalLevel > 0 ? `Cấp ${emp.approvalLevel}` : 'Không có quyền duyệt'),
      _raw: emp,
    };
  });
}

export function getRoleBadgeClass(roleName: string): string {
  const r = (roleName || '').toLowerCase();
  if (r.includes('admin') || r.includes('quản trị')) return 'role-pill-red';
  if (r.includes('office') || r.includes('văn phòng') || r.includes('nhân sự')) return 'role-pill-blue';
  if (r.includes('branch') || r.includes('chi nhánh') || r.includes('quản lý')) return 'role-pill-amber';
  if (r.includes('staff') || r.includes('nhân viên') || r.includes('thu ngân')) return 'role-pill-emerald';
  if (r.includes('tự thiết lập') || r.includes('custom')) return 'role-pill-cyan';
  if (r.includes('chưa gắn')) return 'role-pill-gray';
  return 'role-pill-indigo';
}

export function getLevelBadgeClass(level: number): string {
  return level >= 1 && level <= 5 ? `level-badge-${level}` : 'level-badge-0';
}
