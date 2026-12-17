import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { ContractType } from '../../../models/employee';
import { ContractItem, ContractTabMode } from '../../../services/hrm_contract_api';

export const CONTRACT_STATUS_OPTIONS: ComboOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'active', label: 'Đang hiệu lực' },
  { value: 'expired', label: 'Hết hạn' },
  { value: 'terminated', label: 'Đã thanh lý' },
  { value: 'rejected', label: 'Từ chối' },
];

export const CONTRACT_EXPIRING_DAYS_OPTIONS: ComboOption[] = [
  { value: '15', label: 'Trong 15 ngày' },
  { value: '30', label: 'Trong 30 ngày' },
  { value: '60', label: 'Trong 60 ngày' },
  { value: '90', label: 'Trong 90 ngày' },
];

export function buildContractGridColumns(mode: ContractTabMode, inline: boolean): GridColumn[] {
  const cols: GridColumn[] = [
    { key: 'contractCode', label: 'Mã HĐ', type: 'code', width: '8.75rem', subKey: 'actionLabel' },
    { key: 'employeeCode', label: 'Mã NV', type: 'code', width: '5.75rem' },
    { key: 'fullName', label: 'Nhân sự', type: 'text', bold: true, minWidth: '11rem' },
    { key: 'position', label: 'Chức vụ', type: 'text', minWidth: '11.5rem' },
    { key: 'branchName', label: 'Chi nhánh', type: 'pill', width: '9.5rem' },
    { key: 'contractName', label: 'Loại hợp đồng', type: 'text', minWidth: '13.5rem', editable: inline },
    { key: 'hourlyRate', label: 'Lương/giờ (₫)', type: 'currency', align: 'right', width: '7.5rem', bold: true },
    { key: 'allowance', label: 'Phụ cấp (₫)', type: 'currency', align: 'right', width: '7.5rem' },
    { key: 'startDate', label: 'Hiệu lực từ', type: 'date', width: '8.5rem' },
    { key: 'endDateText', label: 'Đến ngày', type: 'text', align: 'center', width: '8.5rem' },
  ];

  if (mode === 'expiring') {
    cols.push({
      key: 'daysLeftText',
      label: 'Thời hạn còn',
      type: 'text',
      align: 'center',
      width: '7.5rem',
      bold: true,
      tone: 'info',
    });
  }

  cols.push({
    key: 'status',
    label: 'Trạng thái',
    type: 'badge',
    align: 'center',
    width: '8rem',
    badgeMap: {
      pending: { label: 'Chờ duyệt', variant: 'warning' },
      active: { label: 'Hiệu lực', variant: 'success' },
      expired: { label: 'Hết hạn', variant: 'neutral' },
      terminated: { label: 'Đã thanh lý', variant: 'danger' },
      rejected: { label: 'Từ chối', variant: 'danger' },
    },
  });

  if (mode === 'history') {
    cols.push({
      key: 'approvalTrace',
      label: 'Người đề xuất / Duyệt',
      type: 'text',
      minWidth: '11.5rem',
      subKey: 'note',
    });
  }

  return cols;
}

export function patchContractDraftMap(
  map: Record<number, EditableContractRow>,
  raw: ContractItem,
  field: keyof EditableContractRow,
  value: unknown,
  contractTypes: ContractType[]
): Record<number, EditableContractRow> {
  const current: EditableContractRow = map[raw.contractId] ?? {
    contractId: raw.contractId,
    contractTypeId: raw.contractTypeId,
    position: raw.position,
    hourlyRate: raw.hourlyRate,
    allowance: raw.allowance,
    startDate: toIsoDateStr(raw.startDate),
    endDate: toIsoDateStr(raw.endDate),
    note: `Điều chỉnh trực tiếp trên bảng từ HĐ ${raw.contractCode}`,
  };

  const next: EditableContractRow = { ...current, [field]: value };

  if (field === 'contractTypeId') {
    const typeId = Number(value);
    const found = contractTypes.find((t) => t.contractTypeId === typeId);
    if (found) {
      if (found.standardHourlyRate > 0) next.hourlyRate = found.standardHourlyRate;
      next.allowance = found.allowance || 0;
      next.endDate = calcContractEndDate(contractTypes, typeId, next.startDate);
    }
  } else if (field === 'startDate') {
    next.endDate = calcContractEndDate(contractTypes, next.contractTypeId, String(value));
  }

  return { ...map, [raw.contractId]: next };
}

export function calcRenewStartIso(endDate?: string | null): string {
  const baseDate = endDate ? new Date(endDate) : new Date();
  if (endDate && !isNaN(baseDate.getTime())) {
    baseDate.setDate(baseDate.getDate() + 1);
  }
  return isNaN(baseDate.getTime())
    ? new Date().toISOString().slice(0, 10)
    : baseDate.toISOString().slice(0, 10);
}

export function buildInlineContractChangePayload(
  raw: ContractItem,
  draft: EditableContractRow,
  tabMode: ContractTabMode,
  autoApproveIfAllowed: boolean
) {
  return {
    employeeId: raw.employeeId,
    contractTypeId: Number(draft.contractTypeId),
    position: draft.position.trim(),
    hourlyRate: Number(draft.hourlyRate) || 0,
    allowance: Number(draft.allowance) || 0,
    startDate: draft.startDate,
    endDate: draft.endDate || null,
    actionType: (tabMode === 'expiring' ? 'renew' : 'adjust') as 'renew' | 'adjust',
    targetContractId: raw.contractId,
    note: draft.note,
    autoApproveIfAllowed,
  };
}

export function buildTerminateContractPayload(
  raw: ContractItem,
  autoApproveIfAllowed: boolean,
  terminationDate?: string,
  reason?: string,
) {
  const effectiveDate = terminationDate?.trim() || new Date().toISOString().slice(0, 10);
  const effectiveReason = reason?.trim() || `Thanh lý hợp đồng ${raw.contractCode}`;
  return {
    employeeId: raw.employeeId,
    contractTypeId: raw.contractTypeId,
    position: raw.position,
    hourlyRate: raw.hourlyRate,
    allowance: raw.allowance,
    startDate: effectiveDate,
    endDate: effectiveDate,
    actionType: 'terminate' as const,
    targetContractId: raw.contractId,
    note: effectiveReason,
    autoApproveIfAllowed,
  };
}

export interface EditableContractRow {
  contractId: number;
  contractTypeId: number;
  position: string;
  hourlyRate: number;
  allowance: number;
  startDate: string;
  endDate: string;
  note: string;
}

export function toIsoDateStr(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

export function formatContractDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('vi-VN');
}

export function calcContractEndDate(contractTypes: ContractType[], typeId: number, startDateStr: string): string {
  const found = contractTypes.find((t) => t.contractTypeId === typeId);
  if (!found || !found.durationMonths || !startDateStr) return '';
  const d = new Date(startDateStr);
  if (isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + found.durationMonths);
  return d.toISOString().slice(0, 10);
}

export function buildContractGridRows(
  items: ContractItem[],
  drafts: Record<number, EditableContractRow>
): GridRow[] {
  const actionMap: Record<string, string> = {
    new: 'Ký mới',
    renew: 'Gia hạn',
    adjust: 'Điều chỉnh',
    terminate: 'Thanh lý',
  };

  return items.map((item) => {
    const draft = drafts[item.contractId];
    const days = item.daysRemaining;
    const daysLeftText =
      days === null || days === undefined
        ? 'Không thời hạn'
        : days < 0
          ? `Quá hạn ${Math.abs(days)} ngày`
          : days === 0
            ? 'Hết hạn hôm nay'
            : `Còn ${days} ngày`;

    const traceParts: string[] = [];
    if (item.requestedByName) traceParts.push(`Đề xuất: ${item.requestedByName}`);
    if (item.approvedByName) traceParts.push(`Duyệt: ${item.approvedByName}`);

    const startIso = toIsoDateStr(item.startDate);
    const endIso = toIsoDateStr(item.endDate);
    const activeEnd = draft ? draft.endDate : endIso;

    return {
      _raw: item,
      _dirty: !!draft,
      _contractTypeId: draft ? draft.contractTypeId : item.contractTypeId,
      _startDateIso: draft ? draft.startDate : startIso,
      _endDateIso: activeEnd,
      contractId: item.contractId,
      contractCode: item.contractCode,
      actionLabel: item.actionType ? actionMap[item.actionType] ?? item.actionType : 'Hợp đồng',
      employeeCode: item.employeeCode,
      fullName: item.fullName,
      position: draft ? draft.position : item.position,
      branchName: item.branchName || '—',
      contractName: item.contractName,
      hourlyRate: draft ? draft.hourlyRate : item.hourlyRate,
      allowance: draft ? draft.allowance : item.allowance,
      startDate: draft ? draft.startDate : item.startDate,
      endDateText: activeEnd ? formatContractDate(activeEnd) : 'Không xác định',
      daysLeftText,
      status: item.status.toLowerCase(),
      approvalTrace: traceParts.join(' · ') || 'Khởi tạo hệ thống',
      note: item.note || '',
    };
  });
}

export function buildContractExportPayload(rows: GridRow[], cols: GridColumn[], mode: ContractTabMode) {
  const headers = cols.map((c) => c.label || c.key);
  const statusLabelMap: Record<string, string> = {
    pending: 'Chờ duyệt',
    active: 'Hiệu lực',
    expired: 'Hết hạn',
    terminated: 'Đã thanh lý',
    rejected: 'Từ chối',
  };

  const payloadRows = rows.map((r) => {
    const record: Record<string, unknown> = {};
    for (const c of cols) {
      const headerName = c.label || c.key;
      let val = r[c.key];
      if (c.key === 'startDate' && val) {
        val = formatContractDate(String(val));
      } else if (c.key === 'status') {
        val = statusLabelMap[String(val ?? '')] ?? String(val ?? '');
      } else if (c.key === 'hourlyRate' || c.key === 'allowance') {
        val = Number(val ?? 0);
      } else {
        val = val ?? '';
      }
      record[headerName] = val;
    }
    return record;
  });

  const titleMap: Record<ContractTabMode, string> = {
    current: 'DANH SÁCH HỢP ĐỒNG HIỆN TẠI',
    expiring: 'DANH SÁCH HỢP ĐỒNG ĐẾN HẠN KÝ',
    history: 'LỊCH SỬ KÝ HỢP ĐỒNG LAO ĐỘNG',
  };

  return {
    templateKey: `Fiin_HRM_Contracts_${mode}`,
    sheetName: 'Hợp đồng',
    reportTitle: titleMap[mode] ?? 'DANH SÁCH HỢP ĐỒNG',
    summaryLabel: 'Tổng số hợp đồng:',
    fileName: `Fiin_HRM_HopDong_${mode}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    headers,
    rows: payloadRows,
  };
}
