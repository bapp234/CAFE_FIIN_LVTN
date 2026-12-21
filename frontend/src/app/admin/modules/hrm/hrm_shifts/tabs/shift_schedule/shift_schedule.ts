import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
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
  LucideClock,
  LucideLock,
  LucideX,
} from '@lucide/angular';
import { SortDirection } from '../../../../../shared/models/page';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  AdminGridTableComponent,
  GridBadge,
  GridColumn,
  GridRow,
  GridSort,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { Employee } from '../../../models/employee';
import {
  FixedOfficeEmployee,
  ScheduleOverlay,
  ShiftAssignment,
  ShiftTemplate,
} from '../../../models/shift';
import { HrmEmployeeApi } from '../../../services/hrm_employee_api';
import { HrmShiftApi } from '../../../services/hrm_shift_api';
import { getCurrentWeekMondayIso, getCurrentYearMonth } from '../../../utils/hrm_date_helpers';
import {
  PendingScheduleImportItem,
  WeekDayMeta,
  buildWeeksOfMonth,
} from './shift_schedule_helpers';
import {
  buildScheduleColumns,
  buildScheduleRows,
  buildShiftBadgeMap,
  buildWeekDaysMeta,
} from './shift_schedule_grid';
import { getWeekEndIso, shiftIsoDateByDays } from './shift_schedule_actions';
import {
  performBulkShiftUpdate,
  performExportWeeklyExcel,
  performImportConfirm,
  performLoadEmployeesPage,
  performLoadScheduleBundle,
  performParseImportExcel,
  performSingleShiftUpdate,
} from './shift_schedule_io';
import { ShiftScheduleBulkBarComponent } from './shift_schedule_bulk_bar';
import { ShiftScheduleLockState } from './shift_schedule_lock';
import { ShiftScheduleModalsComponent } from './shift_schedule_modals';
import { ShiftScheduleToolbarComponent } from './shift_schedule_toolbar';
import {
  getCurrentUserLevel,
  getCurrentUsername,
  getEmployeeNumericId,
  resolveScopedEmployees,
} from '../../../hrm_requests/request_helpers';

@Component({
  selector: 'app-shift-schedule',
  templateUrl: './shift_schedule.html',
  styleUrl: './shift_schedule.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideClock,
    LucideLock,
    LucideX,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminMobileCardListComponent,
    AdminModal,
    AdminGridTableComponent,
    ShiftScheduleBulkBarComponent,
    ShiftScheduleModalsComponent,
    ShiftScheduleToolbarComponent,
  ],
})
export class ShiftSchedule {
  readonly adminSession = inject(AdminSession);
  readonly branchService = inject(AdminBranchService);
  private readonly shiftApi = inject(HrmShiftApi);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly toastService = inject(AdminToastService);

  // ---- Template Ref cho ô Thứ / Ngày ----
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly dayCellTemplate = viewChild<TemplateRef<any>>('dayCellTemplate');

  // ---- Bộ lọc & Chọn Tháng/Năm + Tuần ----
  readonly selectedMonth = signal<string>(getCurrentYearMonth().split('-')[1]);
  readonly selectedYear = signal<string>(getCurrentYearMonth().split('-')[0]);
  readonly selectedMonthYear = computed<string>(() => `${this.selectedYear()}-${this.selectedMonth()}`);
  readonly weekStart = signal<string>(getCurrentWeekMondayIso());
  readonly sortBy = signal('');
  readonly sortOrder = signal<SortDirection>('asc');
  readonly isLoading = signal(false);
  readonly isExportConfirmOpen = signal(false);
  readonly isExporting = signal(false);
  readonly isImportConfirmOpen = signal(false);
  readonly isImporting = signal(false);
  readonly pendingImportItems = signal<PendingScheduleImportItem[]>([]);
  readonly pendingImportEmployeeCount = signal(0);

  // ---- Dữ liệu gốc & Phân trang cuộn lười 50 nhân sự ----
  readonly employees = signal<Employee[]>([]);
  readonly templates = signal<ShiftTemplate[]>([]);
  readonly assignments = signal<ShiftAssignment[]>([]);
  readonly searchQuery = signal('');
  readonly empPage = signal(1);
  readonly empPageSize = 50;
  readonly hasMoreEmployees = signal(true);
  readonly isLoadingMore = signal(false);

  // ---- Chọn dòng trên GridTable & Xếp ca hàng loạt ----
  readonly selectedEmployeeCodes = signal<string[]>([]);
  readonly isBulkAssigning = signal(false);

  // ---- Modal Chọn Ca Nhanh Cho Ô Ngày ----
  readonly isShiftPickerOpen = signal(false);
  readonly pickingEmployee = signal<Employee | null>(null);
  readonly pickingDay = signal<WeekDayMeta | null>(null);
  readonly currentShiftCode = computed(() => {
    const emp = this.pickingEmployee();
    const day = this.pickingDay();
    if (!emp || !day) return '';
    return this.getEmployeeShiftCodeOnDate(emp.id, day.iso);
  });

  // ---- Drawer phân ca cho nhân viên (dự phòng) ----
  readonly isAssignDrawerOpen = signal(false);
  readonly editingEmployee = signal<Employee | null>(null);

  // ---- Chế độ Nhân viên tự đăng ký ca & Modal Quản lý duyệt nhanh ca pending ----
  readonly isStaffMode = computed(() => getCurrentUserLevel(this.adminSession.user()) < 3);
  readonly scheduleMode = signal<'rotating' | 'fixed'>('rotating');
  readonly fixedOfficeEmployees = signal<FixedOfficeEmployee[]>([]);
  readonly weekOverlays = signal<ScheduleOverlay[]>([]);
  readonly isApplyMonthConfirmOpen = signal(false);
  readonly isApplyingMonth = signal(false);
  readonly isSyncingFixed = signal(false);
  readonly updatingFixedEmpId = signal<number | null>(null);
  readonly reviewingAssignment = signal<{ emp: Employee; day: WeekDayMeta; asg: ShiftAssignment } | null>(null);
  readonly reviewRejectNote = signal('');
  readonly isReviewing = signal(false);

  readonly rotatingTemplates = computed<ShiftTemplate[]>(() =>
    this.templates().filter((t) => t.shiftScope !== 'fixed_office')
  );

  readonly fixedTemplates = computed<ShiftTemplate[]>(() =>
    this.templates().filter((t) => t.shiftScope === 'fixed_office')
  );

  private readonly fixedEmployeeIdSet = computed<Set<number>>(
    () => new Set(this.fixedOfficeEmployees().map((f) => f.employeeId))
  );

  readonly selfFixedOffice = computed<FixedOfficeEmployee | null>(() => {
    if (!this.isStaffMode()) return null;
    const user = this.adminSession.user();
    const list = this.fixedOfficeEmployees();
    if (list.length === 0) return null;
    const myEmpId = Number(user?.employeeId || 0);
    if (myEmpId > 0) {
      const byId = list.find((f) => f.employeeId === myEmpId);
      if (byId) return byId;
    }
    const handle = getCurrentUsername(user).trim().toLowerCase();
    return list.find((f) => f.employeeCode.toLowerCase() === handle) ?? (list.length === 1 ? list[0] : null);
  });

  readonly isFixedOfficeStaff = computed<boolean>(() => this.isStaffMode() && !!this.selfFixedOffice());

  readonly filteredFixedOfficeEmployees = computed<FixedOfficeEmployee[]>(() => {
    if (this.isStaffMode()) {
      const self = this.selfFixedOffice();
      return self ? [self] : [];
    }
    const q = this.searchQuery().trim().toLowerCase();
    return this.fixedOfficeEmployees().filter((f) => {
      if (!q) return true;
      return (
        f.fullName.toLowerCase().includes(q) ||
        f.employeeCode.toLowerCase().includes(q) ||
        f.position.toLowerCase().includes(q) ||
        f.branchName.toLowerCase().includes(q)
      );
    });
  });

  readonly visibleEmployees = computed<Employee[]>(() => {
    const all = this.employees();
    if (!this.isStaffMode()) {
      const fixedIds = this.fixedEmployeeIdSet();
      if (fixedIds.size === 0) return all;
      return all.filter((e) => !fixedIds.has(getEmployeeNumericId(e)));
    }
    const user = this.adminSession.user();
    const scope = resolveScopedEmployees(all, user);
    if (scope.items.length === 1) return scope.items;
    const handle = getCurrentUsername(user).trim().toLowerCase();
    const matched = all.find(
      (e) =>
        (user?.employeeId && getEmployeeNumericId(e) === Number(user.employeeId)) ||
        (handle && ((e.username || '').toLowerCase() === handle || (e.code || '').toLowerCase() === handle))
    );
    return matched ? [matched] : scope.items;
  });

  readonly staffEmployee = computed<Employee | null>(() => this.visibleEmployees()[0] ?? null);

  readonly staffWeekCards = computed(() => {
    const emp = this.staffEmployee();
    if (!emp) return [];
    const empNumId = getEmployeeNumericId(emp);
    return this.weekDaysMeta().map((day) => {
      const asg = this.findActiveAssignment(emp.id, day.iso) ?? null;
      const leave = this.findDayOverlay(empNumId, day.iso, 'leave');
      const overtime = this.findDayOverlay(empNumId, day.iso, 'overtime');
      const correction = this.findDayOverlay(empNumId, day.iso, 'correction');
      return { emp, day, asg, leave, overtime, correction };
    });
  });

  // ---- Tùy chọn Combobox Chi nhánh ----
  readonly branchOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả chi nhánh' },
    ...this.branchService.branches().map((b) => ({ value: String(b.id), label: b.name })),
  ]);

  // ---- Ô 2: Danh sách các Tuần trong Tháng/Năm đang chọn ----
  readonly weekOptions = computed<ComboOption[]>(() =>
    buildWeeksOfMonth(this.selectedMonthYear())
  );

  // =========================================================================
  // METADATA 7 NGÀY TRONG TUẦN & ĐỊNH NGHĨA CỘT CHO ADMIN-GRID-TABLE
  // =========================================================================
  readonly weekDaysMeta = computed<WeekDayMeta[]>(() => buildWeekDaysMeta(this.weekStart()));

  readonly weekRangeLabel = computed(() => {
    const days = this.weekDaysMeta();
    if (!days.length) return '';
    return `${days[0].displayDate} – ${days[6].displayDate}`;
  });

  private readonly shiftBadgeMap = computed<Record<string, GridBadge>>(() =>
    buildShiftBadgeMap(this.templates())
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly scheduleCellTemplates = computed<Record<string, TemplateRef<any>>>(() => {
    const tpl = this.dayCellTemplate();
    if (!tpl) return {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const map: Record<string, TemplateRef<any>> = {};
    for (let i = 0; i < 7; i++) {
      map[`day_${i}`] = tpl;
    }
    return map;
  });

  readonly scheduleColumns = computed<GridColumn[]>(() =>
    buildScheduleColumns(this.weekDaysMeta(), this.shiftBadgeMap(), this.isStaffMode())
  );

  readonly scheduleRows = computed<GridRow[]>(() =>
    buildScheduleRows({
      employees: this.visibleEmployees(),
      templates: this.templates(),
      assignments: this.assignments(),
      overlays: this.weekOverlays(),
      days: this.weekDaysMeta(),
      searchQuery: this.isStaffMode() ? '' : this.searchQuery(),
    })
  );

  readonly lockState = new ShiftScheduleLockState({
    adminSession: this.adminSession,
    branchService: this.branchService,
    shiftApi: this.shiftApi,
    employeeApi: this.employeeApi,
    toastService: this.toastService,
    weekStart: () => this.weekStart(),
    weekRangeLabel: () => this.weekRangeLabel(),
  });

  constructor() {
    effect(() => {
      this.branchService.selectedBranchId();
      untracked(() => {
        this.loadScheduleData();
      });
    });
  }

  loadScheduleData(): void {
    this.isLoading.set(true);
    this.lockState.isCheckingWeekStatus.set(true);
    this.empPage.set(1);
    this.hasMoreEmployees.set(true);

    performLoadScheduleBundle({
      employeeApi: this.employeeApi,
      shiftApi: this.shiftApi,
      branchId: this.branchService.selectedBranchId(),
      weekStart: this.weekStart(),
      pageSize: this.empPageSize,
      searchQuery: this.searchQuery(),
      onEmployees: (items, hasMore) => {
        this.employees.set(items);
        this.hasMoreEmployees.set(hasMore);
      },
      onTemplates: (res) => this.templates.set(res),
      onAssignments: (res) => this.assignments.set(res),
      onAssignmentsDone: () => this.isLoading.set(false),
      onWeekStatus: (status) => this.lockState.weekStatus.set(status),
      onWeekStatusDone: () => this.lockState.isCheckingWeekStatus.set(false),
    });

    const branchId = this.branchService.selectedBranchId();
    const startDate = this.weekStart();
    const endDate = getWeekEndIso(startDate);

    this.shiftApi.getFixedOfficeEmployees(branchId).subscribe({
      next: (list) => this.fixedOfficeEmployees.set(list),
      error: () => this.fixedOfficeEmployees.set([]),
    });

    this.shiftApi.getWeekScheduleOverlays({ branchId, startDate, endDate }).subscribe({
      next: (list) => this.weekOverlays.set(list),
      error: () => this.weekOverlays.set([]),
    });
  }

  // =========================================================================
  // ĐIỀU KHIỂN CHUYỂN TUẦN TỚI / LÙI (WEEK NAVIGATION STEPPER)
  // =========================================================================
  goToPreviousWeek(): void { this.applyNewWeek(shiftIsoDateByDays(this.weekStart(), -7)); }
  goToNextWeek(): void { this.applyNewWeek(shiftIsoDateByDays(this.weekStart(), 7)); }

  private applyNewWeek(mondayDate: Date): void {
    const newMonth = String(mondayDate.getMonth() + 1).padStart(2, '0');
    const newYear = String(mondayDate.getFullYear());
    this.weekStart.set(`${newYear}-${newMonth}-${String(mondayDate.getDate()).padStart(2, '0')}`);
    if (this.selectedMonth() !== newMonth) this.selectedMonth.set(newMonth);
    if (this.selectedYear() !== newYear) this.selectedYear.set(newYear);
    this.loadScheduleData();
  }

  onWeekSelectChange(mondayIso: string): void {
    this.weekStart.set(mondayIso);
    const mid = shiftIsoDateByDays(mondayIso, 3);
    const newMonth = String(mid.getMonth() + 1).padStart(2, '0');
    const newYear = String(mid.getFullYear());
    if (this.selectedMonth() !== newMonth) this.selectedMonth.set(newMonth);
    if (this.selectedYear() !== newYear) this.selectedYear.set(newYear);
    this.loadScheduleData();
  }

  openShiftPicker(row: GridRow, col: GridColumn, event?: MouseEvent): void {
    event?.stopPropagation();
    const emp = row['_raw'] as Employee | undefined;
    const dayMeta = emp ? this.weekDaysMeta().find((d) => d.key === col.key) : undefined;
    if (!emp || !dayMeta) return;
    this.openShiftPickerForEmployeeDay(emp, dayMeta);
  }

  openShiftPickerForEmployeeDay(emp: Employee, dayMeta: WeekDayMeta): void {
    if (this.lockState.isWeekLocked()) {
      this.toastService.warning('Lịch ca tuần này đã bị khóa. Không thể điều chỉnh ca làm.');
      return;
    }

    const leaveOv = this.findDayOverlay(getEmployeeNumericId(emp), dayMeta.iso, 'leave');
    if (leaveOv) {
      this.toastService.info(`Ngày ${dayMeta.displayDate} đã có đơn ${leaveOv.title} được duyệt, không thể xếp ca.`);
      return;
    }

    const existing = this.findActiveAssignment(emp.id, dayMeta.iso);

    if (this.isStaffMode()) {
      if (existing && existing.status === 'scheduled') {
        this.toastService.info('Ca ngày này đã được cấp trên duyệt chính thức, không thể tự đổi.');
        return;
      }
      this.pickingEmployee.set(emp);
      this.pickingDay.set(dayMeta);
      this.isShiftPickerOpen.set(true);
      return;
    }

    if (existing && existing.status === 'pending') {
      this.reviewingAssignment.set({ emp, day: dayMeta, asg: existing });
      this.reviewRejectNote.set('');
      return;
    }

    this.pickingEmployee.set(emp);
    this.pickingDay.set(dayMeta);
    this.isShiftPickerOpen.set(true);
  }

  closeReviewModal(): void {
    this.reviewingAssignment.set(null);
    this.reviewRejectNote.set('');
  }

  switchReviewToPicker(): void {
    const ctx = this.reviewingAssignment();
    if (!ctx) return;
    this.closeReviewModal();
    this.pickingEmployee.set(ctx.emp);
    this.pickingDay.set(ctx.day);
    this.isShiftPickerOpen.set(true);
  }

  submitQuickReview(decision: 'approved' | 'rejected'): void {
    const ctx = this.reviewingAssignment();
    if (!ctx || this.isReviewing()) return;
    if (decision === 'rejected' && !this.reviewRejectNote().trim()) {
      this.toastService.warning('Vui lòng nhập lý do từ chối ca đăng ký.');
      return;
    }

    this.isReviewing.set(true);
    this.shiftApi.reviewShiftAssignment(ctx.asg.id, decision, this.reviewRejectNote()).subscribe({
      next: (updated) => {
        this.isReviewing.set(false);
        this.assignments.update((list) => [
          ...list.filter((a) => a.id !== updated.id),
          updated,
        ]);
        this.closeReviewModal();
        this.toastService.success(
          decision === 'approved'
            ? `Đã duyệt ca ${updated.shiftCode} ngày ${ctx.day.displayDate} cho ${ctx.emp.fullName}.`
            : `Đã từ chối ca ${updated.shiftCode} ngày ${ctx.day.displayDate} của ${ctx.emp.fullName}.`
        );
      },
      error: (err: Error) => {
        this.isReviewing.set(false);
        this.toastService.error(err.message || 'Không thể xử lý duyệt ca đăng ký.');
      },
    });
  }

  closeShiftPicker(): void {
    this.isShiftPickerOpen.set(false);
    this.pickingEmployee.set(null);
    this.pickingDay.set(null);
  }

  selectShiftForPicking(shiftCode: string): void {
    const emp = this.pickingEmployee();
    const day = this.pickingDay();
    if (!emp || !day) return;

    this.saveOrRemoveSingleAssignment(emp, day.iso, shiftCode, {
      removeMsg: this.isStaffMode()
        ? `Đã hủy đăng ký ca ngày ${day.displayDate}`
        : `Đã chuyển sang Nghỉ ngày ${day.displayDate} cho ${emp.fullName}`,
      saveMsg: (saved) =>
        saved.status === 'pending'
          ? `Đã gửi đăng ký ca ${saved.shiftCode} (${day.dayName} ${day.displayDate}) — chờ cấp trên duyệt`
          : `Đã xếp ${saved.shiftCode} cho ${saved.employeeName} (${day.dayName} ${day.displayDate})`,
      onDone: () => this.closeShiftPicker(),
    });
  }

  readonly dayShortLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  getShiftColorVariant(val: string): string {
    if (!val || val === 'OFF') return 'neutral';
    const tmpl = this.templates().find((t) => t.code === val);
    return tmpl?.color || 'emerald';
  }

  getCompactShiftLabel(val: unknown): string {
    const code = String(val ?? '').trim().toUpperCase();
    if (!code || code === 'OFF') return '—';
    const exactMap: Record<string, string> = {
      'CA-SANG': 'S',
      'CA-CHIEU': 'C',
      'CA-TOI': 'T',
      'CA-PT-SANG': 'PT·S',
      'CA-PT-CHIEU': 'PT·C',
      'CA-PT-TOI': 'PT·T',
      'CA-HANH-CHINH': 'HC',
      'CA-HC': 'HC',
    };
    if (exactMap[code]) return exactMap[code];
    return code.replace(/^CA-/, '').slice(0, 4);
  }

  getRowPendingCount(row: GridRow): number {
    let count = 0;
    for (let i = 0; i < 7; i++) {
      if (row[`day_${i}_status`] === 'pending') count++;
    }
    return count;
  }

  isEmployeeSelected(code: unknown): boolean {
    return this.selectedEmployeeCodes().includes(String(code ?? ''));
  }

  toggleEmployeeSelection(code: unknown): void {
    const key = String(code ?? '');
    if (!key) return;
    const current = this.selectedEmployeeCodes();
    this.selectedEmployeeCodes.set(
      current.includes(key) ? current.filter((c) => c !== key) : [...current, key]
    );
  }

  openMobileDaySlot(row: GridRow, day: WeekDayMeta, event?: MouseEvent): void {
    event?.stopPropagation();
    const emp = row['_raw'] as Employee | undefined;
    if (!emp) return;
    this.openShiftPickerForEmployeeDay(emp, day);
  }

  openAssignDrawer(row: GridRow, event?: MouseEvent): void {
    event?.stopPropagation();
    if (this.lockState.isWeekLocked()) {
      this.toastService.warning('Lịch ca tuần này đã bị khóa. Không thể điều chỉnh ca làm.');
      return;
    }
    const emp = row['_raw'] as Employee | undefined;
    if (!emp) return;
    this.editingEmployee.set(emp);
    this.isAssignDrawerOpen.set(true);
  }

  // =========================================================================
  // CHẾ ĐỘ CA HÀNH CHÍNH CỐ ĐỊNH (HC26 / HC27), ÁP DỤNG CẢ THÁNG & LỚP PHỦ
  // =========================================================================
  setScheduleMode(mode: 'rotating' | 'fixed'): void {
    this.scheduleMode.set(mode);
    this.clearSelection();
  }

  findDayOverlay(
    employeeId: number,
    isoDate: string,
    type: 'leave' | 'overtime' | 'correction'
  ): ScheduleOverlay | null {
    if (!employeeId) return null;
    return (
      this.weekOverlays().find(
        (o) => o.employeeId === employeeId && o.workDate === isoDate && o.overlayType === type
      ) ?? null
    );
  }

  getFixedDayCell(emp: FixedOfficeEmployee, dayIdx: number, isoDate: string): {
    isWorking: boolean;
    codeLabel: string;
    compactLabel: string;
    timeLabel: string;
    leave: ScheduleOverlay | null;
    overtime: ScheduleOverlay | null;
    correction: ScheduleOverlay | null;
  } {
    const isoDow = String(dayIdx + 1); // 1=T2 .. 6=T7, 7=CN
    const days = (emp.fixedDaysOfWeek || '1,2,3,4,5').split(',').map((s) => s.trim());
    const isWorking = days.includes(isoDow);
    const isSat = dayIdx === 5;
    const satEnd = emp.saturdayEndTime || '12:00';
    const satHrs = emp.saturdayHours ?? 4;

    const leave = this.findDayOverlay(emp.employeeId, isoDate, 'leave');
    const overtime = this.findDayOverlay(emp.employeeId, isoDate, 'overtime');
    const correction = this.findDayOverlay(emp.employeeId, isoDate, 'correction');

    if (!isWorking) {
      return {
        isWorking: false,
        codeLabel: '— Nghỉ —',
        compactLabel: '—',
        timeLabel: 'Ngày nghỉ cuối tuần',
        leave,
        overtime,
        correction,
      };
    }

    if (isSat && emp.saturdayEndTime) {
      return {
        isWorking: true,
        codeLabel: `${emp.fixedShiftCode} · Sáng T7`,
        compactLabel: `T7·${satHrs}h`,
        timeLabel: `${emp.startTime}–${satEnd} (${satHrs}h)`,
        leave,
        overtime,
        correction,
      };
    }

    return {
      isWorking: true,
      codeLabel: emp.fixedShiftCode,
      compactLabel: 'HC',
      timeLabel: `${emp.startTime}–${emp.endTime} (${emp.standardHours}h)`,
      leave,
      overtime,
      correction,
    };
  }

  getFixedWeeklyHours(emp: FixedOfficeEmployee): string {
    const days = (emp.fixedDaysOfWeek || '1,2,3,4,5').split(',').map((s) => s.trim()).filter(Boolean);
    let total = 0;
    for (const d of days) {
      if (d === '6' && emp.saturdayHours != null) total += Number(emp.saturdayHours);
      else total += Number(emp.standardHours || 8);
    }
    return `${days.length} ngày · ${Math.round(total * 100) / 100}h`;
  }

  onChangeEmployeeFixedShift(emp: FixedOfficeEmployee, newCode: string): void {
    if (!newCode || newCode === emp.fixedShiftCode || this.updatingFixedEmpId() === emp.employeeId) return;
    this.updatingFixedEmpId.set(emp.employeeId);
    this.shiftApi.setEmployeeFixedShift(emp.employeeId, newCode).subscribe({
      next: (updated) => {
        this.updatingFixedEmpId.set(null);
        if (updated) {
          this.fixedOfficeEmployees.update((list) =>
            list.map((item) => (item.employeeId === updated.employeeId ? updated : item))
          );
        }
        this.toastService.success(`Đã đổi lịch cố định của ${emp.fullName} sang ${newCode}.`);
      },
      error: (err: Error) => {
        this.updatingFixedEmpId.set(null);
        this.toastService.error(err.message);
      },
    });
  }

  syncFixedOfficeWeek(): void {
    if (this.isSyncingFixed()) return;
    const startDate = this.weekStart();
    const endDate = getWeekEndIso(startDate);
    this.isSyncingFixed.set(true);
    this.shiftApi.syncFixedOfficeSchedule(startDate, endDate).subscribe({
      next: (res) => {
        this.isSyncingFixed.set(false);
        this.toastService.success(res.message);
      },
      error: (err: Error) => {
        this.isSyncingFixed.set(false);
        this.toastService.error(err.message);
      },
    });
  }

  openApplyMonthConfirm(): void {
    if (this.lockState.isWeekLocked()) {
      this.toastService.warning('Tuần đang chọn đã bị khóa, không thể áp dụng cả tháng.');
      return;
    }
    this.isApplyMonthConfirmOpen.set(true);
  }

  confirmApplyWeekToMonth(): void {
    if (this.isApplyingMonth()) return;
    const rawBranch = this.branchService.selectedBranchId();
    const branchId = rawBranch && rawBranch !== 'all' ? Number(rawBranch) : null;
    this.isApplyingMonth.set(true);

    this.shiftApi
      .applyWeekToMonth({
        sourceWeekStart: this.weekStart(),
        branchId: Number.isFinite(branchId) ? branchId : null,
      })
      .subscribe({
        next: (res) => {
          this.isApplyingMonth.set(false);
          this.isApplyMonthConfirmOpen.set(false);
          this.toastService.success(res.message);
          this.loadScheduleData();
        },
        error: (err: Error) => {
          this.isApplyingMonth.set(false);
          this.toastService.error(err.message);
        },
      });
  }

  // =========================================================================
  // XUẤT DANH SÁCH CA LÀM CỦA TẤT CẢ NHÂN VIÊN TRONG TUẦN
  // =========================================================================
  openExportConfirm(): void {
    if (this.scheduleRows().length === 0) {
      this.toastService.warning('Không có dữ liệu lịch phân ca để xuất Excel.');
      return;
    }
    this.isExportConfirmOpen.set(true);
  }

  confirmExportWeeklyScheduleExcel(): void {
    const rows = this.scheduleRows();
    if (rows.length === 0) {
      this.isExportConfirmOpen.set(false);
      return;
    }

    this.isExporting.set(true);
    performExportWeeklyExcel({
      employeeApi: this.employeeApi,
      toast: this.toastService,
      rows,
      days: this.weekDaysMeta(),
      weekStart: this.weekStart(),
      weekRangeLabel: this.weekRangeLabel(),
      onDone: () => {
        this.isExporting.set(false);
        this.isExportConfirmOpen.set(false);
      },
    });
  }

  onImportFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';

    if (this.lockState.isWeekLocked()) {
      this.toastService.warning('Tuần này đã khóa ca, không thể nhập lịch từ Excel.');
      return;
    }
    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      this.toastService.warning('Vui lòng chọn tệp Excel (.xlsx).');
      return;
    }

    performParseImportExcel({
      file,
      employeeApi: this.employeeApi,
      toast: this.toastService,
      days: this.weekDaysMeta(),
      employees: this.employees(),
      templates: this.templates(),
      assignments: this.assignments(),
      onStart: () => this.isImporting.set(true),
      onParsed: (items, employeeCount) => {
        this.pendingImportItems.set(items);
        this.pendingImportEmployeeCount.set(employeeCount);
        this.isImportConfirmOpen.set(true);
      },
      onDone: () => this.isImporting.set(false),
    });
  }

  confirmImportScheduleExcel(): void {
    const items = this.pendingImportItems();
    if (items.length === 0) {
      this.isImportConfirmOpen.set(false);
      return;
    }
    performImportConfirm({
      items,
      templates: this.templates(),
      assignments: this.assignments(),
      shiftApi: this.shiftApi,
      toast: this.toastService,
      onStart: () => this.isImporting.set(true),
      onSuccess: () => {
        this.isImporting.set(false);
        this.isImportConfirmOpen.set(false);
        this.pendingImportItems.set([]);
        this.loadScheduleData();
      },
      onDone: () => {
        this.isImporting.set(false);
        this.isImportConfirmOpen.set(false);
      },
    });
  }

  // =========================================================================
  // SỰ KIỆN BẢNG LƯỚI & DRAWER PHÂN CA
  // =========================================================================
  onRowClick(row: GridRow): void {
    const code = String(row['code']);
    const current = this.selectedEmployeeCodes();
    this.selectedEmployeeCodes.set(
      current.includes(code) ? current.filter((c) => c !== code) : [...current, code]
    );
  }

  clearSelection(): void {
    this.selectedEmployeeCodes.set([]);
  }

  isAllSelected(): boolean {
    const rows = this.scheduleRows();
    if (rows.length === 0) return false;
    const selected = new Set(this.selectedEmployeeCodes());
    return rows.every((r) => selected.has(String(r['code'])));
  }

  toggleSelectAll(): void {
    if (this.isAllSelected()) {
      this.clearSelection();
    } else {
      this.selectedEmployeeCodes.set(this.scheduleRows().map((r) => String(r['code'])));
    }
  }

  onSortChange(sort: GridSort): void {
    this.sortBy.set(sort.key);
    this.sortOrder.set(sort.order);
  }

  getEmployeeShiftCodeOnDate(employeeId: string, isoDate: string): string {
    return this.findActiveAssignment(employeeId, isoDate)?.shiftCode ?? '';
  }

  onSelectShiftForDay(emp: Employee, isoDate: string, shiftCode: string): void {
    this.saveOrRemoveSingleAssignment(emp, isoDate, shiftCode, {
      removeMsg: `Đã hủy ca ngày ${isoDate} của ${emp.fullName}`,
      saveMsg: (saved) => `Đã xếp ${saved.shiftCode} cho ${saved.employeeName} (${saved.date})`,
    });
  }

  private findActiveAssignment(employeeId: string, isoDate: string): ShiftAssignment | undefined {
    return this.assignments().find(
      (a) => a.employeeId === employeeId && a.date === isoDate && a.status !== 'cancelled'
    );
  }

  private saveOrRemoveSingleAssignment(
    emp: Employee,
    isoDate: string,
    shiftCode: string,
    opts: {
      removeMsg: string;
      saveMsg: (saved: ShiftAssignment) => string;
      onDone?: () => void;
    }
  ): void {
    performSingleShiftUpdate({
      shiftApi: this.shiftApi,
      toast: this.toastService,
      emp,
      isoDate,
      shiftCode,
      templates: this.templates(),
      existing: this.findActiveAssignment(emp.id, isoDate),
      removeMsg: opts.removeMsg,
      saveMsg: opts.saveMsg,
      onRemoved: (removedId) => this.assignments.update((list) => list.filter((a) => a.id !== removedId)),
      onSaved: (saved) =>
        this.assignments.update((list) => [
          ...list.filter((a) => !(a.employeeId === emp.id && a.date === isoDate)),
          saved,
        ]),
      onDone: opts.onDone,
    });
  }

  onSearchChange(kw: string): void {
    this.searchQuery.set(kw);
    this.empPage.set(1);
    this.hasMoreEmployees.set(true);
    performLoadEmployeesPage({
      employeeApi: this.employeeApi,
      branchId: this.branchService.selectedBranchId(),
      page: 1,
      pageSize: this.empPageSize,
      searchQuery: kw,
      onSuccess: (items, total) => {
        this.employees.set(items);
        this.hasMoreEmployees.set(items.length >= this.empPageSize && items.length < total);
      },
      onError: () => {},
    });
  }

  onScrollToBottom(): void {
    if (this.isLoading() || this.isLoadingMore() || !this.hasMoreEmployees()) return;
    this.isLoadingMore.set(true);
    const nextPage = this.empPage() + 1;
    performLoadEmployeesPage({
      employeeApi: this.employeeApi,
      branchId: this.branchService.selectedBranchId(),
      page: nextPage,
      pageSize: this.empPageSize,
      searchQuery: this.searchQuery(),
      onSuccess: (items, total) => {
        this.empPage.set(nextPage);
        const combined = [...this.employees(), ...items];
        this.employees.set(combined);
        this.hasMoreEmployees.set(items.length >= this.empPageSize && combined.length < total);
        this.isLoadingMore.set(false);
      },
      onError: () => this.isLoadingMore.set(false),
    });
  }

  applyBulkShiftAssignment(dayIso: string, shiftCode: string): void {
    if (this.lockState.isWeekLocked()) {
      this.toastService.warning('Lịch ca tuần này đã bị khóa, không thể xếp ca.');
      return;
    }

    const codes = new Set(this.selectedEmployeeCodes());
    const targets = this.employees().filter((e) => codes.has(e.code));
    if (targets.length === 0 || !dayIso) return;

    performBulkShiftUpdate({
      shiftApi: this.shiftApi,
      toast: this.toastService,
      targets,
      dayIso,
      shiftCode,
      templates: this.templates(),
      assignments: this.assignments(),
      onStart: () => this.isBulkAssigning.set(true),
      onRemovedAll: (targetEmpIds) => {
        this.assignments.update((list) =>
          list.filter((a) => !(targetEmpIds.has(a.employeeId) && a.date === dayIso))
        );
        this.clearSelection();
      },
      onSavedAll: (targetEmpIds, savedList) => {
        this.assignments.update((list) => [
          ...list.filter((a) => !(targetEmpIds.has(a.employeeId) && a.date === dayIso)),
          ...savedList,
        ]);
        this.clearSelection();
      },
      onDone: () => this.isBulkAssigning.set(false),
    });
  }

  onMonthYearInput(value: string): void {
    if (!value || !value.includes('-')) return;
    const [y, m] = value.split('-');
    if (y && m) {
      this.selectedYear.set(y);
      this.selectedMonth.set(m);
      const weeks = buildWeeksOfMonth(`${y}-${m}`);
      if (weeks.length > 0) {
        this.weekStart.set(weeks[0].value);
        this.loadScheduleData();
      }
    }
  }

  onBranchFilterChange(branchId: string): void {
    this.branchService.selectBranch(branchId);
  }

  refreshTab(): void {
    const [year, month] = getCurrentYearMonth().split('-');
    this.searchQuery.set('');
    this.selectedMonth.set(month);
    this.selectedYear.set(year);
    this.weekStart.set(getCurrentWeekMondayIso());
    this.selectedEmployeeCodes.set([]);
    this.loadScheduleData();
    this.toastService.success('Đã làm mới bảng lịch phân ca tuần!');
  }
}