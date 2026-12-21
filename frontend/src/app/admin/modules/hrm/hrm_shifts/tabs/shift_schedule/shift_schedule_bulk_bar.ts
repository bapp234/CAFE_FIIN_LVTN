import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideCheck } from '@lucide/angular';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { ShiftTemplate } from '../../../models/shift';
import { WeekDayMeta } from './shift_schedule_helpers';

@Component({
  selector: 'app-shift-schedule-bulk-bar',
  templateUrl: './shift_schedule_bulk_bar.html',
  styleUrl: './shift_schedule.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideCheck, AdminButtonComponent, AdminComboBoxComponent, AdminSelectionBarComponent],
})
export class ShiftScheduleBulkBarComponent {
  readonly selectedCount = input.required<number>();
  readonly totalRows = input.required<number>();
  readonly isAllSelected = input.required<boolean>();
  readonly isWeekLocked = input.required<boolean>();
  readonly isBulkAssigning = input.required<boolean>();
  readonly weekDays = input.required<WeekDayMeta[]>();
  readonly templates = input.required<ShiftTemplate[]>();

  readonly toggleSelectAll = output<void>();
  readonly clearSelection = output<void>();
  readonly applyBulk = output<{ dayIso: string; shiftCode: string }>();

  readonly bulkDayIso = signal<string>('');
  readonly bulkShiftCode = signal<string>('OFF');

  readonly bulkDayOptions = computed<ComboOption[]>(() =>
    this.weekDays().map((d) => ({
      value: d.iso,
      label: d.columnLabel,
    }))
  );

  readonly bulkShiftOptions = computed<ComboOption[]>(() => [
    { value: 'OFF', label: 'OFF · Nghỉ / Hủy ca' },
    ...this.templates().map((t) => ({
      value: t.code,
      label: `${t.code} · ${t.name} (${t.startTime}–${t.endTime})`,
    })),
  ]);

  readonly effectiveBulkDayIso = computed<string>(() => {
    const cur = this.bulkDayIso();
    const days = this.weekDays();
    if (cur && days.some((d) => d.iso === cur)) return cur;
    return days[0]?.iso || '';
  });

  onApplyClick(): void {
    const dayIso = this.effectiveBulkDayIso();
    if (!dayIso) return;
    this.applyBulk.emit({ dayIso, shiftCode: this.bulkShiftCode() });
  }
}
