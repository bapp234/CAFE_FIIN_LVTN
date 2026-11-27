import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { SalaryAdvanceItem } from '../../../services/hrm_payroll_api';

export type AdvanceProcessAction = 'approve' | 'reject' | 'request_cancel' | 'approve_cancel' | 'reject_cancel';

export const ADVANCE_STATUS_FILTER_OPTIONS: ComboOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'pending', label: 'Chờ phê duyệt' },
  { value: 'cancel_pending', label: 'Xin hủy đơn (Chờ duyệt)' },
  { value: 'approved', label: 'Đã chi tạm ứng' },
  { value: 'cancelled', label: 'Đã hủy đơn' },
  { value: 'rejected', label: 'Đã từ chối' },
  { value: 'deducted', label: 'Đã trừ vào lương' },
];

export const ADVANCE_COLUMNS: GridColumn[] = [
  { key: 'advanceCode', label: 'Mã phiếu', type: 'code', width: '7.5rem', sortable: true },
  { key: 'employeeCode', label: 'Mã NV', type: 'code', width: '6.25rem', sortable: true },
  {
    key: 'employeeName',
    label: 'Họ và tên nhân sự',
    type: 'text',
    bold: true,
    minWidth: '12rem',
    sortable: true,
    subKey: 'position',
  },
  { key: 'branchName', label: 'Chi nhánh', type: 'pill', minWidth: '8.75rem', sortable: true },
  { key: 'requestDate', label: 'Ngày ứng', type: 'date', width: '7.25rem', sortable: true },
  { key: 'period', label: 'Kỳ khấu trừ', type: 'code', width: '7rem', sortable: true },
  {
    key: 'amount',
    label: 'Số tiền tạm ứng',
    type: 'currency',
    align: 'right',
    width: '8.75rem',
    bold: true,
    tone: 'success',
    sortable: true,
    summary: 'sum',
  },
  {
    key: 'otMonthlyLimit',
    label: 'Hạn mức tháng (giờ)',
    type: 'number',
    align: 'right',
    width: '8.5rem',
    suffix: 'h',
    sortable: true,
  },
  {
    key: 'otApprovedHours',
    label: 'Giờ OT đã duyệt',
    type: 'number',
    align: 'right',
    width: '8rem',
    suffix: 'h',
    tone: 'info',
    sortable: true,
  },
  {
    key: 'otPendingHours',
    label: 'Giờ OT chờ duyệt',
    type: 'number',
    align: 'right',
    width: '8.25rem',
    suffix: 'h',
    tone: 'muted',
    sortable: true,
  },
  {
    key: 'otTotalRegisteredHours',
    label: 'Tổng giờ OT đăng ký',
    type: 'number',
    align: 'right',
    width: '9rem',
    suffix: 'h',
    bold: true,
    sortable: true,
  },
  {
    key: 'otRemainingHours',
    label: 'Hạn mức còn lại (giờ)',
    type: 'number',
    align: 'right',
    width: '9.25rem',
    suffix: 'h',
    bold: true,
    tone: 'success',
    sortable: true,
  },
  {
    key: 'otWarningBadge',
    label: 'Cảnh báo',
    type: 'badge',
    align: 'center',
    width: '9.25rem',
    sortable: true,
    badgeMap: {
      within: { label: 'Trong hạn mức', variant: 'success' },
      near: { label: 'Sắp chạm trần (>=80%)', variant: 'warning' },
      exceeded_pending: { label: 'Vượt hạn mức (Chờ duyệt)', variant: 'warning' },
      maxed: { label: 'Đã đạt tối đa', variant: 'danger' },
    },
  },
  {
    key: 'annualLeaveRemainingText',
    label: 'Phép năm còn lại',
    type: 'text',
    align: 'right',
    width: '8rem',
    bold: true,
  },
  { key: 'paymentMethod', label: 'Hình thức chi', type: 'text', width: '8rem' },
  { key: 'reason', label: 'Lý do tạm ứng', type: 'text', minWidth: '12rem', tone: 'muted' },
  {
    key: 'status',
    label: 'Trạng thái',
    type: 'badge',
    align: 'center',
    width: '9.25rem',
    sortable: true,
    badgeMap: {
      pending: { label: 'Chờ duyệt', variant: 'warning' },
      cancel_pending: { label: 'Xin hủy đơn', variant: 'warning' },
      approved: { label: 'Đã chi ứng', variant: 'info' },
      cancelled: { label: 'Đã hủy đơn', variant: 'neutral' },
      rejected: { label: 'Đã từ chối', variant: 'danger' },
      deducted: { label: 'Đã khấu trừ', variant: 'success' },
    },
  },
];

export function buildAdvancePeriodOptions(): ComboOption[] {
  const list: ComboOption[] = [];
  for (const year of [2025, 2026, 2027]) {
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, '0');
      list.push({ value: `${year}-${mm}`, label: `Kỳ ${mm}/${year}` });
    }
  }
  return list;
}

export function mapAdvanceRows(
  advances: SalaryAdvanceItem[],
  searchQuery: string,
  statusFilter: string
): GridRow[] {
  const kw = searchQuery.trim().toLowerCase();

  return advances
    .filter((item) => {
      const matchStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchKw =
        !kw ||
        item.advanceCode.toLowerCase().includes(kw) ||
        item.employeeName.toLowerCase().includes(kw) ||
        item.employeeCode.toLowerCase().includes(kw) ||
        item.reason.toLowerCase().includes(kw);
      return matchStatus && matchKw;
    })
    .map((item) => {
      const limit = item.otMonthlyLimit ?? 40;
      const approved = item.otApprovedHours ?? 0;
      const pending = item.otPendingHours ?? 0;
      const totalReg = item.otTotalRegisteredHours ?? approved + pending;
      const remaining = item.otRemainingHours ?? Math.max(0, limit - approved);
      const leaveRem = item.annualLeaveRemainingDays ?? 12;
      const leaveTot = item.annualLeaveTotalDays ?? 12;

      let otWarningBadge = 'within';
      if (approved >= limit) otWarningBadge = 'maxed';
      else if (totalReg > limit) otWarningBadge = 'exceeded_pending';
      else if (approved >= limit * 0.8) otWarningBadge = 'near';

      return {
        ...item,
        otMonthlyLimit: limit,
        otApprovedHours: approved,
        otPendingHours: pending,
        otTotalRegisteredHours: totalReg,
        otRemainingHours: remaining,
        otWarningBadge,
        annualLeaveRemainingText: `${leaveRem}/${leaveTot} ngày`,
      };
    });
}

export function getAdvanceProcessTitle(action: AdvanceProcessAction | null): string {
  switch (action) {
    case 'approve':
      return 'Phê duyệt phiếu tạm ứng';
    case 'reject':
      return 'Từ chối phiếu tạm ứng';
    case 'request_cancel':
      return 'Xin hủy phiếu tạm ứng đã duyệt';
    case 'approve_cancel':
      return 'Duyệt yêu cầu xin hủy phiếu tạm ứng';
    case 'reject_cancel':
      return 'Từ chối yêu cầu hủy phiếu tạm ứng';
    default:
      return 'Xử lý phiếu tạm ứng';
  }
}

export function getAdvanceProcessMessage(action: AdvanceProcessAction | null, item: SalaryAdvanceItem | null): string {
  if (!item) return '';
  const amountStr = item.amount.toLocaleString('vi-VN');
  switch (action) {
    case 'approve':
      return `Xác nhận phê duyệt chi tạm ứng ${amountStr}₫ cho nhân sự ${item.employeeName} (${item.advanceCode})?`;
    case 'reject':
      return `Bạn đang từ chối phiếu tạm ứng ${item.advanceCode} của ${item.employeeName}. Vui lòng nhập lý do từ chối.`;
    case 'request_cancel':
      return `Khi bạn gửi yêu cầu xin hủy phiếu tạm ứng ${item.advanceCode} (${amountStr}₫), cấp duyệt của ${item.employeeName} sẽ nhận lại đơn với trạng thái "Xin hủy đơn" để xét duyệt.`;
    case 'approve_cancel':
      return `Xác nhận đồng ý hủy phiếu tạm ứng ${item.advanceCode} (${amountStr}₫) theo yêu cầu xin hủy của ${item.employeeName}?`;
    case 'reject_cancel':
      return `Từ chối yêu cầu xin hủy và giữ nguyên hiệu lực đã duyệt cho phiếu tạm ứng ${item.advanceCode} của ${item.employeeName}?`;
    default:
      return '';
  }
}

export function buildAdvanceExportPayload(rows: GridRow[], selectedPeriod: string) {
  const headers = [
    'Mã phiếu',
    'Mã NV',
    'Họ và tên',
    'Chi nhánh',
    'Ngày ứng',
    'Kỳ khấu trừ',
    'Số tiền ứng',
    'Hạn mức tháng (giờ)',
    'Giờ OT đã duyệt',
    'Giờ OT chờ duyệt',
    'Tổng giờ OT đăng ký',
    'Hạn mức còn lại (giờ)',
    'Cảnh báo',
    'Phép năm còn lại',
    'Hình thức',
    'Lý do',
    'Trạng thái',
  ];

  const payloadRows = rows.map((r) => ({
    'Mã phiếu': String(r['advanceCode'] ?? ''),
    'Mã NV': String(r['employeeCode'] ?? ''),
    'Họ và tên': String(r['employeeName'] ?? ''),
    'Chi nhánh': String(r['branchName'] ?? ''),
    'Ngày ứng': String(r['requestDate'] ?? ''),
    'Kỳ khấu trừ': String(r['period'] ?? ''),
    'Số tiền ứng': Number(r['amount'] ?? 0),
    'Hạn mức tháng (giờ)': Number(r['otMonthlyLimit'] ?? 40),
    'Giờ OT đã duyệt': Number(r['otApprovedHours'] ?? 0),
    'Giờ OT chờ duyệt': Number(r['otPendingHours'] ?? 0),
    'Tổng giờ OT đăng ký': Number(r['otTotalRegisteredHours'] ?? 0),
    'Hạn mức còn lại (giờ)': Number(r['otRemainingHours'] ?? 40),
    'Cảnh báo': String(r['otWarningStatus'] ?? 'Trong hạn mức'),
    'Phép năm còn lại': String(r['annualLeaveRemainingText'] ?? ''),
    'Hình thức': String(r['paymentMethod'] ?? ''),
    'Lý do': String(r['reason'] ?? ''),
    'Trạng thái': String(r['status'] ?? ''),
  }));

  return {
    templateKey: 'Fiin_HRM_Advances',
    sheetName: 'Tạm ứng lương',
    reportTitle: `DANH SÁCH TẠM ỨNG LƯƠNG KỲ ${selectedPeriod}`,
    summaryLabel: 'Tổng số phiếu tạm ứng:',
    fileName: `Fiin_HRM_Tam_Ung_Luong_${selectedPeriod}.xlsx`,
    headers,
    rows: payloadRows,
  };
}
