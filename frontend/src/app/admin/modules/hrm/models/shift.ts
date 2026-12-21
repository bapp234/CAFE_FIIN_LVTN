export type ShiftScope = 'part_time' | 'full_time_branch' | 'fixed_office';

export interface ShiftTemplate {
  id: string;
  code: string;
  name: string;
  startTime: string; // HH:mm (ví dụ: '06:30')
  endTime: string;   // HH:mm (ví dụ: '12:00')
  breakMinutes: number;
  standardHours: number; // số giờ làm việc chuẩn (ví dụ: 5.5)
  color: string;     // mã màu hoặc theme badge
  shiftScope?: ShiftScope;
  fixedDaysOfWeek?: string | null; // VD: '1,2,3,4,5' (HC26) hoặc '1,2,3,4,5,6' (HC27)
  saturdayEndTime?: string | null; // VD: '12:00' cho HC27
  saturdayHours?: number | null;   // VD: 4 cho HC27
  branchId?: string; // 'all' hoặc chi nhánh cụ thể
}

/** Lịch phân ca / Lịch làm việc đăng ký trước của nhân viên */
export interface ShiftAssignment {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  position?: string;
  branchId: string;
  branchName?: string;
  date: string; // YYYY-MM-DD
  shiftId: string;
  shiftCode: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  registeredBy: 'manager' | 'employee' | 'excel-import' | 'system' | 'fixed-sync';
  status: 'scheduled' | 'swapped' | 'cancelled' | 'pending' | 'rejected';
  note?: string;
  reviewedBy?: number | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  createdAt?: string | null;
}

export interface WeekScheduleQuery {
  branchId: string;
  startDate: string; // YYYY-MM-DD (Thứ hai)
  endDate: string;   // YYYY-MM-DD (Chủ nhật)
  employeeId?: string;
  status?: string;
}

export interface ApplyWeekToMonthResult {
  appliedCount: number;
  skippedCount: number;
  monthEnd: string;
}

export interface FixedOfficeEmployee {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  position: string;
  branchId?: number | null;
  branchName: string;
  fixedShiftCode: string;
  shiftName?: string | null;
  startTime: string;
  endTime: string;
  standardHours: number;
  fixedDaysOfWeek: string;
  saturdayEndTime?: string | null;
  saturdayHours?: number | null;
  roleName: string;
}

export interface ScheduleOverlay {
  overlayType: 'leave' | 'overtime' | 'correction';
  employeeId: number;
  workDate: string; // YYYY-MM-DD
  title: string;
  subText?: string | null;
  hours?: number | null;
  status: string;
}
