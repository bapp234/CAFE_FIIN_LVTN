import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideCheck, LucideDownload, LucidePackage, LucidePlus, LucideRotateCcw, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { VietnamBankService } from '../../../../../shared/services/vietnam_bank_service';
import { API_V1_URL } from '../../../../../../core/api_config';

export interface EditableSupplierRow {
  supplierId: number | null;
  supplierCode: string;
  supplierName: string;
  taxCode: string;
  categoryGroup: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountHolder: string;
  currentDebt: number;
  isActive: boolean;
  activeItemCount: number;
  totalItemCount: number;
  _localKey: string;
  _isDirty: boolean;
  _isNew: boolean;
}

export interface SupplierCatalogItemRow {
  supplierItemId: number;
  supplierId: number;
  variantId: number | null;
  variantCode: string;
  itemName: string;
  unit: string;
  notes: string;
  isActive: boolean;
  updatedAt: string;
}

const SUPPLIER_CATEGORY_PREFIX: Record<string, string> = {
  'Nguyên liệu': 'NL',
  'Vật tư': 'VT',
  'Sản phẩm': 'SP',
};

@Component({
  selector: 'app-supplier-list',
  templateUrl: './supplier_list.html',
  styleUrl: './supplier_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DecimalPipe, FormsModule, LucideCheck, LucideDownload, LucidePackage, LucidePlus, LucideRotateCcw, LucideX, AdminSearchBoxComponent, AdminButtonComponent, AdminComboBoxComponent, AdminMobileCardListComponent, AdminGridTableComponent],
})
export class SupplierListTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly bankService = inject(VietnamBankService);
  private readonly apiUrl = `${API_V1_URL}/erp/suppliers`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly searchQuery = signal('');
  readonly rows = signal<EditableSupplierRow[]>([]);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);

  readonly categoryOptions = signal<string[]>(['Nguyên liệu', 'Vật tư', 'Sản phẩm']);
  readonly categoryComboOptions = computed<ComboOption[]>(() =>
    this.categoryOptions().map((c) => ({ value: c, label: c })),
  );

  readonly bankComboOptions = computed<ComboOption[]>(() => this.bankService.banks());

  readonly columns: GridColumn[] = [
    { key: 'supplierCode', label: 'Mã NCC', width: '118px', editable: true },
    { key: 'supplierName', label: 'Tên nhà cung cấp', minWidth: '190px', editable: true },
    { key: 'categoryGroup', label: 'Nhóm NCC', width: '148px', editable: true, filterable: true },
    { key: 'taxCode', label: 'MST', width: '125px', editable: true },
    { key: 'contactPerson', label: 'Người liên hệ', width: '130px', editable: true },
    { key: 'phone', label: 'Số điện thoại', width: '118px', editable: true },
    { key: 'email', label: 'Email', width: '195px', editable: true },
    { key: 'bankName', label: 'Ngân hàng', width: '175px', editable: true },
    { key: 'bankAccountNo', label: 'Số tài khoản', width: '140px', editable: true },
    { key: 'address', label: 'Địa chỉ', minWidth: '180px', editable: true },
    { key: 'catalog', label: 'Mặt hàng', align: 'center', width: '122px', editable: false },
    { key: 'currentDebt', label: 'Công nợ (đ)', align: 'right', width: '125px', editable: false },
    { key: 'isActive', label: 'Hợp tác', align: 'center', width: '80px', editable: true },
  ];

  // Modal Danh mục mặt hàng của NCC
  readonly catalogSupplier = signal<EditableSupplierRow | null>(null);
  readonly catalogItems = signal<SupplierCatalogItemRow[]>([]);
  readonly catalogFilter = signal<'all' | 'active' | 'hidden'>('all');
  readonly isLoadingCatalog = signal(false);
  readonly isSavingCatalog = signal(false);
  readonly newItemName = signal('');
  readonly newItemUnit = signal('Kg');
  readonly newItemNotes = signal('');

  readonly filteredCatalogItems = computed(() => {
    const f = this.catalogFilter();
    const list = this.catalogItems();
    if (f === 'active') return list.filter((i) => i.isActive);
    if (f === 'hidden') return list.filter((i) => !i.isActive);
    return list;
  });

  readonly gridRows = computed(() => this.rows().map((item) => ({ ...item, _raw: item }) as GridRow));
  readonly dirtyRows = computed(() => this.rows().filter((r) => r._isDirty));
  readonly dirtyCount = computed(() => this.dirtyRows().length);
  readonly hasUnsavedNewRow = computed(() => this.rows().some((r) => r._isNew));

  ngOnInit(): void {
    void this.bankService.ensureLoaded();
    void this.refreshTab();
  }

  getRaw(row: GridRow): EditableSupplierRow {
    return row['_raw'] as EditableSupplierRow;
  }

  markDirty(item: EditableSupplierRow): void {
    item._isDirty = true;
    this.rows.update((list) => [...list]);
  }

  onSupplierNameOrGroupChange(item: EditableSupplierRow): void {
    if (item._isNew) {
      item.supplierCode = this.generateSupplierCode(item);
    }
    this.markDirty(item);
  }

  onCategoryChanged(item: EditableSupplierRow, nextGroup: string): void {
    item.categoryGroup = nextGroup;
    this.onSupplierNameOrGroupChange(item);
  }

  onCategoryOptionAdded(item: EditableSupplierRow, opt: ComboOption): void {
    const label = opt.label.trim();
    if (!label) return;
    this.categoryOptions.update((prev) => (prev.includes(label) ? prev : [...prev, label]));
    item.categoryGroup = label;
    this.onSupplierNameOrGroupChange(item);
  }

  onBankChanged(item: EditableSupplierRow, nextBank: string): void {
    item.bankName = nextBank;
    this.markDirty(item);
  }

  onBankOptionAdded(item: EditableSupplierRow, opt: ComboOption): void {
    const label = opt.label.trim();
    if (!label) return;
    this.bankService.addCustomBank(label);
    item.bankName = label;
    this.markDirty(item);
  }

  private extractSupplierInitials(rawName: string): string {
    const normalized = rawName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'D')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .trim();

    if (!normalized) return '';
    const words = normalized.split(/\s+/).filter(Boolean);
    if (words.length === 1) {
      return words[0].slice(0, 4);
    }
    return words
      .map((w) => w[0])
      .join('')
      .slice(0, 4);
  }

  private generateSupplierCode(target: EditableSupplierRow): string {
    const prefix =
      SUPPLIER_CATEGORY_PREFIX[target.categoryGroup] ??
      (this.extractSupplierInitials(target.categoryGroup).slice(0, 2) || 'NC');
    const initials = this.extractSupplierInitials(target.supplierName);
    if (!initials) return '';

    const base = `${prefix}${initials}`;
    const usedCodes = new Set(
      this.rows()
        .filter((r) => r._localKey !== target._localKey)
        .map((r) => r.supplierCode.trim().toUpperCase()),
    );

    let seq = 1;
    while (seq < 100) {
      const candidate = `${base}${String(seq).padStart(2, '0')}`;
      if (!usedCodes.has(candidate)) return candidate;
      seq++;
    }
    return `${base}${Date.now().toString().slice(-2)}`;
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      const res = await firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(this.apiUrl, { params, withCredentials: true }));
      const loaded = (res.data ?? []).map((r) => ({
        supplierId: Number(r['supplierId']),
        supplierCode: String(r['supplierCode'] ?? ''),
        supplierName: String(r['supplierName'] ?? ''),
        taxCode: String(r['taxCode'] ?? ''),
        categoryGroup: String(r['categoryGroup'] ?? ''),
        contactPerson: String(r['contactPerson'] ?? ''),
        phone: String(r['phone'] ?? ''),
        email: String(r['email'] ?? ''),
        address: String(r['address'] ?? ''),
        bankName: String(r['bankName'] ?? ''),
        bankAccountNo: String(r['bankAccountNo'] ?? ''),
        bankAccountHolder: String(r['bankAccountHolder'] ?? ''),
        currentDebt: Number(r['currentDebt'] ?? 0),
        isActive: Boolean(r['isActive']),
        activeItemCount: Number(r['activeItemCount'] ?? 0),
        totalItemCount: Number(r['totalItemCount'] ?? 0),
        _localKey: `db_${r['supplierId']}`,
        _isDirty: false,
        _isNew: false,
      }));
      this.rows.set(loaded);

      const extraGroups = loaded
        .map((x) => x.categoryGroup.trim())
        .filter((g) => g.length > 0);
      if (extraGroups.length > 0) {
        this.categoryOptions.update((prev) => Array.from(new Set([...prev, ...extraGroups])));
      }
      for (const row of loaded) {
        if (row.bankName.trim()) {
          this.bankService.addCustomBank(row.bankName);
        }
      }
    } catch {
      this.toast.error('Không thể tải danh sách nhà cung cấp.');
    } finally {
      this.isLoading.set(false);
    }
  }

  addNewRow(): void {
    if (this.hasUnsavedNewRow()) {
      this.toast.error('Vui lòng hoàn tất lưu (hoặc hủy) Nhà cung cấp đang tạo trước khi thêm mới.');
      return;
    }
    this.rows.update((list) => [
      {
        supplierId: null,
        supplierCode: '',
        supplierName: '',
        taxCode: '',
        categoryGroup: 'Nguyên liệu',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        bankName: '',
        bankAccountNo: '',
        bankAccountHolder: '',
        currentDebt: 0,
        isActive: true,
        activeItemCount: 0,
        totalItemCount: 0,
        _localKey: `new_${Date.now()}`,
        _isDirty: true,
        _isNew: true,
      },
      ...list,
    ]);
  }

  discardChanges(): void {
    void this.refreshTab();
  }

  async saveAllChanges(): Promise<void> {
    const toSave = this.dirtyRows();
    if (toSave.length === 0) return;
    this.isSaving.set(true);
    try {
      await Promise.all(
        toSave.map((item) =>
          firstValueFrom(
            this.http.post(this.apiUrl, {
              supplierId: item.supplierId,
              supplierCode: item.supplierCode.trim().toUpperCase(),
              supplierName: item.supplierName.trim(),
              taxCode: item.taxCode.trim() || null,
              categoryGroup: item.categoryGroup || null,
              contactPerson: item.contactPerson.trim() || null,
              phone: item.phone.trim() || null,
              email: item.email.trim() || null,
              address: item.address.trim() || null,
              bankName: item.bankName.trim() || null,
              bankAccountNo: item.bankAccountNo.trim() || null,
              bankAccountHolder: item.bankAccountHolder.trim() || null,
              currentDebt: 0,
              isActive: item.isActive,
            }, { withCredentials: true }),
          ),
        ),
      );
      this.toast.success(`Đã lưu ${toSave.length} nhà cung cấp.`);
      await this.refreshTab();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message || 'Lưu nhà cung cấp thất bại.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async openCatalog(sup: EditableSupplierRow): Promise<void> {
    if (!sup.supplierId) return;
    this.catalogSupplier.set(sup);
    this.catalogFilter.set('all');
    this.newItemName.set('');
    this.newItemUnit.set('Kg');
    this.newItemNotes.set('');
    await this.loadCatalogItems(sup.supplierId);
  }

  closeCatalog(): void {
    this.catalogSupplier.set(null);
    this.catalogItems.set([]);
  }

  private async loadCatalogItems(supplierId: number): Promise<void> {
    this.isLoadingCatalog.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(
          `${this.apiUrl}/${supplierId}/items`,
          { params: { includeInactive: 'true' }, withCredentials: true },
        ),
      );
      const list: SupplierCatalogItemRow[] = (res.data ?? []).map((it) => ({
        supplierItemId: Number(it['supplierItemId']),
        supplierId: Number(it['supplierId']),
        variantId: it['variantId'] ? Number(it['variantId']) : null,
        variantCode: String(it['variantCode'] ?? ''),
        itemName: String(it['itemName'] ?? ''),
        unit: String(it['unit'] ?? ''),
        notes: String(it['notes'] ?? ''),
        isActive: Boolean(it['isActive']),
        updatedAt: String(it['updatedAt'] ?? ''),
      }));
      this.catalogItems.set(list);
      const activeCount = list.filter((x) => x.isActive).length;
      this.rows.update((prev) =>
        prev.map((r) => (r.supplierId === supplierId ? { ...r, activeItemCount: activeCount, totalItemCount: list.length } : r)),
      );
    } catch {
      this.toast.error('Không thể tải danh mục mặt hàng của nhà cung cấp.');
    } finally {
      this.isLoadingCatalog.set(false);
    }
  }

  async addCatalogItem(): Promise<void> {
    const sup = this.catalogSupplier();
    if (!sup?.supplierId) return;
    const itemName = this.newItemName().trim();
    const unit = this.newItemUnit().trim();
    if (!itemName || !unit) {
      this.toast.error('Vui lòng nhập Tên mặt hàng và ĐVT.');
      return;
    }
    this.isSavingCatalog.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.apiUrl}/${sup.supplierId}/items`,
          {
            supplierItemId: null,
            itemName,
            unit,
            notes: this.newItemNotes().trim() || null,
            isActive: true,
            variantId: null,
          },
          { withCredentials: true },
        ),
      );
      this.newItemName.set('');
      this.newItemNotes.set('');
      this.toast.success('Đã thêm mặt hàng vào danh mục NCC.');
      await this.loadCatalogItems(sup.supplierId);
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message || 'Không thể lưu mặt hàng.');
    } finally {
      this.isSavingCatalog.set(false);
    }
  }

  async toggleCatalogItemActive(item: SupplierCatalogItemRow): Promise<void> {
    const sup = this.catalogSupplier();
    if (!sup?.supplierId) return;
    this.isSavingCatalog.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.apiUrl}/${sup.supplierId}/items`,
          {
            supplierItemId: item.supplierItemId,
            itemName: item.itemName,
            unit: item.unit,
            notes: item.notes || null,
            isActive: !item.isActive,
            variantId: item.variantId,
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(item.isActive ? 'Đã ẩn mặt hàng khỏi phiếu mới.' : 'Đã bật lại mặt hàng.');
      await this.loadCatalogItems(sup.supplierId);
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message || 'Không thể cập nhật trạng thái.');
    } finally {
      this.isSavingCatalog.set(false);
    }
  }

  async exportExcel(): Promise<void> {
    const data = this.rows();
    if (data.length === 0) return;
    const headers = ['Mã NCC', 'Tên nhà cung cấp', 'Nhóm NCC', 'Người liên hệ', 'Số điện thoại', 'Email', 'Địa chỉ', 'Công nợ'];
    const exportRows = data.map((r) => ({
      'Mã NCC': r.supplierCode,
      'Tên nhà cung cấp': r.supplierName,
      'Nhóm NCC': r.categoryGroup,
      'Người liên hệ': r.contactPerson,
      'Số điện thoại': r.phone,
      'Email': r.email,
      'Địa chỉ': r.address,
      'Công nợ': r.currentDebt,
    }));
    const blob = await firstValueFrom(
      this.http.post(this.excelUrl, { templateKey: 'ERP_Suppliers', sheetName: 'Nhà cung cấp', reportTitle: 'DANH SÁCH NHÀ CUNG CẤP FIIN COFFEE', summaryLabel: 'Tổng NCC:', fileName: 'NhaCungCap_Fiin.xlsx', headers, rows: exportRows }, { responseType: 'blob', withCredentials: true }),
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NhaCungCap_Fiin.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }
}
