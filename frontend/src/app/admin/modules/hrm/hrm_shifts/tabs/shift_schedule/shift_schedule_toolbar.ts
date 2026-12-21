import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  LucideCalendarCheck,
  LucideChevronLeft,
  LucideChevronRight,
  LucideDownload,
  LucideLock,
  LucideRefreshCw,
  LucideRotateCcw,
  LucideUnlock,
  LucideUpload,
} from '@lucide/angular';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { ShiftScheduleWeekStatus } from '../../../services/hrm_shift_api';

@Component({
  selector: 'app-shift-schedule-toolbar',
  templateUrl: './shift_schedule_toolbar.html',
  styleUrl: './shift_schedule.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LucideCalendarCheck,
    LucideChevronLeft,
    LucideChevronRight,
    LucideDownload,
    LucideLock,
    LucideRefreshCw,
    LucideRotateCcw,
    LucideUnlock,
    LucideUpload,
    AdminButtonComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminModal,
  ],
})
export class ShiftScheduleToolbarComponent {
  readonly branchOptions = input<ComboOption[]>([]);
  readonly selectedBranchId = input<string>('all');
  readonly selectedMonthYear = input<string>('');
  readonly weekOptions = input<ComboOption[]>([]);
  readonly weekStart = input<string>('');
  readonly isLoading = input<boolean>(false);
  readonly isAllSelected = input<boolean>(false);
  readonly canLockOrUnlockWeek = input<boolean>(false);
  readonly isWeekLocked = input<boolean>(false);
  readonly weekStatus = input<ShiftScheduleWeekStatus | null>(null);
  readonly isLockingWeek = input<boolean>(false);
  readonly isUnlockingWeek = input<boolean>(false);
  readonly isImporting = input<boolean>(false);
  readonly isStaffMode = input<boolean>(false);
  readonly isFixedOfficeStaff = input<boolean>(false);
  readonly scheduleMode = input<'rotating' | 'fixed'>('rotating');
  readonly isApplyingMonth = input<boolean>(false);
  readonly isSyncingFixed = input<boolean>(false);
  readonly fixedOfficeCount = input<number>(0);

  readonly isMobileFilterOpen = signal(false);
  readonly draftBranchId = signal('all');
  readonly activeMobileBranchFilterCount = computed(() => this.selectedBranchId() === 'all' ? 0 : 1);

  /** Danh sách Tháng/Năm tiếng Việt chuẩn hệ thống (3 năm quanh năm đang chọn) thay cho input[type="month"] tiếng Anh. */
  readonly monthYearOptions = computed<ComboOption[]>(() => {
    const raw = this.selectedMonthYear();
    const parsedYear = Number(raw?.split('-')[0]);
    const centerYear = Number.isFinite(parsedYear) && parsedYear >= 2020 ? parsedYear : new Date().getFullYear();
    const options: ComboOption[] = [];
    for (let y = centerYear - 1; y <= centerYear + 1; y++) {
      for (let m = 1; m <= 12; m++) {
        const mm = String(m).padStart(2, '0');
        options.push({ value: `${y}-${mm}`, label: `Tháng ${mm}/${y}` });
      }
    }
    return options;
  });

  openMobileFilter(): void {
    this.draftBranchId.set(this.selectedBranchId());
    this.isMobileFilterOpen.set(true);
  }

  cancelMobileFilter(): void {
    this.draftBranchId.set(this.selectedBranchId());
    this.isMobileFilterOpen.set(false);
  }

  applyMobileFilter(): void {
    this.branchFilterChange.emit(this.draftBranchId());
    this.isMobileFilterOpen.set(false);
  }

  readonly searchChange = output<string>();
  readonly branchFilterChange = output<string>();
  readonly monthYearInput = output<string>();
  readonly previousWeek = output<void>();
  readonly weekSelectChange = output<string>();
  readonly nextWeek = output<void>();
  readonly refresh = output<void>();
  readonly toggleSelectAll = output<void>();
  readonly lockWeekClick = output<void>();
  readonly unlockWeekClick = output<void>();
  readonly exportClick = output<void>();
  readonly importFileSelected = output<Event>();
  readonly scheduleModeChange = output<'rotating' | 'fixed'>();
  readonly applyMonthClick = output<void>();
  readonly syncFixedClick = output<void>();
}
