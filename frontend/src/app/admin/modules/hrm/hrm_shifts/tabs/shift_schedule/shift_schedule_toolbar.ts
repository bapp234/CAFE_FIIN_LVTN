import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  LucideChevronLeft,
  LucideChevronRight,
  LucideDownload,
  LucideLock,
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
import { ShiftScheduleWeekStatus } from '../../../services/hrm_shift_api';

@Component({
  selector: 'app-shift-schedule-toolbar',
  templateUrl: './shift_schedule_toolbar.html',
  styleUrl: './shift_schedule.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LucideChevronLeft,
    LucideChevronRight,
    LucideDownload,
    LucideLock,
    LucideRotateCcw,
    LucideUnlock,
    LucideUpload,
    AdminButtonComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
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
}
