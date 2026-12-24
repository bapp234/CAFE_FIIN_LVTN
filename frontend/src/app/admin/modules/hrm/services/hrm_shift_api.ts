import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, throwError } from 'rxjs';
import {
  ApplyWeekToMonthResult,
  FixedOfficeEmployee,
  ScheduleOverlay,
  ShiftAssignment,
  ShiftScope,
  ShiftTemplate,
  WeekScheduleQuery,
} from '../models/shift';
import { API_V1_URL } from '../../../../core/api_config';

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: string[];
}

export interface ShiftScheduleWeekStatus {
  weekId: number;
  branchId: number;
  year: number;
  weekNumber: number;
  startDate: string;
  endDate: string;
  isLocked: boolean;
  lockedBy?: string;
  lockedAt?: string;
}

export interface LockShiftScheduleRequest {
  branchId: number;
  startDate: string;
  lockedBy?: string;
  password?: string;
}

export interface UnlockShiftScheduleRequest {
  branchId: number;
  startDate: string;
  password?: string;
  unlockReason?: string;
  unlockedBy?: string;
}

@Injectable({ providedIn: 'root' })
export class HrmShiftApi {

  private mapAssignmentDto(dto: any): ShiftAssignment {
    return {
      id: String(dto.id),
      employeeId: String(dto.employeeId),
      employeeCode: dto.employeeCode || '',
      employeeName: dto.employeeName || '',
      position: dto.position || '',
      branchId: String(dto.branchId ?? ''),
      branchName: dto.branchName || '',
      date: dto.date,
      shiftId: String(dto.shiftId ?? ''),
      shiftCode: dto.shiftCode || '',
      shiftName: dto.shiftName || '',
      startTime: dto.startTime || '',
      endTime: dto.endTime || '',
      registeredBy: dto.registeredBy || 'manager',
      status: dto.status || 'scheduled',
      note: dto.note,
      reviewedBy: dto.reviewedBy ?? null,
      reviewedByName: dto.reviewedByName ?? null,
      reviewedAt: dto.reviewedAt ?? null,
      reviewNote: dto.reviewNote ?? null,
      createdAt: dto.createdAt ?? null,
    };
  }

  getShiftTemplates(branchId?: string): Observable<ShiftTemplate[]> {
    let params = new HttpParams();
    if (branchId && branchId !== 'all') {
      params = params.set('branchId', branchId);
    }
    return this.http.get<ApiResponse<any[]>>(`${API_V1_URL}/shifts/templates`, { params }).pipe(
      map((res) => {
        const items = res?.data || [];
        const mapped: ShiftTemplate[] = items.map((t, idx) => ({
          id: String(t.templateId ?? t.id ?? idx + 1),
          code: t.shiftCode || t.code,
          name: t.shiftName || t.name,
          startTime: String(t.startTime || '').slice(0, 5),
          endTime: String(t.endTime || '').slice(0, 5),
          breakMinutes: Number(t.breakMinutes ?? 0),
          standardHours: Number(t.standardHours ?? 5.5),
          color: (t.colorCode || (['emerald', 'amber', 'indigo', 'rose', 'sky'][idx % 5])) as ShiftTemplate['color'],
          shiftScope: (t.shiftScope || 'full_time_branch') as ShiftScope,
          fixedDaysOfWeek: t.fixedDaysOfWeek ?? null,
          saturdayEndTime: t.saturdayEndTime ? String(t.saturdayEndTime).slice(0, 5) : null,
          saturdayHours: t.saturdayHours != null ? Number(t.saturdayHours) : null,
          branchId: 'all',
        }));
        return mapped;
      })
    );
  }

  private toSqlTime(t?: string | null): string | null {
    if (!t) return null;
    return t.length === 5 ? `${t}:00` : t;
  }

  createShiftTemplate(data: Partial<ShiftTemplate>): Observable<ShiftTemplate> {
    const startTime = this.toSqlTime(data.startTime || '08:00') || '08:00:00';
    const endTime = this.toSqlTime(data.endTime || '16:00') || '16:00:00';
    const payload = {
      templateId: null,
      shiftCode: (data.code || `CA-${Date.now()}`).trim().toUpperCase(),
      shiftName: (data.name || 'Ca làm việc mới').trim(),
      startTime,
      endTime,
      breakMinutes: Number(data.breakMinutes ?? 0),
      standardHours: Number(data.standardHours ?? 8),
      colorCode: data.color || 'emerald',
      isActive: true,
      shiftScope: data.shiftScope || 'full_time_branch',
      fixedDaysOfWeek: data.shiftScope === 'fixed_office' ? (data.fixedDaysOfWeek || '1,2,3,4,5') : null,
      saturdayEndTime: data.shiftScope === 'fixed_office' ? this.toSqlTime(data.saturdayEndTime) : null,
      saturdayHours: data.shiftScope === 'fixed_office' && data.saturdayHours != null ? Number(data.saturdayHours) : null,
    };

    return this.http
      .post<ApiResponse<{ templateId: number; shiftCode: string }>>(
        `${API_V1_URL}/shifts/templates`,
        payload
      )
      .pipe(
        map((res) => ({
          id: String(res?.data?.templateId ?? Date.now()),
          code: payload.shiftCode,
          name: payload.shiftName,
          startTime: payload.startTime.slice(0, 5),
          endTime: payload.endTime.slice(0, 5),
          breakMinutes: payload.breakMinutes,
          standardHours: payload.standardHours,
          color: (payload.colorCode as ShiftTemplate['color']) || 'emerald',
          shiftScope: payload.shiftScope as ShiftScope,
          fixedDaysOfWeek: payload.fixedDaysOfWeek,
          saturdayEndTime: payload.saturdayEndTime ? payload.saturdayEndTime.slice(0, 5) : null,
          saturdayHours: payload.saturdayHours,
          branchId: data.branchId || 'all',
        }))
      );
  }

  updateShiftTemplate(id: string, data: Partial<ShiftTemplate>): Observable<ShiftTemplate> {
    const numId = parseInt(String(id), 10);
    const startTime = this.toSqlTime(data.startTime || '08:00') || '08:00:00';
    const endTime = this.toSqlTime(data.endTime || '16:00') || '16:00:00';
    const payload = {
      templateId: !isNaN(numId) && numId > 0 ? numId : null,
      shiftCode: (data.code || '').trim().toUpperCase(),
      shiftName: (data.name || '').trim(),
      startTime,
      endTime,
      breakMinutes: Number(data.breakMinutes ?? 0),
      standardHours: Number(data.standardHours ?? 8),
      colorCode: data.color || 'emerald',
      isActive: true,
      shiftScope: data.shiftScope || 'full_time_branch',
      fixedDaysOfWeek: data.shiftScope === 'fixed_office' ? (data.fixedDaysOfWeek || '1,2,3,4,5') : null,
      saturdayEndTime: data.shiftScope === 'fixed_office' ? this.toSqlTime(data.saturdayEndTime) : null,
      saturdayHours: data.shiftScope === 'fixed_office' && data.saturdayHours != null ? Number(data.saturdayHours) : null,
    };

    return this.http
      .post<ApiResponse<{ templateId: number; shiftCode: string }>>(
        `${API_V1_URL}/shifts/templates`,
        payload
      )
      .pipe(
        map((res) => ({
          id: String(res?.data?.templateId ?? id),
          code: payload.shiftCode,
          name: payload.shiftName,
          startTime: payload.startTime.slice(0, 5),
          endTime: payload.endTime.slice(0, 5),
          breakMinutes: payload.breakMinutes,
          standardHours: payload.standardHours,
          color: (payload.colorCode as ShiftTemplate['color']) || 'emerald',
          shiftScope: payload.shiftScope as ShiftScope,
          fixedDaysOfWeek: payload.fixedDaysOfWeek,
          saturdayEndTime: payload.saturdayEndTime ? payload.saturdayEndTime.slice(0, 5) : null,
          saturdayHours: payload.saturdayHours,
          branchId: data.branchId || 'all',
        }))
      );
  }

  deleteShiftTemplate(id: string): Observable<void> {
    const numId = parseInt(String(id), 10);
    if (isNaN(numId) || numId <= 0) {
      return throwError(() => new Error('Mã mẫu ca không hợp lệ.'));
    }
    return this.http
      .delete<ApiResponse<boolean>>(`${API_V1_URL}/shifts/templates/${numId}`)
      .pipe(map(() => void 0));
  }

  /**
   * Lấy lịch làm việc đã đăng ký trong tuần theo chi nhánh (từ SQL Server)
   */
  getWeekSchedule(query: WeekScheduleQuery): Observable<ShiftAssignment[]> {
    let params = new HttpParams()
      .set('startDate', query.startDate)
      .set('endDate', query.endDate);

    if (query.branchId && query.branchId !== 'all' && !isNaN(Number(query.branchId))) {
      params = params.set('branchId', String(Number(query.branchId)));
    }
    if (query.employeeId && query.employeeId !== 'all' && !isNaN(Number(query.employeeId))) {
      params = params.set('employeeId', String(Number(query.employeeId)));
    }
    if (query.status && query.status !== 'all') {
      params = params.set('status', query.status);
    }

    return this.http
      .get<ApiResponse<any[]>>(`${API_V1_URL}/shifts/assignments`, { params })
      .pipe(
        map((res) => (res?.data || []).map((d) => this.mapAssignmentDto(d)))
      );
  }

  /**
   * Lưu hoặc cập nhật lịch phân ca trực tiếp vào SQL Server (dbo.ShiftAssignments)
   */
  saveShiftAssignment(asg: ShiftAssignment): Observable<ShiftAssignment> {
    const empIdNum = parseInt(String(asg.employeeId).replace(/\D/g, ''), 10);
    const branchIdNum = parseInt(String(asg.branchId || '').replace(/\D/g, ''), 10);
    const tmplIdNum = parseInt(String(asg.shiftId || ''), 10);

    const payload = {
      employeeId: isNaN(empIdNum) ? 0 : empIdNum,
      workDate: asg.date,
      shiftCode: asg.shiftCode,
      templateId: !isNaN(tmplIdNum) && tmplIdNum > 0 ? tmplIdNum : null,
      branchId: !isNaN(branchIdNum) && branchIdNum > 0 ? branchIdNum : null,
      registeredBy: asg.registeredBy || 'manager',
      status: asg.status || 'scheduled',
      note: asg.note || null,
    };

    return this.http
      .post<ApiResponse<any>>(`${API_V1_URL}/shifts/assignments`, payload)
      .pipe(
        map((res) => this.mapAssignmentDto(res.data)),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể lưu phân ca vào cơ sở dữ liệu.';
          return throwError(() => new Error(msg));
        })
      );
  }

  removeShiftAssignment(assignmentId: string): Observable<void> {
    const numId = parseInt(String(assignmentId), 10);
    if (isNaN(numId) || numId <= 0) {
      return throwError(() => new Error('Mã phân ca không hợp lệ.'));
    }

    return this.http
      .delete<ApiResponse<boolean>>(`${API_V1_URL}/shifts/assignments/${numId}`)
      .pipe(
        map(() => void 0),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể hủy phân ca trong cơ sở dữ liệu.';
          return throwError(() => new Error(msg));
        })
      );
  }

  /**
   * Cấp quản lý (>= 3) phê duyệt hoặc từ chối đăng ký ca làm của nhân viên
   */
  reviewShiftAssignment(
    assignmentId: string,
    decision: 'approved' | 'rejected',
    reviewNote?: string
  ): Observable<ShiftAssignment> {
    const numId = parseInt(String(assignmentId), 10);
    if (isNaN(numId) || numId <= 0) {
      return throwError(() => new Error('Mã đăng ký ca không hợp lệ.'));
    }

    return this.http
      .post<ApiResponse<any>>(`${API_V1_URL}/shifts/assignments/${numId}/review`, {
        decision,
        reviewNote: reviewNote?.trim() || null,
      })
      .pipe(
        map((res) => this.mapAssignmentDto(res.data)),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể xử lý duyệt đăng ký ca.';
          return throwError(() => new Error(msg));
        })
      );
  }

  /**
   * Lấy danh sách ca làm việc đã đăng ký hôm nay (từ SQL Server)
   */
  getTodayShifts(branchId?: string): Observable<ShiftAssignment[]> {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return this.getWeekSchedule({ startDate: today, endDate: today, branchId: branchId ?? 'all' }).pipe(
      map((list) => list.filter((a) => a.status !== 'cancelled'))
    );
  }

  private readonly http = inject(HttpClient);

  /**
   * Lấy trạng thái khóa lịch ca tuần từ Backend API
   */
  getShiftScheduleWeekStatus(branchId: number, startDate: string): Observable<ShiftScheduleWeekStatus | null> {
    const params = new HttpParams()
      .set('branchId', branchId.toString())
      .set('startDate', startDate);

    return this.http.get<ApiResponse<ShiftScheduleWeekStatus | null>>(`${API_V1_URL}/shifts/week-status`, { params }).pipe(
      map((res) => res.data)
    );
  }

  /**
   * Khóa lịch phân ca tuần
   */
  lockShiftSchedule(req: LockShiftScheduleRequest): Observable<boolean> {
    return this.http.post<ApiResponse<boolean>>(`${API_V1_URL}/shifts/lock-week`, req).pipe(
      map(res => res.success),
      catchError(err => {
        const msg = err.error?.message || err.message || 'Không thể khóa lịch phân ca tuần';
        return throwError(() => new Error(msg));
      })
    );
  }

  /**
   * Mở khóa lịch phân ca tuần
   */
  unlockShiftSchedule(req: UnlockShiftScheduleRequest): Observable<boolean> {
    return this.http.post<ApiResponse<boolean>>(`${API_V1_URL}/shifts/unlock-week`, req).pipe(
      map(res => res.success),
      catchError(err => {
        const msg = err.error?.message || err.message || 'Không thể mở khóa lịch phân ca tuần';
        return throwError(() => new Error(msg));
      })
    );
  }

  applyWeekToMonth(req: {
    sourceWeekStart: string;
    employeeId?: number | null;
    branchId?: number | null;
  }): Observable<{ result: ApplyWeekToMonthResult; message: string }> {
    return this.http
      .post<ApiResponse<ApplyWeekToMonthResult>>(`${API_V1_URL}/shifts/apply-month`, req)
      .pipe(
        map((res) => ({ result: res.data, message: res.message })),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể áp dụng lịch mẫu cho cả tháng.';
          return throwError(() => new Error(msg));
        })
      );
  }

  getFixedOfficeEmployees(branchId?: string): Observable<FixedOfficeEmployee[]> {
    let params = new HttpParams();
    if (branchId && branchId !== 'all' && !isNaN(Number(branchId))) {
      params = params.set('branchId', String(Number(branchId)));
    }
    return this.http
      .get<ApiResponse<FixedOfficeEmployee[]>>(`${API_V1_URL}/shifts/fixed-office`, { params })
      .pipe(map((res) => res?.data || []));
  }

  setEmployeeFixedShift(employeeId: number, fixedShiftCode: string): Observable<FixedOfficeEmployee | null> {
    return this.http
      .put<ApiResponse<FixedOfficeEmployee | null>>(
        `${API_V1_URL}/shifts/fixed-office/${employeeId}`,
        { fixedShiftCode }
      )
      .pipe(
        map((res) => res?.data ?? null),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể cập nhật ca hành chính cố định.';
          return throwError(() => new Error(msg));
        })
      );
  }

  syncFixedOfficeSchedule(
    startDate: string,
    endDate: string,
    employeeId?: number | null
  ): Observable<{ syncedCount: number; message: string }> {
    return this.http
      .post<ApiResponse<{ syncedCount: number }>>(`${API_V1_URL}/shifts/fixed-office/sync`, {
        startDate,
        endDate,
        employeeId: employeeId ?? null,
      })
      .pipe(
        map((res) => ({ syncedCount: res?.data?.syncedCount ?? 0, message: res.message })),
        catchError((err) => {
          const msg = err?.error?.message || err?.message || 'Không thể đồng bộ lịch hành chính cố định.';
          return throwError(() => new Error(msg));
        })
      );
  }

  getWeekScheduleOverlays(query: WeekScheduleQuery): Observable<ScheduleOverlay[]> {
    let params = new HttpParams()
      .set('startDate', query.startDate)
      .set('endDate', query.endDate);

    if (query.branchId && query.branchId !== 'all' && !isNaN(Number(query.branchId))) {
      params = params.set('branchId', String(Number(query.branchId)));
    }
    if (query.employeeId && query.employeeId !== 'all' && !isNaN(Number(query.employeeId))) {
      params = params.set('employeeId', String(Number(query.employeeId)));
    }

    return this.http
      .get<ApiResponse<ScheduleOverlay[]>>(`${API_V1_URL}/shifts/week-overlays`, { params })
      .pipe(map((res) => res?.data || []));
  }
}
