import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import {
  LucideAlertCircle,
  LucideAward,
  LucideBuilding,
  LucideChevronDown,
  LucideChevronUp,
  LucideCreditCard,
  LucideFileText,
  LucideMail,
  LucidePencil,
  LucidePhone,
  LucidePrinter,
  LucideSave,
  LucideSearch,
  LucideUser,
  LucideUserCheck,
  LucideX,
} from '@lucide/angular';
import { AdminSession } from '../../../core/admin_session';
import { AdminToastService } from '../../../shared/services/admin_toast_service';
import { AdminBranchService } from '../../../shared/services/admin_branch_service';
import { ContractType, CreateEmployeeDto, Employee, EmployeeFullProfile } from '../models/employee';
import { PayrollSlip } from '../models/payroll';
import { HrmEmployeeApi, getPositionLevel } from '../services/hrm_employee_api';
import { HrmPayrollApi } from '../services/hrm_payroll_api';
import { getCurrentYearMonth } from '../utils/hrm_date_helpers';
import { HrmPayrollSlipModal } from '../components/hrm_payroll_slip_modal/hrm_payroll_slip_modal';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../shared/components/admin_combo_box/admin_combo_box';
import {
  buildUpdateEmployeePayload,
  createHrmProfileEditForm,
  filterAccessibleEmployees,
  getHierarchyBadge,
  getStatusBadge,
  isMonthlyContractType,
  mapEmployeeToEditFormPatch,
  mapFullProfileToEmployee,
} from './hrm_profile_helpers';
import { HrmProfileCreateComponent } from './components/hrm_profile_create/hrm_profile_create';
@Component({
  selector: 'app-hrm-profile',
  templateUrl: './hrm_profile.html',
  styleUrls: ['./hrm_profile.css', './hrm_profile_sections.css', './hrm_profile_shell.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideUser,
    LucideBuilding,
    LucideCreditCard,
    LucideFileText,
    LucideSave,
    LucideX,
    LucidePencil,
    LucideAlertCircle,
    LucidePhone,
    LucideMail,
    LucidePrinter,
    LucideAward,
    LucideSearch,
    LucideChevronDown,
    LucideChevronUp,
    LucideUserCheck,
    AdminComboBoxComponent,
    HrmPayrollSlipModal,
    HrmProfileCreateComponent,
  ],
})
export class HrmProfile {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly adminSession = inject(AdminSession);
  readonly branchService = inject(AdminBranchService);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly payrollApi = inject(HrmPayrollApi);
  private readonly toastService = inject(AdminToastService);

  // ---- Phiếu lương cá nhân của nhân viên đang đăng nhập ----
  readonly mySlipPeriod = signal<string>(getCurrentYearMonth());
  readonly isLoadingMySlip = signal(false);
  readonly isMySlipModalOpen = signal(false);
  readonly myPayrollSlip = signal<PayrollSlip | null>(null);

  readonly mySlipPeriodOptions: ComboOption[] = (() => {
    const list: ComboOption[] = [];
    for (const year of [2025, 2026, 2027]) {
      for (let month = 1; month <= 12; month++) {
        const mm = String(month).padStart(2, '0');
        list.push({ value: `${year}-${mm}`, label: `Kỳ ${mm}/${year}` });
      }
    }
    return list;
  })();

  readonly employee = signal<Employee | null>(null);
  readonly fullProfile = signal<EmployeeFullProfile | null>(null);
  readonly isLoading = signal(false);
  readonly isCreateMode = signal(false);
  readonly isEditing = signal(false);
  readonly isSubmitting = signal(false);
  readonly accessDenied = signal(false);
  readonly accessDeniedMessage = signal('');

  // Danh sách nhân sự để tra cứu nhanh trên Combobox (Phân quyền cây phả hệ & Phân trang lười)
  readonly accessibleEmployees = signal<Employee[]>([]);
  readonly comboboxSearch = signal('');
  readonly isComboboxOpen = signal(false);
  readonly comboboxPage = signal(1);
  readonly comboboxTotal = signal(0);
  readonly isComboboxLoadingMore = signal(false);

  // Trạng thái đóng/mở (Collapse / Expand) của 5 khối thông tin
  readonly openSections = signal<Record<string, boolean>>({
    info: true,
    bank: true,
    contract: true,
    workflow: true,
    note: true,
  });

  // Quyền xem/chuyển đổi hồ sơ nhân viên khác (chỉ khi có quyền HRM_EMP_LIST và cấp >= 3)
  readonly canViewOthers = computed(() => {
    const user = this.adminSession.user();
    if (!user) return false;
    return this.adminSession.hasAnyPermission(['HRM_EMP_LIST', 'HRM_EMPLOYEE']) && this.currentUserLevel() >= 3;
  });

  // Quyền tạo nhân viên mới: Phải từ cấp 3 trở lên và có quyền HRM_EMPLOYEE
  readonly canCreateEmployee = computed(() => this.canViewOthers());

  // Có đang xem hồ sơ của chính tài khoản đăng nhập hiện tại hay không
  readonly isViewingOwnProfile = computed(() => {
    const user = this.adminSession.user();
    const emp = this.employee();
    if (!user || !emp) return false;
    if (user.employeeId && emp.employeeId && Number(user.employeeId) === Number(emp.employeeId)) return true;
    if (user.username && emp.username && user.username.toLowerCase() === emp.username.toLowerCase()) return true;
    return false;
  });

  // Nhân viên đang đăng nhập được tự sửa thông tin cá nhân/ngân hàng của chính mình, hoặc quản lý có quyền HRM_EMPLOYEE
  readonly canEditPersonal = computed(() => this.isViewingOwnProfile() || this.canViewOthers());

  // Chỉ tài khoản có quyền quản lý HRM_EMPLOYEE (cấp >= 3) mới được sửa thông tin chức danh/chi nhánh/hợp đồng/lương/ghi chú
  readonly canEditManagement = computed(() => this.canViewOthers());

  // Cấp bậc phân quyền của nhân viên đang xem (1 -> 5)
  readonly employeeLevel = computed(() => {
    const fp = this.fullProfile();
    if (fp && fp.hierarchyLevel) return fp.hierarchyLevel;
    const emp = this.employee();
    return emp ? getPositionLevel(emp.position) : 1;
  });

  // Cấp bậc phân quyền của người đang đăng nhập (1 -> 5)
  readonly currentUserLevel = computed(() => {
    const user = this.adminSession.user();
    if (!user) return 1;
    return user.hierarchyLevel && user.hierarchyLevel > 0
      ? user.hierarchyLevel
      : getPositionLevel(user.role);
  });

  // Danh sách nhân viên trong combobox (đã được lọc từ server hoặc fallback)
  readonly filteredEmployees = computed(() =>
    filterAccessibleEmployees(this.accessibleEmployees(), this.comboboxSearch())
  );

  // Form chỉnh sửa thông tin nhân viên tại chỗ (in-place)
  readonly editForm = createHrmProfileEditForm();

  readonly contractTypes = signal<ContractType[]>([]);
  readonly branches = signal<Array<{ branchId: number; branchCode?: string; branchName: string }>>([]);
  readonly monthlySalaryInput = signal<number>(0);

  constructor() {
    this.loadAccessibleEmployees(true);
    this.employeeApi.getContractTypes().subscribe((types) => this.contractTypes.set(types));
    this.employeeApi.getBranches().subscribe((list) => this.branches.set(list));

    this.route.queryParamMap.subscribe((params) => {
      const mode = params.get('mode');
      const id = params.get('id');

      if (mode === 'create') {
        if (this.canCreateEmployee()) {
          this.openCreateMode();
        } else {
          this.toastService.warning('Bạn không có quyền quản lý để tạo nhân viên mới.');
          this.isCreateMode.set(false);
          this.loadEmployeeProfile(id);
        }
      } else {
        this.isCreateMode.set(false);
        this.loadEmployeeProfile(id);
      }
    });
  }

  /**
   * Phân trang lười Combobox: Tải 50 nhân viên đầu tiên, khi cuộn xuống đáy tải tiếp 10 nhân viên
   */
  loadAccessibleEmployees(reset = true): void {
    if (!this.canViewOthers()) {
      this.accessibleEmployees.set([]);
      this.comboboxTotal.set(0);
      return;
    }

    if (reset) {
      this.comboboxPage.set(1);
    }

    const page = this.comboboxPage();
    const pageSize = page === 1 ? 50 : 10;
    const currentUser = this.adminSession.user();
    const currentUsername = currentUser?.username || (currentUser?.email ? currentUser.email.split('@')[0] : (currentUser?.name || 'admin'));

    this.isComboboxLoadingMore.set(true);
    this.employeeApi
      .getEmployeesByHierarchy({
        currentUsername,
        search: this.comboboxSearch().trim(),
        pageIndex: page,
        pageSize,
      })
      .subscribe({
        next: (res) => {
          this.isComboboxLoadingMore.set(false);
          this.comboboxTotal.set(res.total);
          if (reset) {
            this.accessibleEmployees.set(res.items);
          } else {
            this.accessibleEmployees.update((list) => {
              const existingCodes = new Set(list.map((e) => e.employeeCode || e.code));
              const newItems = res.items.filter((e) => !existingCodes.has(e.employeeCode || e.code));
              return [...list, ...newItems];
            });
          }
        },
        error: () => this.isComboboxLoadingMore.set(false),
      });
  }

  onComboboxScroll(event: Event): void {
    const el = event.target as HTMLElement;
    if (!el) return;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
    if (atBottom && !this.isComboboxLoadingMore() && this.accessibleEmployees().length < this.comboboxTotal()) {
      this.comboboxPage.update((p) => p + 1);
      this.loadAccessibleEmployees(false);
    }
  }

  onComboboxSearchInput(val: string): void {
    this.comboboxSearch.set(val);
    this.loadAccessibleEmployees(true);
  }

  loadEmployeeProfile(targetId: string | null): void {
    this.isEditing.set(false);
    this.isLoading.set(true);
    this.accessDenied.set(false);
    this.accessDeniedMessage.set('');

    const currentUser = this.adminSession.user();
    const myEmpId = currentUser?.employeeId;

    // Nếu không có quyền xem nhân viên khác -> luôn mở thẳng hồ sơ cá nhân của chính mình
    if (!this.canViewOthers()) {
      if (myEmpId) {
        this.employeeApi.getFullProfile(myEmpId).subscribe({
          next: (profile) => {
            if (profile) {
              this.fullProfile.set(profile);
              this.employee.set(this.profileToEmployee(profile));
              this.isLoading.set(false);
            } else {
              this.loadDefaultProfile();
            }
          },
          error: () => this.loadDefaultProfile(),
        });
      } else {
        this.loadDefaultProfile();
      }
      return;
    }

    const resolveProfile = (empId: string | number) => {
      const numericId = Number(empId);
      if (!Number.isFinite(numericId) || numericId <= 0) {
        this.toastService.error(`ID nhân viên "${empId}" không hợp lệ để tải hồ sơ chi tiết.`);
        this.isLoading.set(false);
        return;
      }

      this.employeeApi.getFullProfile(numericId).subscribe({
        next: (profile) => {
          if (!profile) {
            this.toastService.error(`Không tìm thấy hồ sơ chi tiết cho nhân viên ID = ${numericId}.`);
            this.isLoading.set(false);
            return;
          }

          const myLevel = this.currentUserLevel();
          const targetLevel = profile.hierarchyLevel || getPositionLevel(profile.position || '');

          if (targetLevel > myLevel) {
            this.toastService.warning(
              `Bạn không có quyền xem hồ sơ cấp cao hơn ("${profile.fullName}" - Cấp ${targetLevel}). Đã chuyển về hồ sơ của bạn.`
            );
            this.loadDefaultProfile();
            return;
          }

          this.fullProfile.set(profile);
          this.employee.set(this.profileToEmployee(profile));
          this.isLoading.set(false);
        },
        error: () => {
          this.toastService.error(`Không tải được hồ sơ nhân viên ID = ${numericId} (API trả về lỗi/404).`);
          this.isLoading.set(false);
        },
      });
    };

    if (targetId) {
      resolveProfile(targetId);
    } else if (myEmpId) {
      resolveProfile(myEmpId);
    } else {
      this.fullProfile.set(null);
      this.employee.set(null);
      this.isLoading.set(false);
      this.toastService.warning('Tài khoản hiện tại chưa gắn hồ sơ nhân sự trong hệ thống.');
    }
  }

  loadDefaultProfile(): void {
    const currentUser = this.adminSession.user();
    if (!currentUser?.employeeId) {
      this.fullProfile.set(null);
      this.employee.set(null);
      this.accessDenied.set(false);
      this.isLoading.set(false);
      return;
    }

    this.employeeApi.getFullProfile(currentUser.employeeId).subscribe({
      next: (profile) => {
        if (profile) {
          this.fullProfile.set(profile);
          this.employee.set(this.profileToEmployee(profile));
        } else {
          this.fullProfile.set(null);
          this.employee.set(null);
        }
        this.accessDenied.set(false);
        this.isLoading.set(false);
      },
      error: () => {
        this.fullProfile.set(null);
        this.employee.set(null);
        this.accessDenied.set(false);
        this.isLoading.set(false);
        this.toastService.error('Không thể tải hồ sơ nhân sự cá nhân từ máy chủ.');
      },
    });
  }

  private profileToEmployee(p: EmployeeFullProfile): Employee {
    return mapFullProfileToEmployee(p);
  }

  // ==========================================
  // COMBOBOX EMPLOYEE SELECTOR ACTIONS
  // ==========================================
  toggleCombobox(): void {
    this.isComboboxOpen.update((open) => !open);
    if (this.isComboboxOpen()) {
      this.comboboxSearch.set('');
    }
  }

  closeCombobox(): void {
    this.isComboboxOpen.set(false);
  }

  selectEmployee(emp: Employee): void {
    this.isEditing.set(false);
    this.isComboboxOpen.set(false);
    this.comboboxSearch.set('');
    const targetId = emp.employeeId ?? emp.id ?? emp.code;
    void this.router.navigate([], { queryParams: { id: targetId } });
  }

  viewMyOwnProfile(): void {
    this.isEditing.set(false);
    this.isComboboxOpen.set(false);
    this.comboboxSearch.set('');
    void this.router.navigate([], { queryParams: {} });
  }

  // ==========================================
  // COLLAPSIBLE (ACCORDION) SECTIONS
  // ==========================================
  toggleSection(sectionKey: string): void {
    this.openSections.update((curr) => ({
      ...curr,
      [sectionKey]: !curr[sectionKey],
    }));
  }

  expandAllSections(): void {
    this.openSections.set({
      info: true,
      bank: true,
      contract: true,
      workflow: true,
      note: true,
    });
  }

  collapseAllSections(): void {
    this.openSections.set({
      info: false,
      bank: false,
      contract: false,
      workflow: false,
      note: false,
    });
  }

  // ==========================================
  // SYMBOLIC ACTIONS (EXCEL / WORD EXPORT)
  // ==========================================
  onImportExcel(): void {
    this.toastService.info('Tính năng nhập hàng loạt nhân sự từ file Excel đang được phát triển.');
  }

  onExportDoc(): void {
    this.toastService.info('Tính năng xuất hồ sơ nhân sự ra file Word (Docx) / Excel đang được phát triển.');
  }

  // ==========================================
  // IN-PLACE EDIT PROFILE ACTIONS
  // ==========================================
  startEditingSection(sectionKey: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const emp = this.employee();
    if (!emp) return;

    // Tự động mở rộng khối cần chỉnh sửa nếu đang đóng
    this.openSections.update((curr) => ({
      ...curr,
      [sectionKey]: true,
    }));

    // Nạp dữ liệu hiện tại của nhân sự vào editForm
    this.editForm.patchValue(mapEmployeeToEditFormPatch(emp));
    this.monthlySalaryInput.set(Math.round((emp.hourlyRate || 0) * 208));

    this.isEditing.set(true);
  }

  isMonthlyContract(contractCode?: string, contractName?: string): boolean {
    return isMonthlyContractType(contractCode, contractName);
  }

  isEditingMonthlyContract(): boolean {
    const typeId = Number(this.editForm.controls.contractTypeId.value);
    const found = this.contractTypes().find((t) => t.contractTypeId === typeId);
    if (!found) return false;
    return this.isMonthlyContract(found.contractCode, found.contractName);
  }

  onEditContractTypeChange(): void {
    const typeId = Number(this.editForm.controls.contractTypeId.value);
    const found = this.contractTypes().find((t) => t.contractTypeId === typeId);
    if (!found) return;
    if (found.standardHourlyRate > 0) {
      this.editForm.controls.hourlyRate.setValue(found.standardHourlyRate);
      this.monthlySalaryInput.set(Math.round(found.standardHourlyRate * 208));
    }
    this.editForm.controls.allowance.setValue(found.allowance || 0);
  }

  onMonthlySalaryInput(val: number): void {
    const monthly = Math.max(0, Number(val) || 0);
    this.monthlySalaryInput.set(monthly);
    this.editForm.controls.hourlyRate.setValue(Math.round(monthly / 208));
  }

  cancelEdit(): void {
    this.isEditing.set(false);
    this.editForm.reset();
  }

  saveEdit(): void {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      this.toastService.error('Vui lòng kiểm tra lại thông tin: Họ tên và SĐT là bắt buộc, CCCD (nếu có) phải đủ 12 số.');
      return;
    }

    const emp = this.employee();
    if (!emp) return;

    const empId = emp.employeeId || parseInt(String(emp.code).replace(/\D/g, ''), 10);
    if (!empId || isNaN(empId) || empId <= 0) {
      this.toastService.error('Không xác định được mã nhân viên để cập nhật.');
      return;
    }
    const raw = this.editForm.getRawValue();

    this.isSubmitting.set(true);
    const payload = buildUpdateEmployeePayload(raw);

    this.employeeApi.updateEmployeeProfile(empId, payload).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.isEditing.set(false);
        this.toastService.success(`Đã cập nhật thông tin hồ sơ nhân sự "${raw.fullName.trim()}" thành công!`);

        // Tải lại dữ liệu hồ sơ mới nhất
        this.loadEmployeeProfile(emp.employeeCode || emp.code || String(empId));
        this.loadAccessibleEmployees(false);
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.toastService.error(err.message || 'Lỗi khi cập nhật thông tin nhân viên');
      },
    });
  }

  // ==========================================
  // CREATE EMPLOYEE FORM ACTIONS
  // ==========================================
  openCreateMode(): void {
    this.isEditing.set(false);
    this.isCreateMode.set(true);
    this.accessDenied.set(false);
    this.isComboboxOpen.set(false);
  }

  cancelCreate(): void {
    this.isCreateMode.set(false);
    void this.router.navigate(['/admin/hrm/nhan-vien']);
  }

  saveEmployee(payload: CreateEmployeeDto | null): void {
    if (!payload) {
      this.toastService.error('Vui lòng nhập đầy đủ: Họ tên, Ngày sinh, Giới tính và Số CCCD (12 chữ số).');
      return;
    }

    this.isSubmitting.set(true);
    this.employeeApi.createEmployee(payload).subscribe({
      next: (created) => {
        this.isSubmitting.set(false);
        this.toastService.success(`Đã thêm nhân viên "${created.fullName}" thành công! Mã hồ sơ: ${created.employeeCode || created.code}`);
        this.isCreateMode.set(false);
        this.employee.set(created);
        this.loadAccessibleEmployees();
        void this.router.navigate([], {
          queryParams: { id: created.employeeCode || created.code },
        });
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.toastService.error(err.message || 'Lỗi khi tạo nhân viên mới');
      },
    });
  }
  // ==========================================
  // PHIẾU LƯƠNG CÁ NHÂN (NHÂN VIÊN TỰ XEM & IN)
  // ==========================================
  openMyPayrollSlip(): void {
    if (this.isLoadingMySlip()) return;
    const period = this.mySlipPeriod();
    this.isLoadingMySlip.set(true);
    this.payrollApi.getMyPayrollSlip(period).subscribe({
      next: (slip) => {
        this.isLoadingMySlip.set(false);
        if (!slip) {
          this.toastService.warning(`Chưa có phiếu lương cá nhân của bạn cho kỳ ${period}.`);
          return;
        }
        this.myPayrollSlip.set(slip);
        this.isMySlipModalOpen.set(true);
      },
      error: (err: Error) => {
        this.isLoadingMySlip.set(false);
        this.toastService.error(err.message || 'Không thể tải phiếu lương cá nhân.');
      },
    });
  }

  // ==========================================
  // BADGE & HELPER FORMATTERS 
  // ==========================================
  readonly getStatusBadge = getStatusBadge;
  readonly getHierarchyBadge = getHierarchyBadge;
}
