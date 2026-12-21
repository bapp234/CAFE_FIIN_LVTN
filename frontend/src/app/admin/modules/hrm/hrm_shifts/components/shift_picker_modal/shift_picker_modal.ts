import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideCalendar, LucideCheck, LucideClock } from '@lucide/angular';
import { Employee } from '../../../models/employee';
import { ShiftTemplate } from '../../../models/shift';
import { WeekDayMeta } from '../../tabs/shift_schedule/shift_schedule_helpers';

@Component({
  selector: 'app-shift-picker-modal',
  templateUrl: './shift_picker_modal.html',
  styleUrl: './shift_picker_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LucideCalendar, LucideCheck, LucideClock],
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

  /** Tự lọc đúng danh sách mẫu ca phù hợp với loại hợp đồng (Full-time vs Part-time), loại bỏ ca Hành chính cố định. */
  readonly filteredTemplates = computed<ShiftTemplate[]>(() => {
    const rotating = this.templates().filter((t) => t.shiftScope !== 'fixed_office');
    const emp = this.employee();
    if (!emp) return rotating;
    const isPartTime = (emp.contractType || '').toLowerCase() === 'part_time';
    const targetScope = isPartTime ? 'part_time' : 'full_time_branch';
    const matched = rotating.filter((t) => (t.shiftScope || 'full_time_branch') === targetScope);
    return matched.length > 0 ? matched : rotating;
  });
}
