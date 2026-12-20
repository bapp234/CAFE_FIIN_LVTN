export interface ShiftTemplate {
  id: string;
  code: string;
  name: string;
  startTime: string; // HH:mm (ví dụ: '06:30')
  endTime: string;   // HH:mm (ví dụ: '12:00')
  breakMinutes: number;
  standardHours: number; // số giờ làm việc chuẩn (ví dụ: 5.5)
  color: string;     // mã màu hoặc theme badge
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
  registeredBy: 'manager' | 'employee' | 'excel-import';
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
