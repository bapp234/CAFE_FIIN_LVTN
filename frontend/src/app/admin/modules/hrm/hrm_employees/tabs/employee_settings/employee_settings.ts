import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideRotateCcw,
  LucideShieldCheck,
  LucideSlidersHorizontal,
  LucideX,
} from '@lucide/angular';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import {
  EmployeePermissionSettingItem,
  PermissionGroupItem,
  PermissionItem,
  RolePermissionMapping,
} from '../../../services/hrm_api_models';
import { HrmRbacApi } from '../../../services/hrm_rbac_api';
import {
  PermissionModuleBucket,
  buildPermissionModuleTree,
  computePermissionOverrides,
} from '../../../hrm_permissions/permission_tree.helpers';
import {
  EMPLOYEE_SETTINGS_COLUMNS,
  ROW_APPROVAL_LEVEL_OPTIONS,
  filterEmployeePermissionSettings,
  getLevelBadgeClass,
  getRoleBadgeClass,
  mapEmployeePermissionRows,
} from './employee_settings_helpers';

export { ROW_APPROVAL_LEVEL_OPTIONS } from './employee_settings_helpers';

@Component({
  selector: 'app-employee-settings',
  templateUrl: './employee_settings.html',
  styleUrls: ['./employee_settings.css', './employee_settings_modal.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideRotateCcw,
    LucideShieldCheck,
    LucideSlidersHorizontal,
    LucideX,
    AdminSubHeaderComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSearchBoxComponent,
    AdminSelectionBarComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
  ],
})
export class EmployeeSettings {
  readonly branchService = inject(AdminBranchService);
  readonly toastService = inject(AdminToastService);
  readonly rbacApi = inject(HrmRbacApi);

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  // ---- Dữ liệu bảng ----
  readonly isLoading = signal(false);
  readonly employeeList = signal<EmployeePermissionSettingItem[]>([]);
  readonly searchQuery = signal('');
  readonly selectedEmployeeIds = signal<number[]>([]);
  readonly rowApprovalOptions = ROW_APPROVAL_LEVEL_OPTIONS;
  readonly columns: GridColumn[] = EMPLOYEE_SETTINGS_COLUMNS;
  readonly updatingEmployeeIds = signal<Record<number, boolean>>({});

  readonly filteredEmployees = computed<EmployeePermissionSettingItem[]>(() =>
    filterEmployeePermissionSettings(
      this.employeeList(),
      this.branchService.selectedBranchId(),
      this.searchQuery(),
    ),
  );

  readonly tableRows = computed<GridRow[]>(() =>
    mapEmployeePermissionRows(this.filteredEmployees()),
  );

  // ---- Ma trận quyền dùng chung ----
  readonly allPermissions = signal<PermissionItem[]>([]);
  readonly rolePermMappings = signal<RolePermissionMapping[]>([]);

  readonly moduleTree = computed<PermissionModuleBucket[]>(() =>
    buildPermissionModuleTree(this.allPermissions()),
  );

  // ---- Modal Phân quyền nhân sự (1 Nhóm chính + Quyền riêng Override) ----
  readonly isRoleModalOpen = signal(false);
  readonly isModalLoading = signal(false);
  readonly isSavingRoles = signal(false);
  readonly targetEmployee = signal<EmployeePermissionSettingItem | null>(null);
  readonly availableGroups = signal<PermissionGroupItem[]>([]);
  readonly selectedPrimaryRoleId = signal<number | null>(null);
  readonly effectivePermissionIds = signal<Set<number>>(new Set());
  readonly activeModuleTab = signal('CMS');

  readonly activeModuleBucket = computed<PermissionModuleBucket | null>(() => {
    const tree = this.moduleTree();
    return tree.find((m) => m.moduleCode === this.activeModuleTab()) ?? tree[0] ?? null;
  });

  readonly selectedGroupObj = computed<PermissionGroupItem | null>(() => {
    const id = this.selectedPrimaryRoleId();
    return this.availableGroups().find((g) => g.roleId === id) ?? null;
  });

  readonly isCustomGroupSelected = computed<boolean>(() => this.selectedGroupObj()?.roleName === 'Custom');

  readonly baseGroupPermissionIds = computed<Set<number>>(() => {
    const roleId = this.selectedPrimaryRoleId();
    const set = new Set<number>();
    if (!roleId) return set;
    for (const m of this.rolePermMappings()) {
      if (m.roleId === roleId) set.add(m.permissionId);
    }
    return set;
  });

  readonly currentOverrides = computed(() =>
    computePermissionOverrides(this.effectivePermissionIds(), this.baseGroupPermissionIds()),
  );

  readonly getRoleBadgeClass = getRoleBadgeClass;
  readonly getLevelBadgeClass = getLevelBadgeClass;

  constructor() {
    this.loadMatrix();

    effect(() => {
      this.branchService.selectedBranchId();
      untracked(() => {
        this.clearSelection();
        this.loadData();
      });
    });
  }

  private loadMatrix(): void {
    this.rbacApi.getRolePermissionMatrix().subscribe({
      next: (matrix) => {
        this.allPermissions.set(matrix.permissions || []);
        this.rolePermMappings.set(matrix.mappings || []);
      },
      error: () => {
        this.allPermissions.set([]);
        this.rolePermMappings.set([]);
      },
    });
  }

  loadData(): void {
    this.isLoading.set(true);
    const bId = this.branchService.selectedBranchId();
    const branchIdParam = bId && bId !== 'all' ? Number(bId) : undefined;

    this.rbacApi
      .getPermissionMatrix({
        branchId: branchIdParam,
        search: this.searchQuery(),
      })
      .subscribe({
        next: (items) => {
          this.employeeList.set(items);
          this.isLoading.set(false);
        },
        error: () => {
          this.toastService.error('Không thể tải danh sách phân quyền nhân sự.');
          this.isLoading.set(false);
        },
      });
  }

  onGridRowClick(row: GridRow): void {
    const raw = row['_raw'] as EmployeePermissionSettingItem | undefined;
    const empId = raw?.employeeId || Number(row['employeeId'] || row['id']);
    if (!empId) return;

    this.selectedEmployeeIds.update((current) =>
      current.includes(empId) ? current.filter((id) => id !== empId) : [...current, empId],
    );
  }

  selectAll(): void {
    this.selectedEmployeeIds.set(this.filteredEmployees().map((r) => r.employeeId));
  }

  clearSelection(): void {
    this.selectedEmployeeIds.set([]);
  }

  openSelectedEmployeeRoles(): void {
    const ids = this.selectedEmployeeIds();
    if (ids.length !== 1) return;
    const emp = this.employeeList().find((e) => e.employeeId === ids[0]);
    if (emp) this.openRoleModal(emp);
  }

  onApprovalLevelChange(rowOrEmp: any, event: Event): void {
    const emp: EmployeePermissionSettingItem = rowOrEmp?._raw || rowOrEmp;
    if (!emp?.employeeId) return;

    const selectEl = event.target as HTMLSelectElement;
    const newLevel = Number(selectEl.value);
    if (newLevel === emp.approvalLevel) return;

    this.updatingEmployeeIds.update((curr) => ({ ...curr, [emp.employeeId]: true }));

    this.rbacApi.updateEmployeeApprovalLevel(emp.employeeId, newLevel, emp.branchId).subscribe({
      next: () => {
        this.updatingEmployeeIds.update((curr) => {
          const copy = { ...curr };
          delete copy[emp.employeeId];
          return copy;
        });
        this.toastService.success(`Đã cập nhật cấp duyệt cho [${emp.fullName}].`);
        this.loadData();
      },
      error: (err) => {
        this.updatingEmployeeIds.update((curr) => {
          const copy = { ...curr };
          delete copy[emp.employeeId];
          return copy;
        });
        selectEl.value = String(emp.approvalLevel);
        this.toastService.error(err?.error?.message || 'Không thể cập nhật cấp duyệt.');
      },
    });
  }

  openRoleModal(rowOrEmp: any, event?: Event): void {
    event?.stopPropagation();
    const emp: EmployeePermissionSettingItem = rowOrEmp?._raw || rowOrEmp;
    if (!emp) return;

    this.targetEmployee.set(emp);
    this.isRoleModalOpen.set(true);
    this.isModalLoading.set(true);
    this.activeModuleTab.set(this.moduleTree()[0]?.moduleCode || 'CMS');

    this.loadMatrix();
    this.rbacApi.getEmployeeAccessDetail(emp.employeeId).subscribe({
      next: (detail) => {
        this.availableGroups.set(detail.groups || []);
        const primaryId = detail.employee.primaryRoleId ?? detail.groups[0]?.roleId ?? null;
        this.selectedPrimaryRoleId.set(primaryId);

        const effective = new Set<number>();
        if (primaryId) {
          for (const m of this.rolePermMappings()) {
            if (m.roleId === primaryId) effective.add(m.permissionId);
          }
        }
        for (const ov of detail.overrides || []) {
          if (ov.isGranted) effective.add(ov.permissionId);
          else effective.delete(ov.permissionId);
        }
        this.effectivePermissionIds.set(effective);
        this.isModalLoading.set(false);
      },
      error: () => {
        this.toastService.error('Không thể tải chi tiết phân quyền nhân sự.');
        this.isModalLoading.set(false);
      },
    });
  }

  closeRoleModal(): void {
    if (this.isSavingRoles()) return;
    this.isRoleModalOpen.set(false);
    this.targetEmployee.set(null);
  }

  selectPrimaryGroup(roleId: number): void {
    if (this.selectedPrimaryRoleId() === roleId) return;
    this.selectedPrimaryRoleId.set(roleId);
    const chosen = this.availableGroups().find((g) => g.roleId === roleId);
    if (chosen?.roleName === 'Custom') {
      // Nhóm "Tự thiết lập": giữ trống để người quản trị tự chọn chính xác từng quyền cho tài khoản này
      this.effectivePermissionIds.set(new Set());
      return;
    }
    // Đổi nhóm chính -> nạp bộ quyền chuẩn của nhóm mới
    const next = new Set<number>();
    for (const m of this.rolePermMappings()) {
      if (m.roleId === roleId) next.add(m.permissionId);
    }
    this.effectivePermissionIds.set(next);
  }

  resetOverridesToGroup(): void {
    this.effectivePermissionIds.set(new Set(this.baseGroupPermissionIds()));
  }

  isPermChecked(permissionId: number): boolean {
    return this.effectivePermissionIds().has(permissionId);
  }

  getPermOverrideState(permissionId: number): 'grant' | 'revoke' | 'inherited' {
    const inBase = this.baseGroupPermissionIds().has(permissionId);
    const inEff = this.effectivePermissionIds().has(permissionId);
    if (!inBase && inEff) return 'grant';
    if (inBase && !inEff) return 'revoke';
    return 'inherited';
  }

  togglePermission(permissionId: number, checked: boolean): void {
    this.effectivePermissionIds.update((prev) => {
      const next = new Set(prev);
      if (checked) next.add(permissionId);
      else next.delete(permissionId);
      return next;
    });
  }

  countModuleChecked(bucket: PermissionModuleBucket): number {
    const set = this.effectivePermissionIds();
    let count = 0;
    for (const id of bucket.allIds) {
      if (set.has(id)) count++;
    }
    return count;
  }

  isMenuAllChecked(items: readonly PermissionItem[]): boolean {
    const set = this.effectivePermissionIds();
    return items.length > 0 && items.every((p) => set.has(p.permissionId));
  }

  toggleMenuAll(items: readonly PermissionItem[], checked: boolean): void {
    this.effectivePermissionIds.update((prev) => {
      const next = new Set(prev);
      for (const p of items) {
        if (checked) next.add(p.permissionId);
        else next.delete(p.permissionId);
      }
      return next;
    });
  }

  saveEmployeeAccess(): void {
    const emp = this.targetEmployee();
    const primaryRoleId = this.selectedPrimaryRoleId();
    if (!emp || !primaryRoleId) {
      this.toastService.error('Vui lòng chọn nhóm quyền chính cho nhân sự.');
      return;
    }

    const { grantPermissionIds, revokePermissionIds } = this.currentOverrides();
    this.isSavingRoles.set(true);

    this.rbacApi
      .saveEmployeeAccess(emp.employeeId, {
        primaryRoleId,
        grantPermissionIds,
        revokePermissionIds,
      })
      .subscribe({
        next: (res) => {
          this.isSavingRoles.set(false);
          this.toastService.success(res.message || `Đã cập nhật phân quyền cho [${emp.fullName}].`);
          this.isRoleModalOpen.set(false);
          this.targetEmployee.set(null);
          this.loadData();
        },
        error: (err) => {
          this.isSavingRoles.set(false);
          this.toastService.error(err?.error?.message || 'Không thể lưu phân quyền nhân sự.');
        },
      });
  }

  // TODO [Middle Drill]: Thêm ô tìm nhanh quyền (theo tên tab/menu) ngay trong modal Phân quyền nhân sự
  // để lọc tức thì danh sách checkbox trong activeModuleBucket() mà không làm mất trạng thái đã tick.

  onSearchChange(kw: string): void {
    this.searchQuery.set(kw);
    this.clearSelection();
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.clearSelection();
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    this.loadMatrix();
    this.loadData();
  }
}
