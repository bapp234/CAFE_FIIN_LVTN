import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucidePlus,
  LucideRotateCcw,
  LucideShieldCheck,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { forkJoin } from 'rxjs';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { PermissionGroupItem, PermissionItem } from '../../../services/hrm_api_models';
import { HrmRbacApi } from '../../../services/hrm_rbac_api';
import {
  PermissionModuleBucket,
  buildPermissionModuleTree,
  parseIdCsv,
} from '../../permission_tree.helpers';

const GROUP_COLUMNS: GridColumn[] = [
  { key: 'displayName', label: 'NHÓM QUYỀN', type: 'text', align: 'left', width: '15rem', sortable: true, bold: true },
  { key: 'groupTypeLabel', label: 'PHÂN LOẠI', align: 'center', width: '9.5rem', sortable: true, filterable: true },
  { key: 'permissionRatio', label: 'QUYỀN ĐƯỢC CẤP', align: 'center', width: '10.5rem', sortable: true, mono: true },
  { key: 'memberCount', label: 'NHÂN SỰ', align: 'center', width: '7.5rem', sortable: true, mono: true },
  { key: 'description', label: 'MÔ TẢ', type: 'text', align: 'left', width: '24rem' },
];

export const HIERARCHY_LEVEL_OPTIONS = [
  { value: 5, label: 'Cấp 5 - Quản trị' },
  { value: 4, label: 'Cấp 4 - Văn phòng' },
  { value: 3, label: 'Cấp 3 - Chi nhánh' },
  { value: 2, label: 'Cấp 2 - Trưởng ca' },
  { value: 1, label: 'Cấp 1 - Nhân viên' },
];

@Component({
  selector: 'app-permission-groups-tab',
  templateUrl: './permission_groups.html',
  styleUrl: './permission_groups.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucidePlus,
    LucideRotateCcw,
    LucideShieldCheck,
    LucideTrash2,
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
export class PermissionGroupsTab {
  private readonly rbacApi = inject(HrmRbacApi);
  private readonly toast = inject(AdminToastService);

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly columns = GROUP_COLUMNS;
  readonly levelOptions = HIERARCHY_LEVEL_OPTIONS;

  readonly isLoading = signal(false);
  readonly isDeleting = signal(false);
  readonly searchQuery = signal('');
  readonly groups = signal<PermissionGroupItem[]>([]);
  readonly allPermissions = signal<PermissionItem[]>([]);
  readonly selectedRoleIds = signal<number[]>([]);

  readonly moduleTree = computed<PermissionModuleBucket[]>(() =>
    buildPermissionModuleTree(this.allPermissions()),
  );

  readonly filteredGroups = computed<PermissionGroupItem[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.groups();
    return this.groups().filter(
      (g) =>
        g.displayName.toLowerCase().includes(q) ||
        g.roleName.toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q),
    );
  });

  readonly tableRows = computed<GridRow[]>(() => {
    const totalPerms = this.allPermissions().length;
    return this.filteredGroups().map((g) => ({
      id: g.roleId,
      roleId: g.roleId,
      displayName: g.displayName,
      groupTypeLabel: g.isSystem ? 'Mặc định' : 'Tự tạo',
      isSystem: g.isSystem,
      permissionRatio: g.roleName === 'Custom' ? 'Theo từng tài khoản' : `${g.permissionCount} / ${totalPerms || g.permissionCount}`,
      memberCount: g.memberCount,
      description: g.description || '—',
      _raw: g,
    }));
  });

  readonly deletableSelectedGroups = computed<PermissionGroupItem[]>(() => {
    const selected = new Set(this.selectedRoleIds());
    return this.groups().filter((g) => selected.has(g.roleId) && !g.isSystem);
  });

  // ---- Modal Tạo / Sửa Nhóm quyền ----
  readonly isModalOpen = signal(false);
  readonly isSaving = signal(false);
  readonly editingRoleId = signal<number | null>(null);
  readonly editingIsSystem = signal(false);
  readonly editingRoleCode = signal('');
  readonly formDisplayName = signal('');
  readonly formDescription = signal('');
  readonly formHierarchyLevel = signal(2);
  readonly activeModuleTab = signal('CMS');
  readonly checkedPermissionIds = signal<Set<number>>(new Set());

  readonly activeModuleBucket = computed<PermissionModuleBucket | null>(() => {
    const tree = this.moduleTree();
    return tree.find((m) => m.moduleCode === this.activeModuleTab()) ?? tree[0] ?? null;
  });

  constructor() {
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    forkJoin({
      groups: this.rbacApi.getPermissionGroups(),
      matrix: this.rbacApi.getRolePermissionMatrix(),
    }).subscribe({
      next: ({ groups, matrix }) => {
        this.groups.set(groups);
        this.allPermissions.set(matrix.permissions || []);
        this.isLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách nhóm quyền.');
        this.isLoading.set(false);
      },
    });
  }

  onSearchChange(q: string): void {
    this.searchQuery.set(q);
    this.selectedRoleIds.set([]);
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedRoleIds.set([]);
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    this.loadData();
  }

  onGridRowClick(row: GridRow): void {
    const roleId = Number(row['roleId'] || row['id']);
    if (!roleId) return;
    this.selectedRoleIds.update((curr) =>
      curr.includes(roleId) ? curr.filter((id) => id !== roleId) : [...curr, roleId],
    );
  }

  selectAll(): void {
    this.selectedRoleIds.set(this.filteredGroups().map((g) => g.roleId));
  }

  clearSelection(): void {
    this.selectedRoleIds.set([]);
  }

  openCreateModal(): void {
    this.editingRoleId.set(null);
    this.editingIsSystem.set(false);
    this.editingRoleCode.set('');
    this.formDisplayName.set('');
    this.formDescription.set('');
    this.formHierarchyLevel.set(2);
    this.activeModuleTab.set(this.moduleTree()[0]?.moduleCode || 'CMS');
    this.checkedPermissionIds.set(new Set());
    this.isModalOpen.set(true);
  }

  openEditSelected(): void {
    const ids = this.selectedRoleIds();
    if (ids.length !== 1) return;
    const grp = this.groups().find((g) => g.roleId === ids[0]);
    if (grp) this.openEditModal(grp);
  }

  openEditModal(group: PermissionGroupItem, event?: Event): void {
    event?.stopPropagation();
    if (group.roleName === 'Custom') {
      this.toast.info('Nhóm "Tự thiết lập" không có bộ quyền chung. Vui lòng chọn ở tab Phân quyền nhân sự.');
      return;
    }
    this.editingRoleId.set(group.roleId);
    this.editingIsSystem.set(group.isSystem);
    this.editingRoleCode.set(group.roleName);
    this.formDisplayName.set(group.displayName);
    this.formDescription.set(group.description || '');
    this.formHierarchyLevel.set(group.hierarchyLevel || 2);
    this.activeModuleTab.set(this.moduleTree()[0]?.moduleCode || 'CMS');
    this.checkedPermissionIds.set(new Set(parseIdCsv(group.permissionIds)));
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  isPermChecked(permissionId: number): boolean {
    return this.checkedPermissionIds().has(permissionId);
  }

  togglePermission(permissionId: number, checked: boolean): void {
    this.checkedPermissionIds.update((prev) => {
      const next = new Set(prev);
      if (checked) next.add(permissionId);
      else next.delete(permissionId);
      return next;
    });
  }

  countModuleChecked(bucket: PermissionModuleBucket): number {
    const set = this.checkedPermissionIds();
    let count = 0;
    for (const id of bucket.allIds) {
      if (set.has(id)) count++;
    }
    return count;
  }

  isModuleAllChecked(bucket: PermissionModuleBucket): boolean {
    return bucket.allIds.length > 0 && this.countModuleChecked(bucket) === bucket.allIds.length;
  }

  toggleModuleAll(bucket: PermissionModuleBucket, checked: boolean): void {
    this.checkedPermissionIds.update((prev) => {
      const next = new Set(prev);
      for (const id of bucket.allIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  isMenuAllChecked(items: readonly PermissionItem[]): boolean {
    const set = this.checkedPermissionIds();
    return items.length > 0 && items.every((p) => set.has(p.permissionId));
  }

  toggleMenuAll(items: readonly PermissionItem[], checked: boolean): void {
    this.checkedPermissionIds.update((prev) => {
      const next = new Set(prev);
      for (const p of items) {
        if (checked) next.add(p.permissionId);
        else next.delete(p.permissionId);
      }
      return next;
    });
  }

  saveGroup(): void {
    const name = this.formDisplayName().trim();
    if (!name) {
      this.toast.error('Vui lòng nhập tên nhóm quyền.');
      return;
    }

    const payload = {
      roleId: this.editingRoleId(),
      displayName: name,
      description: this.formDescription().trim(),
      defaultHierarchyLevel: this.formHierarchyLevel(),
      permissionIds: Array.from(this.checkedPermissionIds()),
    };

    this.isSaving.set(true);
    const req$ = this.editingRoleId()
      ? this.rbacApi.updatePermissionGroup(this.editingRoleId()!, payload)
      : this.rbacApi.createPermissionGroup(payload);

    req$.subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.toast.success(res.message || 'Đã lưu nhóm quyền.');
        this.isModalOpen.set(false);
        this.selectedRoleIds.set([]);
        this.selectionBar()?.close();
        this.loadData();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.message || 'Không thể lưu nhóm quyền.');
      },
    });
  }

  deleteSelectedGroups(): void {
    const targets = this.deletableSelectedGroups();
    if (targets.length === 0) {
      this.toast.error('Không thể xóa nhóm quyền mặc định của hệ thống.');
      return;
    }

    this.isDeleting.set(true);
    forkJoin(targets.map((g) => this.rbacApi.deletePermissionGroup(g.roleId))).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.toast.success(`Đã xóa ${targets.length} nhóm quyền.`);
        this.selectedRoleIds.set([]);
        this.selectionBar()?.close();
        this.loadData();
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.toast.error(err?.error?.message || 'Không thể xóa nhóm quyền đang có nhân sự sử dụng.');
        this.loadData();
      },
    });
  }
}
