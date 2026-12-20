import {
  ChangeDetectionStrategy,
  Component,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  LucideCheck,
  LucideDownload,
  LucideEye,
  LucideEyeOff,
  LucideRotateCcw,
  LucideUserPlus,
} from '@lucide/angular';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import {
  HrmEmployeeApi,
  RoleSummary,
  UnprovisionedEmployee,
} from '../../../services/hrm_employee_api';
import { HrmRbacApi } from '../../../services/hrm_rbac_api';
import {
  DEFAULT_UNPROVISIONED_ROLES,
  InlineAccountDraft,
  UNPROVISIONED_GRID_COLUMNS,
  buildUnprovisionedExportPayload,
  createDefaultAccountDraft,
  filterUnprovisionedEmployees,
  findModifiedUnprovisionedIds,
  getSuggestedRole as resolveSuggestedRole,
  isDraftFieldModified,
  validateProvisionTargets,
} from './employee_unprovisioned_helpers';

export type { InlineAccountDraft } from './employee_unprovisioned_helpers';

@Component({
  selector: 'app-employee-unprovisioned',
  templateUrl: './employee_unprovisioned.html',
  styleUrls: ['./employee_unprovisioned.css', './employee_unprovisioned_modals.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideCheck,
    LucideDownload,
    LucideEye,
    LucideEyeOff,
    LucideRotateCcw,
    LucideUserPlus,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminComboBoxComponent,
    AdminSearchBoxComponent,
    AdminGridTableComponent,
    AdminMobileCardListComponent,
    AdminModal,
  ],
})
export class EmployeeUnprovisioned {
  readonly branchService = inject(AdminBranchService);
  readonly toastService = inject(AdminToastService);
  readonly employeeApi = inject(HrmEmployeeApi);
  readonly rbacApi = inject(HrmRbacApi);
  readonly router = inject(Router);

  // ---- Dữ liệu chính & Phân trang cuộn lười (Lazy Load 50 nhân sự) ----
  readonly isLoading = signal(false);
  readonly isExportConfirmOpen = signal(false);
  readonly isExporting = signal(false);
  readonly pageIndex = signal(1);
  readonly pageSize = 50;
  readonly hasMore = signal(true);
  readonly isLoadingMore = signal(false);
  readonly unprovisionedList = signal<UnprovisionedEmployee[]>([]);
  readonly roles = signal<RoleSummary[]>([]);
  readonly availableRoles = computed<RoleSummary[]>(() => {
    const r = this.roles();
    return r && r.length > 0 ? r : DEFAULT_UNPROVISIONED_ROLES;
  });

  // ---- Bộ lưu trữ trạng thái chỉnh sửa trực tiếp trên bảng (Editable Grid Drafts) ----
  readonly drafts = signal<Record<number, InlineAccountDraft>>({});

  // ---- Trạng thái lưu thay đổi bảng inline ----
  readonly isSavingChanges = signal(false);

  // ---- Danh sách ID các nhân sự đã chỉnh sửa khác với mặc định ----
  readonly modifiedEmployeeIds = computed<number[]>(() =>
    findModifiedUnprovisionedIds(this.unprovisionedList(), this.drafts())
  );

  readonly hasUnsavedChanges = computed(() => this.modifiedEmployeeIds().length > 0);

  // ---- Bộ lọc & Tìm kiếm ----
  readonly searchQuery = signal('');
  readonly positionFilter = signal('all');
  readonly isMobileFilterOpen = signal(false);
  readonly draftMobileBranchFilter = signal('all');
  readonly draftMobilePositionFilter = signal('all');
  readonly activeMobileFilterCount = computed(() =>
    Number(this.branchService.selectedBranchId() !== 'all') +
    Number(this.positionFilter() !== 'all'),
  );

  // ---- Danh sách chọn nhiều (Bulk Action) ----
  readonly selectedEmployeeIds = signal<number[]>([]);

  isRowSelected(row: GridRow): boolean {
    return this.selectedEmployeeIds().includes(Number(row['employeeId']));
  }

  // ---- Modal xác nhận cấp tài khoản ----
  readonly isBulkModalOpen = signal(false);
  readonly isBulkProcessing = signal(false);

  // ---- Combobox Options ----
  readonly branchOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả chi nhánh' },
    ...this.branchService.branches().map((b) => ({ value: String(b.id), label: b.name })),
  ]);

  readonly positionOptions = computed<ComboOption[]>(() => {
    const set = new Set<string>();
    this.unprovisionedList().forEach((e) => {
      if (e.position) set.add(e.position);
    });
    return [
      { value: 'all', label: 'Tất cả chức vụ' },
      ...Array.from(set).map((pos) => ({ value: pos, label: pos })),
    ];
  });

  // ---- Danh sách sau khi lọc ----
  readonly filteredEmployees = computed<UnprovisionedEmployee[]>(() =>
    filterUnprovisionedEmployees({
      list: this.unprovisionedList(),
      query: this.searchQuery(),
      branchId: this.branchService.selectedBranchId(),
      branches: this.branchService.branches(),
      position: this.positionFilter(),
    })
  );

  readonly selectedEmployees = computed<UnprovisionedEmployee[]>(() => {
    const ids = new Set(this.selectedEmployeeIds());
    return this.unprovisionedList().filter((e) => ids.has(e.employeeId));
  });

  readonly isAllSelected = computed<boolean>(() => {
    const filtered = this.filteredEmployees();
    if (filtered.length === 0) return false;
    const ids = new Set(this.selectedEmployeeIds());
    return filtered.every((e) => ids.has(e.employeeId));
  });

  // ---- Cấu hình cột hiển thị cho AdminGridTable ----
  readonly columns = computed<GridColumn[]>(() => UNPROVISIONED_GRID_COLUMNS);

  readonly tableRows = computed<GridRow[]>(() => {
    return this.filteredEmployees().map((emp) => {
      const draft = this.getDraft(emp);
      return {
        ...emp,
        id: emp.employeeId,
        username: draft.username,
        password: draft.password,
        roleId: draft.roleId,
        _raw: emp,
      };
    });
  });

  onGridRowClick(row: GridRow): void {
    const empId = Number(row['employeeId'] || row['id']);
    if (empId) {
      this.toggleSelect(empId);
    }
  }

  constructor() {
    this.loadData();

    // Tự động phản ứng khi chi nhánh trung tâm thay đổi
    effect(() => {
      this.branchService.selectedBranchId();
      untracked(() => {
        this.selectedEmployeeIds.set([]);
      });
    });
  }

  loadData(reset: boolean = true): void {
    if (reset) {
      this.pageIndex.set(1);
      this.hasMore.set(true);
      this.isLoading.set(true);
    }

    this.rbacApi.getRoleSummaries().subscribe({
      next: (roleList) => {
        this.roles.set(roleList || []);
      },
      error: () => {},
    });

    const bId = this.branchService.selectedBranchId();
    const branchIdNum = bId && bId !== 'all' ? Number(bId) : null;

    this.rbacApi
      .getUnprovisionedEmployees({
        pageIndex: 1,
        pageSize: this.pageSize,
        branchId: branchIdNum,
        search: this.searchQuery(),
      })
      .subscribe({
        next: (list) => {
          this.unprovisionedList.set(list || []);
          this.hasMore.set((list || []).length >= this.pageSize);
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
          this.toastService.error('Không thể tải danh sách tài khoản chưa thiết lập.');
        },
      });
  }

  onScrollToBottom(): void {
    if (this.isLoading() || this.isLoadingMore() || !this.hasMore()) return;

    this.isLoadingMore.set(true);
    const nextPage = this.pageIndex() + 1;
    const bId = this.branchService.selectedBranchId();
    const branchIdNum = bId && bId !== 'all' ? Number(bId) : null;

    this.rbacApi
      .getUnprovisionedEmployees({
        pageIndex: nextPage,
        pageSize: this.pageSize,
        branchId: branchIdNum,
        search: this.searchQuery(),
      })
      .subscribe({
        next: (newList) => {
          this.pageIndex.set(nextPage);
          if (!newList || newList.length < this.pageSize) {
            this.hasMore.set(false);
          }
          this.unprovisionedList.update((curr) => [...curr, ...(newList || [])]);
          this.isLoadingMore.set(false);
        },
        error: () => {
          this.isLoadingMore.set(false);
        },
      });
  }

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
  }

  openMobileFilter(): void {
    this.draftMobileBranchFilter.set(this.branchService.selectedBranchId());
    this.draftMobilePositionFilter.set(this.positionFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.draftMobileBranchFilter.set(this.branchService.selectedBranchId());
    this.draftMobilePositionFilter.set(this.positionFilter());
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftMobileBranchFilter.set('all');
    this.draftMobilePositionFilter.set('all');
  }

  applyMobileFilter(): void {
    this.branchService.selectBranch(this.draftMobileBranchFilter());
    this.positionFilter.set(this.draftMobilePositionFilter());
    this.isMobileFilterOpen.set(false);
  }

  // =========================================================================
  // CHỌN HÀNG LOẠT (SELECTION LOGIC)
  // =========================================================================
  toggleSelectAll(): void {
    const filtered = this.filteredEmployees();
    if (this.isAllSelected()) {
      const filteredIds = new Set(filtered.map((e) => e.employeeId));
      this.selectedEmployeeIds.update((curr) => curr.filter((id) => !filteredIds.has(id)));
    } else {
      const currIds = new Set(this.selectedEmployeeIds());
      filtered.forEach((e) => currIds.add(e.employeeId));
      this.selectedEmployeeIds.set(Array.from(currIds));
    }
  }

  toggleSelect(id: number): void {
    this.selectedEmployeeIds.update((curr) => {
      if (curr.includes(id)) {
        return curr.filter((i) => i !== id);
      }
      return [...curr, id];
    });
  }

  clearSelection(): void {
    this.selectedEmployeeIds.set([]);
  }

  // =========================================================================
  // GỢI Ý VAI TRÒ HỆ THỐNG DỰA TRÊN CHỨC VỤ (SMART ROLE MATCHING)
  // =========================================================================
  getSuggestedRole(position: string): { roleId: number; roleName: string; badgeColor: string } {
    return resolveSuggestedRole(position);
  }

  getRoleNameById(roleId: number): string {
    const r = this.roles().find((it) => it.roleId === roleId);
    return r ? r.roleName : 'Barista';
  }

  // =========================================================================
  // CHỈNH SỬA TRỰC TIẾP TRÊN BẢNG NHƯ EXCEL (INLINE EDITABLE GRID)
  // =========================================================================
  createDefaultDraft(emp: any): InlineAccountDraft {
    return createDefaultAccountDraft(emp);
  }

  getDraft(emp: any): InlineAccountDraft {
    if (!emp) return this.ensureDraftExists(0);
    const empId = Number(emp.employeeId || emp.id || 0);
    return this.drafts()[empId] ?? this.createDefaultDraft(emp);
  }

  private ensureDraftExists(empId: number): InlineAccountDraft {
    const current = this.drafts()[empId];
    if (current) return current;
    const emp = this.unprovisionedList().find((e) => e.employeeId === empId);
    if (emp) return this.createDefaultDraft(emp);
    return {
      username: `nv_${empId}`,
      password: 'Fiin@2026',
      roleId: 5,
      showPassword: false,
      isSubmitting: false,
    };
  }

  private patchDraft(empId: number, updater: (prev: InlineAccountDraft) => InlineAccountDraft): void {
    this.drafts.update((curr) => ({
      ...curr,
      [empId]: updater(curr[empId] || this.ensureDraftExists(empId)),
    }));
  }

  updateUsername(empId: number, username: string): void {
    this.patchDraft(empId, (prev) => ({ ...prev, username }));
  }

  updatePassword(empId: number, password: string): void {
    this.patchDraft(empId, (prev) => ({ ...prev, password }));
  }

  updateRoleId(empId: number, roleId: number): void {
    this.patchDraft(empId, (prev) => ({ ...prev, roleId }));
  }

  toggleShowPassword(empId: number): void {
    this.patchDraft(empId, (prev) => ({ ...prev, showPassword: !prev.showPassword }));
  }

  submitInlineAccount(emp: UnprovisionedEmployee): void {
    const draft = this.getDraft(emp);
    const u = (draft.username || '').trim();
    const p = (draft.password || '').trim();

    if (!u) {
      this.toastService.warning(`Vui lòng nhập tên tài khoản cho nhân sự ${emp.fullName}.`);
      return;
    }
    if (!p || p.length < 6) {
      this.toastService.warning(`Mật khẩu cho nhân sự ${emp.fullName} phải từ 6 ký tự trở lên.`);
      return;
    }

    this.drafts.update((curr) => ({
      ...curr,
      [emp.employeeId]: { ...draft, isSubmitting: true },
    }));

    const req = {
      employeeId: emp.employeeId,
      username: u,
      password: p,
      roleId: draft.roleId,
      mustChangePassword: true,
    };

    this.rbacApi.createAccountForEmployee(req).subscribe({
      next: (res) => {
        this.toastService.success(
          res.message || `Đã cấp tài khoản [${u}] cho nhân sự ${emp.fullName} thành công!`
        );
        this.unprovisionedList.update((curr) => curr.filter((it) => it.employeeId !== emp.employeeId));
        this.selectedEmployeeIds.update((curr) => curr.filter((id) => id !== emp.employeeId));
        this.drafts.update((curr) => {
          const copy = { ...curr };
          delete copy[emp.employeeId];
          return copy;
        });
      },
      error: (err: any) => {
        this.drafts.update((curr) => ({
          ...curr,
          [emp.employeeId]: { ...draft, isSubmitting: false },
        }));
        const msg = err?.error?.message || `Có lỗi xảy ra khi tạo tài khoản cho ${emp.fullName}.`;
        this.toastService.error(msg);
      },
    });
  }

  // =========================================================================
  // THEO DÕI THAY ĐỔI & LƯU / LÀM LẠI HÀNG LOẠT
  // =========================================================================
  isUsernameModified(emp: any): boolean { return isDraftFieldModified(emp, this.drafts(), 'username'); }
  isPasswordModified(emp: any): boolean { return isDraftFieldModified(emp, this.drafts(), 'password'); }
  isRoleModified(emp: any): boolean { return isDraftFieldModified(emp, this.drafts(), 'roleId'); }

  isModified(empId: number): boolean {
    const emp = this.unprovisionedList().find((e) => e.employeeId === empId);
    if (!emp) return false;
    return this.isUsernameModified(emp) || this.isPasswordModified(emp);
  }

  onRowClick(event: MouseEvent, empId: number): void {
    const target = event.target as HTMLElement;
    // Bỏ qua nếu bấm trực tiếp vào input, select, button, svg hoặc mắt mật khẩu
    if (
      target.closest('input') ||
      target.closest('select') ||
      target.closest('button') ||
      target.closest('.cell-excel-wrap')
    ) {
      return;
    }
    this.toggleSelect(empId);
  }

  revertChanges(): void {
    const count = this.modifiedEmployeeIds().length;
    this.drafts.set({});
    this.toastService.info(`Đã làm lại và khôi phục mặc định cho ${count} nhân sự.`);
  }

  saveAllChanges(): void {
    this.executeProvisionBatch(
      this.modifiedEmployeeIds(),
      this.isSavingChanges,
      false,
      (count) => `Đã lưu và cấp tài khoản thành công cho ${count} nhân sự!`,
      'Có lỗi xảy ra khi lưu các thay đổi tài khoản.'
    );
  }

  openBulkCreateModal(): void {
    if (this.selectedEmployeeIds().length === 0) {
      this.toastService.warning('Vui lòng chọn ít nhất một nhân sự để cấp tài khoản.');
      return;
    }
    this.isBulkModalOpen.set(true);
  }

  confirmBulkCreate(): void {
    this.executeProvisionBatch(
      this.selectedEmployeeIds(),
      this.isBulkProcessing,
      true,
      (count) => `Đã hoàn tất cấp tài khoản thành công cho ${count} nhân sự!`,
      'Có lỗi xảy ra khi thực hiện cấp tài khoản.'
    );
  }

  private executeProvisionBatch(
    ids: number[],
    loadingSignal: WritableSignal<boolean>,
    closeBulkModal: boolean,
    successMsg: (count: number) => string,
    fallbackErr: string
  ): void {
    if (ids.length === 0) return;
    const list = this.unprovisionedList().filter((e) => ids.includes(e.employeeId));

    const validationErr = validateProvisionTargets(list, (emp) => this.getDraft(emp));
    if (validationErr) {
      this.toastService.warning(validationErr);
      return;
    }

    loadingSignal.set(true);
    const requests = list.map((emp) => {
      const draft = this.getDraft(emp);
      return this.rbacApi.createAccountForEmployee({
        employeeId: emp.employeeId,
        username: draft.username.trim(),
        password: draft.password,
        roleId: draft.roleId,
        mustChangePassword: true,
      });
    });

    forkJoin(requests).subscribe({
      next: () => {
        loadingSignal.set(false);
        if (closeBulkModal) this.isBulkModalOpen.set(false);
        this.toastService.success(successMsg(list.length));

        const setIds = new Set(ids);
        this.unprovisionedList.update((curr) => curr.filter((u) => !setIds.has(u.employeeId)));
        this.selectedEmployeeIds.update((curr) => (closeBulkModal ? [] : curr.filter((id) => !setIds.has(id))));
        this.drafts.update((curr) => {
          const copy = { ...curr };
          ids.forEach((id) => delete copy[id]);
          return copy;
        });
      },
      error: (err: any) => {
        loadingSignal.set(false);
        this.toastService.error(err?.error?.message || fallbackErr);
      },
    });
  }

  // =========================================================================
  // XUẤT FILE EXCEL DANH SÁCH CHƯA THIẾT LẬP
  // =========================================================================
  openExportConfirm(): void {
    if (this.filteredEmployees().length === 0) {
      this.toastService.warning('Không có dữ liệu nhân sự để xuất báo cáo.');
      return;
    }
    this.isExportConfirmOpen.set(true);
  }

  confirmExportUnprovisionedExcel(): void {
    const list = this.filteredEmployees();
    if (list.length === 0) {
      this.isExportConfirmOpen.set(false);
      return;
    }

    const payload = buildUnprovisionedExportPayload(list);
    this.isExporting.set(true);
    this.employeeApi
      .exportStandardExcel(payload)
      .subscribe({
        next: (blob) => {
          this.isExporting.set(false);
          this.isExportConfirmOpen.set(false);
          this.employeeApi.downloadExcelBlob(blob, payload.fileName);
          this.toastService.success(`Đã xuất ${list.length} nhân sự chưa có tài khoản ra tệp Excel!`);
        },
        error: () => {
          this.isExporting.set(false);
          this.toastService.error('Không thể xuất tệp Excel. Vui lòng thử lại.');
        },
      });
  }

  // =========================================================================
  // XEM HỒ SƠ CHI TIẾT
  // =========================================================================
  viewEmployeeProfile(emp: UnprovisionedEmployee): void {
    void this.router.navigate(['/admin/hrm/ho-so-nhan-vien'], {
      queryParams: { id: emp.employeeId },
    });
  }
}
