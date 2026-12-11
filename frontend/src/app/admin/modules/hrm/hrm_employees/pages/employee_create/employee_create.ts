import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { ContractType, CreateEmployeeDto } from '../../../models/employee';
import { HrmEmployeeApi } from '../../../services/hrm_employee_api';
import { HrmProfileCreateComponent } from '../../../hrm_profile/components/hrm_profile_create/hrm_profile_create';

@Component({
  selector: 'app-employee-create-page',
  templateUrl: './employee_create.html',
  styleUrl: './employee_create.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [HrmProfileCreateComponent],
})
export class EmployeeCreatePage implements OnInit {
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly toastService = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly isSubmitting = signal(false);
  readonly branches = signal<Array<{ branchId: number; branchCode?: string; branchName: string }>>([]);
  readonly contractTypes = signal<ContractType[]>([]);

  ngOnInit(): void {
    this.employeeApi.getBranches().subscribe({
      next: (list) => this.branches.set(list),
      error: () => this.branches.set([]),
    });

    this.employeeApi.getContractTypes().subscribe({
      next: (list) => this.contractTypes.set(list),
      error: () => this.contractTypes.set([]),
    });
  }

  onCancel(): void {
    void this.router.navigate(['/admin/hrm/nhan-vien/danh-sach']);
  }

  onSubmit(payload: CreateEmployeeDto | null): void {
    if (!payload) {
      this.toastService.error('Vui lòng nhập đầy đủ: Họ tên, Ngày sinh, Giới tính và Số CCCD (12 chữ số).');
      return;
    }

    this.isSubmitting.set(true);
    this.employeeApi.createEmployee(payload).subscribe({
      next: (created) => {
        this.isSubmitting.set(false);
        this.toastService.success(
          `Đã thêm nhân viên "${created.fullName}" (${created.employeeCode || created.code}).`,
        );
        const target = payload.username
          ? '/admin/hrm/nhan-vien/danh-sach'
          : '/admin/hrm/nhan-vien/chua-thiet-lap';
        void this.router.navigate([target]);
      },
      error: (err: unknown) => {
        this.isSubmitting.set(false);
        const msg = err instanceof Error ? err.message : 'Lỗi khi tạo nhân viên mới.';
        this.toastService.error(msg);
      },
    });
  }
}
