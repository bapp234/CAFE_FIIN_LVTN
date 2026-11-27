import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';

export interface WeekDayMeta {
  key: string;
  iso: string;
  dayName: string;
  displayDate: string;
  columnLabel: string;
}

export interface PendingScheduleImportItem {
  emp: Employee;
  day: WeekDayMeta;
  shiftCode: string;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatShortDate(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Tính danh sách các tuần (Thứ 2 -> Chủ Nhật) giao với tháng/năm được chọn */
export function buildWeeksOfMonth(yearMonth: string): ComboOption[] {
  const [y, m] = yearMonth.split('-').map(Number);
  const firstDayOfMonth = new Date(y, m - 1, 1);
  const lastDayOfMonth = new Date(y, m, 0);

  const dayOfWeek = firstDayOfMonth.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const currentMonday = new Date(firstDayOfMonth);
  currentMonday.setDate(firstDayOfMonth.getDate() + diffToMonday);

  const options: ComboOption[] = [];
  let weekIdx = 1;

  while (currentMonday <= lastDayOfMonth) {
    const sunday = new Date(currentMonday);
    sunday.setDate(currentMonday.getDate() + 6);

    options.push({
      value: toIsoDate(currentMonday),
      label: `T${weekIdx} (${formatShortDate(currentMonday)}–${formatShortDate(sunday)})`,
    });

    currentMonday.setDate(currentMonday.getDate() + 7);
    weekIdx++;
  }

  return options;
}

export function buildShiftAssignmentPayload(
  emp: Employee,
  isoDate: string,
  tmpl: ShiftTemplate,
  existing?: ShiftAssignment
): ShiftAssignment {
  return {
    id: existing ? existing.id : `asg-${Date.now()}-${emp.id}-${Math.floor(Math.random() * 1000)}`,
    employeeId: emp.id,
    employeeCode: emp.code,
    employeeName: emp.fullName,
    branchId: emp.branchId,
    date: isoDate,
    shiftId: tmpl.id,
    shiftCode: tmpl.code,
    shiftName: tmpl.name,
    startTime: tmpl.startTime,
    endTime: tmpl.endTime,
    registeredBy: 'manager',
    status: 'scheduled',
  };
}

export function buildScheduleExportPayload(rows: GridRow[], days: WeekDayMeta[], weekStart: string) {
  const headers = [
    'Mã NV',
    'Họ và tên',
    'Chức vụ',
    'Chi nhánh',
    ...days.map((d) => `${d.dayName} (${d.displayDate})`),
    'Tổng số ca',
    'Tổng giờ công',
  ];

  const payloadRows = rows.map((r) => {
    const record: Record<string, unknown> = {
      'Mã NV': String(r['code'] ?? ''),
      'Họ và tên': String(r['fullName'] ?? ''),
      'Chức vụ': String(r['position'] ?? ''),
      'Chi nhánh': String(r['branchName'] ?? ''),
    };
    for (const d of days) {
      record[`${d.dayName} (${d.displayDate})`] = String(r[d.key] || 'OFF');
    }
    record['Tổng số ca'] = Number(r['totalShifts'] ?? 0);
    record['Tổng giờ công'] = `${r['totalHours'] ?? 0}h`;
    return record;
  });

  const endIso = days.length > 0 ? days[6].iso : '';
  const fileName = `Fiin_HRM_Lich_Ca_Tuan_${weekStart}_den_${endIso}.xlsx`;

  return { headers, rows: payloadRows, fileName };
}

export function parseScheduleImportItems(params: {
  headers: string[];
  rows: Record<string, string>[];
  days: WeekDayMeta[];
  employees: Employee[];
  templates: ShiftTemplate[];
  assignments: ShiftAssignment[];
}): { items: PendingScheduleImportItem[]; employeeCount: number } {
  const { headers, rows, days, employees, templates, assignments } = params;
  const empByCode = new Map(employees.map((e) => [e.code.trim().toUpperCase(), e]));
  const validShiftCodes = new Set(templates.map((t) => t.code.trim().toUpperCase()));

  const items: PendingScheduleImportItem[] = [];
  const matchedEmpCodes = new Set<string>();

  for (const row of rows) {
    const rawCode = (row['Mã NV'] || row['Mã nhân viên'] || row['MaNhanVien'] || '').trim().toUpperCase();
    if (!rawCode) continue;
    const emp = empByCode.get(rawCode);
    if (!emp) continue;

    for (const day of days) {
      const colKey =
        headers.find((h) => h.trim() === `${day.dayName} (${day.displayDate})`) ||
        headers.find((h) => h.includes(day.displayDate)) ||
        headers.find((h) => h.toLowerCase().startsWith(day.dayName.toLowerCase()));
      if (!colKey) continue;

      const cellVal = (row[colKey] ?? '').trim().toUpperCase();
      const normalized = !cellVal || cellVal === 'OFF' || cellVal === '-' ? 'OFF' : cellVal;
      if (normalized !== 'OFF' && !validShiftCodes.has(normalized)) continue;

      const currentExisting = assignments.find(
        (a) => a.employeeId === emp.id && a.date === day.iso && a.status !== 'cancelled'
      );
      const currentCode = currentExisting?.shiftCode?.toUpperCase() || 'OFF';
      if (currentCode === normalized) continue;

      items.push({ emp, day, shiftCode: normalized });
      matchedEmpCodes.add(emp.code);
    }
  }

  return { items, employeeCount: matchedEmpCodes.size };
}
