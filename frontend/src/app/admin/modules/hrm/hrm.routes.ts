import { Routes } from '@angular/router';
import { adminPermissionGuard, firstAllowedTabGuard } from '../../core/admin_guards';

export const HRM_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [
      firstAllowedTabGuard([
        { path: 'tong-quan', permission: 'HRM_DASHBOARD' },
        { path: 'nhan-vien', permission: 'HRM_EMP_LIST' },
        { path: 'phan-quyen', permission: 'HRM_RBAC_GROUPS' },
        { path: 'ho-so-nhan-vien', permission: 'HRM_PROFILE' },
        { path: 'ca-lam', permission: 'HRM_SHIFT_SCHEDULE' },
        { path: 'cham-cong', permission: 'HRM_ATT_PERSONAL' },
        { path: 'don-tu', permission: 'HRM_REQ_LEAVE' },
      ]),
    ],
    children: [],
  },
  {
    path: 'tong-quan',
    canActivate: [adminPermissionGuard],
    data: { permission: 'HRM_DASHBOARD' },
    loadComponent: () =>
      import('./hrm_dashboard/hrm_dashboard').then((m) => m.HrmDashboard),
    title: 'Tổng quan · Quản trị Nhân sự · Cà Phê Fiin',
  },
  {
    path: 'nhan-vien/them-moi',
    canActivate: [adminPermissionGuard],
    data: { permission: 'HRM_EMP_LIST' },
    loadComponent: () =>
      import('./hrm_employees/pages/employee_create/employee_create').then((m) => m.EmployeeCreatePage),
    title: 'Thêm nhân viên mới · Quản trị Nhân sự · Cà Phê Fiin',
  },
  {
    path: 'nhan-vien',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_EMP_LIST', 'HRM_EMP_UNPROVISIONED'] },
    loadComponent: () =>
      import('./hrm_employees/hrm_employees').then((m) => m.HrmEmployees),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'danh-sach', permission: 'HRM_EMP_LIST' },
            { path: 'chua-thiet-lap', permission: 'HRM_EMP_UNPROVISIONED' },
          ]),
        ],
        children: [],
      },
      {
        path: 'danh-sach',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_EMP_LIST' },
        loadComponent: () =>
          import('./hrm_employees/tabs/employee_list/employee_list').then((m) => m.EmployeeList),
        title: 'Danh sách Nhân viên · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'chua-thiet-lap',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_EMP_UNPROVISIONED' },
        loadComponent: () =>
          import('./hrm_employees/tabs/employee_unprovisioned/employee_unprovisioned').then(
            (m) => m.EmployeeUnprovisioned
          ),
        title: 'Tài khoản chưa thiết lập · Quản trị Nhân sự · Cà Phê Fiin',
      },
      // Giữ tương thích ngược đường dẫn cũ
      { path: 'thiet-lap', redirectTo: '/admin/hrm/phan-quyen/phan-quyen-nhan-su', pathMatch: 'full' },
      { path: 'phan-quyen', redirectTo: '/admin/hrm/phan-quyen/phan-quyen-nhan-su', pathMatch: 'full' },
      { path: 'khoi-phuc-mat-khau', redirectTo: '/admin/hrm/phan-quyen/khoi-phuc-mat-khau', pathMatch: 'full' },
    ],
  },
  {
    path: 'phan-quyen',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_RBAC_GROUPS', 'HRM_RBAC_ASSIGN', 'HRM_RBAC_RECOVERY'] },
    loadComponent: () =>
      import('./hrm_permissions/hrm_permissions').then((m) => m.HrmPermissions),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'nhom-quyen', permission: 'HRM_RBAC_GROUPS' },
            { path: 'phan-quyen-nhan-su', permission: 'HRM_RBAC_ASSIGN' },
            { path: 'khoi-phuc-mat-khau', permission: 'HRM_RBAC_RECOVERY' },
          ]),
        ],
        children: [],
      },
      {
        path: 'nhom-quyen',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_RBAC_GROUPS' },
        loadComponent: () =>
          import('./hrm_permissions/tabs/permission_groups/permission_groups').then(
            (m) => m.PermissionGroupsTab
          ),
        title: 'Nhóm quyền · Phân quyền · Cà Phê Fiin',
      },
      {
        path: 'phan-quyen-nhan-su',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_RBAC_ASSIGN' },
        loadComponent: () =>
          import('./hrm_employees/tabs/employee_settings/employee_settings').then((m) => m.EmployeeSettings),
        title: 'Phân quyền nhân sự · Phân quyền · Cà Phê Fiin',
      },
      {
        path: 'khoi-phuc-mat-khau',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_RBAC_RECOVERY' },
        loadComponent: () =>
          import('./hrm_employees/tabs/employee_recovery/employee_recovery').then((m) => m.EmployeeRecoveryTab),
        title: 'Khôi phục mật khẩu · Phân quyền · Cà Phê Fiin',
      },
    ],
  },
  {
    path: 'ho-so-nhan-vien',
    canActivate: [adminPermissionGuard],
    data: { permission: 'HRM_PROFILE' },
    loadComponent: () =>
      import('./hrm_profile/hrm_profile').then((m) => m.HrmProfile),
    title: 'Hồ sơ Nhân viên · Quản trị Nhân sự · Cà Phê Fiin',
  },
  {
    path: 'hop-dong',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_CONTRACT_CURRENT', 'HRM_CONTRACT_EXPIRING', 'HRM_CONTRACT_HISTORY', 'HRM_CONTRACT_SETTINGS'] },
    loadComponent: () =>
      import('./hrm_contracts/hrm_contracts').then((m) => m.HrmContracts),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'hien-tai', permission: 'HRM_CONTRACT_CURRENT' },
            { path: 'den-han-ky', permission: 'HRM_CONTRACT_EXPIRING' },
            { path: 'lich-su', permission: 'HRM_CONTRACT_HISTORY' },
            { path: 'thiet-lap', permission: 'HRM_CONTRACT_SETTINGS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'hien-tai',
        canActivate: [adminPermissionGuard],
        data: { tabMode: 'current', permission: 'HRM_CONTRACT_CURRENT' },
        loadComponent: () =>
          import('./hrm_contracts/tabs/contract_grid/contract_grid').then((m) => m.ContractGridTab),
        title: 'Hợp đồng hiện tại · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'den-han-ky',
        canActivate: [adminPermissionGuard],
        data: { tabMode: 'expiring', permission: 'HRM_CONTRACT_EXPIRING' },
        loadComponent: () =>
          import('./hrm_contracts/tabs/contract_grid/contract_grid').then((m) => m.ContractGridTab),
        title: 'Danh sách đến hạn ký hợp đồng · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'lich-su',
        canActivate: [adminPermissionGuard],
        data: { tabMode: 'history', permission: 'HRM_CONTRACT_HISTORY' },
        loadComponent: () =>
          import('./hrm_contracts/tabs/contract_grid/contract_grid').then((m) => m.ContractGridTab),
        title: 'Lịch sử ký hợp đồng · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'thiet-lap',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_CONTRACT_SETTINGS' },
        loadComponent: () =>
          import('./hrm_contracts/tabs/contract_settings/contract_settings').then((m) => m.ContractSettingsTab),
        title: 'Thiết lập hợp đồng · Quản trị Nhân sự · Cà Phê Fiin',
      },
    ],
  },
  {
    path: 'ca-lam',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_SHIFT_SCHEDULE', 'HRM_SHIFT_TEMPLATES'] },
    loadComponent: () =>
      import('./hrm_shifts/hrm_shifts').then((m) => m.HrmShifts),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'lich-tuan', permission: 'HRM_SHIFT_SCHEDULE' },
            { path: 'mau-ca', permission: 'HRM_SHIFT_TEMPLATES' },
          ]),
        ],
        children: [],
      },
      {
        path: 'lich-tuan',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_SHIFT_SCHEDULE' },
        loadComponent: () =>
          import('./hrm_shifts/tabs/shift_schedule/shift_schedule').then((m) => m.ShiftSchedule),
        title: 'Lịch phân ca tuần · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'mau-ca',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_SHIFT_TEMPLATES' },
        loadComponent: () =>
          import('./hrm_shifts/tabs/shift_templates/shift_templates').then((m) => m.ShiftTemplates),
        title: 'Danh mục mẫu ca · Quản trị Nhân sự · Cà Phê Fiin',
      },
    ],
  },
  {
    path: 'cham-cong',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_ATT_MONTHLY', 'HRM_ATT_PERSONAL', 'HRM_ATT_LEAVE', 'HRM_ATT_SETTINGS'] },
    loadComponent: () =>
      import('./hrm_attendance/hrm_attendance').then((m) => m.HrmAttendance),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'tong-hop-thang', permission: 'HRM_ATT_MONTHLY' },
            { path: 'cham-cong-di-dong', permission: 'HRM_ATT_PERSONAL' },
            { path: 'cong-ca-nhan', permission: 'HRM_ATT_PERSONAL' },
            { path: 'phep-nam', permission: 'HRM_ATT_LEAVE' },
            { path: 'thiet-lap', permission: 'HRM_ATT_SETTINGS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'cham-cong-di-dong',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_ATT_PERSONAL' },
        loadComponent: () =>
          import('./hrm_attendance/tabs/attendance_mobile_punch/attendance_mobile_punch').then(
            (m) => m.AttendanceMobilePunch
          ),
        title: 'Chấm công & Lịch sử · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'tong-hop-thang',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_ATT_MONTHLY' },
        loadComponent: () =>
          import('./hrm_attendance/tabs/attendance_monthly_summary/attendance_monthly_summary').then(
            (m) => m.AttendanceMonthlySummary
          ),
        title: 'Danh sách công tổng hợp theo tháng · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'cong-ca-nhan',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_ATT_PERSONAL' },
        loadComponent: () =>
          import('./hrm_attendance/tabs/attendance_personal_monthly/attendance_personal_monthly').then(
            (m) => m.AttendancePersonalMonthly
          ),
        title: 'Danh sách công tháng cá nhân · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'phep-nam',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_ATT_LEAVE' },
        loadComponent: () =>
          import('./hrm_attendance/tabs/attendance_annual_leave/attendance_annual_leave').then(
            (m) => m.AttendanceAnnualLeave
          ),
        title: 'Danh sách phép năm nhân viên · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'thiet-lap',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_ATT_SETTINGS' },
        loadComponent: () =>
          import('./hrm_attendance/tabs/attendance_settings/attendance_settings').then(
            (m) => m.AttendanceSettings,
          ),
        title: 'Thiết lập tăng ca - nghỉ phép',
      },
    ],
  },
  {
    path: 'don-tu',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_REQ_OVERTIME', 'HRM_REQ_CORRECTION', 'HRM_REQ_LEAVE', 'HRM_REQ_SHIFT'] },
    loadComponent: () =>
      import('./hrm_requests/hrm_requests').then((m) => m.HrmRequests),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'don-tang-ca', permission: 'HRM_REQ_OVERTIME' },
            { path: 'don-bu-cong', permission: 'HRM_REQ_CORRECTION' },
            { path: 'don-nghi-phep', permission: 'HRM_REQ_LEAVE' },
            { path: 'don-dang-ky-ca', permission: 'HRM_REQ_SHIFT' },
          ]),
        ],
        children: [],
      },
      {
        path: 'don-tang-ca',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_REQ_OVERTIME' },
        loadComponent: () =>
          import('./hrm_requests/tabs/request_overtime/request_overtime').then(
            (m) => m.RequestOvertimeTab
          ),
        title: 'Đơn xin tăng ca · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'don-bu-cong',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_REQ_CORRECTION' },
        loadComponent: () =>
          import('./hrm_requests/tabs/request_correction/request_correction').then(
            (m) => m.RequestCorrectionTab
          ),
        title: 'Đơn bù công · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'don-nghi-phep',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_REQ_LEAVE' },
        loadComponent: () =>
          import('./hrm_requests/tabs/request_leave/request_leave').then(
            (m) => m.RequestLeaveTab
          ),
        title: 'Đơn xin nghỉ phép · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'don-dang-ky-ca',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_REQ_SHIFT' },
        loadComponent: () =>
          import('./hrm_requests/tabs/request_shift/request_shift').then(
            (m) => m.RequestShiftTab
          ),
        title: 'Đơn đăng ký ca làm · Quản trị Nhân sự · Cà Phê Fiin',
      },
    ],
  },
  {
    path: 'luong',
    canActivate: [adminPermissionGuard],
    data: { anyPermissions: ['HRM_PAYROLL_PAYOUT', 'HRM_PAYROLL_SALARY', 'HRM_PAYROLL_ADVANCE', 'HRM_PAYROLL_SETTINGS'] },
    loadComponent: () =>
      import('./hrm_payroll/hrm_payroll').then((m) => m.HrmPayroll),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'danh-sach-tra-luong', permission: 'HRM_PAYROLL_PAYOUT' },
            { path: 'luong-nhan-vien', permission: 'HRM_PAYROLL_SALARY' },
            { path: 'tam-ung-luong', permission: 'HRM_PAYROLL_ADVANCE' },
            { path: 'thiet-lap-luong', permission: 'HRM_PAYROLL_SETTINGS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'danh-sach-tra-luong',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_PAYROLL_PAYOUT' },
        loadComponent: () =>
          import('./hrm_payroll/tabs/payroll_payout_list/payroll_payout_list').then(
            (m) => m.PayrollPayoutList
          ),
        title: 'Danh sách trả lương · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'luong-nhan-vien',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_PAYROLL_SALARY' },
        loadComponent: () =>
          import('./hrm_payroll/tabs/payroll_employee_salary/payroll_employee_salary').then(
            (m) => m.PayrollEmployeeSalary
          ),
        title: 'Danh sách lương nhân viên · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'tam-ung-luong',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_PAYROLL_ADVANCE' },
        loadComponent: () =>
          import('./hrm_payroll/tabs/payroll_advance_list/payroll_advance_list').then(
            (m) => m.PayrollAdvanceList
          ),
        title: 'Danh sách tạm ứng lương · Quản trị Nhân sự · Cà Phê Fiin',
      },
      {
        path: 'thiet-lap-luong',
        canActivate: [adminPermissionGuard],
        data: { permission: 'HRM_PAYROLL_SETTINGS' },
        loadComponent: () =>
          import('./hrm_payroll/tabs/payroll_settings/payroll_settings').then(
            (m) => m.PayrollSettings
          ),
        title: 'Thiết lập lương & Bảo hiểm · Quản trị Nhân sự · Cà Phê Fiin',
      },
    ],
  },
];
