import { forkJoin, Observable } from 'rxjs';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';
import { HrmShiftApi } from '../../../services/hrm_shift_api';
import { PendingScheduleImportItem, buildShiftAssignmentPayload, toIsoDate } from './shift_schedule_helpers';

export function shiftIsoDateByDays(iso: string, deltaDays: number): Date {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  return date;
}

export function getWeekEndIso(weekStartIso: string): string {
  return toIsoDate(shiftIsoDateByDays(weekStartIso, 6));
}

export function buildImportScheduleObservable(
  items: PendingScheduleImportItem[],
  templates: ShiftTemplate[],
  assignments: ShiftAssignment[],
  shiftApi: HrmShiftApi
): { count: number; obs$: Observable<unknown[]> } | null {
  const ops = items
    .map(({ emp, day, shiftCode }) => {
      const existing = assignments.find(
        (a) => a.employeeId === emp.id && a.date === day.iso && a.status !== 'cancelled'
      );
      if (shiftCode === 'OFF') {
        return existing ? shiftApi.removeShiftAssignment(existing.id) : null;
      }
      const tmpl = templates.find((t) => t.code.toUpperCase() === shiftCode);
      if (!tmpl) return null;
      return shiftApi.saveShiftAssignment(buildShiftAssignmentPayload(emp, day.iso, tmpl, existing));
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);

  if (ops.length === 0) return null;
  return { count: ops.length, obs$: forkJoin(ops) };
}

export function buildBulkRemoveScheduleObservable(
  targets: Employee[],
  dayIso: string,
  assignments: ShiftAssignment[],
  shiftApi: HrmShiftApi
): Observable<unknown[]> | null {
  const removals = targets
    .map((emp) =>
      assignments.find((a) => a.employeeId === emp.id && a.date === dayIso && a.status !== 'cancelled')
    )
    .filter((a): a is ShiftAssignment => !!a)
    .map((a) => shiftApi.removeShiftAssignment(a.id));

  return removals.length > 0 ? forkJoin(removals) : null;
}

export function buildBulkAssignScheduleObservable(
  targets: Employee[],
  dayIso: string,
  tmpl: ShiftTemplate,
  assignments: ShiftAssignment[],
  shiftApi: HrmShiftApi
): Observable<ShiftAssignment[]> {
  const calls = targets.map((emp) => {
    const existing = assignments.find(
      (a) => a.employeeId === emp.id && a.date === dayIso && a.status !== 'cancelled'
    );
    return shiftApi.saveShiftAssignment(buildShiftAssignmentPayload(emp, dayIso, tmpl, existing));
  });
  return forkJoin(calls);
}
