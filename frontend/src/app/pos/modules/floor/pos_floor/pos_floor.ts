import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PosDiningTable, PosOrder } from '../../../shared/models/pos.models';
import { PosConfigService } from '../../../shared/services/pos_config.service';
import { PosStateService } from '../../../shared/services/pos_state.service';
import { PosFloorService } from '../services/pos_floor.service';
import { AdminModal } from '../../../../admin/shared/components/admin_modal/admin_modal';

type FloorStatusFilter = 'all' | 'available' | 'occupied';
type FloorModalMode = 'move' | 'merge' | null;

@Component({
  selector: 'app-pos-floor',
  standalone: true,
  imports: [CommonModule, AdminModal],
  templateUrl: './pos_floor.html',
  styleUrl: './pos_floor.css',
})
export class PosFloorComponent {
  readonly pos = inject(PosStateService);
  readonly floor = inject(PosFloorService);
  readonly config = inject(PosConfigService);
  private readonly router = inject(Router);

  readonly selectedAreaId = signal(0);
  readonly statusFilter = signal<FloorStatusFilter>('all');
  readonly modalMode = signal<FloorModalMode>(null);
  readonly selectedTargetTableId = signal<number | null>(null);
  readonly selectedMergeOrderId = signal<string | null>(null);

  readonly filteredTables = computed(() => {
    const areaId = this.selectedAreaId();
    const filter = this.statusFilter();
    return this.pos.tables().filter((t) => {
      if (areaId !== 0 && t.areaId !== areaId) return false;
      const openCount = this.floor.getOpenOrdersForTable(t.tableId).length;
      if (filter === 'available') return openCount === 0;
      if (filter === 'occupied') return openCount > 0;
      return true;
    });
  });

  readonly floorSummary = computed(() => {
    const all = this.pos.tables();
    let occupied = 0;
    for (const t of all) {
      if (this.floor.getOpenOrdersForTable(t.tableId).length > 0) {
        occupied++;
      }
    }
    return {
      total: all.length,
      available: all.length - occupied,
      occupied,
    };
  });

  readonly selectedTable = computed<PosDiningTable | null>(() => {
    const active = this.pos.activeOrder();
    if (!active || active.tableId === null) return null;
    return this.pos.tables().find((t) => t.tableId === active.tableId) ?? null;
  });

  readonly selectedTableOrders = computed<PosOrder[]>(() => {
    const table = this.selectedTable();
    return table ? this.floor.getOpenOrdersForTable(table.tableId) : [];
  });

  readonly canCloseActiveEmptyOrder = computed(() => {
    const active = this.pos.activeOrder();
    if (!active || active.tableId === null || active.status !== 'Open') return false;
    return !active.items.some((i) => i.kdsStatus !== 'Voided');
  });
  readonly canCompleteHandoff = computed(() => {
    const active = this.pos.activeOrder();
    return (
      !!active &&
      active.tableId !== null &&
      active.paymentStatus === 'Paid' &&
      active.fulfillmentStatus !== 'Completed' &&
      active.fulfillmentStatus !== 'Cancelled'
    );
  });

  readonly canAddMoreItems = computed(() => {
    const active = this.pos.activeOrder();
    if (!active || active.tableId === null) {
      return false;
    }
    return active.status === 'Open' || active.status === 'Held';

  })
  readonly moveTargetTables = computed(() => {
    const active = this.pos.activeOrder();
    if (!active) return [];
    const allowMulti = this.config.allowMultiOrderPerTable();
    return this.pos.tables().filter((t) => {
      if (t.tableId === active.tableId) return false;
      if (!allowMulti && this.floor.getOpenOrdersForTable(t.tableId).length > 0) return false;
      return true;
    });
  });

  readonly mergeTargetOrders = computed(() => {
    const active = this.pos.activeOrder();
    if (!active) return [];
    return this.pos
      .orders()
      .filter(
        (o) =>
          o.clientOrderId !== active.clientOrderId &&
          o.orderType === 'DineIn' &&
          (o.status === 'Open' || o.status === 'Held')
      );
  });

  areaTableCount(areaId: number): number {
    const all = this.pos.tables();
    return areaId === 0 ? all.length : all.filter((t) => t.areaId === areaId).length;
  }

  tableOrders(t: PosDiningTable): PosOrder[] {
    return this.floor.getOpenOrdersForTable(t.tableId);
  }

  tableTotal(t: PosDiningTable): number {
    return this.tableOrders(t).reduce((sum, ord) => sum + this.pos.computeBillTotals(ord).finalTotal, 0);
  }

  tableItemCount(t: PosDiningTable): number {
    return this.tableOrders(t).reduce(
      (sum, ord) => sum + ord.items.filter((i) => i.kdsStatus !== 'Voided').reduce((s, i) => s + i.quantity, 0),
      0
    );
  }

  tableEarliestOpenedAt(t: PosDiningTable): number | undefined {
    const orders = this.tableOrders(t);
    if (orders.length === 0) return undefined;
    return orders.reduce(
      (min, o) => (o.openedAtMs && o.openedAtMs < min ? o.openedAtMs : min),
      orders[0].openedAtMs ?? Date.now()
    );
  }

  hasWaitingHandoff(t: PosDiningTable): boolean {
    return this.tableOrders(t).some(
      (o) =>
        o.paymentStatus === 'Paid' &&
        o.fulfillmentStatus !== 'Completed' &&
        o.fulfillmentStatus !== 'Cancelled'
    );
  }

  completeSelectedOrderHandoff(): void {
    const active = this.pos.activeOrder();
    if (!active) return;
    if (this.pos.completeOrderHandoff(active.clientOrderId)) {
      if (active.tableId !== null) {
        this.floor.syncTableStatus(active.tableId);
      }
      const nextTab = this.pos.counterDraftTabs()[0];
      if (nextTab) {
        this.pos.activeOrderId.set(nextTab.clientOrderId);
      } else {
        this.pos.startTakeAwayOrder();
      }
    }
  }

  orderChipLabel(ord: PosOrder, index: number): string {
    return ord.draftLabel || `Đơn ${index + 1}`;
  }

  goToCounter(): void {
    void this.router.navigate(['/pos/counter']);
  }

  addSharedOrder(): void {
    const table = this.selectedTable();
    if (!table) return;
    const created = this.floor.openTableOrder(table, true);
    if (created) {
      this.goToCounter();
    }
  }

  closeActiveEmptyOrder(): void {
    const active = this.pos.activeOrder();
    if (!active) return;
    this.floor.closeEmptyTableOrder(active.clientOrderId);
  }

  openMoveModal(): void {
    this.selectedTargetTableId.set(this.moveTargetTables()[0]?.tableId ?? null);
    this.modalMode.set('move');
  }

  openMergeModal(): void {
    this.selectedMergeOrderId.set(this.mergeTargetOrders()[0]?.clientOrderId ?? null);
    this.modalMode.set('merge');
  }

  closeModal(): void {
    this.modalMode.set(null);
    this.selectedTargetTableId.set(null);
    this.selectedMergeOrderId.set(null);
  }

  /**
   * TODO [Middle Drill #1]: Tính chuỗi thời gian khách đã ngồi từ `openedAtMs`.
   * - Edge cases: `!openedAtMs` hoặc hiệu `< 60_000` (kể cả số âm do lệch đồng hồ) -> trả về `'Vừa mở'`.
   * - Dưới 60 phút -> trả về \`\${mins}p\` (VD: `'25p'`).
   * - Từ 60 phút trở lên -> trả về \`\${hours}g \${remMins}p\` (hoặc \`\${hours}g\` nếu `remMins === 0`).
   */
  formatElapsedMinutes(openedAtMs?: number): string {
    if (!openedAtMs) {
      return 'Vừa mở';
    }
    const diff = Date.now() - openedAtMs;
    if (diff < 60_000) {
      return 'Vừa mở';
    }
    const minutes = Math.floor(diff / 60_000);
    if (minutes < 60) {
      return `${minutes}p`;
    }
    const hours = Math.floor(minutes / 60);
    const remMins = minutes % 60;
    if (remMins === 0) {
      return `${hours}g`;
    }
    return `${hours}g ${remMins}p`;
  }

  /**
   * TODO [Middle Drill]: Mở lại Chiều 1 mượt 1 chạm trên thẻ bàn trống (bỏ toast chặn).
   * - Trong nhánh `openOrders.length === 0`: thay `this.pos.notify(...)` bằng gọi `const created = this.floor.openTableOrder(table);`
   *   -> nếu `created` khác `null` thì gọi `this.goToCounter()`.
   */
  onTableClick(table: PosDiningTable): void {
    const openOrders = this.floor.getOpenOrdersForTable(table.tableId);
    if (openOrders.length === 0) {
      const created = this.floor.openTableOrder(table)
      if (created !== null) {
        this.goToCounter();
      }
    } else if (this.pos.activeOrder()?.tableId !== table.tableId) {
      this.pos.selectActiveOrder(openOrders[0].clientOrderId);
    }
  }

  /**
   * TODO [Middle Drill #3]: Xác nhận Chuyển bàn hoặc Gộp đơn từ modal.
   * - Lấy `active = this.pos.activeOrder()`; nếu `!active` -> `return`.
   * - Nếu `this.modalMode() === 'move'`: lấy `targetId = this.selectedTargetTableId()`; nếu `targetId !== null` và `this.floor.moveOrderToTable(active.clientOrderId, targetId)` trả `true` -> `this.closeModal()`.
   * - Nếu `this.modalMode() === 'merge'`: lấy `targetOrderId = this.selectedMergeOrderId()`; nếu `targetOrderId` và `this.floor.mergeOrderIntoTarget(active.clientOrderId, targetOrderId)` trả `true` -> `this.closeModal()`.
   */
  confirmModalAction(): void {
    const active = this.pos.activeOrder();
    if (!active) {
      return;
    }
    const modalMode = this.modalMode();
    if (modalMode === 'move') {
      const targetId = this.selectedTargetTableId();
      if (targetId !== null && this.floor.moveOrderToTable(active.clientOrderId, targetId)) {
        return this.closeModal();
      }
    } else if (modalMode === 'merge') {
      const targetOrderId = this.selectedMergeOrderId();
      if (targetOrderId && this.floor.mergeOrderIntoTarget(active.clientOrderId, targetOrderId)) {
        return this.closeModal();
      }
    }
  }
}
