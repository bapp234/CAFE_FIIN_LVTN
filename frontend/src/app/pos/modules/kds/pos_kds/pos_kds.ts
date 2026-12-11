import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PosOrder, PosOrderItem, PosServiceMode } from '../../../shared/models/pos.models';
import { PosStateService } from '../../../shared/services/pos_state.service';

type KdsFilterTab = 'all' | 'preparing' | 'ready';

@Component({
  selector: 'app-pos-kds',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './pos_kds.html',
  styleUrl: './pos_kds.css',
})
export class PosKdsComponent {
  readonly pos = inject(PosStateService);
  private readonly router = inject(Router);

  readonly activeTab = signal<KdsFilterTab>('all');

  readonly counts = computed(() => {
    const all = this.pos.kdsOrders();
    const ready = all.filter((o) => o.fulfillmentStatus === 'Ready').length;
    return {
      all: all.length,
      preparing: all.length - ready,
      ready,
    };
  });

  readonly filteredOrders = computed<PosOrder[]>(() => {
    const tab = this.activeTab();
    const all = this.pos.kdsOrders();
    if (tab === 'ready') return all.filter((o) => o.fulfillmentStatus === 'Ready');
    if (tab === 'preparing') return all.filter((o) => o.fulfillmentStatus !== 'Ready');
    return all;
  });

  orderTypeLabel(type: PosServiceMode): string {
    switch (type) {
      case 'DineIn':
        return 'Tại bàn';
      case 'Online':
        return 'Online';
      default:
        return 'Tại quầy';
    }
  }

  formatItemRecipe(item: PosOrderItem): string {
    const parts: string[] = [];
    if (item.sugarPercent !== 100) parts.push(`${item.sugarPercent}% đường`);
    if (item.icePercent === 0) parts.push('Không đá');
    else if (item.icePercent === 50) parts.push('Ít đá');
    else if (item.icePercent === -1) parts.push('Đá riêng');
    else if (item.icePercent !== 100) parts.push(`${item.icePercent}% đá`);

    if (item.toppings.length > 0) {
      parts.push(item.toppings.map((t) => `+${t.toppingName}`).join(', '));
    }
    if (item.notes.trim()) {
      parts.push(`"${item.notes.trim()}"`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Tiêu chuẩn (100% đường · Đá thường)';
  }

  markOrderAllReady(order: PosOrder): void {
    for (const item of order.items) {
      if (item.kdsStatus !== 'Voided' && item.kdsStatus !== 'Ready' && item.kdsStatus !== 'Draft') {
        this.pos.advanceKdsItem(order.clientOrderId, item.clientItemId, 'Ready');
      }
    }
  }

  openForPayment(clientOrderId: string): void {
    this.pos.selectActiveOrder(clientOrderId);
    void this.router.navigate(['/pos/counter']);
  }
}
