import { Injectable, inject } from '@angular/core';
import { PosDiningTable, PosOrder } from '../../../shared/models/pos.models';
import { PosConfigService } from '../../../shared/services/pos_config.service';
import { PosStateService } from '../../../shared/services/pos_state.service';

/**
 * Service nghiệp vụ Sơ đồ bàn (/pos/floor) theo quan hệ 1 Bàn ── 0..N Đơn.
 * Tách riêng khỏi PosStateService (Strangler pattern) để tránh God Service.
 */
@Injectable({ providedIn: 'root' })
export class PosFloorService {
  private readonly pos = inject(PosStateService);
  private readonly config = inject(PosConfigService);

  /** Lấy toàn bộ đơn đang chiếm thẻ bàn (Kiểu 1 - Trả trước: đơn mở hoặc đã thu tiền nhưng chưa giao xong). */
  getOpenOrdersForTable(tableId: number): PosOrder[] {
    return this.pos
      .orders()
      .filter(
        (o) =>
          o.tableId === tableId &&
          (o.status === 'Open' ||
            o.status === 'Held' ||
            (o.status === 'Paid' &&
              o.fulfillmentStatus !== 'Completed' &&
              o.fulfillmentStatus !== 'Cancelled'))
      );
  }

  /** Đồng bộ lại trạng thái Available / Occupied và currentOrderId của 1 bàn từ danh sách đơn mở. */
  syncTableStatus(tableId: number): void {
    const openOrders = this.getOpenOrdersForTable(tableId);
    this.pos.tables.update((list) =>
      list.map((t) =>
        t.tableId === tableId
          ? {
            ...t,
            status: openOrders.length > 0 ? 'Occupied' : 'Available',
            currentOrderId: openOrders[0]?.clientOrderId ?? null,
          }
          : t
      )
    );
  }

  /**
   * Mở bàn trống, chọn đơn sẵn có, hoặc mở thêm đơn mới trên cùng bàn (ngồi ghép).
   * TODO [Middle Drill]:
   * - Nếu `!this.pos.shift().isOpen`: gọi `this.pos.notify(...)` và `return null`.
   * - Lấy `existing = this.getOpenOrdersForTable(table.tableId)`.
   * - Nếu `existing.length > 0` và `(!forceNewOrder || !this.config.allowMultiOrderPerTable())`:
   *   chọn đơn đầu tiên (`this.pos.activeOrderId.set(existing[0].clientOrderId)`) và trả về `existing[0]`.
   * - Ngược lại: tạo đơn mới bằng `this.pos.createEmptyOrder('DineIn', table.tableId, table.tableName)`,
   *   nếu `existing.length > 0` thì gắn `draftLabel: \`\${table.tableName} · Đơn \${existing.length + 1}\``,
   *   thêm vào đầu `this.pos.orders`, set `activeOrderId`, gọi `this.syncTableStatus(table.tableId)` và trả về đơn mới.
   */
  openTableOrder(table: PosDiningTable, forceNewOrder = false): PosOrder | null {

    if (!this.pos.shift().isOpen) {
      this.pos.notify("Ca hiện tại đã kết thúc");
      return null;
    }
    const existing = this.getOpenOrdersForTable(table.tableId);
    if (existing.length > 0 && (!forceNewOrder || !this.config.allowMultiOrderPerTable())) {
      this.pos.activeOrderId.set(existing[0].clientOrderId);
      return existing[0];
    } else {
      const newOrder = this.pos.createEmptyOrder('DineIn', table.tableId, table.tableName);
      if (existing.length > 0) {
        newOrder.draftLabel = `${table.tableName} Đơn ${existing.length + 1}`;
      }
      this.pos.orders.update((list) => [newOrder, ...list])
      this.pos.activeOrderId.set(newOrder.clientOrderId);
      this.syncTableStatus(table.tableId);
      return newOrder;
    }
  }

  /**
   * Chuyển 1 đơn đang mở sang bàn đích (`targetTableId`).
   * TODO [Middle Drill]:
   * - Tìm `order` trong `this.pos.orders()` theo `orderId` và `target` trong `this.pos.tables()` theo `targetTableId`.
   * - Edge cases: không tìm thấy `order`/`target`, hoặc `order.tableId === targetTableId`,
   *   hoặc `!this.config.allowMultiOrderPerTable() && this.getOpenOrdersForTable(targetTableId).length > 0`
   *   -> gọi `this.pos.notify(...)` và `return false`.
   * - Lưu `oldTableId = order.tableId`, `oldTableName = order.tableName ?? 'Mang về'`.
   * - Cập nhật đơn bằng `this.pos.patchOrder(orderId, ...)`: `orderType: 'DineIn'`, `tableId: target.tableId`,
   *   `tableName: target.tableName`, `kdsAlertBanner: \`ĐỔI BÀN: \${oldTableName} → \${target.tableName} (\${this.pos.nowTime()})\``.
   * - Gọi `this.syncTableStatus(target.tableId)` và nếu `oldTableId !== null` thì gọi `this.syncTableStatus(oldTableId)`.
   * - Gọi `this.pos.notify(...)` và `return true`.
   */
  moveOrderToTable(orderId: string, targetTableId: number): boolean {
    const order = this.pos.orders().find((o) => o.clientOrderId === orderId);
    const target = this.pos.tables().find((t) => t.tableId === targetTableId);
    if (!order || !target || order.status !== 'Open' && order.status !== 'Held' || order.tableId === targetTableId
      || !this.config.allowMultiOrderPerTable() && this.getOpenOrdersForTable(target.tableId).length > 0
    ) {
      this.pos.notify("Không tìm thấy đơn hoặc bàn");
      return false;
    }
    const oldTableId = order.tableId;
    const oldTableName = order.tableName ?? 'Mang về';
    this.pos.patchOrder(orderId, (o) => ({ ...o, orderType: 'DineIn', tableId: target.tableId, tableName: target.tableName, kdsAlertBanner: `Đổi bàn ${oldTableName} → ${target.tableName} (${this.pos.nowTime()})` }));
    this.syncTableStatus(target.tableId);
    if (oldTableId !== null) this.syncTableStatus(oldTableId);
    this.pos.notify("Chuyển bàn thành công", 'info');
    return true;
  }

  /**
   * Gộp đơn nguồn (`sourceOrderId`) vào đơn đích (`targetOrderId`) và giải phóng bàn nguồn nếu không còn đơn mở.
   * TODO [Middle Drill]:
   * - Edge cases: `sourceOrderId === targetOrderId`, không tìm thấy 1 trong 2 đơn, hoặc 1 trong 2 đơn đã `Paid`/`Voided` -> `return false`.
   * - Dồn `items` (`[...target.items, ...source.items]`), gộp `isPreBillLocked` (`||`) và `preBillPrintCount` (`+`) bằng `this.pos.patchOrder`.
   * - Xóa `sourceOrderId` khỏi `this.pos.orders`, cập nhật `activeOrderId` sang `targetOrderId`.
   * - Nếu `source.tableId !== null` thì gọi `this.syncTableStatus(source.tableId)`.
   * - Gọi `this.pos.notify(...)` và `return true`.
   */
  mergeOrderIntoTarget(sourceOrderId: string, targetOrderId: string): boolean {
    if (sourceOrderId === targetOrderId) {
      this.pos.notify("Không thể gộp đơn vào chính nó", 'info');
      return false;
    }
    const source = this.pos.orders().find((o) => o.clientOrderId === sourceOrderId);
    const target = this.pos.orders().find((o) => o.clientOrderId === targetOrderId);
    const isOpen = (o: PosOrder) => o.status === 'Open' || o.status === 'Held';
    if (!source || !target) {
      this.pos.notify("Không tìm thấy 1 trong 2 đơn");
      return false;
    }
    if (!isOpen(source) || !isOpen(target)) {
      this.pos.notify("Không thể gộp đơn đã thanh toán hoặc hủy");
      return false;
    }
    const mergedItems = [...target.items, ...source.items];
    this.pos.patchOrder(targetOrderId, (o) => ({ ...o, items: mergedItems }));
    this.pos.orders.update((list) => list.filter((o) => o.clientOrderId !== sourceOrderId));
    this.pos.activeOrderId.set(targetOrderId);
    if (source.tableId !== null) {
      this.syncTableStatus(source.tableId);
    }
    this.pos.notify("Gộp đơn thành công", 'info');
    return true;
  }

  /**
   * Hủy đơn bàn mở nhầm khi chưa gọi món nào (không có item nào khác `Voided`).
   * TODO [Middle Drill]:
   * - Tìm `order` theo `orderId`; nếu không thấy hoặc `order.status !== 'Open'` -> `return false`.
   * - Đếm món còn hiệu lực (`i.kdsStatus !== 'Voided'`); nếu > 0 -> `this.pos.notify(...)` và `return false`.
   * - Xóa đơn khỏi `this.pos.orders`; nếu `this.pos.activeOrderId() === orderId` thì `this.pos.activeOrderId.set(null)`.
   * - Nếu `order.tableId !== null` thì gọi `this.syncTableStatus(order.tableId)`.
   * - Gọi `this.pos.notify(...)` và `return true`.
   */
  closeEmptyTableOrder(orderId: string): boolean {
    const order = this.pos.orders().find((o) => o.clientOrderId === orderId);
    if (!order || order.status !== 'Open') {
      return false;
    }
    const hasActiveItems = order.items.some((i) => i.kdsStatus !== 'Voided');
    if (hasActiveItems) {
      this.pos.notify("Bàn đã có món, không thể hủy bàn trống.");
      return false;
    }
    this.pos.orders.update((list) => list.filter((o) => o.clientOrderId !== orderId));
    if (order.tableId !== null) {
      this.syncTableStatus(order.tableId);
    }
    if (this.pos.activeOrderId() === orderId) {
      const nextTab = this.pos.counterDraftTabs()[0];
      if (nextTab) {
        this.pos.activeOrderId.set(nextTab.clientOrderId);
      } else {
        this.pos.startTakeAwayOrder();
      }
    }
    this.pos.notify('Đã hủy bàn trống', 'info');
    return true;
  }
}
