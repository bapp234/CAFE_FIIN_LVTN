import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideCreditCard, LucideEye, LucideEyeOff, LucideLock, LucideUser } from '@lucide/angular';
import { AdminFormField } from '../../../../../shared/components/admin_form_field/admin_form_field';
import { CreateEmployeeDto } from '../../../models/employee';

@Component({
  selector: 'app-hrm-profile-create',
  templateUrl: './hrm_profile_create.html',
  styleUrl: './hrm_profile_create.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideUser,
    LucideLock,
    LucideCreditCard,
    LucideEye,
    LucideEyeOff,
    AdminFormField,
  ],
})
export class HrmProfileCreateComponent {
  readonly isSubmitting = input<boolean>(false);

  readonly submitted = output<CreateEmployeeDto>();
  readonly cancelled = output<void>();

  readonly showPassword = signal(false);

  readonly employeeForm = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[0-9\s]{9,12}$/)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    dateOfBirth: new FormControl('2001-01-01', { nonNullable: true }),
    gender: new FormControl<'male' | 'female' | 'other'>('male', { nonNullable: true }),
    username: new FormControl('', { nonNullable: true, validators: [Validators.minLength(3)] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.minLength(6)] }),
    citizenId: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^[0-9]{12}$/)] }),
    bankName: new FormControl('', { nonNullable: true }),
    bankAccountNumber: new FormControl('', { nonNullable: true }),
    bankAccountName: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
  });

  onSubmit(): void {
    if (this.employeeForm.invalid) {
      this.employeeForm.markAllAsTouched();
      this.submitted.emit(null as unknown as CreateEmployeeDto);
      return;
    }

    const val = this.employeeForm.getRawValue();
    const hasBankAccount = !!val.bankAccountNumber.trim();

    const payload = {
      username: val.username.trim() || undefined,
      password: val.password || undefined,
      fullName: val.fullName.trim(),
      phoneNumber: val.phone.trim() || undefined,
      email: val.email.trim() || undefined,
      dateOfBirth: val.dateOfBirth ? val.dateOfBirth : null,
      gender: val.gender,
      citizenId: val.citizenId.trim() || undefined,
      bankName: val.bankName.trim() || undefined,
      bankAccountNumber: val.bankAccountNumber.trim() || undefined,
      bankAccountName: hasBankAccount
        ? (val.bankAccountName.trim() || val.fullName.trim()).toUpperCase()
        : undefined,
      note: val.note.trim() || undefined,
    } as CreateEmployeeDto;

    this.submitted.emit(payload);
  }
}
