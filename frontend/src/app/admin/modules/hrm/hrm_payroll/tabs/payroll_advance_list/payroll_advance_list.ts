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
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideDownload,
  LucidePlus,
  LucideRotateCcw,
  LucideX,
} from '@lucide/angular';
import { AdminSession } from '../../../../../core/admin_session';
import { SortDirection } from '../../../../../shared/models/page';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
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
  GridSort,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { Employee } from '../../../models/employee';
import { AttendancePeriodStatus, HrmEmployeeApi } from '../../../services/hrm_employee_api';
import { HrmAttendanceOpsApi } from '../../../services/hrm_attendance_ops_api';
import {
  EmployeeMonthlyQuotaItem,
  HrmPayrollApi,
  SalaryAdvanceItem,
} from '../../../services/hrm_payroll_api';
import { getCurrentYearMonth } from '../../../utils/hrm_date_helpers';
import {
  ADVANCE_COLUMNS,
  ADVANCE_STATUS_FILTER_OPTIONS,
  AdvanceProcessAction,
  buildAdvanceExportPayload,
  buildAdvancePeriodOptions,
  getAdvanceProcessMessage,
  getAdvanceProcessTitle,
  mapAdvanceRows,
} from './payroll_advance_helpers';
import { AdvanceCreateDrawerComponent, AdvanceCreateFormValue } from '../../../../../shared/components/admin_advance_create_drawer/advance_create_drawer';

@Component({
  selector: 'app-payroll-advance-list',
  templateUrl: './payroll_advance_list.html',
  styleUrl: './payroll_advance_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAlertTriangle,
    LucideCheck,
    LucideDownload,
    LucidePlus,
    LucideRotateCcw,
    LucideX,
    AdvanceCreateDrawerComponent,
    AdminModal,
    AdminMobileCardListComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminGridTableComponent,
  ],
})
export class PayrollAdvanceList {
  readonly branchService = inject(AdminBranchService);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly attendanceOpsApi = inject(HrmAttendanceOpsApi);
  private readonly payrollApi = inject(HrmPayrollApi);
  private readonly session = inject(AdminSession);
  private readonly toastService = inject(AdminToastService);

  // ---- Bộ lọc & Sắp xếp ----
  readonly searchQuery = signal('');
  readonly selectedPeriod = signal(getCurrentYearMonth());
  readonly isExportConfirmOpen = signal(false);
  readonly isExporting = signal(false);
  readonly statusFilter = signal('all');
  readonly sortBy = signal('');
  readonly sortOrder = signal<SortDirection>('asc');
  readonly isLoading = signal(false);

  // ---- Dữ liệu thật từ DB ----
  readonly employees = signal<Employee[]>([]);
  readonly advances = signal<SalaryAdvanceItem[]>([]);
  readonly quotas = signal<EmployeeMonthlyQuotaItem[]>([]);
  readonly attendancePeriodStatus = signal<AttendancePeriodStatus | null>(null);
  readonly isAttendanceLocked = computed(() => this.attendancePeriodStatus()?.isLocked ?? false);

  // ---- Drawer lập phiếu tạm ứng (form nằm trong AdvanceCreateDrawerComponent) ----
  readonly isDrawerOpen = signal(false);
  readonly isSaving = signal(false);
  readonly drawerError = signal('');

  // ---- Modal xác nhận Duyệt / Từ chối / Xin hủy / Duyệt hủy ----
  readonly processingAction = signal<AdvanceProcessAction | null>(null);
  readonly targetAdvance = signal<SalaryAdvanceItem | null>(null);
  readonly decisionNote = signal('');
  readonly decisionError = signal('');
  readonly isProcessing = signal(false);

  readonly branchOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả chi nhánh' },
    ...this.branchService.branches().map((b) => ({ value: String(b.id), label: b.name })),
  ]);

  readonly periodOptions: ComboOption[] = buildAdvancePeriodOptions();
  readonly statusFilterOptions: ComboOption[] = ADVANCE_STATUS_FILTER_OPTIONS;
  readonly advanceColumns: GridColumn[] = ADVANCE_COLUMNS;

  readonly advanceRows = computed<GridRow[]>(() =>
    mapAdvanceRows(this.advances(), this.searchQuery(), this.statusFilter())
  );

  // ---- Bộ lọc Bottom Sheet Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftBranchFilter = signal('all');
  readonly draftPeriodFilter = signal(getCurrentYearMonth());
  readonly draftStatusFilter = signal('all');

  readonly activeMobileFilterCount = computed(() => {
    let count = 0;
    if (this.branchService.selectedBranchId() !== 'all') count++;
    if (this.statusFilter() !== 'all') count++;
    return count;
  });

  openMobileFilter(): void {
    this.draftBranchFilter.set(this.branchService.selectedBranchId());
    this.draftPeriodFilter.set(this.selectedPeriod());
    this.draftStatusFilter.set(this.statusFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftBranchFilter.set('all');
    this.draftStatusFilter.set('all');
  }

  applyMobileFilter(): void {
    const nextBranch = this.draftBranchFilter();
    const nextPeriod = this.draftPeriodFilter();
    this.statusFilter.set(this.draftStatusFilter());
    this.isMobileFilterOpen.set(false);
    const branchChanged = nextBranch !== this.branchService.selectedBranchId();
    const periodChanged = nextPeriod !== this.selectedPeriod();
    if (periodChanged) {
      this.selectedPeriod.set(nextPeriod);
    }
    if (branchChanged) {
      this.branchService.selectBranch(nextBranch);
    } else if (periodChanged) {
      this.loadAdvanceData();
    }
  }

  getStatusLabel(status: unknown): string {
    switch (String(status || '').toLowerCase()) {
      case 'pending':
        return 'Chờ duyệt';
      case 'cancel_pending':
        return 'Xin hủy đơn';
      case 'approved':
        return 'Đã chi tạm ứng';
      case 'deducted':
        return 'Đã khấu trừ';
      case 'cancelled':
        return 'Đã hủy đơn';
      case 'rejected':
        return 'Từ chối';
      default:
        return String(status || '—');
    }
  }

  constructor() {
    effect(() => {
      this.branchService.selectedBranchId();
      untracked(() => {
        this.loadEmployees();
        this.loadAdvanceData();
      });
    });
  }

  private getCurrentActorName(): string {
    return this.session.user()?.name || 'Quản lý';
  }

  loadEmployees(): void {
    const branchId = this.branchService.selectedBranchId();
    this.employeeApi
      .getEmployees({ page: 1, size: 200, branchId, status: 'working' })
      .subscribe({
        next: (res) => this.employees.set(res.items),
        error: () => {},
      });
  }

  loadAdvanceData(): void {
    this.isLoading.set(true);
    const branchId = this.branchService.selectedBranchId();
    const period = this.selectedPeriod();

    const branchIdNum = branchId === 'all' ? null : this.employeeApi.normalizeBranchId(branchId);
    this.attendanceOpsApi.getAttendancePeriodStatus(branchIdNum, period).subscribe({
      next: (st) => this.attendancePeriodStatus.set(st),
      error: () => this.attendancePeriodStatus.set(null),
    });

    this.payrollApi.getEmployeeMonthlyQuotas(period, branchId).subscribe({
      next: (list) => this.quotas.set(list),
      error: () => this.quotas.set([]),
    });

    this.payrollApi.getSalaryAdvances(period, branchId).subscribe({
      next: (items) => {
        this.advances.set(items);
        this.isLoading.set(false);
      },
      error: (err: Error) => {
        this.isLoading.set(false);
        this.toastService.error(err.message || 'Không thể tải danh sách tạm ứng lương.');
      },
    });
  }

  onSearchChange(kw: string): void {
    this.searchQuery.set(kw);
  }

  onBranchFilterChange(branchId: string): void {
    this.branchService.selectBranch(branchId);
  }

  onPeriodChange(p: string): void {
    this.selectedPeriod.set(p);
    this.loadAdvanceData();
  }

  onStatusFilterChange(st: string): void {
    this.statusFilter.set(st);
  }

  onSortChange(sort: GridSort): void {
    this.sortBy.set(sort.key);
    this.sortOrder.set(sort.order);
  }

  refreshTab(): void {
    if (this.isLoading()) return;
    this.searchQuery.set('');
    this.statusFilter.set('all');
    this.loadEmployees();
    this.loadAdvanceData();
    this.toastService.success('Đã làm mới danh sách tạm ứng lương!');
  }

  // =========================================================================
  // DRAWER TẠO PHIẾU TẠM ỨNG (NỐI API + DATABASE)
  // =========================================================================
  openCreateAdvanceDrawer(): void {
    this.drawerError.set('');
    this.isDrawerOpen.set(true);
  }

  closeCreateDrawer(): void {
    if (this.isSaving()) return;
    this.isDrawerOpen.set(false);
  }

  onAdvanceSaved(value: AdvanceCreateFormValue): void {
    if (this.isSaving()) return;

    this.isSaving.set(true);
    this.drawerError.set('');

    this.payrollApi
      .createSalaryAdvance({
        ...value,
        periodMonth: this.selectedPeriod(),
        createdBy: this.getCurrentActorName(),
      })
      .subscribe({
        next: (res) => {
          this.isSaving.set(false);
          this.isDrawerOpen.set(false);
          this.toastService.success(`Đã tạo phiếu tạm ứng ${res.advanceCode} thành công!`);
          this.loadAdvanceData();
        },
        error: (err: Error) => {
          this.isSaving.set(false);
          this.drawerError.set(err.message || 'Không thể lưu phiếu tạm ứng lương.');
        },
      });
  }

  // =========================================================================
  // PHÊ DUYỆT / TỪ CHỐI / XIN HỦY / DUYỆT HỦY PHIẾU TẠM ỨNG (NỐI API + DATABASE)
  // =========================================================================
  canApproveAdvance(): boolean {
    if (this.isAttendanceLocked()) return false;
    return this.session.canApprove();
  }

  canRequestCancelAdvance(row: GridRow): boolean {
    if (this.isAttendanceLocked()) return false;
    return row['status'] === 'approved';
  }

  openProcessModal(row: GridRow, action: AdvanceProcessAction): void {
    const advanceId = Number(row['advanceId']);
    const item = this.advances().find((a) => a.advanceId === advanceId) ?? null;
    if (!item) return;

    this.targetAdvance.set(item);
    this.processingAction.set(action);
    this.decisionNote.set('');
    this.decisionError.set('');
  }

  closeProcessModal(): void {
    if (this.isProcessing()) return;
    this.processingAction.set(null);
    this.targetAdvance.set(null);
    this.decisionNote.set('');
    this.decisionError.set('');
  }

  getProcessModalTitle(): string {
    return getAdvanceProcessTitle(this.processingAction());
  }

  getProcessModalMessage(): string {
    return getAdvanceProcessMessage(this.processingAction(), this.targetAdvance());
  }

  confirmProcessAdvance(): void {
    if (this.isProcessing()) return;
    const item = this.targetAdvance();
    const action = this.processingAction();
    if (!item || !action) return;

    const note = this.decisionNote().trim();
    if ((action === 'reject' || action === 'request_cancel') && note.length < 3) {
      this.decisionError.set(
        action === 'request_cancel'
          ? 'Vui lòng nhập lý do xin hủy phiếu tạm ứng (tối thiểu 3 ký tự).'
          : 'Vui lòng nhập lý do từ chối phiếu tạm ứng (tối thiểu 3 ký tự).'
      );
      return;
    }

    this.isProcessing.set(true);
    this.decisionError.set('');

    this.payrollApi
      .processSalaryAdvance(item.advanceId, {
        action,
        approverName: this.getCurrentActorName(),
        note: note || undefined,
      })
      .subscribe({
        next: () => {
          this.isProcessing.set(false);
          this.processingAction.set(null);
          this.targetAdvance.set(null);
          const msgMap: Record<string, string> = {
            approve: `Đã phê duyệt phiếu tạm ứng ${item.advanceCode}!`,
            reject: `Đã từ chối phiếu tạm ứng ${item.advanceCode}.`,
            request_cancel: `Đã gửi yêu cầu xin hủy phiếu ${item.advanceCode} lên cấp duyệt!`,
            approve_cancel: `Đã chấp thuận hủy phiếu tạm ứng ${item.advanceCode}!`,
            reject_cancel: `Đã từ chối yêu cầu hủy, giữ nguyên hiệu lực phiếu ${item.advanceCode}.`,
          };
          this.toastService.success(msgMap[action] || 'Cập nhật phiếu tạm ứng thành công.');
          this.loadAdvanceData();
        },
        error: (err: Error) => {
          this.isProcessing.set(false);
          this.decisionError.set(err.message || 'Không thể xử lý phiếu tạm ứng.');
        },
      });
  }

  getProcessedTooltip(row: GridRow): string {
    const by = row['approvedBy'] ? `Bởi: ${row['approvedBy']}` : '';
    const note = row['decisionNote'] ? `Ghi chú: ${row['decisionNote']}` : '';
    return [by, note].filter(Boolean).join(' • ');
  }

  // =========================================================================
  // XUẤT EXCEL
  // =========================================================================
  openExportConfirm(): void {
    if (this.advanceRows().length === 0) {
      this.toastService.warning('Không có dữ liệu tạm ứng lương để xuất Excel.');
      return;
    }
    this.isExportConfirmOpen.set(true);
  }

  confirmExportAdvancesExcel(): void {
    const rows = this.advanceRows();
    if (rows.length === 0) {
      this.isExportConfirmOpen.set(false);
      return;
    }

    const payload = buildAdvanceExportPayload(rows, this.selectedPeriod());
    this.isExporting.set(true);
    this.employeeApi
      .exportStandardExcel(payload)
      .subscribe({
        next: (blob) => {
          this.isExporting.set(false);
          this.isExportConfirmOpen.set(false);
          this.employeeApi.downloadExcelBlob(blob, payload.fileName);
          this.toastService.success(`Đã xuất ${rows.length} phiếu tạm ứng lương ra tệp Excel!`);
        },
        error: () => {
          this.isExporting.set(false);
          this.toastService.error('Không thể xuất tệp Excel tạm ứng lương. Vui lòng thử lại.');
        },
      });
  }
}
