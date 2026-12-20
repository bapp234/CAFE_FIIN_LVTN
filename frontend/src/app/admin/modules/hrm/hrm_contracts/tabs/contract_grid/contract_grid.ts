import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  LucideCheck,
  LucideDownload,
  LucideFilePlus2,
  LucideFileText,
  LucideFileWarning,
  LucideRotateCcw,
  LucideSave,
  LucideUndo2,
  LucideX,
} from '@lucide/angular';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminDrawer } from '../../../../../shared/components/admin_drawer/admin_drawer';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminStatusBadge } from '../../../../../shared/components/admin_status_badge/admin_status_badge';
import { AdminFormField } from '../../../../../shared/components/admin_form_field/admin_form_field';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { ContractType, Employee } from '../../../models/employee';
import { HrmEmployeeApi } from '../../../services/hrm_employee_api';
import {
  ContractImportPreviewResult,
  ContractItem,
  ContractSummary,
  ContractTabMode,
  HrmContractApi,
} from '../../../services/hrm_contract_api';
import {
  buildEmployeeComboOptions,
  getCurrentUsername,
  getEmployeeNumericId,
} from '../../../hrm_requests/request_helpers';
import { ContractImportPreviewModalComponent } from '../../components/contract_import_preview_modal/contract_import_preview_modal';
import {
  CONTRACT_EXPIRING_DAYS_OPTIONS,
  CONTRACT_STATUS_OPTIONS,
  EditableContractRow,
  buildContractExportPayload,
  buildContractGridColumns,
  buildContractGridRows,
  buildInlineContractChangePayload,
  buildTerminateContractPayload,
  calcContractEndDate,
  calcRenewStartIso,
  patchContractDraftMap,
} from './contract_grid_helpers';

@Component({
  selector: 'app-contract-grid-tab',
  templateUrl: './contract_grid.html',
  styleUrl: './contract_grid.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideDownload,
    LucideFilePlus2,
    LucideFileText,
    LucideFileWarning,
    LucideRotateCcw,
    LucideSave,
    LucideUndo2,
    LucideX,
    AdminDrawer,
    AdminModal,
    AdminMobileCardListComponent,
    AdminStatusBadge,
    AdminFormField,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminGridTableComponent,
    ContractImportPreviewModalComponent,
  ],
})
export class ContractGridTab implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(AdminSession);
  readonly branchService = inject(AdminBranchService);
  private readonly contractApi = inject(HrmContractApi);
  private readonly employeeApi = inject(HrmEmployeeApi);
  private readonly toastService = inject(AdminToastService);

  readonly tabMode = signal<ContractTabMode>(
    (this.route.snapshot.data?.['tabMode'] as ContractTabMode) || 'current'
  );

  readonly searchQuery = signal(this.route.snapshot.queryParamMap.get('search') ?? '');
  readonly selectedEmployeeFilter = signal<string>(
    this.route.snapshot.queryParamMap.get('employeeId') ?? 'all'
  );
  readonly selectedTypeFilter = signal<string>('all');
  readonly selectedStatusFilter = signal<string>('all');
  readonly expiringDaysFilter = signal<string>('30');
  readonly isMobileFilterOpen = signal(false);
  readonly draftEmployeeFilter = signal('all');
  readonly draftTypeFilter = signal('all');
  readonly draftStatusFilter = signal('all');
  readonly draftExpiringDaysFilter = signal('30');
  readonly activeMobileFilterCount = computed(() =>
    Number(this.selectedEmployeeFilter() !== 'all') +
    Number(this.selectedTypeFilter() !== 'all') +
    Number(this.tabMode() === 'expiring'
      ? this.expiringDaysFilter() !== '30'
      : this.selectedStatusFilter() !== 'all')
  );
  readonly statusBadges = buildContractGridColumns('current', false)
    .find((column) => column.key === 'status')!.badgeMap!;

  openMobileFilter(): void {
    this.draftEmployeeFilter.set(this.selectedEmployeeFilter());
    this.draftTypeFilter.set(this.selectedTypeFilter());
    this.draftStatusFilter.set(this.selectedStatusFilter());
    this.draftExpiringDaysFilter.set(this.expiringDaysFilter());
    this.isMobileFilterOpen.set(true);
  }

  resetMobileFilter(): void {
    this.draftEmployeeFilter.set('all');
    this.draftTypeFilter.set('all');
    this.draftStatusFilter.set('all');
    this.draftExpiringDaysFilter.set('30');
  }

  applyMobileFilter(): void {
    this.selectedEmployeeFilter.set(this.draftEmployeeFilter());
    this.selectedTypeFilter.set(this.draftTypeFilter());
    if (this.tabMode() === 'expiring') {
      this.expiringDaysFilter.set(this.draftExpiringDaysFilter());
    } else {
      this.selectedStatusFilter.set(this.draftStatusFilter());
    }
    this.isMobileFilterOpen.set(false);
  }

  readonly isLoading = signal(false);
  readonly isSubmitting = signal(false);

  readonly items = signal<ContractItem[]>([]);
  readonly summary = signal<ContractSummary>({ activeCount: 0, expiringSoonCount: 0, pendingApprovalCount: 0, closedCount: 0 });
  readonly contractTypes = signal<ContractType[]>([]);
  readonly employees = signal<Employee[]>([]);

  // Bản nháp sửa trực tiếp trên từng dòng của bảng (key = contractId)
  readonly draftEdits = signal<Record<number, EditableContractRow>>({});

  // TemplateRef cho cột sửa trực tiếp trên bảng (chỉ cho phép sửa Loại hợp đồng)
  private readonly tplContractType = viewChild<TemplateRef<unknown>>('tplContractType');

  readonly isDirectApprover = computed(() => this.session.hierarchyLevel() >= 4);
  readonly isAccountantReadOnly = computed(() => {
    const u = this.session.user();
    if (!u) return true;
    return u.roles.some((r) => r.toLowerCase() === 'accountant') && u.hierarchyLevel < 5 && !u.roles.some((r) => r.toLowerCase() === 'hrmanager');
  });
  readonly canProposeChange = computed(() => !this.isAccountantReadOnly() && this.session.hierarchyLevel() >= 3);
  readonly isInlineEditableTab = computed(() => this.canProposeChange() && this.tabMode() === 'current');

  readonly cellTemplates = computed<Record<string, TemplateRef<unknown>>>(() => {
    const tpl = this.tplContractType();
    return this.isInlineEditableTab() && tpl ? { contractName: tpl } : ({} as Record<string, TemplateRef<unknown>>);
  });

  // ---- Drawer chỉ dùng cho "+ Ký hợp đồng mới" ----
  readonly isCreateDrawerOpen = signal(false);
  readonly formEmployeeId = signal<number>(0);
  readonly formContractTypeId = signal<number>(3);
  readonly formPosition = signal<string>('');
  readonly formHourlyRate = signal<number>(28000);
  readonly formAllowance = signal<number>(0);
  readonly formStartDate = signal<string>(new Date().toISOString().slice(0, 10));
  readonly formEndDate = signal<string>('');
  readonly formNote = signal<string>('');

  // ---- Quy trình Xuất / Nhập Excel chuẩn theo Danh sách nhân viên ----
  readonly isExportConfirmOpen = signal(false);
  readonly isExporting = signal(false);
  readonly isUploading = signal(false);
  readonly uploadProgress = signal(0);
  readonly selectedFileName = signal('');
  readonly isImportModalOpen = signal(false);
  readonly isImporting = signal(false);
  readonly importPreview = signal<ContractImportPreviewResult | null>(null);

  readonly employeeFilterOptions = computed<ComboOption[]>(() =>
    buildEmployeeComboOptions(this.employees(), true)
  );

  readonly employeePickerOptions = computed<ComboOption[]>(() =>
    buildEmployeeComboOptions(this.employees(), false)
  );

  readonly contractTypeFilterOptions = computed<ComboOption[]>(() => [
    { value: 'all', label: 'Tất cả loại HĐ' },
    ...this.contractTypes().map((t) => ({
      value: String(t.contractTypeId),
      label: `${t.contractCode} — ${t.contractName}`,
    })),
  ]);

  readonly statusOptions: ComboOption[] = CONTRACT_STATUS_OPTIONS;
  readonly expiringDaysOptions: ComboOption[] = CONTRACT_EXPIRING_DAYS_OPTIONS;

  readonly columns = computed<GridColumn[]>(() =>
    buildContractGridColumns(this.tabMode(), this.isInlineEditableTab())
  );

  readonly gridRows = computed<GridRow[]>(() =>
    buildContractGridRows(this.items(), this.draftEdits())
  );

  constructor() {
    effect(() => {
      const branchId = this.branchService.selectedBranchId();
      this.tabMode();
      this.searchQuery();
      this.selectedEmployeeFilter();
      this.selectedTypeFilter();
      this.selectedStatusFilter();
      this.expiringDaysFilter();

      untracked(() => {
        this.loadContracts();
        this.loadSummary(branchId);
      });
    });
  }

  ngOnInit(): void {
    this.contractApi.getContractTypes().subscribe({
      next: (list) => this.contractTypes.set(list.filter((x) => x.isActive)),
    });

    const user = this.session.user();
    this.employeeApi
      .getEmployeesByHierarchy({
        currentUsername: getCurrentUsername(user),
        branchId: this.branchService.selectedBranchId(),
        pageIndex: 1,
        pageSize: 200,
      })
      .subscribe({
        next: (res) => {
          this.employees.set(res.items);
          if (res.items.length > 0 && !this.formEmployeeId()) {
            this.formEmployeeId.set(getEmployeeNumericId(res.items[0]));
          }
        },
      });
  }

  loadContracts(): void {
    this.isLoading.set(true);
    const empVal = this.selectedEmployeeFilter();
    const typeVal = this.selectedTypeFilter();
    this.contractApi
      .getContracts({
        tabMode: this.tabMode(),
        branchId: this.branchService.selectedBranchId(),
        employeeId: empVal !== 'all' ? Number(empVal) : null,
        contractTypeId: typeVal !== 'all' ? Number(typeVal) : null,
        status: this.selectedStatusFilter(),
        expiringDays: Number(this.expiringDaysFilter()) || 30,
        search: this.searchQuery(),
      })
      .subscribe({
        next: (list) => {
          this.items.set(list);
          this.draftEdits.set({});
          this.isLoading.set(false);
        },
        error: (err: Error) => {
          this.isLoading.set(false);
          this.toastService.error(err.message);
        },
      });
  }

  loadSummary(branchId?: string): void {
    this.contractApi
      .getSummary(branchId ?? this.branchService.selectedBranchId(), Number(this.expiringDaysFilter()) || 30)
      .subscribe({
        next: (s) => this.summary.set(s),
      });
  }

  refresh(): void {
    if (this.isLoading()) return;
    const filtersChanged = !!this.searchQuery() || this.selectedEmployeeFilter() !== 'all' ||
      this.selectedTypeFilter() !== 'all' || this.selectedStatusFilter() !== 'all';
    this.searchQuery.set('');
    this.selectedEmployeeFilter.set('all');
    this.selectedTypeFilter.set('all');
    this.selectedStatusFilter.set('all');
    this.draftEdits.set({});
    // Filter changes already trigger the loading effect.
    if (!filtersChanged) {
      this.loadContracts();
      this.loadSummary();
    }
    this.toastService.success('Đã làm mới danh sách hợp đồng.');
  }

  // ---- Inline Excel Editing ngay trên từng ô của bảng ----
  patchRowField(row: GridRow, field: keyof EditableContractRow, value: unknown): void {
    const raw = row['_raw'] as ContractItem;
    if (raw.status.toLowerCase() !== 'active') return;
    this.draftEdits.update((map) => patchContractDraftMap(map, raw, field, value, this.contractTypes()));
  }

  discardRowDraft(row: GridRow): void {
    const raw = row['_raw'] as ContractItem;
    this.draftEdits.update((map) => {
      const copy = { ...map };
      delete copy[raw.contractId];
      return copy;
    });
  }

  saveInlineRow(row: GridRow): void {
    const raw = row['_raw'] as ContractItem;
    const draft = this.draftEdits()[raw.contractId];
    if (!draft) return;

    if (!draft.position.trim() || !draft.startDate) {
      this.toastService.warning('Chức vụ và ngày hiệu lực không được để trống.');
      return;
    }

    this.isSubmitting.set(true);
    this.contractApi
      .submitContractChange(
        buildInlineContractChangePayload(raw, draft, this.tabMode(), this.isDirectApprover())
      )
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.toastService.success(res.message);
          this.loadContracts();
          this.loadSummary();
        },
        error: (err: Error) => {
          this.isSubmitting.set(false);
          this.toastService.error(err.message);
        },
      });
  }

  // ---- Drawer Thanh lý hợp đồng & Thôi việc ----
  readonly isTerminateDrawerOpen = signal(false);
  readonly terminateTarget = signal<ContractItem | null>(null);
  readonly terminateDate = signal(new Date().toISOString().slice(0, 10));
  readonly terminateReason = signal('');

  openTerminateDrawer(row: GridRow): void {
    const raw = row['_raw'] as ContractItem;
    const currentEmpId = this.session.user()?.employeeId;
    if (currentEmpId && raw.employeeId === currentEmpId) {
      this.toastService.warning('Không thể tự thanh lý hợp đồng của chính tài khoản đang đăng nhập.');
      return;
    }
    this.terminateTarget.set(raw);
    this.terminateDate.set(new Date().toISOString().slice(0, 10));
    this.terminateReason.set('');
    this.isTerminateDrawerOpen.set(true);
  }

  submitTerminateDrawer(): void {
    const target = this.terminateTarget();
    if (!target || this.isSubmitting()) return;
    if (!this.terminateDate().trim()) {
      this.toastService.warning('Vui lòng chọn ngày thanh lý / nghỉ việc.');
      return;
    }
    if (!this.terminateReason().trim()) {
      this.toastService.warning('Vui lòng nhập lý do thanh lý hợp đồng.');
      return;
    }

    this.isSubmitting.set(true);
    this.contractApi
      .submitContractChange(
        buildTerminateContractPayload(
          target,
          this.isDirectApprover(),
          this.terminateDate(),
          this.terminateReason(),
        ),
      )
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.isTerminateDrawerOpen.set(false);
          this.terminateTarget.set(null);
          this.toastService.success(res.message);
          this.loadContracts();
          this.loadSummary();
        },
        error: (err: Error) => {
          this.isSubmitting.set(false);
          this.toastService.error(err.message);
        },
      });
  }

  approveRow(row: GridRow, decision: 'approved' | 'rejected'): void {
    const raw = row['_raw'] as ContractItem;
    this.contractApi.processApproval(raw.contractId, decision).subscribe({
      next: (msg) => {
        this.toastService.success(msg);
        this.loadContracts();
        this.loadSummary();
      },
      error: (err: Error) => this.toastService.error(err.message),
    });
  }

  // ---- Drawer Ký hợp đồng mới / Gia hạn ----
  readonly drawerActionType = signal<'new' | 'renew'>('new');
  readonly drawerTargetContractId = signal<number | null>(null);

  openCreateDrawer(): void {
    this.drawerActionType.set('new');
    this.drawerTargetContractId.set(null);
    const firstEmp = this.employees()[0];
    if (firstEmp) {
      this.onDrawerEmployeeChange('' + getEmployeeNumericId(firstEmp));
    }
    this.formNote.set('');
    this.isCreateDrawerOpen.set(true);
  }

  openRenewDrawer(row: GridRow): void {
    const raw = row['_raw'] as ContractItem;
    this.drawerActionType.set('renew');
    this.drawerTargetContractId.set(raw.contractId);
    this.formEmployeeId.set(raw.employeeId);
    this.formPosition.set(raw.position);
    this.formContractTypeId.set(raw.contractTypeId);
    this.formHourlyRate.set(raw.hourlyRate);
    this.formAllowance.set(raw.allowance);

    const startIso = calcRenewStartIso(raw.endDate);
    this.formStartDate.set(startIso);
    this.formEndDate.set(calcContractEndDate(this.contractTypes(), raw.contractTypeId, startIso));
    this.formNote.set(`Gia hạn từ hợp đồng ${raw.contractCode}`);
    this.isCreateDrawerOpen.set(true);
  }

  onDrawerEmployeeChange(empIdStr: string): void {
    const empId = Number(empIdStr);
    this.formEmployeeId.set(empId);
    const emp = this.employees().find((e) => getEmployeeNumericId(e) === empId);
    if (emp) {
      this.formPosition.set(emp.position || '');
      if (emp.hourlyRate) this.formHourlyRate.set(emp.hourlyRate);
      if (emp.contractTypeId) {
        this.onDrawerContractTypeChange('' + emp.contractTypeId);
      }
    }
  }

  onDrawerContractTypeChange(typeIdStr: string): void {
    const typeId = Number(typeIdStr);
    this.formContractTypeId.set(typeId);
    const found = this.contractTypes().find((t) => t.contractTypeId === typeId);
    if (found) {
      if (found.standardHourlyRate > 0) this.formHourlyRate.set(found.standardHourlyRate);
      this.formAllowance.set(found.allowance || 0);
      this.formEndDate.set(calcContractEndDate(this.contractTypes(), typeId, this.formStartDate()));
    }
  }

  onDrawerStartDateChange(dateStr: string): void {
    this.formStartDate.set(dateStr);
    this.formEndDate.set(calcContractEndDate(this.contractTypes(), this.formContractTypeId(), dateStr));
  }

  submitCreateDrawer(): void {
    if (!this.formEmployeeId() || !this.formPosition().trim() || !this.formStartDate()) {
      this.toastService.warning('Vui lòng chọn nhân sự, chức vụ và ngày hiệu lực.');
      return;
    }

    this.isSubmitting.set(true);
    this.contractApi
      .submitContractChange({
        employeeId: this.formEmployeeId(),
        contractTypeId: this.formContractTypeId(),
        position: this.formPosition().trim(),
        hourlyRate: Number(this.formHourlyRate()) || 0,
        allowance: Number(this.formAllowance()) || 0,
        startDate: this.formStartDate(),
        endDate: this.formEndDate() || null,
        actionType: this.drawerActionType(),
        targetContractId: this.drawerTargetContractId(),
        note: this.formNote().trim() || null,
        autoApproveIfAllowed: this.isDirectApprover(),
      })
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.isCreateDrawerOpen.set(false);
          this.toastService.success(res.message);
          this.loadContracts();
          this.loadSummary();
        },
        error: (err: Error) => {
          this.isSubmitting.set(false);
          this.toastService.error(err.message);
        },
      });
  }

  // ---- Xuất Word (.docx) theo file mẫu ----
  exportWordRow(row: GridRow): void {
    const raw = row['_raw'] as ContractItem;
    this.contractApi.exportWord(raw.contractId).subscribe({
      next: (blob) => this.employeeApi.downloadExcelBlob(blob, `HopDong_${raw.employeeCode}_${raw.contractCode}.docx`),
      error: (err: Error) => this.toastService.error(err.message),
    });
  }

  // ---- Xuất Excel theo quy trình chuẩn (Modal xác nhận -> Tải file) ----
  openExportConfirm(): void {
    this.isExportConfirmOpen.set(true);
  }

  executeExportExcel(): void {
    this.isExportConfirmOpen.set(false);
    const rows = this.gridRows();
    if (rows.length === 0) {
      this.toastService.warning('Không có dữ liệu hợp đồng trên màn hình để xuất Excel.');
      return;
    }

    const payload = buildContractExportPayload(rows, this.columns(), this.tabMode());
    this.isExporting.set(true);
    this.employeeApi
      .exportStandardExcel(payload)
      .subscribe({
        next: (blob) => {
          this.isExporting.set(false);
          this.employeeApi.downloadExcelBlob(blob, payload.fileName);
          this.toastService.success(`Đã xuất ${rows.length} hợp đồng ra tệp Excel!`);
        },
        error: () => {
          this.isExporting.set(false);
          this.toastService.error('Không thể xuất file Excel hợp đồng.');
        },
      });
  }

  downloadImportTemplate(): void {
    this.contractApi.downloadImportTemplate().subscribe({
      next: (blob) => this.employeeApi.downloadExcelBlob(blob, 'Fiin_HRM_Contracts_Import_Template.xlsx'),
      error: () => this.toastService.error('Không thể tải file Excel mẫu.'),
    });
  }

  closeImportModal(): void {
    if (this.isImporting()) return;
    this.isImportModalOpen.set(false);
    this.importPreview.set(null);
  }

  onImportFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';

    this.selectedFileName.set(file.name);
    this.isUploading.set(true);
    this.uploadProgress.set(35);

    this.contractApi.previewImportExcel(file).subscribe({
      next: (res) => {
        this.uploadProgress.set(100);
        setTimeout(() => {
          this.isUploading.set(false);
          this.importPreview.set(res);
          this.isImportModalOpen.set(true);
        }, 180);
      },
      error: (err: Error) => {
        this.isUploading.set(false);
        this.toastService.error(err.message);
      },
    });
  }

  confirmImportSave(): void {
    const preview = this.importPreview();
    if (!preview || preview.validRows === 0) {
      this.toastService.warning('Không có dòng hợp lệ để nhập.');
      return;
    }

    this.isImporting.set(true);
    this.contractApi.saveImportContracts(preview.items).subscribe({
      next: (res) => {
        this.isImporting.set(false);
        this.isImportModalOpen.set(false);
        this.importPreview.set(null);
        this.toastService.success(res.message);
        this.loadContracts();
        this.loadSummary();
      },
      error: (err: Error) => {
        this.isImporting.set(false);
        this.toastService.error(err.message);
      },
    });
  }
}
