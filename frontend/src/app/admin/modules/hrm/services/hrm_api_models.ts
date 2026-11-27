import { ContractType } from '../models/employee';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: string[];
}

export interface AttendancePeriodStatus {
  periodId: number;
  branchId: number;
  periodMonth: string;
  isLocked: boolean;
  lockedBy?: string;
  lockedAt?: string;
  unlockedBy?: string;
  unlockedAt?: string;
  unlockReason?: string;
}

export interface LockAttendancePeriodRequest {
  branchId: number;
  periodMonth: string;
  lockedBy?: string;
  password?: string;
}

export interface UnlockAttendancePeriodRequest {
  branchId: number;
  periodMonth: string;
  unlockPassword: string;
  unlockReason: string;
  unlockedBy?: string;
}

export interface AttendanceMonthlySummaryItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number | null;
  branchName: string;
  workingStatus: string;
  standardDays: number;
  workDays: number;
  workHours: number;
  totalWorkHours: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  otNormalHours: number;
  otWeekendHours: number;
  otHolidayHours: number;
  earlyLateCount: number;
  missingPunchCount: number;
}

export interface OvertimeTypeItem {
  overtimeTypeId: number;
  otCode: string;
  otName: string;
  otCategory: 'normal' | 'weekend' | 'holiday' | 'night' | string;
  scope: 'all' | 'store' | 'office' | string;
  payMultiplier: number;
  nightExtraRate: number;
  maxHoursPerDay: number;
  maxHoursPerMonth: number;
  roundingMinutes: number;
  requireApproval: boolean;
  allowCompensatoryLeave: boolean;
  description?: string | null;
  isActive: boolean;
}

export interface SaveOvertimeTypeRequest {
  overtimeTypeId?: number | null;
  otCode: string;
  otName: string;
  otCategory: string;
  scope: string;
  payMultiplier: number;
  nightExtraRate: number;
  maxHoursPerDay: number;
  maxHoursPerMonth: number;
  roundingMinutes: number;
  requireApproval: boolean;
  allowCompensatoryLeave: boolean;
  description?: string | null;
  isActive: boolean;
}

export interface LeaveTypeItem {
  leaveTypeId: number;
  leaveCode: string;
  leaveName: string;
  scope: 'all' | 'store' | 'office' | string;
  isPaid: boolean;
  paidPercent: number;
  deductAnnualLeave: boolean;
  standardDaysPerYear: number;
  minNoticeDays: number;
  monthlyAccrual: boolean;
  probationEligible: boolean;
  allowNegativeBalance: boolean;
  description?: string | null;
  isActive: boolean;
}

export interface SaveLeaveTypeRequest {
  leaveTypeId?: number | null;
  leaveCode: string;
  leaveName: string;
  scope: string;
  isPaid: boolean;
  paidPercent: number;
  deductAnnualLeave: boolean;
  standardDaysPerYear: number;
  minNoticeDays: number;
  monthlyAccrual: boolean;
  probationEligible: boolean;
  allowNegativeBalance: boolean;
  description?: string | null;
  isActive: boolean;
}

export interface HolidayItem {
  holidayId: number;
  holidayDate: string;
  holidayName: string;
  year: number;
  payMultiplier: number;
  isPaid: boolean;
}

export interface OvertimeRequestItem {
  overtimeId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number | null;
  branchName: string;
  workDate: string;
  startTime: string;
  endTime: string;
  hours: number;
  otCode: string;
  otName: string;
  otType: string;
  payMultiplier: number;
  reason: string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | string;
  approvedAt?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface CreateOvertimeRequestPayload {
  employeeId: number;
  workDate: string;
  startTime: string;
  endTime: string;
  otCode: string;
  reason: string;
}

export interface AttendanceCorrectionRequestItem {
  requestId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number | null;
  branchName: string;
  workDate: string;
  scheduledStart: string;
  scheduledEnd: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  requestedHours: number;
  reason: string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | string;
  approvedByName?: string | null;
  approvedAt?: string | null;
  approverNote?: string | null;
  createdAt: string;
}

export interface CreateAttendanceCorrectionRequestPayload {
  employeeId: number;
  workDate: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
}

export interface LeaveRequestItem {
  leaveId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number | null;
  branchName: string;
  fromDate: string;
  toDate: string;
  leaveDays: number;
  leaveCode: string;
  leaveName: string;
  leaveType: string;
  isPaid: boolean;
  paidPercent: number;
  reason: string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | string;
  approvedAt?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface CreateLeaveRequestPayload {
  employeeId: number;
  fromDate: string;
  toDate: string;
  leaveCode: string;
  reason: string;
}

export interface ProcessHrmRequestPayload {
  action: 'approved' | 'rejected' | 'request_cancel' | 'approve_cancel' | 'reject_cancel';
  approverName?: string;
  note?: string;
}

export function getPositionLevel(pos: string): number {
  if (!pos) return 1;
  const p = pos.toLowerCase();
  if (p.includes('quản trị viên') || p.includes('admin') || p.includes('giám đốc')) return 5;
  if (p.includes('nhân sự') || p.includes('hrm')) return 4;
  if (p.includes('quản lý cửa hàng') || p.includes('cửa hàng trưởng')) return 3;
  if (p.includes('trưởng ca')) return 2;
  return 1;
}

export function normalizeBranchId(b: string | number): number | null {
  if (typeof b === 'number') return b;
  if (b === 'cn-q1') return 1;
  if (b === 'cn-q3') return 2;
  if (b === 'cn-td') return 3;
  if (b === 'cn-bt') return 4;
  const n = parseInt(b, 10);
  return isNaN(n) ? null : n;
}

export interface RoleSummary {
  roleId: number;
  roleName: string;
  description: string;
  hierarchyLevel: number;
  memberCount: number;
  badgeColor: string;
}

export interface ModulePermission {
  moduleKey: string;
  moduleName: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
  approvalLevel: number;
}

export interface RoleAccountPolicy {
  defaultPassword: string;
  mustChangePasswordOnFirstLogin: boolean;
  sessionTimeoutMinutes: number;
  allowLoginOutsideShift: boolean;
  enableTwoFactorAuth: boolean;
}

export interface RoleMember {
  userId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  username: string;
  email?: string;
  phoneNumber?: string;
  branchName: string;
  position: string;
  status: string;
  isActive: boolean;
  roleId?: number;
  roleName?: string;
  hierarchyLevel?: number;
  approvalLevel?: number;
}

export interface EmployeePermissionSettingItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId: number;
  branchName: string;
  employeeStatus: string;
  userId?: number;
  username?: string;
  isUserActive: boolean;
  approvalLevel: number;
  approvalLevelName: string;
  roleNames?: string;
  roleIds?: string;
}

export interface RoleModalItem {
  roleId: number;
  roleName: string;
  description?: string;
  parentRoleId?: number;
  isAssigned: boolean;
}

export interface PermissionItem {
  permissionId: number;
  permissionCode: string;
  moduleCode: string;
  moduleName: string;
  permissionName: string;
  description?: string;
  sortOrder: number;
}

export interface RolePermissionMapping {
  roleId: number;
  permissionId: number;
  permissionCode: string;
}

export interface RolePermissionMatrix {
  permissions: PermissionItem[];
  mappings: RolePermissionMapping[];
}

export interface RoleDetailSettings {
  roleId: number;
  roleName: string;
  description: string;
  hierarchyLevel: number;
  permissions: ModulePermission[];
  accountPolicy: RoleAccountPolicy;
  members: RoleMember[];
}

export interface UnprovisionedEmployee {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchName: string;
  status: string;
}

export interface EmployeeSimpleItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  phoneNumber?: string;
  email?: string;
  citizenId?: string;
  position: string;
  branchId: number;
  branchName: string;
  contractName?: string;
  employeeStatus: string;
  hireDate: string;
  hourlyRate?: number;
  hasAccount: boolean;
  userId?: number;
  username?: string;
  roleName?: string;
  hierarchyLevel: number;
  isUserActive: boolean;
  mustChangePassword: boolean;
  totalCount?: number;
}

export interface DashboardPositionItem {
  groupId: string;
  label: string;
  color: string;
  count: number;
}

export interface DashboardMonthlyStat {
  month: number;
  headcount: number;
  hiredCount: number;
  resignedCount: number;
  salaryCostVnd?: number;
  workHours?: number;
}

export interface DashboardAttendanceSummary {
  totalShifts: number;
  onTimeCount: number;
  lateCount: number;
  earlyLeaveCount: number;
  missingPunchCount: number;
}

export interface HrmDashboardSummary {
  totalEmployees: number;
  workingEmployees: number;
  resignedEmployees: number;
  probationEmployees: number;
  positionBreakdown: DashboardPositionItem[];
  monthlyStats: DashboardMonthlyStat[];
  attendanceSummary: DashboardAttendanceSummary;
}

export const FALLBACK_ROLES: RoleSummary[] = [
  { roleId: 1, roleName: 'Admin', description: 'Quản trị viên toàn hệ thống', hierarchyLevel: 5, memberCount: 1, badgeColor: 'red' },
  { roleId: 2, roleName: 'HRM', description: 'Chuyên viên Quản trị Nhân sự & Tiền lương', hierarchyLevel: 4, memberCount: 2, badgeColor: 'blue' },
  { roleId: 3, roleName: 'Manager', description: 'Quản lý Cửa hàng Chi nhánh', hierarchyLevel: 3, memberCount: 3, badgeColor: 'amber' },
  { roleId: 4, roleName: 'Cashier', description: 'Thu ngân bán hàng POS', hierarchyLevel: 2, memberCount: 4, badgeColor: 'emerald' },
  { roleId: 5, roleName: 'Barista', description: 'Pha chế quầy bar', hierarchyLevel: 1, memberCount: 4, badgeColor: 'cyan' },
];

export const FALLBACK_CONTRACT_TYPES: ContractType[] = [
  { contractTypeId: 1, contractCode: 'HD-HOC-VIEC', contractName: 'Hợp đồng Đào tạo / Học việc', standardHourlyRate: 20000, allowance: 200000, salaryPercentage: 80, durationMonths: 1, benefitsDescription: 'Hỗ trợ 1 ly cà phê/ca làm việc, tài liệu đào tạo barista chuyên nghiệp.', isActive: true },
  { contractTypeId: 2, contractCode: 'HD-THU-VIEC', contractName: 'Hợp đồng Thử việc (2 tháng)', standardHourlyRate: 24000, allowance: 500000, salaryPercentage: 85, durationMonths: 2, benefitsDescription: 'Phụ cấp cơm trưa, hỗ trợ gửi xe, 1 ly cà phê/ca làm, cấp phát đồng phục miễn phí.', isActive: true },
  { contractTypeId: 3, contractCode: 'HD-CHINH-THUC', contractName: 'Hợp đồng Lao động Chính thức (Full-time)', standardHourlyRate: 28000, allowance: 1000000, salaryPercentage: 100, durationMonths: 12, benefitsDescription: 'Tham gia đầy đủ BHXH/BHYT theo luật, phụ cấp cơm trưa 1.000.000đ/tháng, thưởng doanh số chi nhánh, thưởng lễ tết.', isActive: true },
  { contractTypeId: 4, contractCode: 'HD-PART-TIME', contractName: 'Hợp đồng Bán thời gian (Part-time)', standardHourlyRate: 25000, allowance: 300000, salaryPercentage: 100, durationMonths: 6, benefitsDescription: 'Lịch làm việc linh hoạt theo ca học, hỗ trợ 1 ly cà phê/ca làm, thưởng chuyên cần hàng tháng.', isActive: true },
  { contractTypeId: 5, contractCode: 'HD-QUAN-LY', contractName: 'Hợp đồng Quản lý Cửa hàng / Trưởng ca', standardHourlyRate: 38000, allowance: 1500000, salaryPercentage: 100, durationMonths: 24, benefitsDescription: 'Đầy đủ chế độ bảo hiểm, phụ cấp trách nhiệm quản lý 1.500.000đ, thưởng theo KPI tăng trưởng cửa hàng, xét tăng lương 6 tháng/lần.', isActive: true },
];
