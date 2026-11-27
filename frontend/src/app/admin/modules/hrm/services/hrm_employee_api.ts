import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { Page } from '../../../shared/models/page';
import {
  AllowedWorkflowItem,
  ContractType,
  CreateEmployeeDto,
  Employee,
  EmployeeFilterQuery,
  EmployeeFullProfile,
  EmployeeImportPreviewResult,
  EmployeeImportSaveRequest,
  EmployeeImportSaveResult,
  UpdateEmployeeProfileDto,
} from '../models/employee';
import { GridColumn, GridDataset, GridRow } from '../../../shared/components/admin_grid_table/admin_grid_table';
import { API_V1_URL } from '../../../../core/api_config';
import {
  ApiResponse,
  EmployeeSimpleItem,
  HrmDashboardSummary,
  normalizeBranchId as normalizeBranchIdHelper,
} from './hrm_api_models';

export * from './hrm_api_models';

/**
 * Dịch vụ gọi API Hồ sơ Nhân sự, Phân cấp, Lưới nhân sự, Import/Export Excel & Dashboard HRM
 */
@Injectable({ providedIn: 'root' })
export class HrmEmployeeApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/employees`;
  private localEmployees: Employee[] = [];

  getEmployees(query: EmployeeFilterQuery, _currentUserRole?: string, currentUsername?: string): Observable<Page<Employee>> {
    let params = new HttpParams();
    if (currentUsername) params = params.set('currentUsername', currentUsername);
    if (query.branchId && query.branchId !== 'all') {
      const bId = this.normalizeBranchId(query.branchId);
      if (bId) params = params.set('branchId', bId);
    }
    if (query.status && query.status !== 'all') {
      params = params.set('status', query.status === 'working' ? 'active' : query.status);
    }
    if (query.q) params = params.set('search', query.q.trim());

    params = params.set('pageIndex', query.page || 1);
    params = params.set('pageSize', query.size || 10);

    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/hierarchy`, { params }).pipe(
      map((res) => {
        if (!res.data || !res.data.items) {
          return { items: [], total: 0, page: query.page || 1, size: query.size || 10, totalPages: 1 };
        }
        const items: Employee[] = res.data.items.map((dto: any) => this.mapDtoToEmployee(dto));
        const total = res.data.total ?? items.length;
        const totalPages = res.data.totalPages ?? Math.max(1, Math.ceil(total / (query.size || 10)));
        return {
          items,
          total,
          page: query.page || 1,
          size: query.size || 10,
          totalPages,
        };
      }),
      catchError(() => of({ items: [], total: 0, page: query.page || 1, size: query.size || 10, totalPages: 1 }))
    );
  }

  getEmployeesByHierarchy(params: {
    currentUsername?: string;
    currentUserId?: number;
    currentEmployeeId?: number;
    branchId?: string | number;
    status?: string;
    search?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Observable<{ items: Employee[]; total: number }> {
    let httpParams = new HttpParams();
    if (params.currentUsername) httpParams = httpParams.set('currentUsername', params.currentUsername);
    if (params.currentUserId) httpParams = httpParams.set('currentUserId', params.currentUserId);
    if (params.currentEmployeeId) httpParams = httpParams.set('currentEmployeeId', params.currentEmployeeId);
    if (params.branchId && params.branchId !== 'all') {
      const bId = this.normalizeBranchId(params.branchId);
      if (bId) httpParams = httpParams.set('branchId', bId);
    }
    if (params.status && params.status !== 'all') {
      httpParams = httpParams.set('status', params.status === 'working' ? 'active' : params.status);
    }
    if (params.search) httpParams = httpParams.set('search', params.search.trim());
    httpParams = httpParams.set('pageIndex', params.pageIndex || 1);
    httpParams = httpParams.set('pageSize', params.pageSize || 50);

    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/hierarchy`, { params: httpParams }).pipe(
      map((res) => {
        if (!res.data || !res.data.items) return { items: [], total: 0 };
        const items = res.data.items.map((dto: any) => this.mapDtoToEmployee(dto));
        return { items, total: res.data.total ?? items.length };
      }),
      catchError(() => of({ items: [], total: 0 }))
    );
  }

  getEmployeesGridDataset(params: {
    currentUsername?: string;
    branchId?: string | number;
    position?: string;
    status?: string;
    targetDate?: string;
    search?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Observable<GridDataset & { total: number }> {
    let httpParams = new HttpParams();
    if (params.currentUsername) httpParams = httpParams.set('currentUsername', params.currentUsername);
    if (params.branchId && params.branchId !== 'all') {
      const bId = this.normalizeBranchId(params.branchId);
      if (bId) httpParams = httpParams.set('branchId', bId);
    }
    if (params.position && params.position !== 'all') httpParams = httpParams.set('position', params.position);
    if (params.status && params.status !== 'all') {
      httpParams = httpParams.set('status', params.status === 'working' ? 'active' : params.status);
    }
    if (params.targetDate) httpParams = httpParams.set('targetDate', params.targetDate);
    if (params.search) httpParams = httpParams.set('search', params.search.trim());
    httpParams = httpParams.set('pageIndex', params.pageIndex || 1);
    httpParams = httpParams.set('pageSize', params.pageSize || 50);

    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/grid-dataset`, { params: httpParams }).pipe(
      map((res) => {
        if (!res.data || !res.data.columns || !res.data.rows) {
          throw new Error('Dữ liệu grid-dataset rỗng hoặc không đúng định dạng');
        }

        const columns: GridColumn[] = res.data.columns.map((c: any) => ({
          key: c.key || c.Key,
          label: c.label || c.Label,
          type: c.type || c.Type || 'text',
          align: c.align || c.Align || 'left',
          width: c.width || c.Width,
          minWidth: c.minWidth || c.MinWidth,
          sortable: c.sortable ?? c.Sortable ?? false,
          mono: c.mono ?? c.Mono ?? false,
          bold: c.bold ?? c.Bold ?? false,
        }));

        const rows: GridRow[] = res.data.rows.map((r: any) => ({
          ...r,
          id: r.employeeId || r.EmployeeId || r.code,
          _raw: this.mapDtoToEmployee(r),
        }));

        return { columns, rows, total: res.data.totalCount ?? rows.length };
      }),
      catchError((err) => {
        console.error('Lỗi khi gọi Backend API /grid-dataset:', err);
        return of({ columns: [], rows: [], total: 0 });
      })
    );
  }

  getEmployeesSimple(params: {
    accountStatus?: number;
    viewDate?: string;
    branchId?: number | null;
    search?: string;
    loginId?: number;
    pageIndex?: number;
    pageSize?: number;
  }): Observable<EmployeeSimpleItem[]> {
    let httpParams = new HttpParams();
    if (params.accountStatus !== undefined) httpParams = httpParams.set('accountStatus', params.accountStatus);
    if (params.viewDate) httpParams = httpParams.set('viewDate', params.viewDate);
    if (params.branchId && params.branchId > 0) httpParams = httpParams.set('branchId', params.branchId);
    if (params.search) httpParams = httpParams.set('search', params.search.trim());
    if (params.loginId) httpParams = httpParams.set('loginId', params.loginId);
    if (params.pageIndex !== undefined) httpParams = httpParams.set('pageIndex', params.pageIndex);
    if (params.pageSize !== undefined) httpParams = httpParams.set('pageSize', params.pageSize);

    return this.http.get<ApiResponse<EmployeeSimpleItem[]>>(`${this.baseUrl}/simple`, { params: httpParams }).pipe(
      map((res) => res.data || []),
      catchError((err) => {
        console.error('Lỗi khi gọi Backend API /employees/simple:', err);
        return of([]);
      })
    );
  }

  getDashboardSummary(params: {
    branchId?: number | null;
    year?: number;
    month?: number;
    loginId?: number;
  }): Observable<HrmDashboardSummary | null> {
    let httpParams = new HttpParams();
    if (params.branchId && params.branchId > 0) httpParams = httpParams.set('branchId', params.branchId);
    if (params.year) httpParams = httpParams.set('year', params.year);
    if (params.month) httpParams = httpParams.set('month', params.month);
    if (params.loginId) httpParams = httpParams.set('loginId', params.loginId);

    return this.http.get<ApiResponse<HrmDashboardSummary>>(`${this.baseUrl}/dashboard-summary`, { params: httpParams }).pipe(
      map((res) => res.data || null),
      catchError((err) => {
        console.error('Lỗi khi gọi Backend API /employees/dashboard-summary:', err);
        return of(null);
      })
    );
  }

  exportEmployeesExcel(params: {
    branchId?: string | number;
    position?: string;
    status?: string;
    search?: string;
    employeeCodes?: string;
    accountStatus?: number;
  }): Observable<Blob> {
    let httpParams = new HttpParams();
    if (params.branchId && params.branchId !== 'all') {
      const bId = this.normalizeBranchId(params.branchId);
      if (bId) httpParams = httpParams.set('branchId', bId);
    }
    if (params.position && params.position !== 'all') httpParams = httpParams.set('position', params.position);
    if (params.status && params.status !== 'all') {
      httpParams = httpParams.set('status', params.status === 'working' ? 'active' : params.status);
    }
    if (params.search?.trim()) httpParams = httpParams.set('search', params.search.trim());
    if (params.employeeCodes?.trim()) httpParams = httpParams.set('employeeCodes', params.employeeCodes.trim());
    if (params.accountStatus !== undefined) httpParams = httpParams.set('accountStatus', params.accountStatus);

    return this.http.get(`${this.baseUrl}/export-excel`, { params: httpParams, responseType: 'blob' });
  }

  exportStandardExcel(payload: {
    templateKey: string;
    sheetName: string;
    reportTitle: string;
    summaryLabel?: string;
    fileName: string;
    headers: string[];
    rows: Record<string, unknown>[];
  }): Observable<Blob> {
    return this.http.post(`${API_V1_URL}/hrm/excel/export-standard`, payload, { responseType: 'blob' });
  }

  parseExcelRows(file: File): Observable<{ headers: string[]; rows: Record<string, string>[] }> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http
      .post<ApiResponse<{ headers: string[]; rows: Record<string, string>[] }>>(
        `${API_V1_URL}/hrm/excel/parse-excel`,
        formData
      )
      .pipe(map((res) => res.data));
  }

  downloadExcelBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  downloadImportTemplate(): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/import-template`, { responseType: 'blob' });
  }

  previewImportExcel(file: File): Observable<EmployeeImportPreviewResult> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<ApiResponse<EmployeeImportPreviewResult>>(`${this.baseUrl}/import-preview`, formData).pipe(
      map((res) => {
        if (!res.success || !res.data) throw new Error(res.message || 'Không thể đọc file Excel.');
        return res.data;
      })
    );
  }

  saveImportEmployees(payload: EmployeeImportSaveRequest): Observable<EmployeeImportSaveResult> {
    return this.http.post<ApiResponse<EmployeeImportSaveResult>>(`${this.baseUrl}/import-save`, payload).pipe(
      map((res) => {
        if (!res.success || !res.data) throw new Error(res.message || 'Không thể lưu danh sách nhân sự.');
        return res.data;
      })
    );
  }

  getEmployeesFilterOptions(): Observable<{
    branches: { value: string; label: string }[];
    positions: { value: string; label: string }[];
    statuses: { value: string; label: string }[];
    contractTypes: { value: string; label: string }[];
  }> {
    return this.http
      .get<
        ApiResponse<{
          branches: { value: string; label: string }[];
          positions: { value: string; label: string }[];
          statuses: { value: string; label: string }[];
          contractTypes: { value: string; label: string }[];
        }>
      >(`${this.baseUrl}/filter-options`)
      .pipe(
        map((res) => res.data),
        catchError((err) => {
          console.error('Lỗi khi nạp filter-options từ backend:', err);
          return of({ branches: [], positions: [], statuses: [], contractTypes: [] });
        })
      );
  }

  getFullProfile(employeeId: number | string, targetDate?: string): Observable<EmployeeFullProfile | null> {
    const numId = parseInt(String(employeeId).replace(/\D/g, ''), 10);
    const validId = isNaN(numId) ? 1 : numId;
    let params = new HttpParams();
    if (targetDate) params = params.set('targetDate', targetDate);

    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/${validId}/full-profile`, { params }).pipe(
      map((res) => {
        if (!res.data) return null;
        const d = res.data;
        let allowedWorkflows: AllowedWorkflowItem[] = [];
        if (d.allowedWorkflowsJson) {
          try {
            allowedWorkflows =
              typeof d.allowedWorkflowsJson === 'string'
                ? JSON.parse(d.allowedWorkflowsJson)
                : d.allowedWorkflowsJson;
          } catch (e) {
            console.warn('Lỗi phân giải JSON allowedWorkflowsJson:', e);
          }
        }

        return {
          employeeId: d.employeeId || d.EmployeeId || validId,
          employeeCode: d.employeeCode || d.EmployeeCode || `NV${String(validId).padStart(3, '0')}`,
          fullName: d.fullName || d.FullName || '',
          phoneNumber: d.phoneNumber || d.PhoneNumber,
          email: d.email || d.Email,
          dateOfBirth: d.dateOfBirth || d.DateOfBirth,
          gender: d.gender || d.Gender,
          citizenId: d.citizenId || d.CitizenId,
          status: d.status || d.Status || 'active',
          hireDate: d.hireDate || d.HireDate,
          note: d.note || d.Note,
          bankName: d.bankName || d.BankName,
          bankAccountNumber: d.bankAccountNumber || d.BankAccountNumber,
          bankAccountName: d.bankAccountName || d.BankAccountName,
          branchId: d.branchId || d.BranchId,
          branchCode: d.branchCode || d.BranchCode,
          branchName: d.branchName || d.BranchName,
          contractTypeId: d.contractTypeId || d.ContractTypeId,
          contractCode: d.contractCode || d.ContractCode,
          contractName: d.contractName || d.ContractName,
          hourlyRate: d.hourlyRate || d.HourlyRate,
          allowance: d.allowance || d.Allowance,
          benefitsDescription: d.benefitsDescription || d.BenefitsDescription,
          userId: d.userId || d.UserId,
          username: d.username || d.Username,
          roleId: d.roleId || d.RoleId,
          roleName: d.roleName || d.RoleName,
          hierarchyLevel: d.hierarchyLevel || d.HierarchyLevel || 1,
          approvalLevel: d.approvalLevel || d.ApprovalLevel,
          directManagerName: d.directManagerName || d.DirectManagerName,
          directManagerCode: d.directManagerCode || d.DirectManagerCode,
          allowedWorkflowsJson: d.allowedWorkflowsJson || d.AllowedWorkflowsJson,
          allowedWorkflows,
        };
      }),
      catchError(() => of(null))
    );
  }

  getProfileForUser(
    user: { id?: string; employeeId?: number; username?: string; email?: string; name?: string; role?: string } | null
  ): Observable<Employee> {
    if (user?.employeeId) {
      return this.getEmployeeById(user.employeeId).pipe(
        map((found) => found ?? this.buildMinimalEmployeeFromUser(user))
      );
    }
    return of(this.buildMinimalEmployeeFromUser(user));
  }

  getEmployeeById(id: string | number): Observable<Employee | null> {
    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/${id}`).pipe(
      map((res) => (res.data ? this.mapDtoToEmployee(res.data) : null)),
      catchError(() => of(null))
    );
  }

  createEmployee(payload: CreateEmployeeDto): Observable<Employee> {
    return this.http.post<ApiResponse<any>>(this.baseUrl, payload).pipe(
      map((res) => {
        if (!res.success) throw new Error(res.message || 'Không thể tạo nhân viên mới');
        const created = this.mapDtoToEmployee(res.data);
        this.localEmployees.unshift(created);
        return created;
      }),
      catchError((err) => {
        const errorMsg = err.error?.message || err.message || 'Lỗi kết nối máy chủ khi tạo nhân viên';
        return throwError(() => new Error(errorMsg));
      })
    );
  }

  updateEmployeeProfile(employeeId: number | string, payload: UpdateEmployeeProfileDto): Observable<any> {
    const numId = parseInt(String(employeeId).replace(/\D/g, ''), 10);
    const validId = isNaN(numId) ? 1 : numId;

    return this.http.put<ApiResponse<any>>(`${this.baseUrl}/${validId}/profile`, payload).pipe(
      map((res) => {
        if (!res.success) throw new Error(res.message || 'Không thể cập nhật hồ sơ nhân viên');
        return res.data;
      }),
      catchError((err) => {
        const errorMsg = err.error?.message || err.message || 'Không thể cập nhật hồ sơ nhân viên';
        return throwError(() => new Error(errorMsg));
      })
    );
  }

  getContractTypes(): Observable<ContractType[]> {
    return this.http.get<ApiResponse<ContractType[]>>(`${this.baseUrl}/contract-types`).pipe(
      map((res) => res.data || []),
      catchError(() => of([]))
    );
  }

  getBranches(): Observable<any[]> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/branches`).pipe(
      map((res) => res.data || []),
      catchError(() => of([]))
    );
  }

  changeStatus(id: string | number, status: 'active' | 'resigned'): Observable<boolean> {
    const item = this.localEmployees.find((e) => String(e.employeeId) === String(id) || e.id === String(id));
    if (item) item.status = status;
    return of(true);
  }

  getStats(branchId?: string): Observable<{ total: number; working: number; probation: number; resigned: number }> {
    return this.getEmployees({ page: 1, size: 1000, branchId }).pipe(
      map((page) => {
        const list = page.items;
        return {
          total: list.length,
          working: list.filter((e) => e.status === 'active' || e.status === 'working').length,
          probation: list.filter((e) => e.contractCode === 'HD-THU-VIEC' || e.contractCode === 'HD-HOC-VIEC').length,
          resigned: list.filter((e) => e.status === 'resigned').length,
        };
      })
    );
  }

  normalizeBranchId(b: string | number): number | null {
    return normalizeBranchIdHelper(b);
  }

  private buildMinimalEmployeeFromUser(
    user: { id?: string; employeeId?: number; username?: string; email?: string; name?: string; role?: string } | null
  ): Employee {
    const empId = user?.employeeId || Number(user?.id) || 1;
    return {
      id: String(empId),
      employeeId: empId,
      code: `NV${String(empId).padStart(3, '0')}`,
      fullName: user?.name || '',
      phone: '',
      email: user?.email || '',
      dateOfBirth: '2001-01-01',
      gender: 'male',
      position: user?.role || '',
      branchId: 'cn-q1',
      branchName: 'Fiin Coffee',
      status: 'active',
      startDate: '',
      contractType: 'full_time',
      hourlyRate: 25000,
      username: user?.username,
    };
  }

  private mapDtoToEmployee(dto: any): Employee {
    const rawHireDate = dto.hireDate || dto.HireDate;
    const formattedHireDate = rawHireDate ? new Date(rawHireDate).toLocaleDateString('vi-VN') : '';
    const rawBranchId = dto.branchId || dto.BranchId || 1;
    const branchCode =
      dto.branchCode || dto.BranchCode || (rawBranchId === 1 ? 'cn-q1' : rawBranchId === 2 ? 'cn-q3' : 'cn-bt');

    return {
      id: String(dto.employeeId || dto.EmployeeId || '0'),
      code: dto.employeeCode || dto.EmployeeCode || '',
      fullName: dto.fullName || dto.FullName || '',
      phone: dto.phoneNumber || dto.PhoneNumber || '',
      email: dto.email || dto.Email || '',
      dateOfBirth: dto.dateOfBirth || dto.DateOfBirth || '2001-01-01',
      gender: dto.gender || dto.Gender || 'male',
      position: dto.position || dto.Position || '',
      branchId: String(branchCode).toLowerCase(),
      branchName: dto.branchName || dto.BranchName || 'Fiin Coffee',
      status: dto.status || dto.Status || 'active',
      startDate: formattedHireDate,
      contractType: (dto.contractCode || dto.ContractCode) === 'HD-PART-TIME' ? 'part_time' : 'full_time',
      hourlyRate: Number(dto.hourlyRate || dto.HourlyRate || 25000),
      note: dto.note || dto.Note,
      employeeId: dto.employeeId || dto.EmployeeId,
      employeeCode: dto.employeeCode || dto.EmployeeCode,
      userId: dto.userId || dto.UserId,
      username: dto.username || dto.Username,
      phoneNumber: dto.phoneNumber || dto.PhoneNumber,
      citizenId: dto.citizenId || dto.CitizenId,
      bankName: dto.bankName || dto.BankName,
      bankAccountNumber: dto.bankAccountNumber || dto.BankAccountNumber,
      bankAccountName: dto.bankAccountName || dto.BankAccountName,
      numericBranchId: rawBranchId,
      branchCode: dto.branchCode || dto.BranchCode,
      contractTypeId: dto.contractTypeId || dto.ContractTypeId,
      contractCode: dto.contractCode || dto.ContractCode,
      contractName: dto.contractName || dto.ContractName,
      allowance: Number(dto.allowance || dto.Allowance || 0),
      benefitsDescription: dto.benefitsDescription || dto.BenefitsDescription,
      hireDate: rawHireDate,
      updatedAt: dto.updatedAt || dto.UpdatedAt,
    };
  }
}
