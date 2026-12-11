import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  ErpPosDevicesApiService,
  ErpPosStoreConfigRow,
} from '../../erp_pos_devices_api.service';

@Component({
  selector: 'app-pos-store-configs-tab',
  templateUrl: './pos_store_configs.html',
  styleUrl: './pos_store_configs.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule, AdminButtonComponent],
})
export class PosStoreConfigsTab implements OnInit {
  private readonly api = inject(ErpPosDevicesApiService);
  private readonly toast = inject(AdminToastService);

  readonly rows = signal<ErpPosStoreConfigRow[]>([]);
  readonly isLoading = signal(false);
  readonly savingBranchId = signal<number | null>(null);

  ngOnInit(): void {
    void this.loadConfigs();
  }

  async loadConfigs(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.getStoreConfigs());
      this.rows.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải cấu hình vận hành quầy.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async saveBranch(row: ErpPosStoreConfigRow): Promise<void> {
    this.savingBranchId.set(row.branchId);
    try {
      await firstValueFrom(
        this.api.updateBranchStoreConfig(row.branchId, {
          enableFloorMap: row.enableFloorMap,
          allowMultiOrderPerTable: row.allowMultiOrderPerTable,
          enableKds: row.enableKds,
        }),
      );
      this.toast.success(`Đã lưu cấu hình POS cho ${row.branchName}.`);
    } catch {
      this.toast.error(`Không thể lưu cấu hình cho ${row.branchName}.`);
      await this.loadConfigs();
    } finally {
      this.savingBranchId.set(null);
    }
  }
}
