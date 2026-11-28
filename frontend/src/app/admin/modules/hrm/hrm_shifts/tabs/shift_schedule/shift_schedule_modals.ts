import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';
import { HrmLockConfirmPayload, HrmLockModalComponent } from '../../../components/hrm_lock_modal/hrm_lock_modal';
import { ShiftPickerModalComponent } from '../../components/shift_picker_modal/shift_picker_modal';
import { ShiftAssignDrawerComponent } from '../../components/shift_assign_drawer/shift_assign_drawer';
import { WeekDayMeta } from './shift_schedule_helpers';

@Component({
  selector: 'app-shift-schedule-modals',
  templateUrl: './shift_schedule_modals.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminModal, HrmLockModalComponent, ShiftPickerModalComponent, ShiftAssignDrawerComponent],
})
export class ShiftScheduleModalsComponent {
  readonly weekRangeLabel = input<string>('');
  readonly selectedYear = input<string>('');
  readonly weekDays = input<WeekDayMeta[]>([]);
  readonly templates = input<ShiftTemplate[]>([]);
  readonly assignments = input<ShiftAssignment[]>([]);
  readonly scheduleRowCount = input<number>(0);

  readonly isLockWeekConfirmOpen = input<boolean>(false);
  readonly isLockingWeek = input<boolean>(false);
  readonly lockWeekError = input<string>('');

  readonly isUnlockWeekConfirmOpen = input<boolean>(false);
  readonly isUnlockingWeek = input<boolean>(false);
  readonly unlockWeekError = input<string>('');

  readonly isShiftPickerOpen = input<boolean>(false);
  readonly pickingEmployee = input<Employee | null>(null);
  readonly pickingDay = input<WeekDayMeta | null>(null);
  readonly currentShiftCode = input<string>('');

  readonly isAssignDrawerOpen = input<boolean>(false);
  readonly editingEmployee = input<Employee | null>(null);

  readonly isExportConfirmOpen = input<boolean>(false);
  readonly isExporting = input<boolean>(false);

  readonly isImportConfirmOpen = input<boolean>(false);
  readonly isImporting = input<boolean>(false);
  readonly pendingImportCount = input<number>(0);
  readonly pendingImportEmployeeCount = input<number>(0);

  readonly confirmLockWeek = output<HrmLockConfirmPayload>();
  readonly cancelLockWeek = output<void>();
  readonly confirmUnlockWeek = output<HrmLockConfirmPayload>();
  readonly cancelUnlockWeek = output<void>();
  readonly selectShiftForPicking = output<string>();
  readonly closeShiftPicker = output<void>();
  readonly selectShiftForDay = output<{ employee: Employee; isoDate: string; shiftCode: string }>();
  readonly closeAssignDrawer = output<void>();
  readonly confirmExportExcel = output<void>();
  readonly cancelExportExcel = output<void>();
  readonly confirmImportExcel = output<void>();
  readonly cancelImportExcel = output<void>();
}
