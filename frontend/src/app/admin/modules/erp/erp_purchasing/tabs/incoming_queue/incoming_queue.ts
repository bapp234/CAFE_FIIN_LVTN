import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideCheck, LucidePackageCheck, LucideRotateCcw, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

export interface IncomingQueueRow {
  queueId: number;
  poItemId: number;
  poCode: string;
  receiptCode: string;
  invoiceNumber: string;
  poDebitAccount?: string | null;
  supplierName: string;
  itemName: string;
  unit: string;
  receivedQty: number;
  netUnitCost: number;
  vatRateSnapshot: number;
  targetVariantId: number | null;
  targetProductCode: string | null;
  targetProductUnit?: string | null;
  assignedKind: string | null;
  accountCode: string | null;
  categoryId: number | null;
  sellPrice: number | null;
  reorderLevel: number;
  status: string;
}

interface ExistingVariantOption {
  variantId: number;
  productCode: string;
  productName: string;
  sizeName: string;
  unit: string;
  canBePurchased: boolean;
}

@Component({
  selector: 'app-incoming-queue-tab',
  templateUrl: './incoming_queue.html',
  styleUrl: './incoming_queue.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DecimalPipe, FormsModule, AdminButtonComponent, AdminComboBoxComponent, AdminMobileCardListComponent, LucideCheck, LucidePackageCheck, LucideRotateCcw, LucideX],
})
export class IncomingQueueTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly statusFilter = signal<'PendingClassification' | 'Stocked' | ''>('PendingClassification');
  readonly rows = signal<IncomingQueueRow[]>([]);
  readonly categories = signal<{ categoryId: number; categoryName: string }[]>([]);
  readonly existingVariants = signal<ExistingVariantOption[]>([]);

  readonly activeRow = signal<IncomingQueueRow | null>(null);
  readonly fKind = signal<'MATERIAL' | 'SUPPLY' | 'RETAIL_1_1'>('MATERIAL');
  readonly fTargetVariantId = signal<number | null>(null);
  readonly fNewCode = signal('');
  readonly fCategoryId = signal<number | null>(null);
  readonly fSellPrice = signal(0);
  readonly fStockUnit = signal('');
  readonly fConversionFactor = signal(1);
  readonly fReorderLevel = signal(10);

  readonly pendingCount = computed(() => this.rows().filter((r) => r.status === 'PendingClassification').length);

  readonly variantComboOptions = computed<ComboOption[]>(() => [
    { value: '', label: '— Tạo mã hàng mới trong Kho tổng —' },
    ...this.existingVariants().map((v) => {
      const sizePart = v.sizeName && v.sizeName !== 'Tiêu chuẩn' ? ` (${v.sizeName})` : '';
      return {
        value: String(v.variantId),
        label: `[${v.productCode}] ${v.productName}${sizePart} · ĐVT kho: ${v.unit}`,
      };
    }),
  ]);

  readonly selectedVariantValue = computed(() => (this.fTargetVariantId() ? String(this.fTargetVariantId()) : ''));

  readonly effectiveStockUnit = computed(() => {
    const u = this.fStockUnit().trim();
    return u || this.activeRow()?.unit || '';
  });

  readonly convertedPreview = computed(() => {
    const row = this.activeRow();
    if (!row) return { qty: 0, unitCost: 0, factor: 1 };
    const factor = Number(this.fConversionFactor() || 0) > 0 ? Number(this.fConversionFactor()) : 1;
    const qty = Math.round(row.receivedQty * factor * 1000) / 1000;
    const unitCost = Math.round((row.netUnitCost / factor) * 100) / 100;
    return { qty, unitCost, factor };
  });

  ngOnInit(): void {
    void this.loadCategories();
    void this.loadExistingVariants();
    void this.refreshTab();
  }

  kindLabel(k: string | null): string {
    if (k === 'RETAIL_1_1') return 'Hàng bán thẳng 1-1 (TK 156)';
    if (k === 'SUPPLY') return 'Vật tư / Bao bì (TK 153)';
    if (k === 'MATERIAL') return 'Nguyên liệu pha chế (TK 152)';
    return 'Chưa phân loại';
  }

  private async loadCategories(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: { categoryId: number; categoryName: string }[] }>(`${API_V1_URL}/erp/categories`, { withCredentials: true }),
      );
      this.categories.set(res.data ?? []);
    } catch { /* ignore */ }
  }

  private async loadExistingVariants(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: ExistingVariantOption[] }>(`${API_V1_URL}/erp/variants`, { withCredentials: true }),
      );
      this.existingVariants.set(res.data ?? []);
    } catch { /* ignore */ }
  }

  private kindFromAccount(acct?: string | null): 'MATERIAL' | 'SUPPLY' | 'RETAIL_1_1' {
    if (acct === '156') return 'RETAIL_1_1';
    if (acct === '153') return 'SUPPLY';
    return 'MATERIAL';
  }

  private defaultReorderForQty(qty: number): number {
    return Math.max(1, Math.round(qty * 0.2));
  }

  async refreshTab(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.statusFilter()) params = params.set('status', this.statusFilter());
      const res = await firstValueFrom(
        this.http.get<{ data?: IncomingQueueRow[] }>(`${API_V1_URL}/erp/purchasing/incoming-queue`, { params, withCredentials: true }),
      );
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải bảng Chờ phân loại kho.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openClassifyModal(row: IncomingQueueRow): void {
    this.activeRow.set(row);
    const kind =
      row.assignedKind === 'RETAIL_1_1' || row.assignedKind === 'SUPPLY' || row.assignedKind === 'MATERIAL'
        ? row.assignedKind
        : this.kindFromAccount(row.poDebitAccount);
    this.fKind.set(kind);
    this.fTargetVariantId.set(row.targetVariantId ?? null);
    this.fNewCode.set(row.targetProductCode ?? '');
    this.fCategoryId.set(row.categoryId ?? null);
    this.fSellPrice.set(row.sellPrice ?? 0);
    this.fStockUnit.set(row.targetProductUnit || row.unit);
    this.fConversionFactor.set(1);
    this.fReorderLevel.set(row.targetVariantId ? (row.reorderLevel || this.defaultReorderForQty(row.receivedQty)) : this.defaultReorderForQty(row.receivedQty));
  }

  onTargetVariantSelected(rawVal: string): void {
    const vid = rawVal ? Number(rawVal) : null;
    this.fTargetVariantId.set(vid && !Number.isNaN(vid) ? vid : null);
    if (vid) {
      const matched = this.existingVariants().find((v) => v.variantId === vid);
      if (matched?.unit) {
        this.fStockUnit.set(matched.unit);
        const purchaseUnit = (this.activeRow()?.unit ?? '').trim().toLowerCase();
        const stockUnit = matched.unit.trim().toLowerCase();
        if ((purchaseUnit === 'kg' && stockUnit === 'g') || ((purchaseUnit === 'lít' || purchaseUnit === 'l') && stockUnit === 'ml')) {
          this.applyConversionPreset(matched.unit, 1000);
        }
      }
    } else if (this.activeRow()) {
      this.fStockUnit.set(this.activeRow()!.unit);
      this.fConversionFactor.set(1);
    }
  }

  applyConversionPreset(stockUnit: string, factor: number): void {
    this.fStockUnit.set(stockUnit);
    this.fConversionFactor.set(factor);
    const row = this.activeRow();
    if (row) {
      this.fReorderLevel.set(this.defaultReorderForQty(row.receivedQty * factor));
    }
  }

  onFactorChanged(rawFactor: number): void {
    const f = Number(rawFactor || 0);
    this.fConversionFactor.set(f);
    const row = this.activeRow();
    if (row && f > 0) {
      this.fReorderLevel.set(this.defaultReorderForQty(row.receivedQty * f));
    }
  }

  async confirmClassifyAndStock(): Promise<void> {
    const target = this.activeRow();
    if (!target) return;
    if (this.fKind() === 'RETAIL_1_1' && Number(this.fSellPrice()) <= 0) {
      this.toast.error('Hàng bán thẳng 1-1 cần nhập Giá bán > 0.');
      return;
    }
    const factor = Number(this.fConversionFactor() || 0);
    if (factor <= 0) {
      this.toast.error('Hệ số quy đổi đơn vị phải lớn hơn 0.');
      return;
    }

    const chosenVariantId = this.fTargetVariantId();
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { currentStock: number; averageCost: number; accountCode: string; stockUnit?: string } }>(
          `${API_V1_URL}/erp/purchasing/incoming-queue/${target.queueId}/classify-and-stock`,
          {
            assignedKind: this.fKind(),
            targetVariantId: chosenVariantId,
            newProductCode: chosenVariantId ? null : (this.fNewCode().trim() || null),
            categoryId: this.fCategoryId(),
            sellPrice: this.fKind() === 'RETAIL_1_1' ? Number(this.fSellPrice()) : null,
            reorderLevel: Number(this.fReorderLevel() || 1),
            stockUnit: this.effectiveStockUnit(),
            conversionFactor: factor,
          },
          { withCredentials: true },
        ),
      );
      this.activeRow.set(null);
      const u = res.data?.stockUnit || this.effectiveStockUnit();
      this.toast.success(
        `Đã nhập kho chính thức (TK ${res.data?.accountCode}) · Tồn mới: ${Number(res.data?.currentStock ?? 0).toLocaleString('vi-VN')} ${u} · Giá vốn: ${Number(res.data?.averageCost ?? 0).toLocaleString('vi-VN')}đ/${u}`,
      );
      await Promise.all([this.refreshTab(), this.loadExistingVariants()]);
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Không thể phân loại nhập kho.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
