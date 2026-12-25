import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PosOrder, PosOrderItem, PosServiceMode } from '../../../shared/models/pos.models';
import { PosConfigService } from '../../../shared/services/pos_config.service';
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
  readonly config = inject(PosConfigService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly activeTab = signal<KdsFilterTab>('all');
  readonly nowMs = signal(Date.now());

  constructor() {
    this.pos.syncKdsQueueFromServer(true);
    const tick = setInterval(() => this.nowMs.set(Date.now()), 10000);
    this.destroyRef.onDestroy(() => clearInterval(tick));
  }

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
      case 'TakeAway':
        return 'Mang về';
      default:
        return 'Tại quầy';
    }
  }

  private isNonDrinkItem(item: PosOrderItem): boolean {
    const prod = this.pos.products().find((p) => p.productId === item.productId);
    if (prod) {
      const cat = this.pos.categories().find((c) => c.categoryId === prod.categoryId);
      const catName = (cat?.categoryName || '').toLowerCase();
      if (/bánh|ngọt|đồ ăn|đóng gói|hạt|phụ kiện|combo/.test(catName)) return true;
    }
    return /bánh|croissant|flan|tiramisu|mousse|cookie|baguette|que|hạt|bột|phin|combo/i.test(item.productName);
  }

  formatItemRecipe(item: PosOrderItem): string {
    const isFood = this.isNonDrinkItem(item);
    const parts: string[] = [];
    if (!isFood) {
      if (item.sugarPercent !== 100) parts.push(`${item.sugarPercent}% đường`);
      if (item.icePercent === 0) parts.push('Không đá');
      else if (item.icePercent === 50) parts.push('Ít đá');
      else if (item.icePercent === -1) parts.push('Đá riêng');
      else if (item.icePercent !== 100) parts.push(`${item.icePercent}% đá`);
    }

    if (item.toppings.length > 0) {
      parts.push(item.toppings.map((t) => `+${t.toppingName}`).join(', '));
    }
    if (item.notes.trim()) {
      parts.push(`"${item.notes.trim()}"`);
    }
    if (parts.length > 0) return parts.join(' · ');
    return isFood ? 'Chuẩn bị / Đóng gói theo suất' : 'Tiêu chuẩn (100% đường · Đá thường)';
  }

  elapsedMinutes(order: PosOrder): number {
    const start = order.openedAtMs ?? this.nowMs();
    return Math.max(0, Math.floor((this.nowMs() - start) / 60000));
  }

  elapsedBadgeText(order: PosOrder): string {
    const mins = this.elapsedMinutes(order);
    return mins < 1 ? 'Vừa vào' : `${mins} phút`;
  }

  elapsedLevel(order: PosOrder): 'normal' | 'warn' | 'late' {
    if (order.fulfillmentStatus === 'Ready') return 'normal';
    const mins = this.elapsedMinutes(order);
    if (mins >= 10) return 'late';
    if (mins >= 5) return 'warn';
    return 'normal';
  }

  markOrderAllReady(order: PosOrder): void {
    this.pos.markOrderKdsStatus(order.clientOrderId, 'Ready');
  }

  reopenOrderPreparing(order: PosOrder): void {
    this.pos.markOrderKdsStatus(order.clientOrderId, 'Preparing');
  }

  openForPayment(clientOrderId: string): void {
    this.pos.selectActiveOrder(clientOrderId);
    void this.router.navigate(['/pos/counter']);
  }
}
