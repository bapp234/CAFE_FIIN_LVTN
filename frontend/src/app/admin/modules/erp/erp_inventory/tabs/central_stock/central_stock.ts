import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideDownload,
  LucidePackage,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';

export type InventoryItemType = 'GOODS' | 'MATERIAL' | 'SUPPLY';

export interface CentralInventoryItem {
  ingredientId: number;
  ingredientCode: string;
  ingredientName: string;
  itemType: InventoryItemType;
  categoryGroup: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  averageCost: number;
  isActive: boolean;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export function getItemTypeLabel(itemType: string | undefined): string {
  switch ((itemType || '').toUpperCase()) {
    case 'GOODS': return 'Hàng bán thẳng';
    case 'SUPPLY': return 'Vật tư & Bao bì';
    default: return 'Nguyên liệu';
  }
}

function getDefaultGroupByType(itemType: InventoryItemType): string {
  switch (itemType) {
    case 'GOODS': return 'Hàng bán & Kho';
    case 'SUPPLY': return 'Vật tư & Bao bì';
    default: return 'Nguyên liệu pha chế';
  }
}

export function getStockStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'out_of_stock': return 'Hết hàng';
    case 'low_stock': return 'Sắp hết';
    default: return 'Đủ hàng';
  }
}

const CENTRAL_STOCK_COLUMNS: GridColumn[] = [
  { key: 'ingredientCode', label: 'MÃ KHO', type: 'code', width: '7.5rem', align: 'center', sortable: true, mono: true },
  { key: 'ingredientName', label: 'TÊN HÀNG HÓA / VẬT TƯ', minWidth: '15rem', sortable: true, bold: true },
  { key: 'itemTypeLabel', label: 'LOẠI HÀNG', width: '10.5rem', align: 'center', sortable: true, filterable: true },
  { key: 'unit', label: 'ĐVT', width: '5.5rem', align: 'center', filterable: true },
  { key: 'currentStock', label: 'TỒN KHO TỔNG', type: 'number', align: 'right', width: '8.5rem', sortable: true, bold: true },
  { key: 'reorderLevel', label: 'CẢNH BÁO', type: 'number', align: 'right', width: '7rem', sortable: true },
  { key: 'averageCost', label: 'GIÁ VỐN TB', type: 'currency', align: 'right', width: '8.5rem', sortable: true },
  {
    key: 'status',
    label: 'TÌNH TRẠNG',
    type: 'badge',
    align: 'center',
    width: '8rem',
    filterable: true,
    filterKey: 'statusLabel',
    badgeMap: {
      in_stock: { label: 'Đủ hàng', variant: 'success' },
      low_stock: { label: 'Sắp hết', variant: 'warning' },
      out_of_stock: { label: 'Hết hàng', variant: 'danger' },
    },
  },
];

@Component({
  selector: 'app-central-stock',
  templateUrl: './central_stock.html',
  styleUrl: './central_stock.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideDownload,
    LucidePackage,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideUpload,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSelectionBarComponent,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
  ],
})
export class CentralStockTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/inventory`;
  private readonly excelUrl = `${API_V1_URL}/hrm/excel/export-standard`;

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly columns = CENTRAL_STOCK_COLUMNS;
  readonly searchQuery = signal('');
  readonly items = signal<CentralInventoryItem[]>([]);
  readonly selectedIds = signal<number[]>([]);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly isExporting = signal(false);

  // ---- Modal Thêm / Sửa mã kho ----
  readonly isModalOpen = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly formCode = signal('');
  readonly formName = signal('');
  readonly formItemType = signal<InventoryItemType>('GOODS');
  readonly formCategoryGroup = signal('Hàng bán thẳng');
  readonly formUnit = signal('Cái');
  readonly formCurrentStock = signal(0);
  readonly formReorderLevel = signal(10);
  readonly formAverageCost = signal(0);
  readonly formIsActive = signal(true);

  // ---- Modal Mở bán 1-1 & Kiểm kê kho ----
  readonly categories = signal<{ categoryId: number; categoryName: string }[]>([]);
  readonly retailTarget = signal<CentralInventoryItem | null>(null);
  readonly retailName = signal('');
  readonly retailCategoryId = signal<number | null>(null);
  readonly retailSellPrice = signal(0);

  readonly adjustTarget = signal<CentralInventoryItem | null>(null);
  readonly adjustActualStock = signal(0);
  readonly adjustReason = signal('');

  readonly singleSelected = computed<CentralInventoryItem | null>(() => {
    const ids = this.selectedIds();
    if (ids.length !== 1) return null;
    return this.items().find((i) => i.ingredientId === ids[0]) ?? null;
  });

  isRowSelected(row: GridRow): boolean {
    return this.selectedIds().includes(Number(row['ingredientId']));
  }

  readonly filteredItems = computed<CentralInventoryItem[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.items();
    return this.items().filter(
      (i) =>
        i.ingredientCode.toLowerCase().includes(q) ||
        i.ingredientName.toLowerCase().includes(q) ||
        i.categoryGroup.toLowerCase().includes(q) ||
        i.unit.toLowerCase().includes(q),
    );
  });

  readonly gridRows = computed<GridRow[]>(() =>
    this.filteredItems().map((item) => ({
      id: item.ingredientId,
      ingredientId: item.ingredientId,
      ingredientCode: item.ingredientCode,
      ingredientName: item.ingredientName,
      itemType: item.itemType,
      itemTypeLabel: getItemTypeLabel(item.itemType),
      categoryGroup: item.categoryGroup || '—',
      unit: item.unit,
      currentStock: item.currentStock,
      reorderLevel: item.reorderLevel,
      averageCost: item.averageCost,
      isActive: item.isActive,
      status: item.status,
      statusLabel: getStockStatusLabel(item.status),
      _raw: item,
    })),
  );

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());

      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(`${this.apiUrl}/central`, { params, withCredentials: true }),
      );
      this.items.set(
        (res.data ?? []).map((r) => {
          const rawType = String(r['itemType'] ?? 'MATERIAL').toUpperCase();
          const itemType: InventoryItemType =
            rawType === 'GOODS' ? 'GOODS' : rawType === 'SUPPLY' ? 'SUPPLY' : 'MATERIAL';
          const stock = Number(r['currentStock'] ?? 0);
          const reorder = Number(r['reorderLevel'] ?? 0);
          const status = (r['status'] as CentralInventoryItem['status'])
            ?? (stock <= 0 ? 'out_of_stock' : stock <= reorder ? 'low_stock' : 'in_stock');
          return {
            ingredientId: Number(r['ingredientId']),
            ingredientCode: String(r['ingredientCode'] ?? ''),
            ingredientName: String(r['ingredientName'] ?? ''),
            itemType,
            categoryGroup: String(r['categoryGroup'] ?? getDefaultGroupByType(itemType)),
            unit: String(r['unit'] ?? ''),
            currentStock: stock,
            reorderLevel: reorder,
            averageCost: Number(r['averageCost'] ?? 0),
            isActive: Boolean(r['isActive']),
            status,
          };
        }),
      );
    } catch {
      this.toast.error('Không thể tải dữ liệu kho tổng.');
    } finally {
      this.isLoading.set(false);
    }
  }

  onSearchChange(q: string): void {
    this.searchQuery.set(q);
    this.selectedIds.set([]);
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedIds.set([]);
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    void this.loadData();
  }

  onRowClick(row: GridRow): void {
    const id = Number(row['ingredientId'] || row['id']);
    if (!id) return;
    this.selectedIds.update((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  }

  selectAll(): void {
    this.selectedIds.set(this.filteredItems().map((i) => i.ingredientId));
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.formCode.set('');
    this.formName.set('');
    this.formItemType.set('MATERIAL');
    this.formCategoryGroup.set('Nguyên liệu pha chế');
    this.formUnit.set('gam');
    this.formCurrentStock.set(0);
    this.formReorderLevel.set(10);
    this.formAverageCost.set(0);
    this.formIsActive.set(true);
    this.isModalOpen.set(true);
  }

  openEditSelected(): void {
    const ids = this.selectedIds();
    if (ids.length !== 1) return;
    const item = this.items().find((i) => i.ingredientId === ids[0]);
    if (!item) return;

    this.editingId.set(item.ingredientId);
    this.formCode.set(item.ingredientCode);
    this.formName.set(item.ingredientName);
    this.formItemType.set(item.itemType);
    this.formCategoryGroup.set(item.categoryGroup);
    this.formUnit.set(item.unit);
    this.formCurrentStock.set(item.currentStock);
    this.formReorderLevel.set(item.reorderLevel);
    this.formAverageCost.set(item.averageCost);
    this.formIsActive.set(item.isActive);
    this.isModalOpen.set(true);
  }

  onSelectItemType(type: InventoryItemType): void {
    this.formItemType.set(type);
    this.formCategoryGroup.set(getDefaultGroupByType(type));
    if (!this.editingId()) {
      this.formUnit.set(type === 'MATERIAL' ? 'gam' : 'Cái');
    }
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  async saveItem(): Promise<void> {
    const code = this.formCode().trim().toUpperCase();
    const name = this.formName().trim();
    const unit = this.formUnit().trim();
    if (!code || !name || !unit) {
      this.toast.error('Vui lòng nhập đầy đủ Mã kho, Tên hàng và Đơn vị tính.');
      return;
    }

    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.apiUrl}/ingredients`,
          {
            ingredientId: this.editingId(),
            ingredientCode: code,
            ingredientName: name,
            itemType: this.formItemType(),
            categoryGroup: this.formCategoryGroup().trim() || getDefaultGroupByType(this.formItemType()),
            unit,
            currentStock: Number(this.formCurrentStock()) || 0,
            reorderLevel: Number(this.formReorderLevel()) || 0,
            averageCost: Number(this.formAverageCost()) || 0,
            isActive: this.formIsActive(),
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(this.editingId() ? 'Đã cập nhật mã kho.' : 'Đã thêm mã kho mới.');
      this.isModalOpen.set(false);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể lưu mã kho.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async deleteSelected(): Promise<void> {
    const ids = this.selectedIds();
    if (ids.length === 0) return;

    this.isDeleting.set(true);
    try {
      for (const id of ids) {
        await firstValueFrom(this.http.delete(`${this.apiUrl}/ingredients/${id}`, { withCredentials: true }));
      }
      this.toast.success(`Đã xử lý xóa ${ids.length} mã kho.`);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể xóa mã kho đang gắn vào sản phẩm.');
      await this.loadData();
    } finally {
      this.isDeleting.set(false);
    }
  }

  async onImportCsv(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    let importedCount = 0;

    this.isSaving.set(true);
    try {
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        if (!cols[0] || !cols[1]) continue;
        const rawType = (cols[2] || 'MATERIAL').toUpperCase();
        const itemType: InventoryItemType = rawType === 'GOODS' || rawType.includes('BÁN') ? 'GOODS' : 'MATERIAL';
        await firstValueFrom(
          this.http.post(
            `${this.apiUrl}/ingredients`,
            {
              ingredientId: null,
              ingredientCode: cols[0].toUpperCase(),
              ingredientName: cols[1],
              itemType,
              categoryGroup: cols[3] || (itemType === 'GOODS' ? 'Hàng bán thẳng' : 'Nguyên liệu'),
              unit: cols[4] || 'Cái',
              currentStock: Number(cols[5]) || 0,
              reorderLevel: Number(cols[6]) || 10,
              averageCost: Number(cols[7]) || 0,
              isActive: true,
            },
            { withCredentials: true },
          ),
        );
        importedCount++;
      }
      if (importedCount > 0) {
        this.toast.success(`Đã nhập ${importedCount} mã kho từ CSV.`);
        await this.loadData();
      }
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi nhập CSV kho tổng.');
    } finally {
      this.isSaving.set(false);
      input.value = '';
    }
  }

  // TODO [Middle Drill]: Thêm nút "Cảnh báo tồn thấp" (toggle signal onlyLowStock) để lọc nhanh các mã có status !== 'in_stock' ngay trên Kho tổng.

  async exportExcel(): Promise<void> {
    const data = this.filteredItems();
    if (data.length === 0) return;
    this.isExporting.set(true);
    try {
      const headers = ['Mã kho', 'Tên hàng / vật tư', 'Loại hàng', 'Nhóm', 'ĐVT', 'Tồn Kho Tổng', 'Cảnh báo', 'Giá vốn TB'];
      const exportRows = data.map((r) => ({
        'Mã kho': r.ingredientCode,
        'Tên hàng / vật tư': r.ingredientName,
        'Loại hàng': getItemTypeLabel(r.itemType),
        'Nhóm': r.categoryGroup,
        'ĐVT': r.unit,
        'Tồn Kho Tổng': r.currentStock,
        'Cảnh báo': r.reorderLevel,
        'Giá vốn TB': r.averageCost,
      }));
      const blob = await firstValueFrom(
        this.http.post(
          this.excelUrl,
          {
            templateKey: 'ERP_Central_Inventory',
            sheetName: 'Kho Tổng',
            reportTitle: 'BÁO CÁO TỒN KHO TỔNG & VẬT TƯ FIIN',
            summaryLabel: 'Tổng mã kho:',
            fileName: `TonKhoTong_${new Date().toISOString().slice(0, 10)}.xlsx`,
            headers,
            rows: exportRows,
          },
          { responseType: 'blob', withCredentials: true },
        ),
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TonKhoTong_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      this.isExporting.set(false);
    }
  }

  async openRetailModal(): Promise<void> {
    const item = this.singleSelected();
    if (!item) return;
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: { categoryId: number; categoryName: string }[] }>(`${API_V1_URL}/erp/categories`, { withCredentials: true }),
      );
      this.categories.set(res.data ?? []);
    } catch { /* ignore */ }
    this.retailTarget.set(item);
    this.retailName.set(item.ingredientName);
    this.retailCategoryId.set(null);
    this.retailSellPrice.set(Math.max(0, Math.round(item.averageCost * 1.5)));
  }

  async toggleRetail1to1(enable: boolean): Promise<void> {
    const item = this.retailTarget() ?? this.singleSelected();
    if (!item) return;
    if (enable && Number(this.retailSellPrice()) <= 0) {
      this.toast.error('Vui lòng nhập Giá bán lớn hơn 0.');
      return;
    }
    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.apiUrl}/ingredients/${item.ingredientId}/toggle-retail`,
          {
            canBeSold: enable,
            productName: enable ? this.retailName().trim() || item.ingredientName : null,
            categoryId: enable ? this.retailCategoryId() : null,
            sellPrice: enable ? Number(this.retailSellPrice()) : null,
          },
          { withCredentials: true },
        ),
      );
      this.retailTarget.set(null);
      this.toast.success(enable ? 'Đã mở bán 1-1: mặt hàng đã xuất hiện ở Danh sách sản phẩm!' : 'Đã ngừng bán 1-1 (vẫn giữ nguyên tồn trong Kho tổng).');
      await this.loadData();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Thao tác thất bại.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openAdjustModal(): void {
    const item = this.singleSelected();
    if (!item) return;
    this.adjustTarget.set(item);
    this.adjustActualStock.set(item.currentStock);
    this.adjustReason.set('');
  }

  async confirmAdjustStock(): Promise<void> {
    const item = this.adjustTarget();
    if (!item) return;
    if (!this.adjustReason().trim()) {
      this.toast.error('Vui lòng nhập lý do kiểm kê / điều chỉnh.');
      return;
    }
    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.apiUrl}/ingredients/${item.ingredientId}/adjust`,
          { actualStock: Number(this.adjustActualStock()), reason: this.adjustReason().trim() },
          { withCredentials: true },
        ),
      );
      this.adjustTarget.set(null);
      this.toast.success('Đã cập nhật tồn kiểm kê và ghi sổ cái kho.');
      await this.loadData();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Kiểm kê thất bại.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
