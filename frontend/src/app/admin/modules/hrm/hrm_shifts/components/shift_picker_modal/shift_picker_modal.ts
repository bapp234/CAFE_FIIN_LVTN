import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideCalendar, LucideCheck, LucideClock, LucideX } from '@lucide/angular';
import { Employee } from '../../../models/employee';
import { ShiftTemplate } from '../../../models/shift';
import { WeekDayMeta } from '../../tabs/shift_schedule/shift_schedule_helpers';

@Component({
  selector: 'app-shift-picker-modal',
  templateUrl: './shift_picker_modal.html',
  styleUrl: './shift_picker_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LucideCalendar, LucideCheck, LucideClock, LucideX],
})
export class ShiftPickerModalComponent {
  readonly isOpen = input<boolean>(false);
  readonly employee = input<Employee | null>(null);
  readonly day = input<WeekDayMeta | null>(null);
  readonly year = input<string>('');
  readonly templates = input<ShiftTemplate[]>([]);
  readonly currentShiftCode = input<string>('');

  readonly selectShift = output<string>();
  readonly closed = output<void>();
}
