import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import {
  LucideCheck,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminFormField } from '../../../../../shared/components/admin_form_field/admin_form_field';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';
import {
  EmployeePermissionSettingItem,
  HrmEmployeeApi,
} from '../../../services/hrm_employee_api';
import { HrmShiftApi } from '../../../services/hrm_shift_api';
import { HrmRbacApi } from '../../../services/hrm_rbac_api';
import { RequestCreateDrawerComponent } from '../../components/request_create_drawer/request_create_drawer';
import { getCurrentYearMonth, getTodayIsoDate } from '../../../utils/hrm_date_helpers';
import {
  buildEmployeeComboOptions,
  getCurrentUserLevel,
  getCurrentUsername,
  getEmployeeNumericId,
  resolveApproversForEmployee,
  resolveScopedEmployees,
} from '../../request_helpers';

@Component({
  selector: 'app-request-shift-tab',
  templateUrl: './request_shift.html',
  styleUrl: './request_shift.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideX,
    AdminFormField,
    AdminModal,
    AdminMobileCardListComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminGridTableComponent,
    RequestCreateDrawerComponent,
  ],
})
export class RequestShiftTab implements OnInit {
  readonly branchService = inject(AdminBranchService);
  private readonly adminSession = inject(AdminSession);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly shiftApi = inject(HrmShiftApi);
  private readonly rbacApi = inject(HrmRbacApi);
  private readonly toastService = inject(AdminToastService);

  private readonly nowYm = getCurrentYearMonth().split('-');
  readonly searchQuery = signal('');
  readonly selectedMonth = signal(this.nowYm[1]);
  readonly selectedYear = signal(this.nowYm[0]);
  readonly statusFilter = signal('all');
  readonly employeeFilter = signal('all');

  readonly isLoading = signal(false);
  readonly isSubmitting = signal(false);
  readonly isLoadingApprovers = signal(false);

  readonly items = signal<ShiftAssignment[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly templates = signal<ShiftTemplate[]>([]);
  readonly isSelfOnly = signal(false);
  readonly permissionMatrix = signal<EmployeePermissionSettingItem[]>([]);

  // ---- Mobile Filter Bottom Sheet ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftEmployeeFilter = signal('all');
  readonly draftMonth = signal(this.nowYm[1]);
  readonly draftYear = signal(this.nowYm[0]);
  readonly draftStatusFilter = signal('all');

  readonly activeMobileFilterCount = computed(() => {
    let count = 0;
    if (!this.isSelfOnly() && this.employeeFilter() !== 'all') count++;
    if (this.statusFilter() !== 'all') count++;
    return count;
  });

  // ---- Drawer Đăng ký ca mới ----
  readonly isCreateOpen = signal(false);
  readonly formEmployeeId = signal<number>(0);
  readonly formFromDate = signal<string>(getTodayIsoDate());
  readonly formToDate = signal<string>(getTodayIsoDate());
  readonly formShiftCode = signal<string>('');
  readonly formNote = signal<string>('');

  // ---- Modal Từ chối ----
  readonly rejectTarget = signal<ShiftAssignment | null>(null);
  readonly rejectReason = signal('');

  readonly canReviewShifts = computed(() => getCurrentUserLevel(this.adminSession.user()) >= 3);

  readonly selectedEmployee = computed(() => {
    const id = this.formEmployeeId();
    return this.employees().find((e) => getEmployeeNumericId(e) === id) ?? null;
  });

  readonly selectedApprovers = computed(() =>
    resolveApproversForEmployee(this.selectedEmployee(), this.permissionMatrix())
  );

  readonly employeeFilterOptions = computed<ComboOption[]>(() =>
    buildEmployeeComboOptions(this.employees(), !this.isSelfOnly())
  );

  readonly shiftTemplateOptions = computed<ComboOption[]>(() =>
    this.templates().map((t) => ({
      value: t.code,
      label: `${t.code} · ${t.name} (${t.startTime}–${t.endTime})`,
    }))
  );

  readonly monthOptions: ComboOption[] = Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, '0');
    return { value: m, label: `Tháng ${m}` };
  });

  readonly yearOptions: ComboOption[] = Array.from({ length: 7 }, (_, i) => {
    const y = String(2024 + i);
    return { value: y, label: `Năm ${y}` };
  });

  readonly statusOptions: ComboOption[] = [
    { value: 'all', label: 'Tất cả trạng thái' },
    { value: 'pending', label: 'Chờ duyệt' },
    { value: 'scheduled', label: 'Đã duyệt' },
    { value: 'rejected', label: 'Từ chối' },
  ];

  readonly columns: GridColumn[] = [
    { key: 'employeeCode', label: 'Mã NV', type: 'code', width: '6.5rem', align: 'center', mono: true },
    { key: 'fullName', label: 'Nhân sự', type: 'text', bold: true, minWidth: '11rem', subKey: 'position' },
    { key: 'branchName', label: 'Chi nhánh', type: 'pill', width: '9.5rem' },
    { key: 'workDateLabel', label: 'Ngày làm', type: 'text', width: '7.5rem', align: 'center', bold: true },
    { key: 'shiftLabel', label: 'Ca đăng ký', type: 'pill', minWidth: '10.5rem' },
    { key: 'noteDisplay', label: 'Ghi chú / Lý do', type: 'text', minWidth: '12rem' },
    {
      key: 'status',
      label: 'Trạng thái',
      type: 'badge',
      width: '8rem',
      align: 'center',
      badgeMap: {
        pending: { label: 'Chờ duyệt', variant: 'warning' },
        scheduled: { label: 'Đã duyệt', variant: 'success' },
        rejected: { label: 'Từ chối', variant: 'danger' },
      },
    },
    { key: 'reviewedByName', label: 'Người duyệt', type: 'text', width: '9.5rem' },
  ];

  readonly selectedDatesList = computed<string[]>(() => {
    const f = this.formFromDate();
    const t = this.formToDate();
    if (!f || !t || t < f) return [];
    const list: string[] = [];
    const [fy, fm, fd] = f.split('-').map(Number);
    const [ty, tm, td] = t.split('-').map(Number);
    const cur = new Date(fy, fm - 1, fd);
    const end = new Date(ty, tm - 1, td);
    while (cur <= end && list.length < 14) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      list.push(`${y}-${m}-${d}`);
      cur.setDate(cur.getDate() + 1);
    }
    return list;
  });

  readonly formValidationError = computed(() => {
    if (!this.formEmployeeId()) return 'Vui lòng chọn nhân sự.';
    if (!this.formShiftCode()) return 'Vui lòng chọn mẫu ca làm việc.';
    if (!this.formFromDate() || !this.formToDate()) return 'Vui lòng chọn ngày làm việc.';
    if (this.formToDate() < this.formFromDate()) return 'Đến ngày phải lớn hơn hoặc bằng Từ ngày.';
    if (this.selectedDatesList().length === 0) return 'Khoảng ngày không hợp lệ.';
    return '';
  });

  /** Chỉ hiển thị các đơn đăng ký ca (do NV đăng ký hoặc đang chờ duyệt / bị từ chối) */
  readonly shiftRequests = computed<ShiftAssignment[]>(() =>
    this.items().filter(
      (x) => x.registeredBy === 'employee' || x.status === 'pending' || x.status === 'rejected'
    )
  );

  readonly pendingCount = computed(
    () => this.shiftRequests().filter((x) => x.status === 'pending').length
  );

  readonly gridRows = computed<GridRow[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();
    const empId = this.employeeFilter();

    return [...this.shiftRequests()]
      .filter((item) => {
        if (status !== 'all' && item.status !== status) return false;
        if (empId !== 'all' && String(item.employeeId) !== empId) return false;
        if (!q) return true;
        return (
          (item.employeeCode || '').toLowerCase().includes(q) ||
          (item.employeeName || '').toLowerCase().includes(q) ||
          (item.shiftCode || '').toLowerCase().includes(q) ||
          (item.shiftName || '').toLowerCase().includes(q) ||
          (item.note || '').toLowerCase().includes(q) ||
          (item.reviewNote || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pa = a.status === 'pending' ? 0 : 1;
        const pb = b.status === 'pending' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return b.date.localeCompare(a.date);
      })
      .map((item) => {
        const noteParts: string[] = [];
        if (item.note) noteParts.push(item.note);
        if (item.status === 'rejected' && item.reviewNote) {
          noteParts.push(`Từ chối: ${item.reviewNote}`);
        }
        return {
          _raw: item,
          assignmentId: item.id,
          employeeCode: item.employeeCode,
          fullName: item.employeeName,
          position: item.position || 'Nhân viên',
          branchName: item.branchName || 'Mặc định',
          workDateLabel: this.formatIsoDate(item.date),
          shiftLabel: `${item.shiftCode} (${item.startTime}–${item.endTime})`,
          shiftName: item.shiftName,
          noteDisplay: noteParts.join(' · ') || '—',
          status: item.status,
          reviewedByName: item.reviewedByName || '—',
        };
      });
  });

  constructor() {
    effect(() => {
      this.branchService.selectedBranchId();
      this.selectedMonth();
      this.selectedYear();
      untracked(() => this.loadData());
    });
  }

  ngOnInit(): void {
    this.loadEmployeesAndTemplates();
  }

  private getMonthDateRange(): { startDate: string; endDate: string } {
    const y = Number(this.selectedYear());
    const m = Number(this.selectedMonth());
    const lastDay = new Date(y, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    return {
      startDate: `${y}-${mm}-01`,
      endDate: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
    };
  }

  private loadEmployeesAndTemplates(): void {
    const branchId = this.branchService.selectedBranchId();
    this.employeeApi
      .getEmployees({ page: 1, size: 200, branchId, status: 'working' })
      .subscribe({
        next: (res) => {
          const all = res.items || [];
          const user = this.adminSession.user();
          const scope = resolveScopedEmployees(all, user);
          let scopedItems = scope.items;
          const selfOnly = !this.canReviewShifts();
          if (selfOnly && scopedItems.length > 1) {
            const handle = getCurrentUsername(user).trim().toLowerCase();
            const matched = all.find(
              (e) =>
                (user?.employeeId && getEmployeeNumericId(e) === Number(user.employeeId)) ||
                (handle && ((e.username || '').toLowerCase() === handle || (e.code || '').toLowerCase() === handle))
            );
            if (matched) scopedItems = [matched];
          }
          this.employees.set(scopedItems);
          this.isSelfOnly.set(selfOnly);
          if (selfOnly && scopedItems.length > 0) {
            const selfId = getEmployeeNumericId(scopedItems[0]);
            this.employeeFilter.set(String(selfId));
            this.formEmployeeId.set(selfId);
          } else if (scopedItems.length > 0 && !this.formEmployeeId()) {
            this.formEmployeeId.set(getEmployeeNumericId(scopedItems[0]));
          }
        },
      });

    this.shiftApi.getShiftTemplates(branchId).subscribe({
      next: (list) => {
        this.templates.set(list);
        if (list.length > 0 && !this.formShiftCode()) {
          this.formShiftCode.set(list[0].code);
        }
      },
    });
  }

  loadData(): void {
    const { startDate, endDate } = this.getMonthDateRange();
    const branchId = this.branchService.selectedBranchId();
    this.isLoading.set(true);
    this.shiftApi.getWeekSchedule({ branchId, startDate, endDate }).subscribe({
      next: (list) => {
        this.items.set(list);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.toastService.error('Không thể tải danh sách đơn đăng ký ca.');
      },
    });
  }

  refresh(): void {
    this.loadData();
  }

  openMobileFilter(): void {
    this.draftEmployeeFilter.set(this.employeeFilter());
    this.draftMonth.set(this.selectedMonth());
    this.draftYear.set(this.selectedYear());
    this.draftStatusFilter.set(this.statusFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    if (!this.isSelfOnly()) this.draftEmployeeFilter.set('all');
    this.draftMonth.set(this.nowYm[1]);
    this.draftYear.set(this.nowYm[0]);
    this.draftStatusFilter.set('all');
  }

  applyMobileFilter(): void {
    if (!this.isSelfOnly()) this.employeeFilter.set(this.draftEmployeeFilter());
    this.selectedMonth.set(this.draftMonth());
    this.selectedYear.set(this.draftYear());
    this.statusFilter.set(this.draftStatusFilter());
    this.isMobileFilterOpen.set(false);
  }

  openCreateDrawer(): void {
    this.formFromDate.set(getTodayIsoDate());
    this.formToDate.set(getTodayIsoDate());
    this.formNote.set('');
    if (!this.formShiftCode() && this.templates().length > 0) {
      this.formShiftCode.set(this.templates()[0].code);
    }
    this.isCreateOpen.set(true);

    if (this.permissionMatrix().length === 0) {
      this.isLoadingApprovers.set(true);
      this.rbacApi.getPermissionMatrix({}).subscribe({
        next: (list) => {
          this.permissionMatrix.set(list);
          this.isLoadingApprovers.set(false);
        },
        error: () => this.isLoadingApprovers.set(false),
      });
    }
  }

  submitCreate(): void {
    const err = this.formValidationError();
    if (err) {
      this.toastService.warning(err);
      return;
    }

    const emp = this.selectedEmployee();
    const tmpl = this.templates().find((t) => t.code === this.formShiftCode());
    if (!emp || !tmpl) return;

    const dates = this.selectedDatesList();
    this.isSubmitting.set(true);

    const calls = dates.map((isoDate) =>
      this.shiftApi.saveShiftAssignment({
        id: '',
        employeeId: String(getEmployeeNumericId(emp)),
        employeeCode: emp.code,
        employeeName: emp.fullName,
        branchId: emp.branchId,
        date: isoDate,
        shiftId: tmpl.id,
        shiftCode: tmpl.code,
        shiftName: tmpl.name,
        startTime: tmpl.startTime,
        endTime: tmpl.endTime,
        registeredBy: this.canReviewShifts() ? 'manager' : 'employee',
        status: this.canReviewShifts() ? 'scheduled' : 'pending',
        note: this.formNote().trim() || undefined,
      })
    );

    forkJoin(calls).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.isCreateOpen.set(false);
        this.toastService.success(
          this.canReviewShifts()
            ? `Đã xếp ${dates.length} ca ${tmpl.code} cho ${emp.fullName}.`
            : `Đã gửi đăng ký ${dates.length} ca ${tmpl.code} (chờ cấp trên duyệt).`
        );
        this.loadData();
      },
      error: (e: Error) => {
        this.isSubmitting.set(false);
        this.toastService.error(e.message || 'Không thể gửi đăng ký ca làm.');
      },
    });
  }

  canApproveRow(row: GridRow): boolean {
    const raw = row['_raw'] as ShiftAssignment | undefined;
    return !!raw && raw.status === 'pending' && this.canReviewShifts();
  }

  canCancelRow(row: GridRow): boolean {
    const raw = row['_raw'] as ShiftAssignment | undefined;
    if (!raw || (raw.status !== 'pending' && raw.status !== 'rejected')) return false;
    if (this.canReviewShifts()) return true;
    const myEmp = this.employees().find((e) => getEmployeeNumericId(e) === Number(raw.employeeId));
    return !!myEmp;
  }

  approveRow(row: GridRow): void {
    const raw = row['_raw'] as ShiftAssignment | undefined;
    if (!raw || this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.shiftApi.reviewShiftAssignment(raw.id, 'approved').subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.toastService.success(`Đã duyệt ca ${raw.shiftCode} (${this.formatIsoDate(raw.date)}) cho ${raw.employeeName}.`);
        this.loadData();
      },
      error: (e: Error) => {
        this.isSubmitting.set(false);
        this.toastService.error(e.message || 'Không thể duyệt đăng ký ca.');
      },
    });
  }

  openRejectModal(row: GridRow): void {
    const raw = row['_raw'] as ShiftAssignment | undefined;
    if (!raw) return;
    this.rejectTarget.set(raw);
    this.rejectReason.set('');
  }

  confirmReject(): void {
    const target = this.rejectTarget();
    if (!target || this.isSubmitting()) return;
    const reason = this.rejectReason().trim();
    if (!reason) {
      this.toastService.warning('Vui lòng nhập lý do từ chối đăng ký ca.');
      return;
    }

    this.isSubmitting.set(true);
    this.shiftApi.reviewShiftAssignment(target.id, 'rejected', reason).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.rejectTarget.set(null);
        this.toastService.info(`Đã từ chối ca ${target.shiftCode} của ${target.employeeName}.`);
        this.loadData();
      },
      error: (e: Error) => {
        this.isSubmitting.set(false);
        this.toastService.error(e.message || 'Không thể từ chối đăng ký ca.');
      },
    });
  }

  cancelRegistration(row: GridRow): void {
    const raw = row['_raw'] as ShiftAssignment | undefined;
    if (!raw || this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.shiftApi.removeShiftAssignment(raw.id).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.toastService.info(`Đã hủy đăng ký ca ${raw.shiftCode} ngày ${this.formatIsoDate(raw.date)}.`);
        this.loadData();
      },
      error: (e: Error) => {
        this.isSubmitting.set(false);
        this.toastService.error(e.message || 'Không thể hủy đăng ký ca.');
      },
    });
  }

  getStatusLabel(status: string): string {
    if (status === 'pending') return 'Chờ duyệt';
    if (status === 'scheduled') return 'Đã duyệt';
    if (status === 'rejected') return 'Từ chối';
    return status;
  }

  formatIsoDate(iso: string): string {
    if (!iso || iso.length < 10) return iso || '—';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
}
