import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideClipboardList,
  LucideEye,
  LucidePlus,
  LucideRotateCcw,
  LucideSlidersHorizontal,
  LucideSparkles,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  InventoryItemType,
  getItemTypeLabel,
  getStockStatusLabel,
} from '../../../erp_inventory/tabs/central_stock/central_stock';

const DISCRETE_UNITS = new Set([
  'cái', 'gói', 'quả', 'hũ', 'phần', 'miếng', 'lon', 'chai', 'hộp', 'bao', 'vỉ', 'cây', 'bịch', 'xấp', 'thùng',
]);

const TRANSFER_STATUS_LABELS: Record<string, string> = {
  Requested: 'Chờ duyệt',
  Approved: 'Đang giao',
  Received: 'Đã nhận',
  Rejected: 'Từ chối',
};

const TRANSFER_TYPE_LABELS: Record<string, string> = {
  Periodic: 'Định kỳ',
  ExtraRequest: 'Đề nghị thêm',
};

interface BranchStockItem {
  ingredientId: number;
  ingredientCode: string;
  ingredientName: string;
  itemType: InventoryItemType;
  unit: string;
  currentStock: number;
  centralStock: number;
  reorderLevel: number;
  status: string;
}

interface DraftRequestLine {
  localKey: string;
  ingredientId: number;
  requestedQty: number;
}

interface TransferDetailHeader {
  transferId: number;
  transferCode: string;
  fromBranchName: string;
  toBranchName: string;
  status: string;
  notes: string;
  createdAt: string;
  createdByName: string;
  approvedByName: string;
}

interface TransferDetailItem {
  transferItemId: number;
  productCode: string;
  productName: string;
  unit: string;
  requestedQty: number;
  approvedQty: number | null;
  receivedQty: number | null;
}

@Component({
  selector: 'app-branch-inventory',
  templateUrl: './branch_inventory.html',
  styleUrl: './branch_inventory.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAlertTriangle,
    LucideCheck,
    LucideClipboardList,
    LucideEye,
    LucidePlus,
    LucideRotateCcw,
    LucideSlidersHorizontal,
    LucideSparkles,
    LucideTrash2,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSelectionBarComponent,
    AdminMobileCardListComponent,
    AdminModal,
    AdminGridTableComponent,
  ],
})
export class BranchInventoryTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  readonly branchService = inject(AdminBranchService);
  private readonly erpUrl = `${API_V1_URL}/erp`;

  readonly stockGrid = viewChild<AdminGridTableComponent>('stockGrid');
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly activeView = signal<'stock' | 'transfers'>('stock');
  readonly selectedBranchId = signal<string>('');
  readonly searchQuery = signal('');

  readonly stockItems = signal<BranchStockItem[]>([]);
  readonly transferRows = signal<GridRow[]>([]);
  readonly selectedStockIds = signal<number[]>([]);
  readonly isLoading = signal(false);

  // ---- Modal sửa ngưỡng cảnh báo chi nhánh ----
  readonly reorderTarget = signal<BranchStockItem | null>(null);
  readonly reorderValue = signal(0);
  readonly isSavingReorder = signal(false);

  // ---- Modal lập phiếu đề nghị cấp hàng (nhiều mặt hàng) ----
  readonly isCreateModalOpen = signal(false);
  readonly isSubmittingReq = signal(false);
  readonly draftNotes = signal('');
  readonly draftLines = signal<DraftRequestLine[]>([]);

  // ---- Modal chi tiết phiếu (Mẫu 02-VT) ----
  readonly isDetailOpen = signal(false);
  readonly isDetailLoading = signal(false);
  readonly isReceiving = signal(false);
  readonly detailHeader = signal<TransferDetailHeader | null>(null);
  readonly detailItems = signal<TransferDetailItem[]>([]);

  // ---- Bộ lọc Chi nhánh trên Mobile ----
  readonly isMobileFilterOpen = signal(false);
  readonly draftBranchId = signal('');

  openMobileFilter(): void {
    this.draftBranchId.set(this.selectedBranchId());
    this.isMobileFilterOpen.set(true);
  }

  closeMobileFilter(): void {
    this.isMobileFilterOpen.set(false);
  }

  applyMobileFilter(): void {
    const next = this.draftBranchId();
    this.isMobileFilterOpen.set(false);
    if (next && next !== this.selectedBranchId()) {
      this.onBranchChange(next);
    }
  }

  isStockRowSelected(row: GridRow): boolean {
    return this.selectedStockIds().includes(Number(row['ingredientId']));
  }

  readonly branchOptions = computed<ComboOption[]>(() =>
    this.branchService.realBranches().map((b) => ({
      value: b.id,
      label: b.name,
    })),
  );

  readonly stockMap = computed(() => {
    const map = new Map<number, BranchStockItem>();
    for (const s of this.stockItems()) map.set(s.ingredientId, s);
    return map;
  });

  readonly materialOptions = computed<ComboOption[]>(() =>
    [...this.stockItems()]
      .sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, 'vi'))
      .map((s) => ({ value: String(s.ingredientId), label: s.ingredientName })),
  );

  readonly filteredStockRows = computed<GridRow[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.stockItems()
      .filter(
        (s) =>
          !q ||
          s.ingredientCode.toLowerCase().includes(q) ||
          s.ingredientName.toLowerCase().includes(q),
      )
      .map((s) => ({
        id: s.ingredientId,
        ...s,
        itemTypeLabel: getItemTypeLabel(s.itemType),
        statusLabel: getStockStatusLabel(s.status),
        _raw: s,
      }));
  });

  readonly filteredTransferRows = computed<GridRow[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.transferRows();
    return this.transferRows().filter(
      (r) =>
        String(r['transferCode'] ?? '').toLowerCase().includes(q) ||
        String(r['summaryItem'] ?? '').toLowerCase().includes(q),
    );
  });

  readonly hasCentralShortageInDraft = computed(() =>
    this.draftLines().some((l) => this.isLineOverCentral(l)),
  );

  readonly pendingTransferCount = computed(
    () => this.transferRows().filter((r) => r['status'] === 'Requested' || r['status'] === 'Approved').length,
  );

  readonly stockColumns: GridColumn[] = [
    { key: 'ingredientCode', label: 'MÃ KHO', type: 'code', width: '7.5rem', align: 'center', sortable: true, mono: true },
    { key: 'ingredientName', label: 'TÊN HÀNG HÓA / VẬT TƯ', minWidth: '15rem', sortable: true, bold: true },
    { key: 'itemTypeLabel', label: 'LOẠI HÀNG', width: '10rem', align: 'center', sortable: true, filterable: true },
    { key: 'unit', label: 'ĐVT', width: '5rem', align: 'center', filterable: true },
    { key: 'currentStock', label: 'TỒN CHI NHÁNH', type: 'number', align: 'right', width: '8.5rem', sortable: true, bold: true },
    { key: 'centralStock', label: 'TỒN KHO TỔNG', type: 'number', align: 'right', width: '8.5rem', sortable: true },
    { key: 'reorderLevel', label: 'CẢNH BÁO', type: 'number', align: 'right', width: '7rem', sortable: true },
    {
      key: 'status',
      label: 'TÌNH TRẠNG',
      type: 'badge',
      width: '8rem',
      align: 'center',
      filterable: true,
      filterKey: 'statusLabel',
      badgeMap: {
        in_stock: { label: 'Đủ hàng', variant: 'success' },
        low_stock: { label: 'Sắp hết', variant: 'warning' },
        out_of_stock: { label: 'Hết hàng', variant: 'danger' },
      },
    },
  ];

  readonly transferColumns: GridColumn[] = [
    { key: 'transferCode', label: 'MÃ PHIẾU', type: 'code', width: '9.5rem', align: 'center', sortable: true, mono: true },
    {
      key: 'transferType',
      label: 'LOẠI PHIẾU',
      type: 'badge',
      width: '8.5rem',
      align: 'center',
      filterable: true,
      filterKey: 'typeLabel',
      badgeMap: {
        Periodic: { label: 'Định kỳ', variant: 'info' },
        ExtraRequest: { label: 'Đề nghị thêm', variant: 'warning' },
      },
    },
    { key: 'summaryItem', label: 'MẶT HÀNG YÊU CẦU', minWidth: '17rem' },
    {
      key: 'status',
      label: 'TRẠNG THÁI',
      type: 'badge',
      width: '8rem',
      align: 'center',
      filterable: true,
      filterKey: 'statusLabel',
      badgeMap: {
        Requested: { label: 'Chờ duyệt', variant: 'warning' },
        Approved: { label: 'Đang giao', variant: 'info' },
        Received: { label: 'Đã nhận', variant: 'success' },
        Rejected: { label: 'Từ chối', variant: 'danger' },
      },
    },
    { key: 'createdAt', label: 'NGÀY LẬP', type: 'datetime', width: '9.5rem', align: 'center', sortable: true },
  ];

  ngOnInit(): void {
    void this.initData();
  }

  private async initData(): Promise<void> {
    const branches = await this.branchService.loadFromApi(true);
    const activeId = this.branchService.resolveNumericBranchId();
    const match = branches.find((b) => Number(b.id) === activeId) ?? branches[0];
    if (match) {
      this.selectedBranchId.set(match.id);
      await this.loadBranchData();
    }
  }

  onBranchChange(branchId: string): void {
    if (!branchId) return;
    this.selectedBranchId.set(branchId);
    this.selectedStockIds.set([]);
    this.selectionBar()?.close();
    void this.loadBranchData();
  }

  async loadBranchData(): Promise<void> {
    const bId = Number(this.selectedBranchId());
    if (!bId) return;
    this.isLoading.set(true);
    try {
      const params = new HttpParams().set('branchId', String(bId));
      const [invRes, trRes] = await Promise.all([
        firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(`${this.erpUrl}/branch/inventory`, { params, withCredentials: true })),
        firstValueFrom(this.http.get<{ data?: Record<string, unknown>[] }>(`${this.erpUrl}/transfers`, { params, withCredentials: true })),
      ]);

      this.stockItems.set(
        (invRes.data ?? []).map((r) => {
          const rawType = String(r['itemType'] ?? 'MATERIAL').toUpperCase();
          const itemType: InventoryItemType =
            rawType === 'GOODS' ? 'GOODS' : rawType === 'SUPPLY' ? 'SUPPLY' : 'MATERIAL';
          return {
            ingredientId: Number(r['ingredientId']),
            ingredientCode: String(r['ingredientCode'] ?? ''),
            ingredientName: String(r['ingredientName'] ?? ''),
            itemType,
            unit: String(r['unit'] ?? ''),
            currentStock: Number(r['currentStock'] ?? 0),
            centralStock: Number(r['centralStock'] ?? 0),
            reorderLevel: Number(r['reorderLevel'] ?? 0),
            status: String(r['status'] ?? 'in_stock'),
          };
        }),
      );

      this.transferRows.set(
        (trRes.data ?? []).map((r) => {
          const st = String(r['status'] ?? 'Requested');
          const tp = String(r['transferType'] ?? 'ExtraRequest');
          return {
            ...r,
            statusLabel: TRANSFER_STATUS_LABELS[st] ?? st,
            typeLabel: TRANSFER_TYPE_LABELS[tp] ?? tp,
          } as GridRow;
        }),
      );
    } catch {
      this.toast.error('Không thể tải dữ liệu kho chi nhánh.');
    } finally {
      this.isLoading.set(false);
    }
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedStockIds.set([]);
    this.selectionBar()?.close();
    this.stockGrid()?.clearAllFilters();
    void this.loadBranchData();
  }

  onStockRowClick(row: GridRow): void {
    const id = Number(row['ingredientId'] ?? row['id']);
    if (!id) return;
    this.selectedStockIds.update((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  }

  selectAllStock(): void {
    this.selectedStockIds.set(this.filteredStockRows().map((r) => Number(r['ingredientId'])));
  }

  clearStockSelection(): void {
    this.selectedStockIds.set([]);
  }

  // ---- CHỈNH NGƯỠNG CẢNH BÁO RIÊNG CHI NHÁNH ----

  openReorderModal(): void {
    const ids = this.selectedStockIds();
    if (ids.length !== 1) return;
    const item = this.stockMap().get(ids[0]) ?? null;
    if (!item) return;
    this.reorderTarget.set(item);
    this.reorderValue.set(item.reorderLevel);
  }

  async saveReorderLevel(): Promise<void> {
    const target = this.reorderTarget();
    const bId = Number(this.selectedBranchId());
    if (!target || !bId) return;
    const val = Number(this.reorderValue());
    if (Number.isNaN(val) || val < 0) {
      this.toast.error('Ngưỡng cảnh báo không được âm.');
      return;
    }

    this.isSavingReorder.set(true);
    try {
      await firstValueFrom(
        this.http.put(
          `${this.erpUrl}/branch/inventory/reorder`,
          { branchId: bId, variantId: target.ingredientId, reorderLevel: val },
          { withCredentials: true },
        ),
      );
      this.toast.success(`Đã cập nhật ngưỡng cảnh báo cho ${target.ingredientName}.`);
      this.reorderTarget.set(null);
      await this.loadBranchData();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Cập nhật thất bại.';
      this.toast.error(msg);
    } finally {
      this.isSavingReorder.set(false);
    }
  }

  // ---- LẬP PHIẾU ĐỀ NGHỊ CẤP HÀNG (1 PHIẾU – NHIỀU MẶT HÀNG) ----

  openCreateRequestModal(prefillIds?: number[]): void {
    this.draftNotes.set('');
    const list = this.stockItems();
    const idsToFill = prefillIds && prefillIds.length > 0 ? prefillIds : [];

    if (idsToFill.length > 0) {
      const lines: DraftRequestLine[] = idsToFill
        .map((id, idx) => {
          const info = this.stockMap().get(id);
          if (!info) return null;
          return { localKey: `pre_${idx}_${id}`, ingredientId: id, requestedQty: this.suggestQty(info) };
        })
        .filter((x): x is DraftRequestLine => x !== null);
      this.draftLines.set(lines);
    } else if (list.length > 0) {
      const first = list[0];
      this.draftLines.set([{ localKey: `init_${Date.now()}`, ingredientId: first.ingredientId, requestedQty: this.suggestQty(first) }]);
    } else {
      this.draftLines.set([]);
    }
    this.isCreateModalOpen.set(true);
  }

  closeCreateModal(): void {
    if (this.isSubmittingReq()) return;
    this.isCreateModalOpen.set(false);
  }

  private suggestQty(info: BranchStockItem): number {
    const base = Math.max(info.reorderLevel, 10);
    const need = Math.max(base - info.currentStock, 1);
    return this.isDiscreteUnit(info.unit) ? Math.max(1, Math.ceil(need)) : Math.round(need * 10) / 10;
  }

  loadLowStockIntoDraft(): void {
    const lowList = this.stockItems().filter((s) => s.status === 'out_of_stock' || s.status === 'low_stock');
    if (lowList.length === 0) {
      this.toast.info('Tất cả mặt hàng tại chi nhánh đang đủ định mức.');
      return;
    }
    const existing = new Set(this.draftLines().map((l) => l.ingredientId));
    const added: DraftRequestLine[] = lowList
      .filter((s) => !existing.has(s.ingredientId))
      .slice(0, 20)
      .map((s, i) => ({
        localKey: `low_${Date.now()}_${i}`,
        ingredientId: s.ingredientId,
        requestedQty: this.suggestQty(s),
      }));

    if (added.length === 0) {
      this.toast.info('Các mặt hàng sắp hết đã có sẵn trong phiếu.');
      return;
    }
    this.draftLines.update((curr) => [...curr, ...added]);
    this.toast.success(`Đã nạp ${added.length} mặt hàng sắp hết / chưa có tồn.`);
  }

  addDraftLine(): void {
    const used = new Set(this.draftLines().map((l) => l.ingredientId));
    const next = this.stockItems().find((s) => !used.has(s.ingredientId)) ?? this.stockItems()[0];
    if (!next) {
      this.toast.error('Chưa có mặt hàng nào trong danh mục kho.');
      return;
    }
    this.draftLines.update((curr) => [
      ...curr,
      {
        localKey: `add_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ingredientId: next.ingredientId,
        requestedQty: this.suggestQty(next),
      },
    ]);
  }

  removeDraftLine(localKey: string): void {
    this.draftLines.update((curr) => curr.filter((x) => x.localKey !== localKey));
  }

  onDraftItemChange(line: DraftRequestLine, val: string): void {
    const id = Number(val);
    if (!id || Number.isNaN(id)) return;
    line.ingredientId = id;
    const info = this.stockMap().get(id);
    if (info) line.requestedQty = this.suggestQty(info);
    this.draftLines.update((curr) => [...curr]);
  }

  onDraftQtyChange(line: DraftRequestLine, val: number): void {
    line.requestedQty = Number(val);
    this.draftLines.update((curr) => [...curr]);
  }

  isDiscreteUnit(unit: string | undefined): boolean {
    return DISCRETE_UNITS.has((unit ?? '').trim().toLowerCase());
  }

  isLineOverCentral(line: DraftRequestLine): boolean {
    const info = this.stockMap().get(line.ingredientId);
    return !!info && Number(line.requestedQty) > info.centralStock;
  }

  isLineInvalidInt(line: DraftRequestLine): boolean {
    const info = this.stockMap().get(line.ingredientId);
    return !!info && this.isDiscreteUnit(info.unit) && !Number.isInteger(Number(line.requestedQty));
  }

  formatQty(val: number | null | undefined): string {
    if (val === null || val === undefined) return '—';
    return Number(val).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  }

  formatDateTime(iso: string | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  getStatusLabel(st: string | undefined): string {
    return TRANSFER_STATUS_LABELS[st ?? ''] ?? st ?? '';
  }

  async submitTransferRequest(): Promise<void> {
    const bId = Number(this.selectedBranchId());
    const lines = this.draftLines();
    if (!bId || lines.length === 0) {
      this.toast.error('Vui lòng chọn chi nhánh và ít nhất 1 mặt hàng.');
      return;
    }

    for (const line of lines) {
      const info = this.stockMap().get(line.ingredientId);
      if (!info || !(Number(line.requestedQty) > 0)) {
        this.toast.error('Số lượng đề nghị của mỗi mặt hàng phải lớn hơn 0.');
        return;
      }
      if (this.isLineInvalidInt(line)) {
        this.toast.error(`"${info.ingredientName}" tính theo "${info.unit}" phải nhập số nguyên dương.`);
        return;
      }
    }

    this.isSubmittingReq.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.erpUrl}/branch/transfer-requests`,
          {
            toBranchId: bId,
            notes: this.draftNotes().trim() || null,
            items: lines.map((l) => ({
              ingredientId: Number(l.ingredientId),
              requestedQty: Number(l.requestedQty),
            })),
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(`Đã gửi phiếu đề nghị cấp ${lines.length} mặt hàng lên Kho tổng.`);
      this.isCreateModalOpen.set(false);
      this.selectedStockIds.set([]);
      this.selectionBar()?.close();
      this.activeView.set('transfers');
      await this.loadBranchData();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Gửi phiếu thất bại.';
      this.toast.error(msg);
    } finally {
      this.isSubmittingReq.set(false);
    }
  }

  // ---- CHI TIẾT PHIẾU & XÁC NHẬN NHẬN HÀNG ----

  async openTransferDetail(row: GridRow): Promise<void> {
    const id = Number(row['transferId']);
    if (!id) return;
    this.isDetailOpen.set(true);
    this.isDetailLoading.set(true);
    this.detailHeader.set(null);
    this.detailItems.set([]);
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: { transfer: Record<string, unknown>; items: Record<string, unknown>[] } }>(
          `${this.erpUrl}/transfers/${id}`,
          { withCredentials: true },
        ),
      );
      const t = res.data?.transfer;
      if (t) {
        this.detailHeader.set({
          transferId: Number(t['transferId']),
          transferCode: String(t['transferCode'] ?? ''),
          fromBranchName: String(t['fromBranchName'] ?? ''),
          toBranchName: String(t['toBranchName'] ?? ''),
          status: String(t['status'] ?? ''),
          notes: String(t['notes'] ?? ''),
          createdAt: String(t['createdAt'] ?? ''),
          createdByName: String(t['createdByName'] ?? 'Quản lý chi nhánh'),
          approvedByName: String(t['approvedByName'] ?? ''),
        });
      }
      this.detailItems.set(
        (res.data?.items ?? []).map((i) => ({
          transferItemId: Number(i['transferItemId']),
          productCode: String(i['productCode'] ?? ''),
          productName: String(i['productName'] ?? ''),
          unit: String(i['unit'] ?? ''),
          requestedQty: Number(i['requestedQty'] ?? 0),
          approvedQty: i['approvedQty'] != null ? Number(i['approvedQty']) : null,
          receivedQty: i['receivedQty'] != null ? Number(i['receivedQty']) : null,
        })),
      );
    } catch {
      this.toast.error('Không thể tải chi tiết phiếu.');
      this.isDetailOpen.set(false);
    } finally {
      this.isDetailLoading.set(false);
    }
  }

  closeDetail(): void {
    if (this.isReceiving()) return;
    this.isDetailOpen.set(false);
  }

  async confirmReceived(transferId: number): Promise<void> {
    this.isReceiving.set(true);
    try {
      await firstValueFrom(
        this.http.post(`${this.erpUrl}/transfers/${transferId}/receive`, {}, { withCredentials: true }),
      );
      this.toast.success('Đã xác nhận nhận đủ hàng vào kho chi nhánh.');
      this.isDetailOpen.set(false);
      await this.loadBranchData();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Xác nhận nhận hàng thất bại.';
      this.toast.error(msg);
    } finally {
      this.isReceiving.set(false);
    }
  }
}
