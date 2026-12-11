import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../core/api_config';
import { numberToVietnameseCurrency } from '../../admin/modules/erp/erp_purchasing/utils/vietnamese_number.util';

interface PublicTaxRate {
  taxRateId: number;
  taxCode: string;
  taxName: string;
  ratePercent: number;
  isTaxExempt: boolean;
}

interface PublicQuoteItem {
  poItemId: number;
  itemName: string;
  unit: string;
  orderedQty: number;
  unitPrice: number;
  taxRateId: number | null;
  vatPercent: number;
  notes: string;
}

@Component({
  selector: 'app-page-supplier-quote',
  templateUrl: './supplier_quote.html',
  styleUrl: './supplier_quote.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, DecimalPipe],
})
export class PageSupplierQuote implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);

  readonly token = signal('');
  readonly isLoading = signal(true);
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');
  readonly submitted = signal(false);

  readonly poCode = signal('');
  readonly supplierName = signal('');
  readonly supplierTaxCode = signal('');
  readonly expiresAt = signal('');
  readonly requestNotes = signal('');

  readonly supplierQuoteCode = signal('');
  readonly expectedDeliveryDate = signal('');
  readonly supplierQuoteNote = signal('');
  readonly bankName = signal('');
  readonly bankAccountNo = signal('');
  readonly bankAccountHolder = signal('');

  readonly taxRates = signal<PublicTaxRate[]>([]);
  readonly items = signal<PublicQuoteItem[]>([]);

  readonly totals = computed(() => {
    let subTotal = 0;
    let taxAmount = 0;
    for (const it of this.items()) {
      const net = Math.round(Number(it.orderedQty || 0) * Number(it.unitPrice || 0));
      const tax = Math.round((net * Number(it.vatPercent || 0)) / 100);
      subTotal += net;
      taxAmount += tax;
    }
    const totalAmount = subTotal + taxAmount;
    return {
      subTotal,
      taxAmount,
      totalAmount,
      requiresNonCash: totalAmount >= 5000000,
      words: numberToVietnameseCurrency(totalAmount),
    };
  });

  ngOnInit(): void {
    const tok = this.route.snapshot.paramMap.get('token') ?? '';
    this.token.set(tok);
    void this.loadRfq(tok);
  }

  private async loadRfq(tok: string): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: { header: Record<string, unknown>; items: Record<string, unknown>[]; taxRates: PublicTaxRate[] } }>(
          `${API_V1_URL}/public/supplier-quotes/${encodeURIComponent(tok)}`,
        ),
      );
      const d = res.data;
      if (!d) {
        this.errorMessage.set('Không tìm thấy dữ liệu phiếu báo giá.');
        return;
      }
      const h = d.header;
      this.poCode.set(String(h['poCode'] ?? ''));
      this.supplierName.set(String(h['supplierName'] ?? ''));
      this.supplierTaxCode.set(String(h['supplierTaxCode'] ?? ''));
      this.expiresAt.set(h['quoteTokenExpiresAt'] ? String(h['quoteTokenExpiresAt']).slice(0, 16).replace('T', ' ') : '');
      this.requestNotes.set(String(h['notes'] ?? ''));
      this.expectedDeliveryDate.set(h['expectedDeliveryDate'] ? String(h['expectedDeliveryDate']).slice(0, 10) : '');
      this.bankName.set(String(h['supplierBankName'] ?? ''));
      this.bankAccountNo.set(String(h['supplierBankAccountNo'] ?? ''));
      this.bankAccountHolder.set(String(h['supplierBankAccountHolder'] ?? ''));

      const rates = d.taxRates ?? [];
      this.taxRates.set(rates);
      const defVat = rates.find((r) => r.taxCode === 'VAT8') ?? rates[0];

      this.items.set(
        (d.items ?? []).map((it) => {
          const tid = it['taxRateId'] ? Number(it['taxRateId']) : (defVat?.taxRateId ?? null);
          const matched = rates.find((r) => r.taxRateId === tid);
          return {
            poItemId: Number(it['poItemId']),
            itemName: String(it['itemName'] ?? ''),
            unit: String(it['unit'] ?? ''),
            orderedQty: Number(it['orderedQty'] ?? 0),
            unitPrice: Number(it['unitPrice'] ?? 0),
            taxRateId: tid,
            vatPercent: matched && !matched.isTaxExempt ? matched.ratePercent : Number(it['vatRateSnapshot'] ?? 0),
            notes: String(it['notes'] ?? ''),
          };
        }),
      );
    } catch (err: unknown) {
      this.errorMessage.set((err as { error?: { message?: string } })?.error?.message ?? 'Đường dẫn báo giá không tồn tại hoặc đã hết hạn.');
    } finally {
      this.isLoading.set(false);
    }
  }

  onTaxChange(idx: number, rawTaxId: string | number | null): void {
    const tid = rawTaxId ? Number(rawTaxId) : null;
    const tax = this.taxRates().find((t) => t.taxRateId === tid);
    this.items.update((list) =>
      list.map((it, i) => (i === idx ? { ...it, taxRateId: tid, vatPercent: tax && !tax.isTaxExempt ? tax.ratePercent : 0 } : it)),
    );
  }

  touch(): void {
    this.items.update((list) => [...list]);
  }

  lineTotal(it: PublicQuoteItem): number {
    const net = Math.round(Number(it.orderedQty || 0) * Number(it.unitPrice || 0));
    return net + Math.round((net * Number(it.vatPercent || 0)) / 100);
  }

  async submitQuote(): Promise<void> {
    if (this.items().some((it) => Number(it.unitPrice) <= 0)) {
      this.errorMessage.set('Vui lòng nhập đơn giá (chưa VAT) lớn hơn 0 cho tất cả dòng hàng.');
      return;
    }
    this.isSubmitting.set(true);
    this.errorMessage.set('');
    try {
      await firstValueFrom(
        this.http.post(`${API_V1_URL}/public/supplier-quotes/${encodeURIComponent(this.token())}`, {
          supplierQuoteCode: this.supplierQuoteCode().trim() || null,
          expectedDeliveryDate: this.expectedDeliveryDate() || null,
          supplierQuoteNote: this.supplierQuoteNote().trim() || null,
          bankName: this.bankName().trim() || null,
          bankAccountNo: this.bankAccountNo().trim() || null,
          bankAccountHolder: this.bankAccountHolder().trim() || null,
          items: this.items().map((it) => ({
            poItemId: it.poItemId,
            unitPrice: Number(it.unitPrice),
            taxRateId: it.taxRateId,
            notes: it.notes.trim() || null,
          })),
        }),
      );
      this.submitted.set(true);
    } catch (err: unknown) {
      this.errorMessage.set((err as { error?: { message?: string } })?.error?.message ?? 'Gửi báo giá thất bại.');
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
