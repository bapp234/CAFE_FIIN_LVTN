import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { API_V1_URL } from '../../../../core/api_config';
import {
  ApiResponse,
  AttendanceCorrectionRequestItem,
  AttendanceMonthlySummaryItem,
  AttendancePeriodStatus,
  CreateAttendanceCorrectionRequestPayload,
  CreateLeaveRequestPayload,
  CreateOvertimeRequestPayload,
  HolidayItem,
  LeaveRequestItem,
  LeaveTypeItem,
  LockAttendancePeriodRequest,
  OvertimeRequestItem,
  OvertimeTypeItem,
  ProcessHrmRequestPayload,
  SaveLeaveTypeRequest,
  SaveOvertimeTypeRequest,
  UnlockAttendancePeriodRequest,
  normalizeBranchId,
} from './hrm_api_models';

/**
 * Dịch vụ gọi API Chấm công, Khóa kỳ công, Thiết lập OT/Phép & Đơn từ HRM
 */
@Injectable({ providedIn: 'root' })
export class HrmAttendanceOpsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/attendance`;

  adjustAttendanceManual(payload: {
    employeeId: number;
    workDate: string;
    checkInTime: string;
    checkOutTime: string;
    adjustedBy: string;
    adjustedReason: string;
  }): Observable<number> {
    return this.http
      .post<ApiResponse<number>>(`${this.baseUrl}/adjust-manual`, payload)
      .pipe(map((res) => res.data ?? 0));
  }

  getAttendanceMonthlySummary(
    periodMonth: string,
    branchId?: string | number | null,
    search?: string
  ): Observable<AttendanceMonthlySummaryItem[]> {
    let params = new HttpParams().set('periodMonth', periodMonth);
    const normalizedBranch = this.parseBranchFilter(branchId);
    if (normalizedBranch !== null && normalizedBranch > 0) {
      params = params.set('branchId', normalizedBranch.toString());
    }
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.getList<AttendanceMonthlySummaryItem>(
      `${this.baseUrl}/monthly-summary`,
      params,
      'Không thể tải bảng tổng hợp công tháng'
    );
  }

  getOvertimeTypes(scope?: string, search?: string): Observable<OvertimeTypeItem[]> {
    return this.getList<OvertimeTypeItem>(
      `${this.baseUrl}/overtime-types`,
      this.buildScopeParams(scope, search),
      'Không thể tải danh mục mã tăng ca'
    );
  }

  saveOvertimeType(req: SaveOvertimeTypeRequest): Observable<number> {
    return this.postNumber(`${this.baseUrl}/overtime-types`, req, 'Không thể lưu mã tăng ca');
  }

  deleteOvertimeType(id: number): Observable<boolean> {
    return this.deleteBool(`${this.baseUrl}/overtime-types/${id}`, 'Không thể xóa mã tăng ca');
  }

  getLeaveTypes(scope?: string, search?: string): Observable<LeaveTypeItem[]> {
    return this.getList<LeaveTypeItem>(
      `${this.baseUrl}/leave-types`,
      this.buildScopeParams(scope, search),
      'Không thể tải danh mục mã nghỉ phép'
    );
  }

  saveLeaveType(req: SaveLeaveTypeRequest): Observable<number> {
    return this.postNumber(`${this.baseUrl}/leave-types`, req, 'Không thể lưu mã nghỉ phép');
  }

  deleteLeaveType(id: number): Observable<boolean> {
    return this.deleteBool(`${this.baseUrl}/leave-types/${id}`, 'Không thể xóa mã nghỉ phép');
  }

  getHolidaysByYear(year: number): Observable<HolidayItem[]> {
    const params = new HttpParams().set('year', year.toString());
    return this.getList<HolidayItem>(
      `${this.baseUrl}/holidays`,
      params,
      'Không thể tải danh sách ngày lễ'
    );
  }

  getOvertimeRequests(
    periodMonth?: string,
    branchId?: string | number | null,
    status?: string,
    search?: string
  ): Observable<OvertimeRequestItem[]> {
    return this.getList<OvertimeRequestItem>(
      `${this.baseUrl}/overtime-requests`,
      this.buildRequestFilterParams(periodMonth, branchId, status, search),
      'Không thể tải danh sách đơn xin tăng ca'
    );
  }

  createOvertimeRequest(req: CreateOvertimeRequestPayload): Observable<number> {
    return this.postNumber(`${this.baseUrl}/overtime-requests`, req, 'Không thể tạo đơn xin tăng ca');
  }

  processOvertimeRequest(id: number, req: ProcessHrmRequestPayload): Observable<boolean> {
    return this.postBool(
      `${this.baseUrl}/overtime-requests/${id}/process`,
      req,
      'Không thể xử lý đơn tăng ca'
    );
  }

  getCorrectionRequests(
    periodMonth?: string,
    branchId?: string | number | null,
    status?: string,
    search?: string
  ): Observable<AttendanceCorrectionRequestItem[]> {
    return this.getList<AttendanceCorrectionRequestItem>(
      `${this.baseUrl}/correction-requests`,
      this.buildRequestFilterParams(periodMonth, branchId, status, search),
      'Không thể tải danh sách đơn bù công'
    );
  }

  createCorrectionRequest(req: CreateAttendanceCorrectionRequestPayload): Observable<number> {
    return this.postNumber(`${this.baseUrl}/correction-requests`, req, 'Không thể tạo đơn bù công');
  }

  processCorrectionRequest(id: number, req: ProcessHrmRequestPayload): Observable<boolean> {
    return this.postBool(
      `${this.baseUrl}/correction-requests/${id}/process`,
      req,
      'Không thể xử lý đơn bù công'
    );
  }

  getLeaveRequests(
    periodMonth?: string,
    branchId?: string | number | null,
    status?: string,
    search?: string
  ): Observable<LeaveRequestItem[]> {
    return this.getList<LeaveRequestItem>(
      `${this.baseUrl}/leave-requests`,
      this.buildRequestFilterParams(periodMonth, branchId, status, search),
      'Không thể tải danh sách đơn xin nghỉ phép'
    );
  }

  createLeaveRequest(req: CreateLeaveRequestPayload): Observable<number> {
    return this.postNumber(`${this.baseUrl}/leave-requests`, req, 'Không thể tạo đơn xin nghỉ phép');
  }

  processLeaveRequest(id: number, req: ProcessHrmRequestPayload): Observable<boolean> {
    return this.postBool(
      `${this.baseUrl}/leave-requests/${id}/process`,
      req,
      'Không thể xử lý đơn nghỉ phép'
    );
  }

  getAttendancePeriodStatus(branchId: number | null, periodMonth: string): Observable<AttendancePeriodStatus | null> {
    let params = new HttpParams().set('periodMonth', periodMonth);
    if (branchId !== null && branchId > 0) {
      params = params.set('branchId', branchId.toString());
    }
    return this.http.get<ApiResponse<AttendancePeriodStatus | null>>(`${this.baseUrl}/period-status`, { params }).pipe(
      map((res) => res.data),
      catchError((err) => {
        console.warn('Lỗi lấy trạng thái kỳ công từ API backend, sử dụng trạng thái mở mặc định:', err);
        return of(null);
      })
    );
  }

  lockAttendancePeriod(req: LockAttendancePeriodRequest): Observable<boolean> {
    return this.postBool(`${this.baseUrl}/lock-period`, req, 'Không thể chốt và khóa bảng công');
  }

  unlockAttendancePeriod(req: UnlockAttendancePeriodRequest): Observable<boolean> {
    return this.postBool(`${this.baseUrl}/unlock-period`, req, 'Không thể mở khóa bảng công');
  }

  private getList<T>(url: string, params: HttpParams, fallbackMsg: string): Observable<T[]> {
    return this.http.get<ApiResponse<T[]>>(url, { params }).pipe(
      map((res) => res.data ?? []),
      catchError((err) => throwError(() => new Error(err.error?.message || err.message || fallbackMsg)))
    );
  }

  private postNumber(url: string, body: unknown, fallbackMsg: string): Observable<number> {
    return this.http.post<ApiResponse<number>>(url, body).pipe(
      map((res) => res.data),
      catchError((err) => throwError(() => new Error(err.error?.message || err.message || fallbackMsg)))
    );
  }

  private postBool(url: string, body: unknown, fallbackMsg: string): Observable<boolean> {
    return this.http.post<ApiResponse<boolean>>(url, body).pipe(
      map((res) => res.success),
      catchError((err) => throwError(() => new Error(err.error?.message || err.message || fallbackMsg)))
    );
  }

  private deleteBool(url: string, fallbackMsg: string): Observable<boolean> {
    return this.http.delete<ApiResponse<boolean>>(url).pipe(
      map((res) => res.success),
      catchError((err) => throwError(() => new Error(err.error?.message || err.message || fallbackMsg)))
    );
  }

  private buildScopeParams(scope?: string, search?: string): HttpParams {
    let params = new HttpParams();
    if (scope && scope !== 'all') params = params.set('scope', scope);
    if (search && search.trim()) params = params.set('search', search.trim());
    return params;
  }

  private buildRequestFilterParams(
    periodMonth?: string,
    branchId?: string | number | null,
    status?: string,
    search?: string
  ): HttpParams {
    let params = new HttpParams();
    if (periodMonth) params = params.set('periodMonth', periodMonth);
    const bId = this.parseBranchFilter(branchId);
    if (bId !== null && bId > 0) params = params.set('branchId', bId.toString());
    if (status && status !== 'all') params = params.set('status', status);
    if (search && search.trim()) params = params.set('search', search.trim());
    return params;
  }

  private parseBranchFilter(branchId?: string | number | null): number | null {
    if (typeof branchId === 'number') return branchId;
    if (branchId && branchId !== 'all') return normalizeBranchId(branchId);
    return null;
  }

  getMobileAttendanceState(): Observable<MobileAttendanceState> {
    return this.http
      .get<ApiResponse<MobileAttendanceState>>(`${this.baseUrl}/mobile-state`, { withCredentials: true })
      .pipe(
        map((res) => {
          if (!res.success || !res.data) throw new Error(res.message || 'Không thể tải trạng thái chấm công.');
          return res.data;
        }),
        catchError((err) => throwError(() => new Error(err.error?.message || err.message || 'Không thể tải trạng thái chấm công.')))
      );
  }

  registerBiometricDevice(payload: {
    credentialId: string;
    publicKeySpki: string;
    clientDataJson: string;
  }): Observable<boolean> {
    return this.postBool(
      `${this.baseUrl}/biometric-register`,
      payload,
      'Không thể đăng ký sinh trắc học thiết bị.'
    );
  }

  resetBiometricDevice(employeeId?: number): Observable<boolean> {
    const url = employeeId
      ? `${this.baseUrl}/biometric-register/${employeeId}`
      : `${this.baseUrl}/biometric-register`;
    return this.deleteBool(url, 'Không thể gỡ thiết bị sinh trắc học.');
  }

  registerFace(descriptor: number[]): Observable<boolean> {
    return this.postBool(
      `${this.baseUrl}/face-register`,
      { descriptor },
      'Không thể đăng ký khuôn mặt chấm công.'
    );
  }

  resetFace(employeeId?: number): Observable<boolean> {
    const url = employeeId
      ? `${this.baseUrl}/face-register/${employeeId}`
      : `${this.baseUrl}/face-register`;
    return this.deleteBool(url, 'Không thể gỡ dữ liệu khuôn mặt.');
  }

  mobilePunch(payload: {
    punchType: 'check_in' | 'check_out';
    mode: 'gps' | 'pos_qr';
    posCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    faceDescriptor: number[];
  }): Observable<{ message: string; data: MobilePunchResult }> {
    return this.http
      .post<ApiResponse<MobilePunchResult>>(`${this.baseUrl}/mobile-punch`, payload, { withCredentials: true })
      .pipe(
        map((res) => {
          if (!res.success || !res.data) throw new Error(res.message || 'Chấm công thất bại.');
          return { message: res.message || 'Chấm công thành công.', data: res.data };
        }),
        catchError((err) => throwError(() => new Error(err.error?.message || err.message || 'Chấm công thất bại.')))
      );
  }
}

export interface MobileAttendanceSummary {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number | null;
  branchCode: string | null;
  branchName: string | null;
  branchLatitude: number | null;
  branchLongitude: number | null;
  allowedRadiusMeters: number;
  hasBiometricDevice: boolean;
  webAuthnCredentialId: string | null;
  hasFaceProfile: boolean;
  faceRegisteredAt: string | null;
  shiftAssignmentId: number | null;
  shiftCode: string | null;
  shiftName: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  attendanceId: number | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  workHours: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  attendanceStatus: string;
  checkInDistanceMeters: number | null;
  checkOutDistanceMeters: number | null;
  earlyCheckInMinutes: number;
  lateGraceMinutes: number;
  earlyLeaveGraceMinutes: number;
  maxCheckOutAfterMinutes: number;
  maxGpsAccuracyMeters: number;
}

export interface MobileAttendanceHistoryItem {
  attendanceId: number;
  workDate: string;
  shiftCode: string;
  shiftName: string;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  workHours: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  attendanceStatus: string;
  attendanceMethod: string;
  checkInDistanceMeters: number | null;
  checkOutDistanceMeters: number | null;
  branchName: string;
}

export interface MobileAttendanceState {
  serverNow: string;
  challenge: string;
  summary: MobileAttendanceSummary | null;
  history: MobileAttendanceHistoryItem[];
}

export interface MobilePunchResult {
  attendanceId: number;
  workDate: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  workHours: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  attendanceStatus: string;
  checkInDistanceMeters: number | null;
  checkOutDistanceMeters: number | null;
}
