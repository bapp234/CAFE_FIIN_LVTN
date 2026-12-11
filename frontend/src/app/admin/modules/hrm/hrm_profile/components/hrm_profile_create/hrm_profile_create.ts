import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideArrowLeft, LucideChevronDown, LucideChevronUp, LucideEye, LucideEyeOff } from '@lucide/angular';
import { AdminFormField } from '../../../../../shared/components/admin_form_field/admin_form_field';
import { ContractType, CreateEmployeeDto } from '../../../models/employee';
import { RoleSummary } from '../../../services/hrm_api_models';
import { HrmRbacApi } from '../../../services/hrm_rbac_api';

@Component({
  selector: 'app-hrm-profile-create',
  templateUrl: './hrm_profile_create.html',
  styleUrl: './hrm_profile_create.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideArrowLeft,
    LucideChevronDown,
    LucideChevronUp,
    LucideEye,
    LucideEyeOff,
    AdminFormField,
  ],
})
export class HrmProfileCreateComponent implements OnInit {
  private readonly rbacApi = inject(HrmRbacApi);

  readonly isSubmitting = input<boolean>(false);
  readonly branches = input<Array<{ branchId: number; branchCode?: string; branchName: string }>>([]);
  readonly contractTypes = input<ContractType[]>([]);

  readonly submitted = output<CreateEmployeeDto | null>();
  readonly cancelled = output<void>();

  readonly roles = signal<RoleSummary[]>([]);
  readonly showBankSection = signal(false);
  readonly createAccountNow = signal(false);
  readonly showPassword = signal(false);

  readonly employeeForm = new FormGroup({
    // 4 trường BẮT BUỘC: Họ tên, Ngày/tháng/năm sinh, Giới tính, Số CCCD (12 chữ số)
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    dateOfBirth: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    gender: new FormControl<'' | 'male' | 'female' | 'other'>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    citizenId: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^[0-9]{12}$/)],
    }),

    // Các trường còn lại: TÙY CHỌN (NULL)
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^$|^[0-9\s]{9,15}$/)],
    }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    position: new FormControl('', { nonNullable: true }),
    branchId: new FormControl<number | null>(null),
    contractTypeId: new FormControl<number | null>(null),
    hourlyRate: new FormControl<number | null>(null),
    bankName: new FormControl('', { nonNullable: true }),
    bankAccountNumber: new FormControl('', { nonNullable: true }),
    bankAccountName: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
    username: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    roleId: new FormControl<number | null>(null),
  });

  ngOnInit(): void {
    this.rbacApi.getRoleSummaries().subscribe({
      next: (list) => this.roles.set((list || []).filter((r) => r.roleName !== 'Customer')),
      error: () => this.roles.set([]),
    });
  }

  toggleAccountNow(enabled: boolean): void {
    this.createAccountNow.set(enabled);
    const userCtrl = this.employeeForm.controls.username;
    const pwdCtrl = this.employeeForm.controls.password;

    if (enabled) {
      userCtrl.setValidators([Validators.required, Validators.minLength(3)]);
      pwdCtrl.setValidators([Validators.required, Validators.minLength(6)]);
    } else {
      userCtrl.clearValidators();
      pwdCtrl.clearValidators();
      userCtrl.setValue('');
      pwdCtrl.setValue('');
      this.employeeForm.controls.roleId.setValue(null);
    }
    userCtrl.updateValueAndValidity();
    pwdCtrl.updateValueAndValidity();
  }

  onContractTypeChange(): void {
    const id = this.employeeForm.controls.contractTypeId.value;
    if (!id) return;
    const ct = this.contractTypes().find((c) => c.contractTypeId === id);
    if (ct && ct.standardHourlyRate > 0 && !this.employeeForm.controls.hourlyRate.value) {
      this.employeeForm.controls.hourlyRate.setValue(ct.standardHourlyRate);
    }
  }

  onSubmit(): void {
    if (this.employeeForm.invalid) {
      this.employeeForm.markAllAsTouched();
      this.submitted.emit(null);
      return;
    }

    const val = this.employeeForm.getRawValue();
    const withAccount = this.createAccountNow();
    const hasBankAcc = !!val.bankAccountNumber.trim();

    const payload: CreateEmployeeDto = {
      fullName: val.fullName.trim(),
      dateOfBirth: val.dateOfBirth,
      gender: val.gender,
      citizenId: val.citizenId.trim(),
      phoneNumber: val.phone.trim() || undefined,
      email: val.email.trim() || undefined,
      position: val.position.trim() || undefined,
      branchId: val.branchId && val.branchId > 0 ? val.branchId : null,
      contractTypeId: val.contractTypeId && val.contractTypeId > 0 ? val.contractTypeId : null,
      hourlyRate: val.hourlyRate !== null && val.hourlyRate >= 0 ? Number(val.hourlyRate) : null,
      bankName: val.bankName.trim() || undefined,
      bankAccountNumber: val.bankAccountNumber.trim() || undefined,
      bankAccountName: hasBankAcc
        ? (val.bankAccountName.trim() || val.fullName.trim()).toUpperCase()
        : undefined,
      note: val.note.trim() || undefined,
      username: withAccount ? val.username.trim() : undefined,
      password: withAccount ? val.password : undefined,
      roleId: withAccount && val.roleId ? val.roleId : null,
    };

    this.submitted.emit(payload);
  }
}
