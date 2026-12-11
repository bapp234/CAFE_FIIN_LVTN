import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucidePlay, LucidePlus, LucideRotateCcw, LucideTrash2, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

interface PeriodicRuleRow {
  ruleId: number;
  supplierId: number;
  supplierName: string;
  variantId: number | null;
  itemName: string;
  unit: string;
  defaultQty: number;
  cycleType: string;
  nextRunDate: string;
  isActive: boolean;
  isDue: boolean;
}

interface LowStockItem {
  variantId: number;
  productCode: string;
  itemName: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  suggestedOrderQty: number;
  averageCost: number;
}

@Component({
  selector: 'app-periodic-rules-tab',
  templateUrl: './periodic_rules.html',
  styleUrl: './periodic_rules.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DecimalPipe, FormsModule, AdminButtonComponent, LucidePlay, LucidePlus, LucideRotateCcw, LucideTrash2, LucideX],
})
export class PeriodicRulesTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly rules = signal<PeriodicRuleRow[]>([]);
  readonly lowStock = signal<LowStockItem[]>([]);
  readonly suppliers = signal<{ supplierId: number; supplierName: string }[]>([]);
  readonly variants = signal<{ variantId: number; productCode: string; productName: string; unit: string; canBePurchased: boolean }[]>([]);

  readonly showModal = signal(false);
  readonly fSupplierId = signal(0);
  readonly fVariantId = signal<number | null>(null);
  readonly fCustomName = signal('');
  readonly fCustomUnit = signal('Kg');
  readonly fDefaultQty = signal(10);
  readonly fCycleType = signal<'Weekly' | 'BiWeekly' | 'Monthly'>('Weekly');
  readonly fNextRunDate = signal(new Date().toISOString().slice(0, 10));

  readonly dueCount = computed(() => this.rules().filter((r) => r.isDue).length);

  ngOnInit(): void {
    void this.loadAll();
  }

  cycleLabel(c: string): string {
    if (c === 'Weekly') return 'Hàng tuần';
    if (c === 'BiWeekly') return '2 tuần / lần';
    return 'Hàng tháng';
  }

  async loadAll(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [rulesRes, supRes, varRes] = await Promise.all([
        firstValueFrom(this.http.get<{ data?: { rules: PeriodicRuleRow[]; lowStockSuggestions: LowStockItem[] } }>(`${API_V1_URL}/erp/purchasing/periodic-rules`, { withCredentials: true })),
        firstValueFrom(this.http.get<{ data?: { supplierId: number; supplierName: string }[] }>(`${API_V1_URL}/erp/suppliers`, { withCredentials: true })),
        firstValueFrom(this.http.get<{ data?: { variantId: number; productCode: string; productName: string; unit: string; canBePurchased: boolean }[] }>(`${API_V1_URL}/erp/variants`, { withCredentials: true })),
      ]);
      this.rules.set((rulesRes.data?.rules ?? []).map((r) => ({ ...r, nextRunDate: String(r.nextRunDate ?? '').slice(0, 10), isDue: Boolean(r.isDue) })));
      this.lowStock.set(rulesRes.data?.lowStockSuggestions ?? []);
      this.suppliers.set(supRes.data ?? []);
      this.variants.set((varRes.data ?? []).filter((v) => v.canBePurchased));
      if (!this.fSupplierId() && this.suppliers().length > 0) {
        this.fSupplierId.set(this.suppliers()[0].supplierId);
      }
    } catch {
      this.toast.error('Không thể tải lịch nhập định kỳ.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openAddModal(prefill?: LowStockItem): void {
    this.fVariantId.set(prefill?.variantId ?? null);
    this.fCustomName.set('');
    this.fCustomUnit.set(prefill?.unit ?? 'Kg');
    this.fDefaultQty.set(prefill ? Math.max(1, prefill.suggestedOrderQty) : 10);
    this.fCycleType.set('Weekly');
    this.fNextRunDate.set(new Date().toISOString().slice(0, 10));
    this.showModal.set(true);
  }

  async saveRule(): Promise<void> {
    if (!this.fSupplierId()) {
      this.toast.error('Vui lòng chọn Nhà cung cấp.');
      return;
    }
    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${API_V1_URL}/erp/purchasing/periodic-rules`,
          {
            ruleId: null,
            supplierId: Number(this.fSupplierId()),
            variantId: this.fVariantId() ? Number(this.fVariantId()) : null,
            customItemName: this.fCustomName().trim() || null,
            customUnit: this.fCustomUnit().trim() || null,
            defaultQty: Number(this.fDefaultQty()),
            cycleType: this.fCycleType(),
            nextRunDate: this.fNextRunDate(),
            isActive: true,
          },
          { withCredentials: true },
        ),
      );
      this.showModal.set(false);
      this.toast.success('Đã lưu lịch nhập định kỳ.');
      await this.loadAll();
    } catch (err: unknown) {
      this.toast.error((err as { error?: { message?: string } })?.error?.message ?? 'Lỗi lưu lịch định kỳ.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async deleteRule(ruleId: number): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(`${API_V1_URL}/erp/purchasing/periodic-rules/${ruleId}`, { withCredentials: true }));
      this.toast.success('Đã xóa lịch định kỳ.');
      await this.loadAll();
    } catch {
      this.toast.error('Không thể xóa lịch định kỳ.');
    }
  }

  async generateDueRfqs(): Promise<void> {
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ data?: unknown[]; message?: string }>(`${API_V1_URL}/erp/purchasing/periodic-rules/generate-rfqs`, {}, { withCredentials: true }),
      );
      this.toast.success(res.message ?? 'Đã sinh phiếu yêu cầu báo giá từ lịch định kỳ.');
      await this.loadAll();
    } catch {
      this.toast.error('Không thể sinh phiếu tự động.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
