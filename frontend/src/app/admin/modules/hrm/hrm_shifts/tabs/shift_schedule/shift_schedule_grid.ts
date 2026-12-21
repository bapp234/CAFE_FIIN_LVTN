import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  GridBadge,
  GridBadgeVariant,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { Employee } from '../../../models/employee';
import { ScheduleOverlay, ShiftAssignment, ShiftTemplate } from '../../../models/shift';
import { WeekDayMeta, formatShortDate, toIsoDate } from './shift_schedule_helpers';

export const SCHEDULE_MONTH_OPTIONS: ComboOption[] = [
  { value: '01', label: 'Tháng 01' },
  { value: '02', label: 'Tháng 02' },
  { value: '03', label: 'Tháng 03' },
  { value: '04', label: 'Tháng 04' },
  { value: '05', label: 'Tháng 05' },
  { value: '06', label: 'Tháng 06' },
  { value: '07', label: 'Tháng 07' },
  { value: '08', label: 'Tháng 08' },
  { value: '09', label: 'Tháng 09' },
  { value: '10', label: 'Tháng 10' },
  { value: '11', label: 'Tháng 11' },
  { value: '12', label: 'Tháng 12' },
];

export const SCHEDULE_YEAR_OPTIONS: ComboOption[] = Array.from({ length: 11 }, (_, idx) => {
  const y = 2030 - idx;
  return { value: String(y), label: `Năm ${y}` };
});

const DAY_NAMES = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

const COLOR_TO_VARIANT: Record<string, GridBadgeVariant> = {
  emerald: 'success',
  amber: 'warning',
  indigo: 'info',
  rose: 'danger',
  sky: 'info',
};

export function buildWeekDaysMeta(weekStartIso: string): WeekDayMeta[] {
  const [y, m, day] = weekStartIso.split('-').map(Number);
  const start = new Date(y, m - 1, day);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = toIsoDate(d);
    const displayDate = formatShortDate(d);
    return {
      key: `day_${i}`,
      iso,
      dayName: DAY_NAMES[i],
      displayDate,
      columnLabel: `${DAY_NAMES[i]} (${displayDate})`,
    };
  });
}

export function buildShiftBadgeMap(templates: ShiftTemplate[]): Record<string, GridBadge> {
  const map: Record<string, GridBadge> = {
    OFF: { label: 'Nghỉ', variant: 'neutral' },
  };
  for (const t of templates) {
    map[t.code] = {
      label: `${t.code} (${t.startTime}–${t.endTime})`,
      variant: COLOR_TO_VARIANT[t.color || 'emerald'] ?? 'success',
    };
  }
  return map;
}

export function buildScheduleColumns(
  days: WeekDayMeta[],
  badgeMap: Record<string, GridBadge>,
  isStaffMode = false
): GridColumn[] {
  const dayCols: GridColumn[] = days.map((d) => ({
    key: d.key,
    label: d.columnLabel,
    type: 'badge',
    align: 'center',
    minWidth: '8.5rem',
    badgeMap,
    editable: true,
  }));

  if (isStaffMode) {
    return dayCols;
  }

  return [
    { key: 'code', label: 'Mã NV', type: 'code', width: '6.5rem', align: 'center', sortable: true, mono: true },
    {
      key: 'fullName',
      label: 'Họ và tên',
      type: 'text',
      bold: true,
      minWidth: '12rem',
      sortable: true,
      subKey: 'position',
    },
    { key: 'branchName', label: 'Chi nhánh', type: 'pill', minWidth: '8.5rem', sortable: true },
    { key: 'weekSummary', label: 'Tổng tuần', type: 'pill', width: '7.5rem', align: 'center', sortable: true },
    ...dayCols,
  ];
}

export function buildScheduleRows(params: {
  employees: Employee[];
  templates: ShiftTemplate[];
  assignments: ShiftAssignment[];
  overlays?: ScheduleOverlay[];
  days: WeekDayMeta[];
  searchQuery: string;
}): GridRow[] {
  const { employees, templates, assignments, overlays = [], days, searchQuery } = params;
  const q = searchQuery.trim().toLowerCase();

  const asgMap = new Map<string, ShiftAssignment>();
  for (const a of assignments) {
    if (a.status !== 'cancelled') {
      asgMap.set(`${a.employeeId}_${a.date}`, a);
    }
  }

  const leaveMap = new Map<string, ScheduleOverlay>();
  const otMap = new Map<string, ScheduleOverlay>();
  const corrMap = new Map<string, ScheduleOverlay>();
  for (const ov of overlays) {
    const key = `${ov.employeeId}_${ov.workDate}`;
    if (ov.overlayType === 'leave') leaveMap.set(key, ov);
    else if (ov.overlayType === 'overtime') otMap.set(key, ov);
    else if (ov.overlayType === 'correction') corrMap.set(key, ov);
  }

  const tmplHoursMap = new Map<string, number>();
  for (const t of templates) {
    tmplHoursMap.set(t.id, t.standardHours);
    tmplHoursMap.set(t.code, t.standardHours);
  }

  const sortedEmployees = [...employees]
    .filter((emp) => {
      if (!q) return true;
      return (
        (emp.code || '').toLowerCase().includes(q) ||
        (emp.fullName || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.code || '').localeCompare(b.code || '', 'vi'));

  return sortedEmployees.map((emp) => {
    let totalShifts = 0;
    let totalHours = 0;
    const empNumKey = String(emp.employeeId ?? emp.id).replace(/\D/g, '') || emp.id;

    const row: GridRow = {
      _raw: emp,
      id: emp.id,
      code: emp.code,
      fullName: emp.fullName,
      position: emp.position || 'Nhân viên',
      branchName: emp.branchName || 'Mặc định',
    };

    for (const d of days) {
      const ovKey = `${empNumKey}_${d.iso}`;
      const leaveOv = leaveMap.get(ovKey) ?? null;
      const otOv = otMap.get(ovKey) ?? null;
      const corrOv = corrMap.get(ovKey) ?? null;
      row[`${d.key}_leave`] = leaveOv;
      row[`${d.key}_overtime`] = otOv;
      row[`${d.key}_correction`] = corrOv;

      const found = asgMap.get(`${emp.id}_${d.iso}`) ?? asgMap.get(ovKey);
      if (found) {
        row[d.key] = found.shiftCode;
        row[`${d.key}_status`] = found.status || 'scheduled';
        row[`${d.key}_asg`] = found;
        if (found.status !== 'rejected' && !leaveOv) {
          totalShifts++;
          totalHours += tmplHoursMap.get(found.shiftId) ?? tmplHoursMap.get(found.shiftCode) ?? 5.5;
        }
      } else {
        row[d.key] = 'OFF';
        row[`${d.key}_status`] = 'off';
        row[`${d.key}_asg`] = null;
      }
    }

    const roundedHours = Math.round(totalHours * 100) / 100;
    row['totalShifts'] = totalShifts;
    row['totalHours'] = roundedHours;
    row['weekSummary'] = `${totalShifts} ca · ${roundedHours}h`;
    return row;
  });
}
