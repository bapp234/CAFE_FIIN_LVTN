import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAlertTriangle, LucideCalendar, LucideUser, LucideWallet } from '@lucide/angular';
import { AdminDrawer } from '../admin_drawer/admin_drawer';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../admin_combo_box/admin_combo_box';
import { Employee } from '../../../modules/hrm/models/employee';

/** Dữ liệu form hợp lệ mà drawer phát ra; component cha bổ sung kỳ lương và người tạo trước khi gọi API. */
export interface AdvanceCreateFormValue {
  employeeId: number;
  requestDate: string;
  amount: number;
  paymentMethod: string;
  reason: string;
}

@Component({
  selector: 'app-advance-create-drawer',
  templateUrl: './advance_create_drawer.html',
  styleUrl: './advance_create_drawer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideAlertTriangle,
    LucideCalendar,
    LucideUser,
    LucideWallet,
    AdminDrawer,
    AdminComboBoxComponent,
  ],
})
export class AdvanceCreateDrawerComponent {
  readonly isOpen = input<boolean>(false);
  readonly period = input<string>('');
  readonly employees = input<Employee[]>([]);
  readonly isSaving = input<boolean>(false);
  /** Lỗi từ phía server (API) do component cha truyền xuống. */
  readonly errorMessage = input<string>('');

  readonly saved = output<AdvanceCreateFormValue>();
  readonly closed = output<void>();

  readonly quickAmounts = [500000, 1000000, 1500000, 2000000];
  readonly selectedEmployeeId = signal<string>('');
  /** Lỗi kiểm tra form tại chỗ (chưa gửi lên server). */
  private readonly localError = signal('');
  readonly displayError = computed(() => this.localError() || this.errorMessage());

  readonly advanceForm = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    requestDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl(1000000, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(100000)],
    }),
    paymentMethod: new FormControl('Chuyển khoản', { nonNullable: true }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
  });

  readonly selectedEmployee = computed<Employee | null>(() => {
    const idStr = this.selectedEmployeeId();
    if (!idStr) return null;
    return this.employees().find((e) => String(e.employeeId ?? e.id) === idStr) ?? null;
  });

  readonly selectedEmployeeBank = computed<string>(() => {
    const emp = this.selectedEmployee();
    if (!emp) return 'Chưa cập nhật';
    const bank = (emp.bankName || '').trim();
    const acc = (emp.bankAccountNumber || '').trim();
    if (bank && acc) return `${bank} - ${acc}`;
    return acc || bank || 'Chưa cập nhật';
  });

  readonly employeeComboOptions = computed<ComboOption[]>(() =>
    this.employees().map((emp) => ({
      value: String(emp.employeeId ?? emp.id),
      label: `${emp.code} — ${emp.fullName}`,
    }))
  );

  constructor() {
    // Mỗi lần drawer mở: đặt lại form với nhân sự đầu tiên và ngày 15 của kỳ đang chọn.
    effect(() => {
      if (this.isOpen()) {
        untracked(() => this.resetForm());
      }
    });
  }

  private resetForm(): void {
    const firstEmp = this.employees()[0];
    const defaultEmpId = firstEmp ? String(firstEmp.employeeId ?? firstEmp.id) : '';

    this.localError.set('');
    this.selectedEmployeeId.set(defaultEmpId);
    this.advanceForm.reset({
      employeeId: defaultEmpId,
      requestDate: `${this.period()}-15`,
      amount: 1000000,
      paymentMethod: 'Chuyển khoản',
      reason: '',
    });
  }

  onEmployeeSelectChange(empId: string): void {
    this.selectedEmployeeId.set(empId);
    this.advanceForm.controls.employeeId.setValue(empId);
    this.localError.set('');
  }

  selectPaymentMethod(method: 'Chuyển khoản' | 'Tiền mặt tại quỹ'): void {
    if (this.isSaving()) return;
    this.advanceForm.controls.paymentMethod.setValue(method);
    this.localError.set('');
  }

  selectQuickAmount(amount: number): void {
    if (this.isSaving()) return;
    this.advanceForm.controls.amount.setValue(amount);
    this.advanceForm.controls.amount.markAsDirty();
    this.localError.set('');
  }

  onClose(): void {
    if (this.isSaving()) return;
    this.closed.emit();
  }

  onSave(): void {
    if (this.isSaving()) return;

    if (this.advanceForm.invalid) {
      this.advanceForm.markAllAsTouched();
      this.localError.set('Vui lòng chọn nhân sự, nhập số tiền từ 100.000₫ và lý do (tối thiểu 3 ký tự).');
      return;
    }

    const val = this.advanceForm.getRawValue();
    const numericEmployeeId = Number(val.employeeId);
    if (!Number.isFinite(numericEmployeeId) || numericEmployeeId <= 0) {
      this.localError.set('Không xác định được mã nhân sự hợp lệ.');
      return;
    }

    this.localError.set('');
    this.saved.emit({
      employeeId: numericEmployeeId,
      requestDate: val.requestDate,
      amount: Number(val.amount),
      paymentMethod: val.paymentMethod,
      reason: val.reason.trim(),
    });
  }
}
