import { computed, signal } from '@angular/core';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { HrmLockConfirmPayload } from '../../../components/hrm_lock_modal/hrm_lock_modal';
import { HrmEmployeeApi, getPositionLevel } from '../../../services/hrm_employee_api';
import { HrmShiftApi, ShiftScheduleWeekStatus } from '../../../services/hrm_shift_api';
import {
  performLockWeekRequest,
  performUnlockWeekRequest,
  resolveNumericBranchId,
} from './shift_schedule_io';

/**
 * Quản lý trạng thái và thao tác Khóa / Mở khóa lịch phân ca tuần (Cấp 1).
 */
export class ShiftScheduleLockState {
  readonly weekStatus = signal<ShiftScheduleWeekStatus | null>(null);
  readonly isWeekLocked = computed(() => this.weekStatus()?.isLocked ?? false);
  readonly isCheckingWeekStatus = signal(false);
  readonly isLockingWeek = signal(false);
  readonly isUnlockingWeek = signal(false);
  readonly isLockWeekConfirmOpen = signal(false);
  readonly isUnlockWeekConfirmOpen = signal(false);
  readonly lockWeekError = signal('');
  readonly unlockWeekError = signal('');

  readonly canLockOrUnlockWeek = computed(() => {
    const user = this.deps.adminSession.user();
    if (!user) return false;
    return getPositionLevel(user.role || '') >= 3;
  });

  constructor(
    private readonly deps: {
      adminSession: AdminSession;
      branchService: AdminBranchService;
      shiftApi: HrmShiftApi;
      employeeApi: HrmEmployeeApi;
      toastService: AdminToastService;
      weekStart: () => string;
      weekRangeLabel: () => string;
    },
  ) {}

  loadWeekStatus(): void {
    const branchId = resolveNumericBranchId(
      this.deps.branchService.selectedBranchId(),
      this.deps.employeeApi,
      1,
    );
    this.isCheckingWeekStatus.set(true);
    this.deps.shiftApi.getShiftScheduleWeekStatus(branchId, this.deps.weekStart()).subscribe({
      next: (status) => {
        this.weekStatus.set(status);
        this.isCheckingWeekStatus.set(false);
      },
      error: () => this.isCheckingWeekStatus.set(false),
    });
  }

  openLockConfirm(): void {
    if (!this.canLockOrUnlockWeek()) {
      this.deps.toastService.warning('Bạn không có quyền khóa lịch ca tuần.');
      return;
    }
    if (this.isWeekLocked() || this.isLockingWeek()) return;
    this.lockWeekError.set('');
    this.isLockWeekConfirmOpen.set(true);
  }

  openUnlockConfirm(): void {
    if (!this.canLockOrUnlockWeek()) {
      this.deps.toastService.warning(
        'Chỉ Quản lý cửa hàng, Nhân sự hoặc Quản trị viên mới có quyền mở khóa ca tuần.',
      );
      return;
    }
    if (!this.isWeekLocked() || this.isUnlockingWeek()) return;
    this.unlockWeekError.set('');
    this.isUnlockWeekConfirmOpen.set(true);
  }

  executeLock(payload: HrmLockConfirmPayload): void {
    performLockWeekRequest({
      shiftApi: this.deps.shiftApi,
      employeeApi: this.deps.employeeApi,
      toast: this.deps.toastService,
      rawBranch: this.deps.branchService.selectedBranchId(),
      weekStart: this.deps.weekStart(),
      weekRangeLabel: this.deps.weekRangeLabel(),
      lockedBy: this.deps.adminSession.user()?.name || 'manager',
      payload,
      onStart: () => {
        this.isLockingWeek.set(true);
        this.lockWeekError.set('');
      },
      onSuccess: () => {
        this.isLockingWeek.set(false);
        this.isLockWeekConfirmOpen.set(false);
        this.loadWeekStatus();
      },
      onError: (msg) => {
        this.isLockingWeek.set(false);
        this.lockWeekError.set(msg);
      },
    });
  }

  executeUnlock(payload: HrmLockConfirmPayload): void {
    performUnlockWeekRequest({
      shiftApi: this.deps.shiftApi,
      employeeApi: this.deps.employeeApi,
      toast: this.deps.toastService,
      rawBranch: this.deps.branchService.selectedBranchId(),
      weekStart: this.deps.weekStart(),
      weekRangeLabel: this.deps.weekRangeLabel(),
      unlockedBy: this.deps.adminSession.user()?.name || 'manager',
      payload,
      onStart: () => {
        this.isUnlockingWeek.set(true);
        this.unlockWeekError.set('');
      },
      onSuccess: () => {
        this.isUnlockingWeek.set(false);
        this.isUnlockWeekConfirmOpen.set(false);
        this.loadWeekStatus();
      },
      onError: (msg) => {
        this.isUnlockingWeek.set(false);
        this.unlockWeekError.set(msg);
      },
    });
  }
}
