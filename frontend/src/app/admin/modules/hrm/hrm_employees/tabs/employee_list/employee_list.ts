import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import {
  LucideDownload,
  LucideFileText,
  LucideRotateCcw,
  LucideUpload,
  LucideUserPlus,
  LucideX,
} from '@lucide/angular';
import { SortDirection } from '../../../../../shared/models/page';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { AdminSession } from '../../../../../core/admin_session';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { EmployeeImportItem, EmployeeImportPreviewResult } from '../../../models/employee';
import { HrmEmployeeApi, EmployeeSimpleItem } from '../../../services/hrm_employee_api';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
  GridSort,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';

const DEFAULT_COLUMNS: GridColumn[] = [
  { key: 'code', label: 'MÃ NHÂN VIÊN', type: 'code', align: 'center', width: '7.5rem', sortable: true, mono: true },
  { key: 'fullName', label: 'TÊN NHÂN VIÊN', type: 'text', align: 'left', width: '13.5rem', sortable: true, bold: true },
  { key: 'citizenId', label: 'SỐ CCCD', type: 'code', align: 'center', width: '9.5rem', mono: true },
  { key: 'phone', label: 'SỐ ĐIỆN THOẠI', type: 'text', align: 'center', width: '9rem' },
  { key: 'position', label: 'CHỨC DANH / VỊ TRÍ', type: 'text', align: 'left', width: '12.5rem', filterable: true },
  { key: 'branchName', label: 'CHI NHÁNH', type: 'pill', align: 'left', width: '11.5rem', filterable: true },
  { key: 'contractName', label: 'HỢP ĐỒNG LAO ĐỘNG', type: 'pill', align: 'left', width: '13.5rem', filterable: true },
  { key: 'hireDate', label: 'NGÀY VÀO LÀM', type: 'date', align: 'center', width: '8.5rem', sortable: true },
  { key: 'hourlyRate', label: 'LƯƠNG GIỜ', type: 'currency', align: 'right', width: '8rem', sortable: true },
];

@Component({
  selector: 'app-employee-list',
  templateUrl: './employee_list.html',
  styleUrls: ['./employee_list.css', './employee_list_modals.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    DecimalPipe,
    LucideDownload,
    LucideFileText,
    LucideRotateCcw,
    LucideUpload,
    LucideUserPlus,
    LucideX,
    AdminModal,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminComboBoxComponent,
    AdminMobileCardListComponent,
    AdminSelectionBarComponent,
    AdminGridTableComponent,
  ],
})
export class EmployeeList {
  readonly branchService = inject(AdminBranchService);
  readonly toastService = inject(AdminToastService);
  readonly adminSession = inject(AdminSession);
  readonly employeeApi = inject(HrmEmployeeApi);
  readonly router = inject(Router);

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  // ---- Phân trang cuộn lười (50 nhân sự / lần) ----
  readonly page = signal(1);
  readonly size = signal(50);
  readonly hasMore = signal(true);
  readonly isLoading = signal(false);
  readonly isLoadingMore = signal(false);
  readonly rawEmployees = signal<EmployeeSimpleItem[]>([]);
  readonly searchQuery = signal('');
  readonly sortBy = signal('');
  readonly sortOrder = signal<SortDirection>('asc');

  // ---- Bảng lưới & Chọn nhân sự ----
  readonly employeeColumns: GridColumn[] = DEFAULT_COLUMNS;
  readonly employeeRows = computed<GridRow[]>(() =>
    this.rawEmployees().map((emp) => ({
      id: emp.employeeCode,
      code: emp.employeeCode,
      fullName: emp.fullName,
      citizenId: emp.citizenId || '—',
      phone: emp.phoneNumber || '—',
      position: emp.position || '—',
      branchName: emp.branchName || 'Toàn hệ thống',
      contractName: emp.contractName || 'Chưa ký HĐ',
      hireDate: emp.hireDate,
      hourlyRate: emp.hourlyRate || 0,
      _raw: emp,
    })),
  );
  readonly selectedEmployeeCodes = signal<string[]>([]);

  // ---- Bộ lọc & Sắp xếp Mobile (Popup Filter từ AdminSearchBox) ----
  readonly isMobileFilterOpen = signal(false);
  readonly mobileSortBy = signal<'stt' | 'name_asc' | 'name_desc'>('stt');
  readonly mobileNameLetter = signal<string>('');
  readonly mobileContractFilter = signal<string>('all');
  readonly mobileBranchFilter = signal<string>('all');
  readonly mobilePositionFilter = signal<string>('all');

  readonly draftMobileSortBy = signal<'stt' | 'name_asc' | 'name_desc'>('stt');
  readonly draftMobileNameLetter = signal<string>('');
  readonly draftMobileContractFilter = signal<string>('all');
  readonly draftMobileBranchFilter = signal<string>('all');
  readonly draftMobilePositionFilter = signal<string>('all');

  private extractGivenName(fullName: string): string {
    const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : '';
  }

  private extractNameLetter(fullName: string): string {
    const first = this.extractGivenName(fullName).charAt(0).toUpperCase();
    if (!first) return '';
    if (first === 'Đ') return 'Đ';
    return first.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  readonly mobileNameLetters = computed<string[]>(() => {
    const set = new Set<string>();
    for (const row of this.employeeRows()) {
      const ch = this.extractNameLetter(String(row['fullName'] || ''));
      if (ch) set.add(ch);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  });

  readonly mobileContractOptions = computed<ComboOption[]>(() => {
    const vals = Array.from(new Set(this.employeeRows().map((r) => String(r['contractName'] || '')).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));
    return [{ value: 'all', label: 'Tất cả loại nhân viên' }, ...vals.map((v) => ({ value: v, label: v }))];
  });

  readonly mobileBranchOptions = computed<ComboOption[]>(() => {
    const vals = Array.from(new Set(this.employeeRows().map((r) => String(r['branchName'] || '')).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));
    return [{ value: 'all', label: 'Tất cả chi nhánh' }, ...vals.map((v) => ({ value: v, label: v }))];
  });

  readonly mobilePositionOptions = computed<ComboOption[]>(() => {
    const vals = Array.from(new Set(this.employeeRows().map((r) => String(r['position'] || '')).filter((v) => v && v !== '—'))).sort((a, b) => a.localeCompare(b, 'vi'));
    return [{ value: 'all', label: 'Tất cả chức vụ' }, ...vals.map((v) => ({ value: v, label: v }))];
  });

  readonly activeMobileFilterCount = computed<number>(() => {
    let count = 0;
    if (this.mobileSortBy() !== 'stt') count++;
    if (this.mobileNameLetter()) count++;
    if (this.mobileContractFilter() !== 'all') count++;
    if (this.mobileBranchFilter() !== 'all') count++;
    if (this.mobilePositionFilter() !== 'all') count++;
    return count;
  });

  readonly mobileEmployeeRows = computed<GridRow[]>(() => {
    let list = [...this.employeeRows()];
    const letter = this.mobileNameLetter();
    const contract = this.mobileContractFilter();
    const branch = this.mobileBranchFilter();
    const position = this.mobilePositionFilter();
    const sortMode = this.mobileSortBy();

    if (letter) {
      list = list.filter((r) => this.extractNameLetter(String(r['fullName'] || '')) === letter);
    }
    if (contract !== 'all') {
      list = list.filter((r) => String(r['contractName'] || '') === contract);
    }
    if (branch !== 'all') {
      list = list.filter((r) => String(r['branchName'] || '') === branch);
    }
    if (position !== 'all') {
      list = list.filter((r) => String(r['position'] || '') === position);
    }

    if (sortMode === 'name_asc') {
      list.sort((a, b) =>
        this.extractGivenName(String(a['fullName'] || '')).localeCompare(
          this.extractGivenName(String(b['fullName'] || '')),
          'vi',
        ),
      );
    } else if (sortMode === 'name_desc') {
      list.sort((a, b) =>
        this.extractGivenName(String(b['fullName'] || '')).localeCompare(
          this.extractGivenName(String(a['fullName'] || '')),
          'vi',
        ),
      );
    }

    return list;
  });

  openMobileFilter(): void {
    this.draftMobileSortBy.set(this.mobileSortBy());
    this.draftMobileNameLetter.set(this.mobileNameLetter());
    this.draftMobileContractFilter.set(this.mobileContractFilter());
    this.draftMobileBranchFilter.set(this.mobileBranchFilter());
    this.draftMobilePositionFilter.set(this.mobilePositionFilter());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  applyMobileFilter(): void {
    this.mobileSortBy.set(this.draftMobileSortBy());
    this.mobileNameLetter.set(this.draftMobileNameLetter());
    this.mobileContractFilter.set(this.draftMobileContractFilter());
    this.mobileBranchFilter.set(this.draftMobileBranchFilter());
    this.mobilePositionFilter.set(this.draftMobilePositionFilter());
    this.isMobileFilterOpen.set(false);
  }

  resetMobileFilter(): void {
    this.draftMobileSortBy.set('stt');
    this.draftMobileNameLetter.set('');
    this.draftMobileContractFilter.set('all');
    this.draftMobileBranchFilter.set('all');
    this.draftMobilePositionFilter.set('all');
    this.applyMobileFilter();
  }

  isRowSelected(row: GridRow): boolean {
    return this.selectedEmployeeCodes().includes(String(row['code']));
  }

  // ---- Xuất Excel (.xlsx) ----
  readonly isExporting = signal(false);
  readonly isExportConfirmOpen = signal(false);

  // ---- Nhập Excel (.xlsx) ----
  readonly isUploading = signal(false);
  readonly uploadProgress = signal(0);
  readonly selectedFileName = signal('');
  readonly isImportModalOpen = signal(false);
  readonly isImporting = signal(false);
  readonly previewResult = signal<EmployeeImportPreviewResult | null>(null);
  readonly previewTab = signal<'all' | 'valid' | 'error'>('all');

  readonly filteredPreviewItems = computed<EmployeeImportItem[]>(() => {
    const preview = this.previewResult();
    if (!preview) return [];
    const tab = this.previewTab();
    if (tab === 'valid') return preview.items.filter((i) => i.isValid);
    if (tab === 'error') return preview.items.filter((i) => !i.isValid);
    return preview.items;
  });

  readonly canCreateEmployee = computed(() => {
    const user = this.adminSession.user();
    if (!user) return false;
    return this.adminSession.hasAnyPermission(['HRM_EMP_LIST', 'HRM_EMPLOYEE']) && (user.hierarchyLevel ?? 1) >= 3;
  });

  constructor() {
    effect(() => {
      this.branchService.selectedBranchId();
      untracked(() => {
        this.clearSelection();
        this.loadEmployees();
      });
    });
  }

  private getCurrentBranchId(): number | null {
    const bId = this.branchService.selectedBranchId();
    return bId && bId !== 'all' ? Number(bId) : null;
  }

  loadEmployees(): void {
    this.page.set(1);
    this.hasMore.set(true);
    this.isLoading.set(true);
    this.rawEmployees.set([]);

    this.employeeApi
      .getEmployeesSimple({
        accountStatus: 1,
        branchId: this.getCurrentBranchId(),
        search: this.searchQuery(),
        pageIndex: 1,
        pageSize: this.size(),
      })
      .subscribe({
        next: (items) => {
          this.rawEmployees.set(items);
          this.hasMore.set(items.length >= this.size());
          this.isLoading.set(false);
        },
        error: (err: unknown) => {
          this.isLoading.set(false);
          this.hasMore.set(false);
          const msg = err instanceof Error ? err.message : 'Không thể tải danh sách nhân sự.';
          this.toastService.error(msg);
        },
      });
  }

  onScrollToBottom(): void {
    if (this.isLoading() || this.isLoadingMore() || !this.hasMore()) return;

    this.isLoadingMore.set(true);
    const nextPage = this.page() + 1;

    this.employeeApi
      .getEmployeesSimple({
        accountStatus: 1,
        branchId: this.getCurrentBranchId(),
        search: this.searchQuery(),
        pageIndex: nextPage,
        pageSize: this.size(),
      })
      .subscribe({
        next: (newItems) => {
          this.page.set(nextPage);
          if (newItems.length < this.size()) {
            this.hasMore.set(false);
          }
          this.rawEmployees.update((prev) => [...prev, ...newItems]);
          this.isLoadingMore.set(false);
        },
        error: (err: unknown) => {
          this.isLoadingMore.set(false);
          const msg = err instanceof Error ? err.message : 'Không thể tải thêm nhân sự.';
          this.toastService.error(msg);
        },
      });
  }

  // ---- Xuất Excel ----
  openExportConfirm(): void {
    if (this.isExporting()) return;
    this.isExportConfirmOpen.set(true);
  }

  executeExportExcel(): void {
    this.isExportConfirmOpen.set(false);
    if (this.isExporting()) return;

    const selected = this.selectedEmployeeCodes();
    const isSelective = selected.length > 0;
    const allRows = this.employeeRows();
    const exportRows = isSelective
      ? allRows.filter((r) => selected.includes(String(r['code'])))
      : allRows;

    if (exportRows.length === 0) {
      this.toastService.warning('Không có dữ liệu nhân sự để xuất Excel.');
      return;
    }

    const cols = this.employeeColumns;
    const headers = cols.map((c) => c.label || c.key);
    const payloadRows = exportRows.map((r) => {
      const record: Record<string, unknown> = {};
      for (const c of cols) {
        const headerName = c.label || c.key;
        let val = r[c.key];
        if (c.key === 'hireDate' && val) {
          const d = new Date(String(val));
          val = isNaN(d.getTime())
            ? String(val)
            : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        } else if (c.key === 'hourlyRate') {
          val = Number(val ?? 0);
        } else {
          val = val ?? '—';
        }
        record[headerName] = val;
      }
      return record;
    });

    const fileName = `Fiin_HRM_Danh_Sach_Nhan_Su_${new Date().toISOString().slice(0, 10)}.xlsx`;
    this.isExporting.set(true);

    this.employeeApi
      .exportStandardExcel({
        templateKey: 'Fiin_HRM_Employees',
        sheetName: 'Danh sách nhân sự',
        reportTitle: 'DANH SÁCH NHÂN SỰ ĐANG LÀM VIỆC',
        summaryLabel: 'Tổng số nhân sự:',
        fileName,
        headers,
        rows: payloadRows,
      })
      .subscribe({
        next: (blob) => {
          this.isExporting.set(false);
          this.employeeApi.downloadExcelBlob(blob, fileName);
          this.toastService.success(`Đã xuất ${exportRows.length} nhân sự ra Excel.`);
        },
        error: () => {
          this.isExporting.set(false);
          this.toastService.error('Không thể xuất tệp Excel.');
        },
      });
  }

  // ---- Nhập Excel ----
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];

    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      this.toastService.warning('Vui lòng chọn tệp Excel (.xlsx).');
      input.value = '';
      return;
    }

    this.selectedFileName.set(file.name);
    this.isUploading.set(true);
    this.uploadProgress.set(20);

    const timer = setInterval(() => {
      this.uploadProgress.update((p) => (p < 85 ? p + 15 : p));
    }, 150);

    this.employeeApi.previewImportExcel(file).subscribe({
      next: (res) => {
        clearInterval(timer);
        this.uploadProgress.set(100);
        setTimeout(() => {
          this.isUploading.set(false);
          this.previewResult.set(res);
          this.previewTab.set('all');
          this.isImportModalOpen.set(true);
        }, 250);
        input.value = '';
      },
      error: (err: unknown) => {
        clearInterval(timer);
        this.isUploading.set(false);
        this.uploadProgress.set(0);
        input.value = '';
        const msg = err instanceof Error ? err.message : 'Lỗi khi đọc tệp Excel.';
        this.toastService.error(`Đọc tệp thất bại: ${msg}`);
      },
    });
  }

  closeImportModal(): void {
    if (this.isImporting()) return;
    this.isImportModalOpen.set(false);
    this.previewResult.set(null);
  }

  executeImport(): void {
    const preview = this.previewResult();
    if (!preview || preview.validRows === 0) {
      this.toastService.warning('Không có dòng nhân sự hợp lệ để nhập.');
      return;
    }

    const validItems = preview.items.filter((i) => i.isValid);
    this.isImporting.set(true);

    this.employeeApi
      .saveImportEmployees({
        employees: validItems,
        createAccounts: true,
        defaultPassword: 'Fiin@123',
      })
      .subscribe({
        next: (res) => {
          this.isImporting.set(false);
          this.isImportModalOpen.set(false);
          this.previewResult.set(null);
          this.toastService.success(`Đã nhập ${res.totalImported} hồ sơ nhân sự.`);
          this.loadEmployees();
        },
        error: (err: unknown) => {
          this.isImporting.set(false);
          const msg = err instanceof Error ? err.message : 'Lỗi khi lưu dữ liệu.';
          this.toastService.error(`Lỗi nhập nhân sự: ${msg}`);
        },
      });
  }

  // ---- Chọn dòng & Thanh thao tác dưới ----
  onRowClick(row: GridRow): void {
    const code = String(row['code'] || row['id']);
    this.selectedEmployeeCodes.update((codes) =>
      codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code],
    );
  }

  onRowDblClick(row: GridRow): void {
    const code = String(row['code'] || row['id']);
    const emp = this.rawEmployees().find((e) => e.employeeCode === code);
    if (emp?.employeeId) {
      void this.router.navigate(['/admin/hrm/ho-so-nhan-vien'], { queryParams: { id: emp.employeeId } });
    }
  }

  selectAll(): void {
    this.selectedEmployeeCodes.set(this.employeeRows().map((r) => String(r['code'])));
  }

  clearSelection(): void {
    this.selectedEmployeeCodes.set([]);
  }

  openEditEmployee(): void {
    const selected = this.selectedEmployeeCodes();
    if (selected.length !== 1) return;
    const emp = this.rawEmployees().find((e) => e.employeeCode === selected[0]);
    if (emp?.employeeId) {
      void this.router.navigate(['/admin/hrm/ho-so-nhan-vien'], { queryParams: { id: emp.employeeId } });
    } else {
      void this.router.navigate(['/admin/hrm/ho-so-nhan-vien'], { queryParams: { code: selected[0] } });
    }
  }

  onSortChange(sort: GridSort): void {
    this.sortBy.set(sort.key);
    this.sortOrder.set(sort.order);
  }

  onSearchChange(kw: string): void {
    this.searchQuery.set(kw);
    this.clearSelection();
    this.loadEmployees();
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.clearSelection();
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    this.loadEmployees();
  }

  openCreateEmployee(): void {
    void this.router.navigate(['/admin/hrm/nhan-vien/them-moi']);
  }
}
