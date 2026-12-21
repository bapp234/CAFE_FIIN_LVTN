import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  LucideCalendar,
  LucideCalendarCheck,
  LucideChevronDown,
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
import { getCurrentWeekMondayIso } from '../../../utils/hrm_date_helpers';
import { buildWeeksOfMonth } from './shift_schedule_helpers';

@Component({
  selector: 'app-shift-schedule-toolbar',
  templateUrl: './shift_schedule_toolbar.html',
  styleUrl: './shift_schedule.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LucideCalendar,
    LucideCalendarCheck,
    LucideChevronDown,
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
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  readonly weekTriggerRef = viewChild<ElementRef<HTMLButtonElement>>('weekTriggerBtn');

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

  // ---- Popover chọn Tháng / Tuần liền mạch (Mẫu A) ----
  readonly isWeekPopoverOpen = signal(false);
  readonly popoverMonthYear = signal('');
  readonly popoverStyle = signal<{ top: string; left: string; minWidth: string }>({
    top: '0px',
    left: '0px',
    minWidth: '240px',
  });

  readonly currentWeekDisplayLabel = computed<string>(() => {
    const start = this.weekStart();
    const matched = this.weekOptions().find((w) => w.value === start);
    const year = (this.selectedMonthYear() || start || '').slice(0, 4);
    if (matched) {
      // VD: "T4 (21/12–27/12)" -> "Tuần 4 · 21/12–27/12/2026"
      const m = /^T(\d+)\s*\((.+)\)$/.exec(matched.label.trim());
      if (m) {
        return `Tuần ${m[1]} · ${m[2]}${year ? '/' + year : ''}`;
      }
      return matched.label;
    }
    return start || 'Chọn tuần';
  });

  readonly popoverMonthLabel = computed<string>(() => {
    const ym = this.popoverMonthYear() || this.selectedMonthYear();
    const [y, m] = (ym || '').split('-');
    return y && m ? `Tháng ${m} / ${y}` : 'Chọn tháng';
  });

  readonly popoverWeeks = computed<ComboOption[]>(() => {
    const ym = this.popoverMonthYear() || this.selectedMonthYear();
    return ym ? buildWeeksOfMonth(ym) : this.weekOptions();
  });

  toggleWeekPopover(event: MouseEvent): void {
    event.stopPropagation();
    if (this.isWeekPopoverOpen()) {
      this.isWeekPopoverOpen.set(false);
      return;
    }
    this.popoverMonthYear.set(this.selectedMonthYear());
    this.updatePopoverPosition();
    this.isWeekPopoverOpen.set(true);
  }

  private updatePopoverPosition(): void {
    const btn = this.weekTriggerRef()?.nativeElement;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popWidth = Math.max(256, rect.width + 64);
    const left = Math.min(Math.max(8, rect.left - 32), Math.max(8, window.innerWidth - popWidth - 8));
    this.popoverStyle.set({
      top: `${rect.bottom + 6}px`,
      left: `${left}px`,
      minWidth: `${Math.min(popWidth, window.innerWidth - 16)}px`,
    });
  }

  stepPopoverMonth(delta: number, event: MouseEvent): void {
    event.stopPropagation();
    const ym = this.popoverMonthYear() || this.selectedMonthYear();
    const [yStr, mStr] = ym.split('-');
    const d = new Date(Number(yStr) || new Date().getFullYear(), (Number(mStr) || 1) - 1 + delta, 1);
    const nextYm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.popoverMonthYear.set(nextYm);
  }

  pickWeekFromPopover(mondayIso: string, event: MouseEvent): void {
    event.stopPropagation();
    this.isWeekPopoverOpen.set(false);
    this.weekSelectChange.emit(mondayIso);
  }

  jumpToCurrentWeek(event: MouseEvent): void {
    event.stopPropagation();
    this.isWeekPopoverOpen.set(false);
    this.weekSelectChange.emit(getCurrentWeekMondayIso());
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isWeekPopoverOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.isWeekPopoverOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isWeekPopoverOpen()) {
      this.isWeekPopoverOpen.set(false);
    }
  }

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
