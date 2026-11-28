import { FormControl, FormGroup, Validators } from '@angular/forms';
import { BadgeVariant } from "../../../shared/components/admin_status_badge/admin_status_badge";
import { Employee, EmployeeFullProfile, UpdateEmployeeProfileDto } from '../models/employee';
import { getPositionLevel } from "../services/hrm_api_models";

export function createHrmProfileEditForm() {
  return new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[0-9\s]{9,12}$/)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    dateOfBirth: new FormControl('2001-01-01', { nonNullable: true }),
    gender: new FormControl<'male' | 'female' | 'other'>('male', { nonNullable: true }),
    citizenId: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^[0-9]{12}$/)] }),
    status: new FormControl('active', { nonNullable: true }),
    position: new FormControl('', { nonNullable: true }),
    branchId: new FormControl<number>(0, { nonNullable: true }),
    bankName: new FormControl('', { nonNullable: true }),
    bankAccountNumber: new FormControl('', { nonNullable: true }),
    bankAccountName: new FormControl('', { nonNullable: true }),
    contractTypeId: new FormControl<number>(0, { nonNullable: true }),
    hourlyRate: new FormControl<number>(0, { nonNullable: true }),
    allowance: new FormControl<number>(0, { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
  });
}

export function filterAccessibleEmployees(list: Employee[], query: string): Employee[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    (e) =>
      e.fullName.toLowerCase().includes(q) ||
      e.code.toLowerCase().includes(q) ||
      (e.employeeCode && e.employeeCode.toLowerCase().includes(q)) ||
      e.position.toLowerCase().includes(q) ||
      (e.phoneNumber && e.phoneNumber.includes(q)) ||
      (e.citizenId && e.citizenId.includes(q))
  );
}

export function mapFullProfileToEmployee(p: EmployeeFullProfile): Employee {
  const pos = p.roleName === 'Admin' ? 'Quản trị viên toàn hệ thống' :
    p.hierarchyLevel === 4 ? 'Trưởng phòng Nhân sự' :
      p.hierarchyLevel === 3 ? 'Quản lý Cửa hàng' :
        p.hierarchyLevel === 2 ? 'Trưởng ca Pha chế' : 'Barista Chuyên nghiệp';

  return {
    id: String(p.employeeId),
    employeeId: p.employeeId,
    code: p.employeeCode,
    employeeCode: p.employeeCode,
    fullName: p.fullName,
    phone: p.phoneNumber || '',
    phoneNumber: p.phoneNumber || '',
    email: p.email || '',
    dateOfBirth: p.dateOfBirth ? p.dateOfBirth.split('T')[0] : '1998-04-12',
    gender: p.gender || 'male',
    position: pos,
    branchId: p.branchCode ? p.branchCode.toLowerCase() : 'cn-q1',
    branchCode: p.branchCode,
    branchName: p.branchName || 'Fiin Coffee',
    status: p.status || 'active',
    startDate: p.hireDate ? new Date(p.hireDate).toLocaleDateString('vi-VN') : '15/01/2025',
    contractType: p.contractCode === 'HD-PART-TIME' ? 'part_time' : 'full_time',
    hourlyRate: p.hourlyRate || 35000,
    note: p.note,
    citizenId: p.citizenId,
    bankName: p.bankName,
    bankAccountNumber: p.bankAccountNumber,
    bankAccountName: p.bankAccountName,
    contractTypeId: p.contractTypeId,
    contractCode: p.contractCode,
    contractName: p.contractName,
    allowance: p.allowance,
    benefitsDescription: p.benefitsDescription,
    username: p.username,
    hierarchyLevel: p.hierarchyLevel,
  };
}

export function mapEmployeeToEditFormPatch(emp: Employee) {
  return {
    fullName: emp.fullName || '',
    phone: emp.phoneNumber || emp.phone || '',
    email: emp.email || '',
    dateOfBirth: emp.dateOfBirth ? emp.dateOfBirth.split('T')[0] : '2001-01-01',
    gender: (emp.gender as 'male' | 'female' | 'other') || 'male',
    citizenId: emp.citizenId || '',
    status: emp.status || 'active',
    position: emp.position || '',
    branchId: emp.numericBranchId || Number(emp.branchId) || 0,
    bankName: emp.bankName || '',
    bankAccountNumber: emp.bankAccountNumber || '',
    bankAccountName: emp.bankAccountName || emp.fullName || '',
    contractTypeId: emp.contractTypeId || 0,
    hourlyRate: emp.hourlyRate || 0,
    allowance: emp.allowance || 0,
    note: emp.note || '',
  };
}

export function buildUpdateEmployeePayload(
  raw: ReturnType<ReturnType<typeof createHrmProfileEditForm>['getRawValue']>
): UpdateEmployeeProfileDto {
  return {
    fullName: raw.fullName.trim(),
    phoneNumber: raw.phone.trim() || undefined,
    email: raw.email.trim() || undefined,
    dateOfBirth: raw.dateOfBirth ? raw.dateOfBirth : null,
    gender: raw.gender,
    citizenId: raw.citizenId.trim() || undefined,
    status: raw.status,
    position: raw.position.trim() || undefined,
    branchId: raw.branchId > 0 ? raw.branchId : undefined,
    bankName: raw.bankName.trim() || undefined,
    bankAccountNumber: raw.bankAccountNumber.trim() || undefined,
    bankAccountName: raw.bankAccountNumber.trim()
      ? (raw.bankAccountName.trim() || raw.fullName.trim()).toUpperCase()
      : undefined,
    contractTypeId: raw.contractTypeId > 0 ? raw.contractTypeId : undefined,
    hourlyRate: raw.hourlyRate,
    allowance: raw.allowance,
    note: raw.note.trim() || undefined,
  };
}

export function isMonthlyContractType(contractCode?: string, contractName?: string): boolean {
  const text = `${contractCode || ''} ${contractName || ''}`.toUpperCase();
  if (!text.trim()) return false;
  return !(
    text.includes('PART') ||
    text.includes('BÁN THỜI GIAN') ||
    text.includes('THỜI VỤ') ||
    text.includes('THEO GIỜ') ||
    text.includes('THANH LÝ') ||
    text.includes('THÔI VIỆC')
  );
}

export interface StatusBadge {
    label: string;
    variant: BadgeVariant;
}
export interface HierarchyBadge {
    title: string;
    level: number;
    variant: BadgeVariant;
    desc: string;
}
export function getStatusBadge(status?: string): StatusBadge {
    switch (status) {
        case 'active':
        case 'working':
            return { label: 'Đang làm việc', variant: 'success' };
        case 'probation':
            return { label: 'Đang thử việc', variant: 'warning' };
        case 'resigned':
            return { label: 'Đã thôi việc', variant: 'danger' };
        default:
            return { label: status || 'Hoạt động', variant: 'neutral' };
    }
}
export function getHierarchyBadge(pos?: string): HierarchyBadge {
    const level = getPositionLevel(pos || '');
    switch (level) {
        case 5:
            return {
                title: 'Cấp 5 · Giám đốc / Ban Điều hành',
                level: 5,
                variant: 'danger',
                desc: 'Toàn quyền kiểm soát hệ thống, phê duyệt ngân sách và duyệt chi cấp chuỗi.',
            };
        case 4:
            return {
                title: 'Cấp 4 · Trưởng phòng Nhân sự (HRM)',
                level: 4,
                variant: 'warning',
                desc: 'Quản trị nhân sự toàn hệ thống, đối soát bảng lương và định biên nhân sự.',
            };
        case 3:
            return {
                title: 'Cấp 3 · Quản lý Cửa hàng (Store Manager)',
                level: 3,
                variant: 'info',
                desc: 'Quản lý vận hành chi nhánh, thẩm định tuyển dụng và duyệt đơn chi nhánh.',
            };
        case 2:
            return {
                title: 'Cấp 2 · Trưởng ca Vận hành (Shift Leader)',
                level: 2,
                variant: 'success',
                desc: 'Điều phối ca trực, chốt chấm công hàng ngày, duyệt đơn đổi ca/nghỉ phép ngắn.',
            };
        default:
            return {
                title: 'Cấp 1 · Nhân viên Quầy / Pha chế / Thu ngân',
                level: 1,
                variant: 'neutral',
                desc: 'Nhân viên thực hiện nghiệp vụ quầy pha chế, thu ngân và phục vụ.',
            };
    }
}