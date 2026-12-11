import { PermissionItem } from '../services/hrm_api_models';

export interface PermissionMenuBucket {
  menuGroup: string;
  items: PermissionItem[];
}

export interface PermissionModuleBucket {
  moduleCode: string;
  moduleName: string;
  shortLabel: string;
  menus: PermissionMenuBucket[];
  allIds: number[];
}

const MODULE_SHORT_LABELS: Record<string, string> = {
  CMS: 'CMS',
  CRM: 'CRM',
  HRM: 'HRM',
  ERP: 'ERP',
  POS: 'POS',
};

const MODULE_ORDER = ['CMS', 'CRM', 'HRM', 'ERP', 'POS'];

/**
 * Nhóm danh sách quyền phẳng thành cây 3 tầng: Phân hệ (Module) -> Menu -> Tab con / Chức năng.
 */
export function buildPermissionModuleTree(perms: readonly PermissionItem[]): PermissionModuleBucket[] {
  const byModule = new Map<string, PermissionModuleBucket>();

  for (const p of perms) {
    const code = (p.moduleCode || 'OTHER').toUpperCase();
    let mod = byModule.get(code);
    if (!mod) {
      mod = {
        moduleCode: code,
        moduleName: p.moduleName || code,
        shortLabel: MODULE_SHORT_LABELS[code] || code,
        menus: [],
        allIds: [],
      };
      byModule.set(code, mod);
    }
    mod.allIds.push(p.permissionId);

    const menuLabel = p.menuGroup || p.moduleName || 'Khác';
    let menu = mod.menus.find((m) => m.menuGroup === menuLabel);
    if (!menu) {
      menu = { menuGroup: menuLabel, items: [] };
      mod.menus.push(menu);
    }
    menu.items.push(p);
  }

  return Array.from(byModule.values()).sort((a, b) => {
    const ia = MODULE_ORDER.indexOf(a.moduleCode);
    const ib = MODULE_ORDER.indexOf(b.moduleCode);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

/**
 * Tách danh sách ID quyền hiệu lực thành phần chênh lệch (Delta Override) so với Nhóm quyền gốc:
 * - grantPermissionIds: quyền user có nhưng nhóm gốc KHÔNG có (Cấp thêm riêng).
 * - revokePermissionIds: quyền nhóm gốc CÓ nhưng user bị tắt riêng (Thu hồi riêng).
 */
export function computePermissionOverrides(
  effectiveIds: ReadonlySet<number>,
  baseGroupIds: ReadonlySet<number>,
): { grantPermissionIds: number[]; revokePermissionIds: number[] } {
  const grantPermissionIds: number[] = [];
  const revokePermissionIds: number[] = [];

  for (const id of effectiveIds) {
    if (!baseGroupIds.has(id)) {
      grantPermissionIds.push(id);
    }
  }
  for (const id of baseGroupIds) {
    if (!effectiveIds.has(id)) {
      revokePermissionIds.push(id);
    }
  }

  return { grantPermissionIds, revokePermissionIds };
}

export function parseIdCsv(csv: string | null | undefined): number[] {
  if (!csv) return [];
  return csv
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
}
