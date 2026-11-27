import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { API_V1_URL } from '../../../../core/api_config';
import {
  EmployeePermissionSettingItem,
  RoleDetailSettings,
  RoleModalItem,
  RolePermissionMatrix,
  RoleSummary,
  UnprovisionedEmployee,
} from './hrm_api_models';
import { HrmEmployeeApi } from './hrm_employee_api';

/**
 * Dịch vụ gọi API Phân quyền, Vai trò, Cấp duyệt & Cấp phát tài khoản HRM
 */
@Injectable({ providedIn: 'root' })
export class HrmRbacApi {
  private readonly http = inject(HttpClient);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly baseUrl = `${API_V1_URL}/hrm/role-settings`;

  getRoleSummaries(): Observable<RoleSummary[]> {
    return this.http.get<{ success: boolean; data: RoleSummary[] }>(`${this.baseUrl}/roles`).pipe(
      map((res) => res?.data || []),
      catchError(() => of([]))
    );
  }

  getRoleDetailSettings(roleId: number): Observable<RoleDetailSettings> {
    return this.http.get<{ success: boolean; data: RoleDetailSettings }>(`${this.baseUrl}/roles/${roleId}`).pipe(
      map((res) => res.data),
      catchError((err) => throwError(() => new Error(err?.error?.message || 'Không thể tải chi tiết vai trò.')))
    );
  }

  saveRoleDetailSettings(roleId: number, payload: RoleDetailSettings): Observable<unknown> {
    return this.http.put<{ success: boolean; message: string }>(`${this.baseUrl}/roles/${roleId}`, payload);
  }

  resetEmployeePassword(userId: number, payload: { newPassword: string; mustChangePassword?: boolean }): Observable<unknown> {
    return this.http.post<{ success: boolean; message: string }>(`${this.baseUrl}/users/${userId}/reset-password`, payload);
  }

  getUnprovisionedEmployees(params?: {
    pageIndex?: number;
    pageSize?: number;
    search?: string;
    branchId?: number | null;
  }): Observable<UnprovisionedEmployee[]> {
    return this.employeeApi
      .getEmployeesSimple({
        accountStatus: 0,
        pageIndex: params?.pageIndex || 1,
        pageSize: params?.pageSize || 50,
        search: params?.search,
        branchId: params?.branchId,
      })
      .pipe(
        map((items) =>
          (items || []).map((e) => ({
            employeeId: e.employeeId,
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            position: e.position,
            branchName: e.branchName,
            status: e.employeeStatus,
          }))
        ),
        catchError(() => of([]))
      );
  }

  createAccountForEmployee(req: {
    employeeId: number;
    username: string;
    password: string;
    roleId: number;
    mustChangePassword?: boolean;
  }): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(`${this.baseUrl}/employees/create-account`, req);
  }

  bulkCreateAccounts(req: {
    employeeIds: number[];
    defaultPassword: string;
    defaultRoleId?: number;
    mustChangePassword?: boolean;
  }): Observable<{ success: boolean; count: number; message: string }> {
    return this.http.post<{ success: boolean; count: number; message: string }>(
      `${this.baseUrl}/employees/bulk-create-accounts`,
      req
    );
  }

  assignEmployeeToRole(roleId: number, userId: number): Observable<unknown> {
    return this.http.post<{ success: boolean; message: string }>(`${this.baseUrl}/roles/${roleId}/assign/${userId}`, {});
  }

  removeEmployeeFromRole(roleId: number, userId: number): Observable<{ success: boolean; message: string }> {
    return this.http
      .delete<{ success: boolean; message: string }>(`${this.baseUrl}/roles/${roleId}/remove/${userId}`)
      .pipe(
        catchError((err) =>
          throwError(() => new Error(err?.error?.message || 'Không thể gỡ nhân viên khỏi vai trò.'))
        )
      );
  }

  changeEmployeeRole(
    userId: number,
    oldRoleId: number,
    newRoleId: number
  ): Observable<{ success: boolean; message: string }> {
    return this.http
      .put<{ success: boolean; message: string }>(`${this.baseUrl}/users/${userId}/change-role`, {
        userId,
        oldRoleId,
        newRoleId,
      })
      .pipe(
        catchError((err) =>
          throwError(() => new Error(err?.error?.message || 'Không thể thay đổi vai trò nhân sự.'))
        )
      );
  }

  updateEmployeeHierarchyAndRole(
    userId: number,
    roleId: number,
    hierarchyLevel: number,
    approvalLevel?: number
  ): Observable<{ success: boolean; message: string }> {
    return this.http
      .put<{ success: boolean; message: string }>(`${this.baseUrl}/users/${userId}/hierarchy-role`, {
        userId,
        roleId,
        hierarchyLevel,
        approvalLevel: approvalLevel || hierarchyLevel,
      })
      .pipe(
        catchError((err) =>
          throwError(() => new Error(err?.error?.message || 'Không thể cập nhật phân cấp & vai trò.'))
        )
      );
  }

  getPermissionMatrix(params?: {
    branchId?: string | number;
    search?: string;
    approvalLevel?: number;
  }): Observable<EmployeePermissionSettingItem[]> {
    let httpParams = new HttpParams();
    if (params?.branchId && params.branchId !== 'all') {
      httpParams = httpParams.set('branchId', params.branchId);
    }
    if (params?.search) {
      httpParams = httpParams.set('search', params.search.trim());
    }
    if (params?.approvalLevel !== undefined && params.approvalLevel >= 0) {
      httpParams = httpParams.set('approvalLevel', params.approvalLevel);
    }

    return this.http
      .get<{ success: boolean; data: EmployeePermissionSettingItem[] }>(`${this.baseUrl}/matrix`, {
        params: httpParams,
      })
      .pipe(
        map((res) => res?.data || []),
        catchError(() => of([]))
      );
  }

  updateEmployeeApprovalLevel(
    employeeId: number,
    approvalLevel: number,
    branchId?: number,
    note?: string
  ): Observable<{ success: boolean; message: string }> {
    return this.http.put<{ success: boolean; message: string }>(
      `${this.baseUrl}/employees/${employeeId}/approval-level`,
      { approvalLevel, branchId, note }
    );
  }

  getEmployeeRolesForModal(employeeId: number): Observable<RoleModalItem[]> {
    return this.http
      .get<{ success: boolean; data: RoleModalItem[] }>(`${this.baseUrl}/employees/${employeeId}/roles`)
      .pipe(
        map((res) => res?.data || []),
        catchError(() => of([]))
      );
  }

  assignRolesToEmployee(employeeId: number, roleIds: string): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(`${this.baseUrl}/employees/${employeeId}/roles`, {
      roleIds,
    });
  }

  getRolePermissionMatrix(): Observable<RolePermissionMatrix> {
    return this.http.get<{ success: boolean; data: RolePermissionMatrix }>(`${this.baseUrl}/permissions-matrix`).pipe(
      map((res) => res?.data ?? { permissions: [], mappings: [] }),
      catchError(() => of({ permissions: [], mappings: [] }))
    );
  }
}
