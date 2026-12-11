import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideCheck, LucidePackageCheck, LucideRotateCcw, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

export interface IncomingQueueRow {
  queueId: number;
  poItemId: number;
  poCode: string;
  receiptCode: string;
  invoiceNumber: string;
  supplierName: string;
  itemName: string;
  unit: string;
  receivedQty: number;
  netUnitCost: number;
  vatRateSnapshot: number;
  targetVariantId: number | null;
  targetProductCode: string | null;
  assignedKind: string | null;
  accountCode: string | null;
  categoryId: number | null;
  sellPrice: number | null;
  reorderLevel: number;
  status: string;
}

@Component({
  selector: 'app-incoming-queue-tab',
  templateUrl: './incoming_queue.html',
  styleUrl: './incoming_queue.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DecimalPipe, FormsModule, AdminButtonComponent, LucideCheck, LucidePackageCheck, LucideRotateCcw, LucideX],
})
export class IncomingQueueTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly statusFilter = signal<'PendingClassification' | 'Stocked' | ''>('PendingClassification');
  readonly rows = signal<IncomingQueueRow[]>([]);
  readonly categories = signal<{ categoryId: number; categoryName: string }[]>([]);

  readonly activeRow = signal<IncomingQueueRow | null>(null);
  readonly fKind = signal<'MATERIAL' | 'SUPPLY' | 'RETAIL_1_1'>('MATERIAL');
  readonly fNewCode = signal('');
  readonly fCategoryId = signal<number | null>(null);
  readonly fSellPrice = signal(0);
  readonly fReorderLevel = signal(10);

  readonly pendingCount = computed(() => this.rows().filter((r) => r.status === 'PendingClassification').length);

  ngOnInit(): void {
    void this.loadCategories();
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
    const kind = row.assignedKind === 'RETAIL_1_1' || row.assignedKind === 'SUPPLY' ? row.assignedKind : 'MATERIAL';
    this.fKind.set(kind);
    this.fNewCode.set(row.targetProductCode ?? '');
    this.fCategoryId.set(row.categoryId ?? null);
    this.fSellPrice.set(row.sellPrice ?? 0);
    this.fReorderLevel.set(row.reorderLevel || 10);
  }

  async confirmClassifyAndStock(): Promise<void> {
    const target = this.activeRow();
    if (!target) return;
    if (this.fKind() === 'RETAIL_1_1' && Number(this.fSellPrice()) <= 0) {
      this.toast.error('Hàng bán thẳng 1-1 cần nhập Giá bán > 0.');
      return;
    }

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: { currentStock: number; averageCost: number; accountCode: string } }>(
          `${API_V1_URL}/erp/purchasing/incoming-queue/${target.queueId}/classify-and-stock`,
          {
            assignedKind: this.fKind(),
            targetVariantId: target.targetVariantId,
            newProductCode: target.targetVariantId ? null : (this.fNewCode().trim() || null),
            categoryId: this.fCategoryId(),
            sellPrice: this.fKind() === 'RETAIL_1_1' ? Number(this.fSellPrice()) : null,
            reorderLevel: Number(this.fReorderLevel() || 10),
          },
          { withCredentials: true },
        ),
      );
      this.activeRow.set(null);
      this.toast.success(
        `Đã nhập kho chính thức (TK ${res.data?.accountCode}) · Tồn mới: ${res.data?.currentStock} · Giá vốn chưa VAT: ${Number(res.data?.averageCost ?? 0).toLocaleString('vi-VN')}đ`,
      );
      await this.refreshTab();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Không thể phân loại nhập kho.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
