import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PosOrderItem } from '../../models/pos.models';
import { PosStateService } from '../../services/pos_state.service';

@Component({
  selector: 'app-pos-pin-void-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pos_pin_void_modal.html',
  styleUrl: './pos_pin_void_modal.css',
})
export class PosPinVoidModalComponent {
  readonly pos = inject(PosStateService);

  @Input() item: PosOrderItem | null = null;
  @Output() closed = new EventEmitter<void>();

  reason = '';
  pin = '';

  get needsPin(): boolean {
    const order = this.pos.activeOrder();
    if (!this.item || !order) return false;
    return this.item.kdsStatus === 'Preparing' || this.item.kdsStatus === 'Ready';
  }

  confirm() {
    if (!this.item) return;
    if (!this.reason.trim()) {
      this.pos.notify('Vui lòng nhập lý do hủy món.');
      return;
    }
    const ok = this.pos.voidOrderItem(this.item.clientItemId, this.reason.trim(), this.pin);
    if (ok) {
      this.reason = '';
      this.pin = '';
      this.closed.emit();
    }
  }
}
