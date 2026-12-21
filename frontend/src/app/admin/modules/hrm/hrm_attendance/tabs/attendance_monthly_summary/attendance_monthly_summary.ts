import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideDownload,
  LucideLock,
  LucideRotateCcw,
  LucideUnlock,
} from '@lucide/angular';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import {
  AttendanceMonthlySummaryItem,
  AttendancePeriodStatus,
  HrmEmployeeApi,
} from '../../../services/hrm_employee_api';
import { HrmAttendanceOpsApi } from '../../../services/hrm_attendance_ops_api';
import {
  HrmLockConfirmPayload,
  HrmLockModalComponent,
} from '../../../components/hrm_lock_modal/hrm_lock_modal';
import {
  ATTENDANCE_MONTH_OPTIONS,
  ATTENDANCE_YEAR_OPTIONS,
  MONTHLY_SUMMARY_COLUMNS,
  buildMonthlySummaryExportPayload,
  buildMonthlySummaryRows,
} from './attendance_monthly_summary_helpers';

@Component({
  selector: 'app-attendance-monthly-summary',
  templateUrl: './attendance_monthly_summary.html',
  styleUrl: './attendance_monthly_summary.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideDownload,
    LucideLock,
    LucideRotateCcw,
    LucideUnlock,
    AdminModal,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminMobileCardListComponent,
    AdminSelectionBarComponent,
    AdminComboBoxComponent,
    AdminGridTableComponent,
    HrmLockModalComponent,
  ],
})
export class AttendanceMonthlySummary {
  readonly branchService = inject(AdminBranchService);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly attendanceOpsApi = inject(HrmAttendanceOpsApi);
  private readonly toastService = inject(AdminToastService);
  private readonly session = inject(AdminSession);
  private readonly router = inject(Router);

  // ---- Bộ lọc ----
  readonly searchQuery = signal('');
  readonly selectedMonth = signal('11');
  readonly selectedYear = signal('2026');
  readonly selectedMonthYear = computed(() => `${this.selectedYear()}-${this.selectedMonth()}`);
  readonly isLoading = signal(false);

  // ---- Dữ liệu & Lựa chọn ----
  readonly summaryItems = signal<AttendanceMonthlySummaryItem[]>([]);
  readonly selectedEmployeeCodes = signal<string[]>([]);

  // ---- Xuất Excel ----
  readonly isExporting = signal(false);
  readonly isExportConfirmOpen = signal(false);

  // ---- Trạng thái Khóa kỳ công 3 Cấp ----
  readonly periodStatus = signal<AttendancePeriodStatus | null>(null);
  readonly isPeriodLocked = computed(() => this.periodStatus()?.isLocked ?? false);
  readonly isCheckingStatus = signal(false);

  // ---- Modal & Action Khóa kỳ công ----
  readonly isLockConfirmOpen = signal(false);
  readonly isLocking = signal(false);
  readonly lockError = signal('');

  // ---- Modal & Action Mở khóa kỳ công ----
  readonly isUnlockModalOpen = signal(false);
  readonly isUnlocking = signal(false);
  readonly unlockError = signal('');

  // ---- Bộ lọc Bottom Sheet trên Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftBranchId = signal('all');
  readonly draftMonth = signal('11');
  readonly draftYear = signal('2026');
  readonly activeMobileFilterCount = computed(() =>
    this.branchService.selectedBranchId() !== 'all' ? 1 : 0
  );

  openMobileFilter(): void {
    this.draftBranchId.set(this.branchService.selectedBranchId());
    this.draftMonth.set(this.selectedMonth());
    this.draftYear.set(this.selectedYear());
    this.isMobileFilterOpen.set(true);
  }

  resetMobileFilterDraft(): void {
    this.draftBranchId.set('all');
    this.draftMonth.set('11');
    this.draftYear.set('2026');
  }

  applyMobileFilter(): void {
    this.branchService.selectBranch(this.draftBranchId());
    this.selectedMonth.set(this.draftMonth());
    this.selectedYear.set(this.draftYear());
    this.isMobileFilterOpen.set(false);
  }

  isRowSelected(row: GridRow): boolean {
    return this.selectedEmployeeCodes().includes(String(row['code']));
  }

  getRowTotalOt(row: GridRow): number {
    const sum =
      Number(row['otNormalHours'] || 0) +
      Number(row['otWeekendHours'] || 0) +
      Number(row['otHolidayHours'] || 0);
    return Math.round(sum * 100) / 100;
  }

  // ---- Tùy chọn Combobox ----
  readonly branchOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả chi nhánh' },
    ...this.branchService.branches().map((b) => ({ value: String(b.id), label: b.name })),
  ]);

  readonly monthOptions: ComboOption[] = ATTENDANCE_MONTH_OPTIONS;
  readonly yearOptions: ComboOption[] = ATTENDANCE_YEAR_OPTIONS;
  readonly monthlySummaryColumns: GridColumn[] = MONTHLY_SUMMARY_COLUMNS;

  readonly monthlySummaryRows = computed<GridRow[]>(() =>
    buildMonthlySummaryRows(this.summaryItems(), this.searchQuery())
  );

  constructor() {
    effect(() => {
      this.branchService.selectedBranchId();
      this.selectedMonth();
      this.selectedYear();
      untracked(() => {
        this.loadMonthlySummary();
        this.loadPeriodStatus();
      });
    });
  }

  loadMonthlySummary(): void {
    this.isLoading.set(true);
    const branchId = this.branchService.selectedBranchId();
    const periodMonth = this.selectedMonthYear();

    this.attendanceOpsApi
      .getAttendanceMonthlySummary(periodMonth, branchId)
      .subscribe({
        next: (items) => {
          this.summaryItems.set(items);
          this.isLoading.set(false);
        },
        error: (err: Error) => {
          this.summaryItems.set([]);
          this.isLoading.set(false);
          this.toastService.error(err.message || 'Không thể tải bảng tổng hợp công tháng.');
        },
      });
  }

  loadPeriodStatus(): void {
    this.isCheckingStatus.set(true);
    const rawBranch = this.branchService.selectedBranchId();
    const branchId = rawBranch === 'all' ? null : this.employeeApi.normalizeBranchId(rawBranch);
    const periodMonth = this.selectedMonthYear();

    this.attendanceOpsApi.getAttendancePeriodStatus(branchId, periodMonth).subscribe({
      next: (status) => {
        this.periodStatus.set(status);
        this.isCheckingStatus.set(false);
      },
      error: () => {
        this.isCheckingStatus.set(false);
      },
    });
  }

  openLockConfirm(): void {
    if (this.isPeriodLocked() || this.isLocking()) return;
    this.lockError.set('');
    this.isLockConfirmOpen.set(true);
  }

  executeLockPeriod(payload: HrmLockConfirmPayload): void {
    const rawBranch = this.branchService.selectedBranchId();
    const branchId = rawBranch === 'all' ? 0 : (this.employeeApi.normalizeBranchId(rawBranch) ?? 0);
    const periodMonth = this.selectedMonthYear();

    const lockedBy = this.session.user()?.name || 'Quản trị viên';

    this.isLocking.set(true);
    this.lockError.set('');
    this.attendanceOpsApi
      .lockAttendancePeriod({
        branchId,
        periodMonth,
        lockedBy,
        password: payload.password,
      })
      .subscribe({
        next: () => {
          this.isLocking.set(false);
          this.isLockConfirmOpen.set(false);
          this.toastService.success(`Đã chốt và khóa bảng công tháng ${periodMonth}!`);
          this.loadPeriodStatus();
        },
        error: (err: Error) => {
          this.isLocking.set(false);
          this.lockError.set(err.message || 'Không thể khóa bảng công.');
        },
      });
  }

  openUnlockModal(): void {
    if (!this.isPeriodLocked() || this.isUnlocking()) return;
    this.unlockError.set('');
    this.isUnlockModalOpen.set(true);
  }

  closeUnlockModal(): void {
    if (this.isUnlocking()) return;
    this.isUnlockModalOpen.set(false);
    this.unlockError.set('');
  }

  executeUnlockPeriod(payload: HrmLockConfirmPayload): void {
    const rawBranch = this.branchService.selectedBranchId();
    const branchId = rawBranch === 'all' ? 0 : (this.employeeApi.normalizeBranchId(rawBranch) ?? 0);
    const periodMonth = this.selectedMonthYear();

    const unlockedBy = this.session.user()?.name || 'Quản trị viên';

    this.isUnlocking.set(true);
    this.unlockError.set('');

    this.attendanceOpsApi
      .unlockAttendancePeriod({
        branchId,
        periodMonth,
        unlockPassword: payload.password,
        unlockReason: payload.reason,
        unlockedBy,
      })
      .subscribe({
        next: () => {
          this.isUnlocking.set(false);
          this.isUnlockModalOpen.set(false);
          this.toastService.success(`Đã mở khóa bảng công tháng ${periodMonth}!`);
          this.loadPeriodStatus();
        },
        error: (err: Error) => {
          this.isUnlocking.set(false);
          this.unlockError.set(err.message || 'Mở khóa thất bại.');
        },
      });
  }

  onRowClick(row: GridRow): void {
    const code = String(row['code']);
    const current = this.selectedEmployeeCodes();
    if (current.includes(code)) {
      this.selectedEmployeeCodes.set(current.filter((c) => c !== code));
    } else {
      this.selectedEmployeeCodes.set([...current, code]);
    }
  }

  clearSelection(): void {
    this.selectedEmployeeCodes.set([]);
  }

  isAllSelected(): boolean {
    const rows = this.monthlySummaryRows();
    if (rows.length === 0) return false;
    const selected = new Set(this.selectedEmployeeCodes());
    return rows.every((r) => selected.has(String(r['code'])));
  }

  toggleSelectAll(): void {
    if (this.isAllSelected()) {
      this.clearSelection();
    } else {
      this.selectedEmployeeCodes.set(this.monthlySummaryRows().map((r) => String(r['code'])));
    }
  }

  onSearchChange(kw: string): void {
    this.searchQuery.set(kw);
  }

  onBranchFilterChange(branchId: string): void {
    this.branchService.selectBranch(branchId);
  }

  onMonthChange(m: string): void {
    this.selectedMonth.set(m);
    this.loadMonthlySummary();
  }

  onYearChange(y: string): void {
    this.selectedYear.set(y);
    this.loadMonthlySummary();
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedMonth.set('11');
    this.selectedYear.set('2026');
    this.selectedEmployeeCodes.set([]);
    this.loadMonthlySummary();
    this.loadPeriodStatus();
    this.toastService.success('Đã làm mới bảng công tổng hợp theo tháng!');
  }

  viewPersonalTimesheet(row: GridRow): void {
    const empCode = String(row['code']);
    void this.router.navigate(['/admin/hrm/cham-cong/cong-ca-nhan'], {
      queryParams: {
        emp: empCode,
        month: this.selectedMonth(),
        year: this.selectedYear(),
      },
    });
  }

  openExportConfirm(): void {
    if (this.isExporting()) return;
    this.isExportConfirmOpen.set(true);
  }

  executeExportExcel(): void {
    this.isExportConfirmOpen.set(false);
    const selected = this.selectedEmployeeCodes();
    const rows =
      selected.length > 0
        ? this.monthlySummaryRows().filter((r) => selected.includes(String(r['code'])))
        : this.monthlySummaryRows();

    if (rows.length === 0) {
      this.toastService.warning('Không có dữ liệu tổng hợp công tháng để xuất Excel.');
      return;
    }

    const payload = buildMonthlySummaryExportPayload(rows, this.selectedMonthYear());
    this.isExporting.set(true);
    this.employeeApi
      .exportStandardExcel(payload)
      .subscribe({
        next: (blob) => {
          this.isExporting.set(false);
          this.employeeApi.downloadExcelBlob(blob, payload.fileName);
          this.toastService.success(`Đã xuất báo cáo tổng hợp công ${rows.length} nhân sự ra tệp Excel!`);
        },
        error: () => {
          this.isExporting.set(false);
          this.toastService.error('Không thể xuất tệp Excel tổng hợp công tháng.');
        },
      });
  }
}