import { HrmEmployeeApi } from '../../../services/hrm_employee_api';
import { HrmShiftApi, ShiftScheduleWeekStatus } from '../../../services/hrm_shift_api';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { HrmLockConfirmPayload } from '../../../components/hrm_lock_modal/hrm_lock_modal';
import { GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import {
  PendingScheduleImportItem,
  WeekDayMeta,
  buildScheduleExportPayload,
  buildShiftAssignmentPayload,
  parseScheduleImportItems,
} from './shift_schedule_helpers';
import {
  buildBulkAssignScheduleObservable,
  buildBulkRemoveScheduleObservable,
  buildImportScheduleObservable,
  getWeekEndIso,
} from './shift_schedule_actions';
import { Employee } from '../../../models/employee';
import { ShiftAssignment, ShiftTemplate } from '../../../models/shift';

export function resolveNumericBranchId(
  rawBranch: string,
  employeeApi: HrmEmployeeApi,
  fallbackAll: number
): number {
  return rawBranch === 'all' ? fallbackAll : (employeeApi.normalizeBranchId(rawBranch) ?? fallbackAll);
}

export function performLockWeekRequest(params: {
  shiftApi: HrmShiftApi;
  employeeApi: HrmEmployeeApi;
  toast: AdminToastService;
  rawBranch: string;
  weekStart: string;
  weekRangeLabel: string;
  lockedBy: string;
  payload: HrmLockConfirmPayload;
  onStart: () => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}): void {
  params.onStart();
  const branchId = resolveNumericBranchId(params.rawBranch, params.employeeApi, 0);
  params.shiftApi
    .lockShiftSchedule({
      branchId,
      startDate: params.weekStart,
      lockedBy: params.lockedBy,
      password: params.payload.password,
    })
    .subscribe({
      next: () => {
        params.toast.success(`Đã khóa lịch ca tuần ${params.weekRangeLabel}!`);
        params.onSuccess();
      },
      error: (err: Error) => params.onError(err.message || 'Không thể khóa lịch ca tuần.'),
    });
}

export function performUnlockWeekRequest(params: {
  shiftApi: HrmShiftApi;
  employeeApi: HrmEmployeeApi;
  toast: AdminToastService;
  rawBranch: string;
  weekStart: string;
  weekRangeLabel: string;
  unlockedBy: string;
  payload: HrmLockConfirmPayload;
  onStart: () => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}): void {
  params.onStart();
  const branchId = resolveNumericBranchId(params.rawBranch, params.employeeApi, 0);
  params.shiftApi
    .unlockShiftSchedule({
      branchId,
      startDate: params.weekStart,
      password: params.payload.password,
      unlockReason: params.payload.reason,
      unlockedBy: params.unlockedBy,
    })
    .subscribe({
      next: () => {
        params.toast.success(`Đã mở khóa lịch ca tuần ${params.weekRangeLabel}!`);
        params.onSuccess();
      },
      error: (err: Error) => params.onError(err.message || 'Không thể mở khóa lịch ca tuần.'),
    });
}

export function performExportWeeklyExcel(params: {
  employeeApi: HrmEmployeeApi;
  toast: AdminToastService;
  rows: GridRow[];
  days: WeekDayMeta[];
  weekStart: string;
  weekRangeLabel: string;
  onDone: () => void;
}): void {
  const { headers, rows: payloadRows, fileName } = buildScheduleExportPayload(
    params.rows,
    params.days,
    params.weekStart
  );
  params.employeeApi
    .exportStandardExcel({
      templateKey: 'Fiin_HRM_Shift_Schedule',
      sheetName: 'Lịch ca tuần',
      reportTitle: `LỊCH PHÂN CA TUẦN (${params.weekRangeLabel})`,
      summaryLabel: 'Tổng số nhân sự:',
      fileName,
      headers,
      rows: payloadRows,
    })
    .subscribe({
      next: (blob) => {
        params.onDone();
        params.employeeApi.downloadExcelBlob(blob, fileName);
        params.toast.success('Đã xuất bảng lịch ca làm việc tuần ra tệp Excel!');
      },
      error: () => {
        params.onDone();
        params.toast.error('Không thể xuất tệp Excel lịch ca tuần. Vui lòng thử lại.');
      },
    });
}

export function performParseImportExcel(params: {
  file: File;
  employeeApi: HrmEmployeeApi;
  toast: AdminToastService;
  days: WeekDayMeta[];
  employees: Employee[];
  templates: ShiftTemplate[];
  assignments: ShiftAssignment[];
  onStart: () => void;
  onParsed: (items: PendingScheduleImportItem[], employeeCount: number) => void;
  onDone: () => void;
}): void {
  params.onStart();
  params.employeeApi.parseExcelRows(params.file).subscribe({
    next: ({ headers, rows }) => {
      params.onDone();
      const { items, employeeCount } = parseScheduleImportItems({
        headers,
        rows,
        days: params.days,
        employees: params.employees,
        templates: params.templates,
        assignments: params.assignments,
      });
      if (items.length === 0) {
        params.toast.info('Không có thay đổi phân ca hợp lệ nào cần cập nhật từ tệp Excel.');
        return;
      }
      params.onParsed(items, employeeCount);
    },
    error: () => {
      params.onDone();
      params.toast.error('Không thể đọc dữ liệu từ tệp Excel. Vui lòng kiểm tra lại định dạng.');
    },
  });
}

export function performSingleShiftUpdate(params: {
  shiftApi: HrmShiftApi;
  toast: AdminToastService;
  emp: Employee;
  isoDate: string;
  shiftCode: string;
  templates: ShiftTemplate[];
  existing: ShiftAssignment | undefined;
  removeMsg: string;
  saveMsg: (saved: ShiftAssignment) => string;
  onRemoved: (removedId: string) => void;
  onSaved: (saved: ShiftAssignment) => void;
  onDone?: () => void;
}): void {
  if (!params.shiftCode || params.shiftCode === 'OFF') {
    if (!params.existing) {
      params.onDone?.();
      return;
    }
    const removedId = params.existing.id;
    params.shiftApi.removeShiftAssignment(removedId).subscribe({
      next: () => {
        params.onRemoved(removedId);
        params.toast.info(params.removeMsg);
        params.onDone?.();
      },
      error: (err) => params.toast.error(err.message),
    });
    return;
  }

  const tmpl = params.templates.find((t) => t.code === params.shiftCode);
  if (!tmpl) return;

  params.shiftApi
    .saveShiftAssignment(buildShiftAssignmentPayload(params.emp, params.isoDate, tmpl, params.existing))
    .subscribe({
      next: (saved) => {
        params.onSaved(saved);
        params.toast.success(params.saveMsg(saved));
        params.onDone?.();
      },
      error: (err) => params.toast.error(err.message),
    });
}

export function performBulkShiftUpdate(params: {
  shiftApi: HrmShiftApi;
  toast: AdminToastService;
  targets: Employee[];
  dayIso: string;
  shiftCode: string;
  templates: ShiftTemplate[];
  assignments: ShiftAssignment[];
  onStart: () => void;
  onRemovedAll: (targetEmpIds: Set<string>) => void;
  onSavedAll: (targetEmpIds: Set<string>, savedList: ShiftAssignment[]) => void;
  onDone: () => void;
}): void {
  params.onStart();
  const targetEmpIds = new Set(params.targets.map((t) => t.id));

  if (!params.shiftCode || params.shiftCode === 'OFF') {
    const obs$ = buildBulkRemoveScheduleObservable(
      params.targets,
      params.dayIso,
      params.assignments,
      params.shiftApi
    );
    if (!obs$) {
      params.onDone();
      params.toast.info('Các nhân sự đã chọn đều đang nghỉ ngày này.');
      return;
    }
    obs$.subscribe({
      next: () => {
        params.onRemovedAll(targetEmpIds);
        params.onDone();
        params.toast.success(`Đã chuyển sang Nghỉ ngày ${params.dayIso} cho ${params.targets.length} nhân sự!`);
      },
      error: (err: Error) => {
        params.onDone();
        params.toast.error(err.message || 'Không thể hủy ca hàng loạt.');
      },
    });
    return;
  }

  const tmpl = params.templates.find((t) => t.code === params.shiftCode);
  if (!tmpl) {
    params.onDone();
    return;
  }

  buildBulkAssignScheduleObservable(
    params.targets,
    params.dayIso,
    tmpl,
    params.assignments,
    params.shiftApi
  ).subscribe({
    next: (savedList) => {
      params.onSavedAll(targetEmpIds, savedList);
      params.onDone();
      params.toast.success(`Đã xếp ca ${tmpl.code} ngày ${params.dayIso} cho ${params.targets.length} nhân sự!`);
    },
    error: (err: Error) => {
      params.onDone();
      params.toast.error(err.message || 'Có lỗi xảy ra khi xếp ca hàng loạt.');
    },
  });
}

export function performImportConfirm(params: {
  items: PendingScheduleImportItem[];
  templates: ShiftTemplate[];
  assignments: ShiftAssignment[];
  shiftApi: HrmShiftApi;
  toast: AdminToastService;
  onStart: () => void;
  onSuccess: () => void;
  onDone: () => void;
}): void {
  const built = buildImportScheduleObservable(
    params.items,
    params.templates,
    params.assignments,
    params.shiftApi
  );
  if (!built) {
    params.onDone();
    return;
  }
  params.onStart();
  built.obs$.subscribe({
    next: () => {
      params.toast.success(`Đã nhập thành công ${built.count} lượt phân ca từ tệp Excel!`);
      params.onSuccess();
    },
    error: () => {
      params.onDone();
      params.toast.error('Có lỗi xảy ra khi lưu lịch phân ca từ Excel.');
    },
  });
}

export function performLoadScheduleBundle(params: {
  employeeApi: HrmEmployeeApi;
  shiftApi: HrmShiftApi;
  branchId: string;
  weekStart: string;
  pageSize: number;
  searchQuery: string;
  onEmployees: (items: Employee[], hasMore: boolean) => void;
  onTemplates: (templates: ShiftTemplate[]) => void;
  onAssignments: (assignments: ShiftAssignment[]) => void;
  onAssignmentsDone: () => void;
  onWeekStatus: (status: ShiftScheduleWeekStatus | null) => void;
  onWeekStatusDone: () => void;
}): void {
  params.employeeApi
    .getEmployees({ page: 1, size: params.pageSize, branchId: params.branchId, status: 'working', q: params.searchQuery })
    .subscribe((res) =>
      params.onEmployees(res.items, res.items.length >= params.pageSize && res.items.length < res.total)
    );

  params.shiftApi.getShiftTemplates(params.branchId).subscribe((res) => params.onTemplates(res));

  const end = getWeekEndIso(params.weekStart);
  params.shiftApi.getWeekSchedule({ branchId: params.branchId, startDate: params.weekStart, endDate: end }).subscribe({
    next: (res) => {
      params.onAssignments(res);
      params.onAssignmentsDone();
    },
    error: () => params.onAssignmentsDone(),
  });

  const numericBranchId = resolveNumericBranchId(params.branchId, params.employeeApi, 1);
  params.shiftApi.getShiftScheduleWeekStatus(numericBranchId, params.weekStart).subscribe({
    next: (status) => {
      params.onWeekStatus(status);
      params.onWeekStatusDone();
    },
    error: () => params.onWeekStatusDone(),
  });
}

export function performLoadEmployeesPage(params: {
  employeeApi: HrmEmployeeApi;
  branchId: string;
  page: number;
  pageSize: number;
  searchQuery: string;
  onSuccess: (items: Employee[], total: number) => void;
  onError: () => void;
}): void {
  params.employeeApi
    .getEmployees({
      page: params.page,
      size: params.pageSize,
      branchId: params.branchId,
      status: 'working',
      q: params.searchQuery,
    })
    .subscribe({
      next: (res) => params.onSuccess(res.items || [], res.total),
      error: () => params.onError(),
    });
}
