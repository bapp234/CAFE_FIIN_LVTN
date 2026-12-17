import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCalculator,
  LucideCheck,
  LucideMapPin,
  LucidePlus,
  LucideRotateCcw,
  LucideTruck,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

interface FeeTierPreview {
  label: string;
  km: number;
  fee: number;
}

@Component({
  selector: 'app-branch-delivery-panel',
  templateUrl: './branch_delivery_panel.html',
  styleUrl: './branch_delivery_panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    LucideCalculator,
    LucideCheck,
    LucideMapPin,
    LucidePlus,
    LucideRotateCcw,
    LucideTruck,
    LucideX,
    AdminSubHeaderComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
  ],
})
export class BranchDeliveryPanel implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  readonly branchService = inject(AdminBranchService);
  private readonly apiUrl = `${API_V1_URL}/erp/branch/settings`;

  readonly selectedBranchId = signal<string>('');
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);

  readonly branchCode = signal('');
  readonly branchName = signal('');
  readonly branchAddress = signal('');
  readonly isMainBranch = signal(false);

  readonly isDeliveryEnabled = signal(true);
  readonly maxRadiusKm = signal<number>(5);
  readonly baseShippingFee = signal<number>(15000);
  readonly feePerKm = signal<number>(5000);
  readonly freeShipMinOrder = signal<number>(200000);
  readonly supportedAreas = signal('');
  readonly areaDraft = signal('');

  // Mô phỏng nhanh phí giao hàng (xem trước trực tiếp)
  readonly previewDistanceKm = signal<number>(3);
  readonly previewOrderTotal = signal<number>(95000);

  // Giữ nguyên các trường nội bộ của dbo.Branches khi lưu để không ghi đè mất
  private latitude: number | null = null;
  private longitude: number | null = null;
  private allowedRadiusMeters = 150;
  private isActive = true;

  readonly branchOptions = computed<ComboOption[]>(() =>
    this.branchService.realBranches().map((b) => ({
      value: b.id,
      label: b.name,
    })),
  );

  readonly areaTags = computed<string[]>(() =>
    this.supportedAreas()
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter((s, idx, arr) => s.length > 0 && arr.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === idx),
  );

  readonly feeTiers = computed<FeeTierPreview[]>(() => {
    const maxKm = Math.max(0, Number(this.maxRadiusKm()) || 0);
    const base = Math.max(0, Math.round(Number(this.baseShippingFee()) || 0));
    const perKm = Math.max(0, Math.round(Number(this.feePerKm()) || 0));

    if (maxKm <= 0) {
      return [{ label: 'Nội khu', km: 0, fee: base }];
    }

    const midKm = Math.max(1, Math.round((maxKm / 2) * 2) / 2);
    const marks = Array.from(new Set([Math.min(2, maxKm), midKm, maxKm])).sort((a, b) => a - b);

    return marks.map((km, idx) => {
      const extraKm = Math.max(0, km - 2);
      const fee = Math.round(base + extraKm * perKm);
      const label = idx === 0 && km <= 2 ? `Trong ${km} km đầu` : `Khoảng ${km} km`;
      return { label, km, fee };
    });
  });

  readonly simulatedFee = computed<{ outOfRange: boolean; isFree: boolean; fee: number }>(() => {
    const dist = Math.max(0, Number(this.previewDistanceKm()) || 0);
    const orderVal = Math.max(0, Number(this.previewOrderTotal()) || 0);
    const maxKm = Math.max(0, Number(this.maxRadiusKm()) || 0);
    const base = Math.max(0, Math.round(Number(this.baseShippingFee()) || 0));
    const perKm = Math.max(0, Math.round(Number(this.feePerKm()) || 0));
    const freeMin = Math.max(0, Math.round(Number(this.freeShipMinOrder()) || 0));

    if (maxKm > 0 && dist > maxKm) {
      return { outOfRange: true, isFree: false, fee: 0 };
    }
    if (freeMin > 0 && orderVal >= freeMin) {
      return { outOfRange: false, isFree: true, fee: 0 };
    }
    const extraKm = Math.max(0, dist - 2);
    return { outOfRange: false, isFree: false, fee: Math.round(base + extraKm * perKm) };
  });

  ngOnInit(): void {
    void this.initAndLoad();
  }

  private async initAndLoad(): Promise<void> {
    await this.branchService.loadFromApi(true);
    const branches = this.branchService.realBranches();
    if (branches.length > 0) {
      const current = this.branchService.resolveNumericBranchId();
      const valid = branches.find((b) => Number(b.id) === current) ?? branches[0];
      this.selectedBranchId.set(valid.id);
      await this.loadSettings();
    }
  }

  onBranchChange(branchId: string): void {
    if (!branchId || branchId === this.selectedBranchId()) return;
    this.selectedBranchId.set(branchId);
    void this.loadSettings();
  }

  addAreaTag(): void {
    const raw = this.areaDraft().trim();
    if (!raw) return;
    const incoming = raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const merged = [...this.areaTags()];
    for (const item of incoming) {
      if (!merged.some((x) => x.toLowerCase() === item.toLowerCase())) {
        merged.push(item);
      }
    }
    this.supportedAreas.set(merged.join(', '));
    this.areaDraft.set('');
  }

  onAreaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addAreaTag();
    }
  }

  removeAreaTag(tag: string): void {
    const next = this.areaTags().filter((t) => t !== tag);
    this.supportedAreas.set(next.join(', '));
  }

  formatVnd(val: number): string {
    return `${Math.round(Number(val) || 0).toLocaleString('vi-VN')} VND`;
  }

  async loadSettings(): Promise<void> {
    const branchId = Number(this.selectedBranchId());
    if (!Number.isFinite(branchId) || branchId <= 0) return;

    this.isLoading.set(true);
    try {
      const params = new HttpParams().set('branchId', String(branchId));
      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown> }>(this.apiUrl, { params, withCredentials: true }),
      );
      const d = res.data;
      if (!d) return;

      this.branchCode.set(String(d['branchCode'] ?? ''));
      this.branchName.set(String(d['branchName'] ?? ''));
      this.branchAddress.set(String(d['address'] ?? ''));
      this.isMainBranch.set(Boolean(d['isMainBranch'] ?? false));

      this.isDeliveryEnabled.set(Boolean(d['isDeliveryEnabled'] ?? true));
      this.maxRadiusKm.set(Number(d['maxRadiusKm'] ?? 5));
      this.baseShippingFee.set(Math.round(Number(d['baseShippingFee'] ?? 15000)));
      this.feePerKm.set(Math.round(Number(d['feePerKm'] ?? 5000)));
      this.freeShipMinOrder.set(Math.round(Number(d['freeShipMinOrder'] ?? 200000)));
      this.supportedAreas.set(String(d['supportedAreas'] ?? ''));
      this.areaDraft.set('');

      const maxKm = Number(d['maxRadiusKm'] ?? 5);
      this.previewDistanceKm.set(Math.min(3, Math.max(1, maxKm)));

      this.latitude = d['latitude'] != null ? Number(d['latitude']) : null;
      this.longitude = d['longitude'] != null ? Number(d['longitude']) : null;
      this.allowedRadiusMeters = Number(d['allowedRadiusMeters'] ?? 150);
      this.isActive = Boolean(d['isActive'] ?? true);
    } catch {
      this.toast.error('Không thể tải thiết lập giao hàng của chi nhánh.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async saveSettings(): Promise<void> {
    const branchId = Number(this.selectedBranchId());
    if (!Number.isFinite(branchId) || branchId <= 0) {
      this.toast.error('Vui lòng chọn chi nhánh.');
      return;
    }

    if (this.areaDraft().trim()) {
      this.addAreaTag();
    }

    const maxKm = Number(this.maxRadiusKm());
    const baseFee = Number(this.baseShippingFee());
    const perKm = Number(this.feePerKm());
    const freeMin = Number(this.freeShipMinOrder());

    if (maxKm < 0 || baseFee < 0 || perKm < 0 || freeMin < 0) {
      this.toast.error('Các giá trị bán kính giao hàng và phí vận chuyển không được âm.');
      return;
    }

    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          this.apiUrl,
          {
            branchId,
            isDeliveryEnabled: this.isDeliveryEnabled(),
            maxRadiusKm: maxKm,
            baseShippingFee: Math.round(baseFee),
            feePerKm: Math.round(perKm),
            freeShipMinOrder: Math.round(freeMin),
            supportedAreas: this.supportedAreas().trim() || null,
            latitude: this.latitude,
            longitude: this.longitude,
            allowedRadiusMeters: Math.round(this.allowedRadiusMeters || 150),
            isActive: this.isMainBranch() ? true : this.isActive,
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(`Đã lưu thiết lập giao hàng cho ${this.branchName() || 'chi nhánh'}.`);
      await this.loadSettings();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể lưu thiết lập giao hàng.';
      this.toast.error(msg);
    } finally {
      this.isSaving.set(false);
    }
  }
}
