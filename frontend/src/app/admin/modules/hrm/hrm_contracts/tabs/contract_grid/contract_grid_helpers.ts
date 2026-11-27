import { GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { ContractType } from '../../../models/employee';
import { ContractItem, ContractTabMode } from '../../../services/hrm_contract_api';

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
