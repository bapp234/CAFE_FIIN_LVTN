import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AttendanceMonthlySummaryItem } from '../../../services/hrm_employee_api';

export const ATTENDANCE_MONTH_OPTIONS: ComboOption[] = [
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

export const ATTENDANCE_YEAR_OPTIONS: ComboOption[] = (() => {
  const list: ComboOption[] = [];
  for (let y = 2030; y >= 2020; y--) {
    list.push({ value: String(y), label: `Năm ${y}` });
  }
  return list;
})();

export const MONTHLY_SUMMARY_COLUMNS: GridColumn[] = [
  { key: 'code', label: 'Mã NV', type: 'code', width: '6.5rem' },
  { key: 'fullName', label: 'Họ và tên nhân sự', type: 'text', bold: true, minWidth: '13rem', subKey: 'position' },
  { key: 'branchName', label: 'Chi nhánh', type: 'pill', minWidth: '9rem' },
  {
    key: 'workingStatus',
    label: 'Trạng thái làm việc',
    type: 'badge',
    align: 'center',
    width: '9.5rem',
    badgeMap: {
      working: { label: 'Đang làm việc', variant: 'success' },
      active: { label: 'Đang làm việc', variant: 'success' },
      probation: { label: 'Thử việc', variant: 'info' },
      on_leave: { label: 'Nghỉ phép', variant: 'warning' },
      resigned: { label: 'Đã nghỉ việc', variant: 'danger' },
    },
  },
  { key: 'standardDays', label: 'Công chuẩn', type: 'number', align: 'right', width: '6.75rem', suffix: ' công' },
  { key: 'workDays', label: 'Ngày công', type: 'number', align: 'right', width: '6.75rem', bold: true, tone: 'dark', suffix: ' công' },
  { key: 'workHours', label: 'Giờ công', type: 'number', align: 'right', width: '6.75rem', bold: true, tone: 'success', suffix: 'h' },
  { key: 'totalWorkHours', label: 'Tổng giờ công', type: 'number', align: 'right', width: '7.5rem', bold: true, tone: 'dark', suffix: 'h' },
  { key: 'paidLeaveDays', label: 'Nghỉ hưởng lương', type: 'number', align: 'right', width: '8.75rem', suffix: ' ngày' },
  { key: 'unpaidLeaveDays', label: 'Nghỉ không lương', type: 'number', align: 'right', width: '8.75rem', tone: 'muted', suffix: ' ngày' },
  { key: 'otNormalHours', label: 'Tăng ca ngày thường', type: 'number', align: 'right', width: '9.75rem', tone: 'info', suffix: 'h' },
  { key: 'otWeekendHours', label: 'Tăng ca ngày nghỉ', type: 'number', align: 'right', width: '9.75rem', tone: 'info', suffix: 'h' },
  { key: 'otHolidayHours', label: 'Tăng ca ngày lễ', type: 'number', align: 'right', width: '9.75rem', tone: 'info', suffix: 'h' },
  { key: 'earlyLateCount', label: 'Đi sớm về trễ', type: 'number', align: 'right', width: '7.5rem', suffix: ' lần' },
  { key: 'missingPunchCount', label: 'Quên chấm công', type: 'number', align: 'right', width: '8.25rem', suffix: ' lần', tone: 'muted' },
];

export function buildMonthlySummaryRows(items: AttendanceMonthlySummaryItem[], query: string): GridRow[] {
  const kw = query.trim().toLowerCase();
  return items
    .filter((item) => !kw || item.fullName.toLowerCase().includes(kw) || item.employeeCode.toLowerCase().includes(kw))
    .map((item) => ({
      _raw: item,
      id: String(item.employeeId),
      code: item.employeeCode,
      fullName: item.fullName,
      position: item.position || 'Nhân viên',
      branchName: item.branchName || 'Mặc định',
      workingStatus: item.workingStatus || 'working',
      standardDays: item.standardDays,
      workDays: item.workDays,
      workHours: item.workHours,
      totalWorkHours: item.totalWorkHours,
      paidLeaveDays: item.paidLeaveDays,
      unpaidLeaveDays: item.unpaidLeaveDays,
      otNormalHours: item.otNormalHours,
      otWeekendHours: item.otWeekendHours,
      otHolidayHours: item.otHolidayHours,
      earlyLateCount: item.earlyLateCount,
      missingPunchCount: item.missingPunchCount,
    }));
}

export function buildMonthlySummaryExportPayload(rows: GridRow[], monthYear: string) {
  const headers = [
    'Mã NV',
    'Họ và tên',
    'Chức vụ',
    'Chi nhánh',
    'Trạng thái làm việc',
    'Công chuẩn (công)',
    'Ngày công (công)',
    'Giờ công (h)',
    'Tổng giờ công (h)',
    'Nghỉ hưởng lương (ngày)',
    'Nghỉ không lương (ngày)',
    'Tăng ca ngày thường (h)',
    'Tăng ca ngày nghỉ (h)',
    'Tăng ca ngày lễ (h)',
    'Đi sớm về trễ (lần)',
    'Quên chấm công (lần)',
  ];

  const payloadRows = rows.map((r) => ({
    'Mã NV': String(r['code'] ?? ''),
    'Họ và tên': String(r['fullName'] ?? ''),
    'Chức vụ': String(r['position'] ?? ''),
    'Chi nhánh': String(r['branchName'] ?? ''),
    'Trạng thái làm việc':
      r['workingStatus'] === 'probation'
        ? 'Thử việc'
        : r['workingStatus'] === 'resigned'
          ? 'Đã nghỉ việc'
          : 'Đang làm việc',
    'Công chuẩn (công)': Number(r['standardDays'] ?? 0),
    'Ngày công (công)': Number(r['workDays'] ?? 0),
    'Giờ công (h)': `${r['workHours'] ?? 0}h`,
    'Tổng giờ công (h)': `${r['totalWorkHours'] ?? 0}h`,
    'Nghỉ hưởng lương (ngày)': Number(r['paidLeaveDays'] ?? 0),
    'Nghỉ không lương (ngày)': Number(r['unpaidLeaveDays'] ?? 0),
    'Tăng ca ngày thường (h)': `${r['otNormalHours'] ?? 0}h`,
    'Tăng ca ngày nghỉ (h)': `${r['otWeekendHours'] ?? 0}h`,
    'Tăng ca ngày lễ (h)': `${r['otHolidayHours'] ?? 0}h`,
    'Đi sớm về trễ (lần)': Number(r['earlyLateCount'] ?? 0),
    'Quên chấm công (lần)': Number(r['missingPunchCount'] ?? 0),
  }));

  return {
    templateKey: 'Fiin_HRM_Attendance_Monthly',
    sheetName: 'Tổng hợp công tháng',
    reportTitle: `BẢNG TỔNG HỢP CÔNG THÁNG ${monthYear}`,
    summaryLabel: 'Tổng số nhân sự:',
    fileName: `Fiin_HRM_Tong_Hop_Cong_Thang_${monthYear}.xlsx`,
    headers,
    rows: payloadRows,
  };
}
