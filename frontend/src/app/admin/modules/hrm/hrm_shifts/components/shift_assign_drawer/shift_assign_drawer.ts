import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AdminDrawer } from '../../../../../shared/components/admin_drawer/admin_drawer';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';
import { WeekDayMeta } from '../../tabs/shift_schedule/shift_schedule_helpers';

@Component({
  selector: 'app-shift-assign-drawer',
  templateUrl: './shift_assign_drawer.html',
  styleUrl: './shift_assign_drawer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, AdminDrawer],
})
export class ShiftAssignDrawerComponent {
  readonly isOpen = input<boolean>(false);
  readonly employee = input<Employee | null>(null);
  readonly weekRangeLabel = input<string>('');
  readonly weekDays = input<WeekDayMeta[]>([]);
  readonly templates = input<ShiftTemplate[]>([]);
  readonly assignments = input<ShiftAssignment[]>([]);

  readonly selectShift = output<{ employee: Employee; isoDate: string; shiftCode: string }>();
  readonly closed = output<void>();

  getShiftCode(employeeId: string, isoDate: string): string {
    const found = this.assignments().find(
      (a) => a.employeeId === employeeId && a.date === isoDate && a.status !== 'cancelled'
    );
    return found ? found.shiftCode : '';
  }

  onShiftChange(emp: Employee, isoDate: string, event: Event): void {
    const shiftCode = (event.target as HTMLSelectElement).value;
    this.selectShift.emit({ employee: emp, isoDate, shiftCode });
  }
}
