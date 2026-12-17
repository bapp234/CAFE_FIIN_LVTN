import { Injectable, computed, inject, signal } from '@angular/core';
import { AdminToastService } from '../../../admin/shared/services/admin_toast_service';
import { PosStoreConfig } from '../models/pos.models';
import { PosApiService } from './pos_api.service';

/**
 * Cấu hình vận hành quầy POS (tách khỏi PosStateService để giữ module gọn).
 * Đồng bộ trực tiếp với bảng dbo.PosStoreConfigs qua PUT /api/v1/pos/store-config.
 */
@Injectable({ providedIn: 'root' })
export class PosConfigService {
  private readonly posApi = inject(PosApiService);
  private readonly toast = inject(AdminToastService);

  readonly config = signal<PosStoreConfig>({
    enableFloorMap: true,
    enableKds: true,
    allowMultiOrderPerTable: true,
    enableAutoKdsSimulation: false,
  });

  readonly enableFloorMap = computed(() => this.config().enableFloorMap);
  readonly enableKds = computed(() => this.config().enableKds);
  readonly allowMultiOrderPerTable = computed(() => this.config().allowMultiOrderPerTable);
  readonly enableAutoKdsSimulation = computed(() => Boolean(this.config().enableAutoKdsSimulation));

  hydrateFromServer(cfg: PosStoreConfig): void {
    this.config.set({ ...cfg });
  }

  updateConfig(patch: Partial<PosStoreConfig>): void {
    const prev = this.config();
    const next: PosStoreConfig = { ...prev, ...patch };
    this.config.set(next);
    this.posApi.updateStoreConfig(next).subscribe({
      error: (err) => {
        this.config.set(prev);
        this.toast.error(err?.error?.message || 'Không thể lưu cấu hình quầy POS lên máy chủ.');
      },
    });
  }

  toggle(key: keyof PosStoreConfig): void {
    this.updateConfig({ [key]: !this.config()[key] });
  }
}
