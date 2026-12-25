import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PosOnlineOrder } from '../../../shared/models/pos.models';
import { PosStateService } from '../../../shared/services/pos_state.service';

type OnlineFilterTab = 'Pending' | 'Approved' | 'Completed' | 'Rejected';

@Component({
  selector: 'app-pos-online',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './pos_online.html',
  styleUrl: './pos_online.css',
})
export class PosOnlineComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  readonly pos = inject(PosStateService);

  ngOnInit(): void {
    this.pos.loadOnlineOrdersFromServer();
    const timer = setInterval(() => {
      if (this.pos.isOnline()) {
        this.pos.loadOnlineOrdersFromServer();
      }
    }, 6000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  refreshOnlineOrders(): void {
    this.pos.loadOnlineOrdersFromServer();
    this.pos.notify('Đã tải mới danh sách đơn đặt từ Website.', 'info');
  }

  readonly activeTab = signal<OnlineFilterTab>('Pending');
  readonly searchQuery = signal('');
  readonly rejectTarget = signal<PosOnlineOrder | null>(null);
  rejectReason = 'Hết món / Hết nguyên liệu';

  readonly counts = computed(() => {
    const all = this.pos.onlineOrders();
    return {
      Pending: all.filter((o) => o.status === 'Pending').length,
      Approved: all.filter((o) => o.status === 'Approved' || o.status === 'Delivering').length,
      Completed: all.filter((o) => o.status === 'Completed').length,
      Rejected: all.filter((o) => o.status === 'Rejected').length,
    };
  });

  readonly filteredOrders = computed<PosOnlineOrder[]>(() => {
    const tab = this.activeTab();
    const q = this.searchQuery().trim().toLowerCase();
    return this.pos.onlineOrders().filter((o) => {
      const matchesTab =
        tab === 'Approved'
          ? o.status === 'Approved' || o.status === 'Delivering'
          : o.status === tab;
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q)
      );
    });
  });

  openRejectModal(order: PosOnlineOrder): void {
    this.rejectTarget.set(order);
    this.rejectReason = 'Hết món / Hết nguyên liệu';
  }

  confirmReject(): void {
    const target = this.rejectTarget();
    if (!target) return;
    this.pos.rejectOnlineOrder(target.orderId, this.rejectReason);
    this.rejectTarget.set(null);
  }
}
