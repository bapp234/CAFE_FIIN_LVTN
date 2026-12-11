import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  ErpPosDevicesApiService,
  ErpPosStaffPinItem,
} from '../../erp_pos_devices_api.service';

@Component({
  selector: 'app-pos-staff-pins-tab',
  templateUrl: './pos_staff_pins.html',
  styleUrl: './pos_staff_pins.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule, AdminButtonComponent, AdminModal],
})
export class PosStaffPinsTab implements OnInit {
  private readonly api = inject(ErpPosDevicesApiService);
  private readonly toast = inject(AdminToastService);

  readonly staff = signal<ErpPosStaffPinItem[]>([]);
  readonly searchText = signal('');
  readonly isLoading = signal(false);

  readonly targetStaff = signal<ErpPosStaffPinItem | null>(null);
  readonly newPin = signal('');
  readonly isSaving = signal(false);

  ngOnInit(): void {
    void this.loadStaff();
  }

  async loadStaff(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.getStaffPinList(null, this.searchText()));
      this.staff.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải danh sách quyền & mã PIN POS.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openPinModal(item: ErpPosStaffPinItem): void {
    this.targetStaff.set(item);
    this.newPin.set('');
  }

  async savePin(): Promise<void> {
    const target = this.targetStaff();
    if (!target) return;
    const pin = this.newPin().trim();
    if (!/^\d{4,6}$/.test(pin)) {
      this.toast.error('Mã PIN POS phải gồm 4 đến 6 chữ số (0–9).');
      return;
    }

    this.isSaving.set(true);
    try {
      await firstValueFrom(this.api.setStaffPin(target.userId, pin));
      this.toast.success(`Đã cấp mã PIN POS cho ${target.fullName}.`);
      this.targetStaff.set(null);
      await this.loadStaff();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message;
      this.toast.error(msg || 'Không thể lưu mã PIN POS.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async revokePin(item: ErpPosStaffPinItem): Promise<void> {
    try {
      await firstValueFrom(this.api.setStaffPin(item.userId, ''));
      this.toast.success(`Đã thu hồi mã PIN POS của ${item.fullName}.`);
      await this.loadStaff();
    } catch {
      this.toast.error('Không thể thu hồi mã PIN POS.');
    }
  }

  permList(csv: string): string[] {
    return csv
      ? csv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  }
}
