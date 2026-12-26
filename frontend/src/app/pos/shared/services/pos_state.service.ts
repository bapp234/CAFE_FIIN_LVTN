import { Injectable, computed, inject, signal } from '@angular/core';
import { AdminToastService, ToastType } from '../../../admin/shared/services/admin_toast_service';
import {
  PosApiService,
  PosBootstrapApiDto,
  PosBoundTerminalApiDto,
  PosCheckoutApiRequest,
  PosKdsQueueOrderApiDto,
  PosPinLoginApiResponse,
} from './pos_api.service';
import { PosConfigService } from './pos_config.service';
import {
  KdsItemStatus,
  PosAuditEntry,
  PosBillTotals,
  PosCategory,
  PosDiningArea,
  PosDiningTable,
  PosOnlineOrder,
  PosOrder,
  PosOrderItem,
  PosPaymentEntry,
  PosPrintPreview,
  PosProduct,
  PosSelectedTopping,
  PosServiceMode,
  PosShiftState,
  PosStaffMember,
  PosTopping,
  PosWasteEntry,
} from '../models/pos.models';
import { __makeTemplateObject } from 'tslib';

const STORAGE_BOOTSTRAP_CACHE = 'fiin_pos_bootstrap_cache_v1';
const STORAGE_LAST_SYNCED_AT = 'fiin_pos_last_synced_at_v1';
const STORAGE_OFFLINE_QUEUE = 'fiin_pos_offline_queue_v1';

@Injectable({ providedIn: 'root' })
export class PosStateService {
  private readonly adminToast = inject(AdminToastService);
  private readonly posApi = inject(PosApiService);
  private readonly posConfig = inject(PosConfigService);

  readonly isOnline = signal(true);
  readonly pendingSyncCount = signal(0);
  readonly failedSyncCount = signal(0);
  readonly toastMessage = signal<string | null>(null);
  readonly serverShiftId = signal<number | null>(null);
  readonly terminalLabel = signal('Chưa kích hoạt');
  readonly branchAddress = signal('');
  readonly isSyncing = signal(false);
  readonly lastSyncedAt = signal<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_LAST_SYNCED_AT) : null,
  );
  readonly boundTerminal = signal<PosBoundTerminalApiDto | null>(null);
  readonly staffPermissions = signal<string[]>([]);

  readonly activeStaff = signal<PosStaffMember>({
    staffId: 0,
    fullName: 'Chưa đăng nhập',
    initials: 'NV',
    role: 'Cashier',
    roleLabel: 'Thu ngân',
    pin: '',
    defaultRoute: '/pos/counter',
  });

  readonly shift = signal<PosShiftState>({
    isOpen: false,
    shiftCode: 'CHƯA MỞ CA',
    cashierName: 'Chưa mở ca',
    openedAt: this.nowTime(),
    openingFloat: 0,
    cashSales: 0,
    vietQrSales: 0,
    cashTransactions: [],
  });

  readonly categories = signal<PosCategory[]>([{ categoryId: 0, categoryName: 'Tất cả' }]);
  readonly products = signal<PosProduct[]>([]);
  readonly toppings = signal<PosTopping[]>([]);
  readonly availableVouchers = signal<
    { code: string; label: string; discountAmount: number; minOrderAmount: number }[]
  >([]);
  readonly crmCustomers = signal<
    { customerId?: number; phone: string; fullName: string; tier: string; points: number }[]
  >([]);
  readonly areas = signal<PosDiningArea[]>([]);
  readonly tables = signal<PosDiningTable[]>([]);
  readonly orders = signal<PosOrder[]>([]);
  readonly activeOrderId = signal<string | null>(null);
  readonly onlineOrders = signal<PosOnlineOrder[]>([]);

  readonly auditLogs = signal<PosAuditEntry[]>([]);
  readonly wasteLogs = signal<PosWasteEntry[]>([]);
  readonly printPreview = signal<PosPrintPreview | null>(null);

  private orderSeq = 1;
  private isFetchingKdsQueue = false;
  private hasInitialKdsSync = false;
  private knownKdsOrderIds = new Set<number>();
  private readonly autoKdsTimers = new Map<string, ReturnType<typeof setTimeout>[]>();

  readonly activeOrder = computed(() => {
    const id = this.activeOrderId();
    return this.orders().find((o) => o.clientOrderId === id) ?? null;
  });

  constructor() {
    const cachedTerminal = this.posApi.getCachedTerminal();
    if (cachedTerminal) {
      this.boundTerminal.set(cachedTerminal);
      this.terminalLabel.set(`${cachedTerminal.terminalCode} · ${cachedTerminal.branchName}`);
    }
    this.hydrateBootstrapFromOfflineCache();
    this.pendingSyncCount.set(this.readOfflineQueue().length);
    this.ensureActiveDraftOrder();
  }

  ensureActiveDraftOrder() {
    if (!this.shift().isOpen || this.activeOrder()) return;
    const newOrder = this.createEmptyOrder('TakeAway', null, 'Mang về');
    newOrder.draftLabel = this.nextDraftLabel();
    this.orders.update((list) => [newOrder, ...list]);
    this.activeOrderId.set(newOrder.clientOrderId);
  }

  private nextDraftLabel(): string {
    const usedLabels = new Set(
      this.orders()
        .filter((o) => (o.status === 'Open' || o.status === 'Held') && o.orderType !== 'DineIn')
        .map((o) => o.draftLabel)
    );
    let idx = 1;
    while (usedLabels.has(`Đơn ${idx}`)) idx++;
    return `Đơn ${idx}`;
  }

  private ensureOrderCode(order: PosOrder): string {
    if (order.orderCode) return order.orderCode;
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const prefix = (this.boundTerminal()?.terminalCode || 'POS01').replace(/[^A-Z0-9]/gi, '').slice(0, 8);
    return `${prefix}-${yy}${mm}${dd}-${String(this.orderSeq++).padStart(3, '0')}`;
  }

  readonly activeTotals = computed<PosBillTotals>(() => {
    const order = this.activeOrder();
    return order ? this.computeBillTotals(order) : this.emptyTotals();
  });

  readonly heldOrders = computed(() => this.orders().filter((o) => o.status === 'Held'));
  readonly openOrders = computed(() => this.orders().filter((o) => o.status === 'Open'));
  readonly openDineInOrders = computed(() =>
    this.orders().filter((o) => o.status === 'Open' && o.orderType === 'DineIn')
  );
  readonly counterDraftTabs = computed(() => {
    const activeId = this.activeOrderId();
    const list = this.orders().filter(
      (o) =>
        o.status === 'Open' &&
        (o.orderType !== 'DineIn' || o.clientOrderId === activeId)
    );
    return [...list].reverse();
  });
  readonly paidOrders = computed(() => this.orders().filter((o) => o.status === 'Paid'));
  readonly pendingOnlineCount = computed(
    () => this.onlineOrders().filter((o) => o.status === 'Pending').length
  );

  readonly kdsOrders = computed(() =>
    this.orders().filter(
      (o) =>
        o.fulfillmentStatus !== 'Completed' &&
        o.fulfillmentStatus !== 'Cancelled' &&
        (o.status === 'Open' || o.status === 'Paid') &&
        o.items.some((i) => i.kdsStatus !== 'Draft')
    )
  );

  /** Số phiếu KDS còn đang chờ / đang pha (chưa xong hết món) — hiển thị trên badge KDS */
  readonly kdsPendingCount = computed(
    () => this.kdsOrders().filter((o) => o.fulfillmentStatus !== 'Ready').length
  );

  /** Danh sách đơn Tạm tính (đã gửi Bar hoặc đã thu tiền nhưng chưa xác nhận giao món xong) */
  readonly provisionalOrders = computed(() =>
    this.orders().filter(
      (o) =>
        o.status !== 'Held' &&
        o.fulfillmentStatus !== 'Completed' &&
        o.fulfillmentStatus !== 'Cancelled' &&
        o.paymentStatus !== 'Refunded' &&
        (o.paymentStatus === 'Paid' || o.items.some((i) => i.kdsStatus !== 'Draft'))
    )
  );

  /** Số đơn Thu ngân cần xử lý ngay (chưa thu tiền hoặc KDS đã pha xong sẵn sàng giao) — hiển thị trên badge Đơn */
  readonly actionableOrdersCount = computed(
    () =>
      this.provisionalOrders().filter(
        (o) => o.paymentStatus !== 'Paid' || this.canHandoffOrder(o)
      ).length
  );

  canHandoffOrder(order: PosOrder): boolean {
    if (order.paymentStatus !== 'Paid') return false;
    if (!this.posConfig.enableKds()) return true;
    if (order.fulfillmentStatus === 'Ready') return true;
    const activeItems = order.items.filter((i) => i.kdsStatus !== 'Voided');
    return activeItems.length > 0 && activeItems.every((i) => i.kdsStatus === 'Ready');
  }

  /** Danh sách đơn Đã thu (đã xác nhận giao món & chính thức đổ vào Doanh thu) */
  readonly settledRevenueOrders = computed(() =>
    this.orders().filter(
      (o) => o.fulfillmentStatus === 'Completed' && o.paymentStatus === 'Paid'
    )
  );

  /** Danh sách đơn Hoàn / Hủy (không tính vào Doanh thu) */
  readonly refundedOrCancelledOrders = computed(() =>
    this.orders().filter(
      (o) =>
        o.paymentStatus === 'Refunded' ||
        o.fulfillmentStatus === 'Cancelled' ||
        o.status === 'Voided'
    )
  );

  readonly provisionalTotalAmount = computed(() =>
    this.provisionalOrders().reduce((sum, o) => sum + this.computeBillTotals(o).finalTotal, 0)
  );

  readonly settledRevenueTotalAmount = computed(() =>
    this.settledRevenueOrders().reduce((sum, o) => sum + this.computeBillTotals(o).finalTotal, 0)
  );

  readonly expectedDrawerCash = computed(() => {
    const s = this.shift();
    const cashIn = s.cashTransactions
      .filter((t) => t.type === 'CASH_IN')
      .reduce((sum, t) => sum + t.amount, 0);
    const cashOut = s.cashTransactions
      .filter((t) => t.type === 'CASH_OUT')
      .reduce((sum, t) => sum + t.amount, 0);
    return s.openingFloat + s.cashSales + cashIn - cashOut;
  });

  notify(msg: string, type?: ToastType) {
    const resolved: ToastType =
      type ??
      (msg.includes('thành công') || msg.includes('Đã khớp') || msg.includes('Đã mở ca')
        ? 'success'
        : msg.includes('không chính xác') || msg.includes('Chưa đủ') || msg.includes('không hợp lệ')
          ? 'error'
          : msg.includes('trống') || msg.includes('chưa có món') || msg.includes('Offline') || msg.includes('Còn ')
            ? 'warning'
            : 'info');
    this.adminToast.show(resolved, msg);
  }

  toggleNetwork() {
    const next = !this.isOnline();
    this.isOnline.set(next);
    if (next && this.pendingSyncCount() > 0) {
      const synced = this.pendingSyncCount();
      this.pendingSyncCount.set(0);
      this.notify(`Đã kết nối Internet — Tự động đồng bộ ${synced} bản ghi Outbox lên Server.`);
    } else if (!next) {
      this.notify('Đang chuyển sang chế độ Offline LAN — POS & KDS vẫn hoạt động 100%.');
    }
  }

  verifyManagerPin(pin: string): boolean {
    const clean = pin.trim();
    if (!/^\d{4,6}$/.test(clean)) return false;
    const staff = this.activeStaff();
    return staff.staffId > 0 && (this.hasPosPermission('POS_OVERRIDE') || staff.role === 'Manager');
  }

  selectOrOpenTable(table: PosDiningTable) {
    if (!this.shift().isOpen) {
      this.notify('Vui lòng Mở ca thu ngân trước khi tạo đơn.');
      return;
    }
    // Dọn đơn Mang về trống (0 món) nếu đang đứng ở đó trước khi chuyển sang bàn
    const prev = this.activeOrder();
    if (prev && prev.orderType === 'TakeAway' && prev.items.length === 0 && prev.status === 'Open') {
      this.orders.update((list) => list.filter((o) => o.clientOrderId !== prev.clientOrderId));
    }

    if (table.currentOrderId) {
      this.activeOrderId.set(table.currentOrderId);
      return;
    }
    const newOrder = this.createEmptyOrder('DineIn', table.tableId, table.tableName);
    this.orders.update((list) => [newOrder, ...list]);
    this.tables.update((list) =>
      list.map((t) =>
        t.tableId === table.tableId
          ? { ...t, status: 'Occupied', currentOrderId: newOrder.clientOrderId }
          : t
      )
    );
    this.activeOrderId.set(newOrder.clientOrderId);
  }

  getOrderById(clientOrderId: string | null): PosOrder | null {
    if (!clientOrderId) return null;
    return this.orders().find((o) => o.clientOrderId === clientOrderId) ?? null;
  }

  startTakeAwayOrder() {
    if (!this.shift().isOpen) {
      this.notify('Vui lòng Mở ca thu ngân trước khi tạo đơn.');
      return;
    }

    const existingEmptyDraft = this.orders().find(
      (o) =>
        o.status === 'Open' &&
        o.orderType !== 'DineIn' &&
        o.items.filter((i) => i.kdsStatus !== 'Voided').length === 0
    );
    if (existingEmptyDraft) {
      this.activeOrderId.set(existingEmptyDraft.clientOrderId);
      this.notify('Đơn hiện tại chưa có món, hãy chọn món trước khi tạo đơn mới.');
      return;
    }

    const newOrder = this.createEmptyOrder('TakeAway', null, 'Mang về');
    newOrder.draftLabel = this.nextDraftLabel();
    this.orders.update((list) => [newOrder, ...list]);
    this.activeOrderId.set(newOrder.clientOrderId);
  }

  renameOrderDraftLabel(clientOrderId: string, label: string) {
    const trimmed = label.trim();
    if (!trimmed) return;
    this.patchOrder(clientOrderId, (o) => ({
      ...o,
      draftLabel: trimmed.slice(0, 24),
    }));
  }

  closeDraftOrder(clientOrderId: string) {
    const target = this.orders().find((o) => o.clientOrderId === clientOrderId);
    if (!target || target.orderType === 'DineIn') return;
    if (target.items.some((i) => i.kdsStatus !== 'Draft')) {
      this.notify('Đơn đã gửi Bar, không thể đóng tab nháp.');
      return;
    }

    this.orders.update((list) => list.filter((o) => o.clientOrderId !== clientOrderId));
    if (this.activeOrderId() === clientOrderId) {
      const remaining = this.orders().find((o) => o.status === 'Open' && o.orderType !== 'DineIn');
      if (remaining) {
        this.activeOrderId.set(remaining.clientOrderId);
      } else {
        this.startTakeAwayOrder();
      }
    }
  }

  selectActiveOrder(clientOrderId: string) {
    this.activeOrderId.set(clientOrderId);
  }

  setActiveOrderCustomerName(name: string) {
    const order = this.activeOrder();
    if (!order) return;
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      customerName: name.trim() ? name : null,
    }));
  }

  setActiveOrderServiceMode(mode: PosServiceMode) {
    const order = this.activeOrder();
    if (!order) return;
    if (mode !== 'DineIn' && order.tableId !== null) {
      const prevTableId = order.tableId;
      this.tables.update((list) =>
        list.map((t) =>
          t.tableId === prevTableId ? { ...t, status: 'Available', currentOrderId: null } : t
        )
      );
    }
    const label = mode === 'TakeAway' ? 'Mang về' : mode === 'Online' ? 'Giao đi' : order.tableName ?? 'Tại bàn';
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      orderType: mode,
      tableId: mode === 'DineIn' ? o.tableId : null,
      tableName: label,
    }));
  }

  quickAddDefaultItem(product: PosProduct, variantId?: number) {
    const targetVariant =
      (variantId ? product.variants.find((v) => v.variantId === variantId) : undefined) ??
      product.variants[0];
    if (!targetVariant) return;
    this.addItemToActiveOrder(product, targetVariant.variantId, 1, 100, 100, [], '');
  }

  private buildItemSignature(
    productId: number,
    variantId: number,
    icePercent: number,
    sugarPercent: number,
    toppings: PosSelectedTopping[],
    notes: string
  ): string {
    const toppingKey = [...toppings]
      .sort((a, b) => a.toppingId - b.toppingId)
      .map((t) => `${t.toppingId}:${t.quantity}`)
      .join(',');
    return `${productId}|${variantId}|${icePercent}|${sugarPercent}|${toppingKey}|${notes.trim().toLowerCase()}`;
  }

  addItemToActiveOrder(
    product: PosProduct,
    variantId: number,
    quantity: number,
    icePercent: number,
    sugarPercent: number,
    toppings: PosSelectedTopping[],
    notes: string
  ) {
    if (product.isSoldOut) {
      this.notify(`Món "${product.productName}" đang tạm hết.`);
      return;
    }
    if (!this.activeOrder()) {
      this.startTakeAwayOrder();
    }
    const order = this.activeOrder();
    if (!order || order.status !== 'Open') return;

    const variant = product.variants.find((v) => v.variantId === variantId) ?? product.variants[0];
    const cleanNotes = notes.trim();
    const targetSig = this.buildItemSignature(
      product.productId,
      variant.variantId,
      icePercent,
      sugarPercent,
      toppings,
      cleanNotes
    );

    const existingDraft = order.items.find(
      (i) =>
        i.kdsStatus === 'Draft' &&
        this.buildItemSignature(
          i.productId,
          i.variantId,
          i.icePercent,
          i.sugarPercent,
          i.toppings,
          i.notes
        ) === targetSig
    );

    if (existingDraft) {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        items: o.items.map((i) =>
          i.clientItemId === existingDraft.clientItemId
            ? { ...i, quantity: i.quantity + quantity }
            : i
        ),
      }));
      return;
    }

    const newItem: PosOrderItem = {
      clientItemId: this.uid(),
      productId: product.productId,
      variantId: variant.variantId,
      productName: product.productName,
      sizeName: variant.sizeName,
      isPerishable: product.isPerishable,
      unitPrice: variant.basePrice,
      quantity,
      icePercent,
      sugarPercent,
      toppings,
      lineDiscountPercent: 0,
      notes: cleanNotes,
      kdsStatus: 'Draft',
      isStickerPrinted: false,
    };

    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      items: [...o.items, newItem],
    }));
  }

  updateDraftOrderItem(
    clientItemId: string,
    product: PosProduct,
    variantId: number,
    editQty: number,
    icePercent: number,
    sugarPercent: number,
    toppings: PosSelectedTopping[],
    notes: string
  ) {
    const order = this.activeOrder();
    if (!order || order.status !== 'Open') return;
    const original = order.items.find(
      (i) => i.clientItemId === clientItemId && i.kdsStatus === 'Draft'
    );
    if (!original) return;

    const variant = product.variants.find((v) => v.variantId === variantId) ?? product.variants[0];
    const cleanNotes = notes.trim();
    const applyQty = Math.max(1, Math.min(editQty, original.quantity));

    const origSig = this.buildItemSignature(
      original.productId,
      original.variantId,
      original.icePercent,
      original.sugarPercent,
      original.toppings,
      original.notes
    );
    const nextSig = this.buildItemSignature(
      product.productId,
      variant.variantId,
      icePercent,
      sugarPercent,
      toppings,
      cleanNotes
    );

    // Không thay đổi thuộc tính gì
    if (origSig === nextSig) return;

    const mergeTarget = order.items.find(
      (i) =>
        i.clientItemId !== clientItemId &&
        i.kdsStatus === 'Draft' &&
        this.buildItemSignature(
          i.productId,
          i.variantId,
          i.icePercent,
          i.sugarPercent,
          i.toppings,
          i.notes
        ) === nextSig
    );

    // Tách một phần (vd: có 2 ly size S, sửa 1 ly thành size L -> giữ 1 ly S + tách 1 ly L)
    if (applyQty < original.quantity) {
      this.patchOrder(order.clientOrderId, (o) => {
        const nextItems: PosOrderItem[] = [];
        for (const i of o.items) {
          if (i.clientItemId === clientItemId) {
            nextItems.push({ ...i, quantity: i.quantity - applyQty });
            if (!mergeTarget) {
              nextItems.push({
                ...i,
                clientItemId: this.uid(),
                variantId: variant.variantId,
                sizeName: variant.sizeName,
                unitPrice: variant.basePrice,
                quantity: applyQty,
                icePercent,
                sugarPercent,
                toppings,
                notes: cleanNotes,
              });
            }
          } else if (mergeTarget && i.clientItemId === mergeTarget.clientItemId) {
            nextItems.push({ ...i, quantity: i.quantity + applyQty });
          } else {
            nextItems.push(i);
          }
        }
        return { ...o, items: nextItems };
      });
      this.notify(`Đã tách ${applyQty}x ${product.productName} (${variant.sizeName}) sang dòng riêng.`);
      return;
    }

    // Sửa toàn bộ số lượng của dòng hiện tại (nếu trùng dòng khác đang nháp thì gộp luôn)
    this.patchOrder(order.clientOrderId, (o) => {
      if (mergeTarget) {
        return {
          ...o,
          items: o.items
            .filter((i) => i.clientItemId !== clientItemId)
            .map((i) =>
              i.clientItemId === mergeTarget.clientItemId
                ? { ...i, quantity: i.quantity + original.quantity }
                : i
            ),
        };
      }
      return {
        ...o,
        items: o.items.map((i) =>
          i.clientItemId === clientItemId
            ? {
              ...i,
              variantId: variant.variantId,
              sizeName: variant.sizeName,
              unitPrice: variant.basePrice,
              icePercent,
              sugarPercent,
              toppings,
              notes: cleanNotes,
            }
            : i
        ),
      };
    });
  }

  updateDraftItemQty(clientItemId: string, delta: number) {
    const order = this.activeOrder();
    if (!order) return;
    const item = order.items.find((i) => i.clientItemId === clientItemId);
    if (!item) return;

    if (item.kdsStatus !== 'Draft') {
      this.notify('Món đã gửi Bar — không sửa trực tiếp số lượng, hãy dùng thao tác Hủy món.');
      return;
    }

    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        items: o.items.filter((i) => i.clientItemId !== clientItemId),
      }));
    } else {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        items: o.items.map((i) =>
          i.clientItemId === clientItemId ? { ...i, quantity: nextQty } : i
        ),
      }));
    }
  }

  voidOrderItem(clientItemId: string, reason: string, managerPin?: string): boolean {
    const order = this.activeOrder();
    if (!order) return false;
    const item = order.items.find((i) => i.clientItemId === clientItemId);
    if (!item || item.kdsStatus === 'Voided') return false;

    const needsPin = item.kdsStatus === 'Preparing' || item.kdsStatus === 'Ready';

    if (needsPin && !this.verifyManagerPin(managerPin ?? '')) {
      this.notify('PIN Quản lý không chính xác (Demo PIN: 1234).');
      return false;
    }

    if (item.kdsStatus === 'Draft') {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        items: o.items.filter((i) => i.clientItemId !== clientItemId),
      }));
      return true;
    }

    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      items: o.items.map((i) =>
        i.clientItemId === clientItemId
          ? { ...i, kdsStatus: 'Voided', voidReason: reason }
          : i
      ),
    }));

    if (item.kdsStatus === 'Preparing' || item.kdsStatus === 'Ready') {
      this.recordWaste(item.productName, item.quantity, `[Hủy sau pha] ${reason}`);
    }

    this.recordAudit(
      needsPin ? 'VOID_PREPARING_OR_PREBILL' : 'VOID_SENT_ITEM',
      `${order.orderCode} - Hủy ${item.quantity}x ${item.productName}: ${reason}`,
      needsPin
    );
    this.notify(`Đã hủy "${item.productName}" & cập nhật gạch ngang trên KDS.`);
    return true;
  }

  holdActiveOrder() {
    const order = this.activeOrder();
    if (!order || order.items.length === 0) {
      this.notify('Giỏ hàng trống, không cần ghim đơn.', 'warning');
      return;
    }
    if (order.items.some((i) => i.kdsStatus !== 'Draft')) {
      this.notify('Đơn đã gửi Bar không thể ghim tạm.', 'warning');
      return;
    }
    const label = order.draftLabel || 'Đơn nháp';
    this.patchOrder(order.clientOrderId, (o) => ({ ...o, status: 'Held' }));
    if (order.tableId) this.releaseTable(order.tableId);
    this.activeOrderId.set(null);
    this.ensureActiveDraftOrder();
    this.notify(`Đã ghim ${label} — mở sẵn đơn tiếp theo cho khách mới.`, 'info');
  }

  resumeHeldOrder(clientOrderId: string) {
    const current = this.activeOrder();
    if (current && current.clientOrderId !== clientOrderId) {
      if (current.items.length === 0 && current.orderType === 'TakeAway') {
        this.orders.update((list) => list.filter((o) => o.clientOrderId !== current.clientOrderId));
      } else if (current.items.every((i) => i.kdsStatus === 'Draft')) {
        this.patchOrder(current.clientOrderId, (o) => ({ ...o, status: 'Held' }));
        if (current.tableId) this.releaseTable(current.tableId);
      }
    }
    this.patchOrder(clientOrderId, (o) => ({ ...o, status: 'Open' }));
    this.activeOrderId.set(clientOrderId);
    this.notify('Đã đưa đơn giữ tạm lên quầy xử lý.');
  }

  discardHeldOrder(clientOrderId: string) {
    this.orders.update((list) => list.filter((o) => o.clientOrderId !== clientOrderId));
    if (this.activeOrderId() === clientOrderId) this.activeOrderId.set(null);
    this.notify('Đã hủy đơn giữ tạm.');
  }

  private buildReceiptItems(items: PosOrderItem[]) {
    return items.map((i) => {
      const parts: string[] = [];
      if (i.sugarPercent !== 100) parts.push(`${i.sugarPercent}% đường`);
      if (i.icePercent === 0) parts.push('Không đá');
      else if (i.icePercent === 50) parts.push('Ít đá');
      else if (i.icePercent === -1) parts.push('Đá riêng');
      else if (i.icePercent !== 100) parts.push(`${i.icePercent}% đá`);
      if (i.toppings.length) parts.push(i.toppings.map((t) => `+${t.toppingName}`).join(', '));
      if (i.notes.trim()) parts.push(i.notes.trim());
      return {
        name: i.productName,
        size: i.sizeName,
        qty: i.quantity,
        unitPrice: i.unitPrice + i.toppings.reduce((s, t) => s + t.unitPrice, 0),
        total: this.calcLineTotal(i),
        meta: parts.length ? parts.join(' · ') : undefined,
      };
    });
  }

  splitItemToNewOrder(clientItemId: string, splitQty: number) {
    const sourceOrder = this.activeOrder();
    if (!sourceOrder) return;
    const item = sourceOrder.items.find((i) => i.clientItemId === clientItemId);
    if (!item || splitQty <= 0 || splitQty > item.quantity) return;

    const newOrder = this.createEmptyOrder('TakeAway', null, `Tách từ ${sourceOrder.tableName ?? sourceOrder.orderCode}`);
    const movedItem: PosOrderItem = {
      ...item,
      clientItemId: this.uid(),
      quantity: splitQty,
    };
    newOrder.items = [movedItem];

    this.patchOrder(sourceOrder.clientOrderId, (o) => ({
      ...o,
      items:
        splitQty === item.quantity
          ? o.items.filter((i) => i.clientItemId !== clientItemId)
          : o.items.map((i) =>
            i.clientItemId === clientItemId ? { ...i, quantity: i.quantity - splitQty } : i
          ),
    }));

    this.orders.update((list) => [newOrder, ...list]);
    this.activeOrderId.set(newOrder.clientOrderId);
    this.notify(`Đã tách ${splitQty}x "${item.productName}" sang bill mới ${newOrder.orderCode} (không bắn lại KDS).`);
  }

  applyVoucher(code: string) {
    const order = this.activeOrder();
    if (!order) return;
    const clean = code.trim().toUpperCase();
    if (!clean) {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        voucherCode: null,
        voucherDiscount: 0,
        manualDiscountPercent: 0,
      }));
      this.notify('Đã bỏ áp dụng mã giảm giá.', 'info');
      return;
    }
    if (!this.isOnline()) {
      this.notify('Đang Offline — Tạm khóa áp dụng mã giảm giá.', 'warning');
      return;
    }
    const found = this.availableVouchers().find((v) => v.code === clean);
    if (!found) {
      this.notify(`Mã "${clean}" không tồn tại hoặc đã hết hạn.`, 'error');
      return;
    }
    const subTotal = this.computeBillTotals(order).subTotal;
    if (subTotal < found.minOrderAmount) {
      this.notify(
        `Mã ${found.code} yêu cầu đơn tối thiểu ${this.fmt(found.minOrderAmount)} (hiện tại ${this.fmt(subTotal)}).`,
        'warning'
      );
      return;
    }
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      voucherCode: found.code,
      voucherDiscount: found.discountAmount,
      manualDiscountPercent: 0,
    }));
    this.notify(`Áp dụng mã ${found.code} (−${this.fmt(found.discountAmount)}).`, 'success');
  }

  selectLoyaltyCustomer(phone: string) {
    const order = this.activeOrder();
    if (!order) return;
    const clean = phone.trim();
    if (!clean) {
      this.patchOrder(order.clientOrderId, (o) => ({
        ...o,
        customerPhone: null,
        customerName: null,
        loyaltyPointsUsed: 0,
      }));
      return;
    }
    if (!this.isOnline()) {
      this.notify('Đang Offline — Tạm khóa tra cứu tài khoản CRM.', 'warning');
      return;
    }
    const member = this.crmCustomers().find((c) => c.phone === clean);
    if (!member) {
      this.notify('Không tìm thấy tài khoản khách hàng tương ứng.', 'warning');
      return;
    }
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      customerPhone: member.phone,
      customerName: member.fullName,
      loyaltyPointsUsed: 0,
    }));
    this.notify(`Đã gắn tài khoản ${member.fullName} (${member.phone}) — điểm sẽ tự tích sau khi mua.`, 'success');
  }

  applyManualOrderDiscount(percent: number, managerPin: string): boolean {
    const order = this.activeOrder();
    if (!order) return false;
    if (!this.verifyManagerPin(managerPin)) {
      this.notify('PIN Quản lý không chính xác (Demo PIN: 1234).');
      return false;
    }
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      manualDiscountPercent: Math.max(0, Math.min(50, percent)),
      voucherCode: null,
      voucherDiscount: 0,
    }));
    this.recordAudit('MANUAL_DISCOUNT', `${order.orderCode} - Giảm tay ${percent}%`, true);
    this.notify(`Đã giảm giá tay ${percent}% cho đơn ${order.orderCode}.`);
    return true;
  }

  applyLoyaltyCustomer(phone: string, pointsToUse: number) {
    const order = this.activeOrder();
    if (!order) return;
    if (!this.isOnline()) {
      this.notify('Đang Offline — Tạm khóa tra cứu điểm CRM.');
      return;
    }
    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      customerPhone: phone.trim(),
      customerName: 'Khách Thành Viên Fiin',
      loyaltyPointsUsed: Math.max(0, pointsToUse),
    }));
    this.notify(`Đã gắn SĐT ${phone} & dùng ${pointsToUse} điểm (-${this.fmt(pointsToUse * 1000)}).`);
  }
  calculateVatBreakdown(
    amount: number,
    vatRatePercent = 8,
    isPriceTaxInclusive = true
  ): { netTotal: number; vatAmount: number; grandTotal: number } {
    const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
    if (safeAmount <= 0 || vatRatePercent <= 0 || !Number.isFinite(vatRatePercent)) {
      return { netTotal: safeAmount, vatAmount: 0, grandTotal: safeAmount };
    }
    const rate = vatRatePercent / 100;
    if (isPriceTaxInclusive) {
      const netTotal = Math.round(safeAmount / (1 + rate));
      const vatAmount = safeAmount - netTotal;
      return { netTotal, vatAmount, grandTotal: safeAmount };
    } else {
      const vatAmount = Math.round(safeAmount * rate);
      return { netTotal: safeAmount, vatAmount, grandTotal: safeAmount + vatAmount };
    }
  }

  completePayment(payments: PosPaymentEntry[], shouldPrintReceipt = true) {
    const order = this.activeOrder();
    if (!order) return;
    if (this.isOnline() && order.orderType !== 'Online' && !this.serverShiftId()) {
      this.notify('Chưa có ca làm việc mở trên máy chủ — vui lòng vào tab Ca để mở ca trước khi thu tiền.', 'error');
      return;
    }
    const totals = this.computeBillTotals(order);

    const cashPortion = payments.filter((p) => p.method === 'Cash').reduce((s, p) => s + p.amount, 0);
    const qrPortion = payments.filter((p) => p.method === 'VietQR').reduce((s, p) => s + p.amount, 0);

    const allAlreadyReady =
      !this.posConfig.enableKds() ||
      (order.items.filter((i) => i.kdsStatus !== 'Voided').length > 0 &&
        order.items
          .filter((i) => i.kdsStatus !== 'Voided')
          .every((i) => i.kdsStatus === 'Ready'));

    const issuedCode = this.ensureOrderCode(order);

    this.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      orderCode: issuedCode,
      status: 'Paid',
      paymentStatus: 'Paid',
      fulfillmentStatus: allAlreadyReady ? 'Completed' : 'Preparing',
      payments,
      items: o.items.map((i) =>
        i.kdsStatus === 'Draft' ? { ...i, kdsStatus: 'Sent', isStickerPrinted: true } : i
      ),
    }));

    if (order.tableId && allAlreadyReady) {
      this.releaseTable(order.tableId);
    }

    // Tự động tích điểm thưởng cho tài khoản CRM đã gắn (1 điểm / 10.000đ)
    if (order.customerPhone) {
      const earnedPoints = Math.floor(totals.finalTotal / 10000);
      if (earnedPoints > 0) {
        this.crmCustomers.update((list) =>
          list.map((c) =>
            c.phone === order.customerPhone ? { ...c, points: c.points + earnedPoints } : c
          )
        );
      }
    }

    // Chỉ cộng vào doanh thu ca ngay nếu món đã giao xong (allAlreadyReady); nếu chưa thì chờ Xác nhận giao món
    if (allAlreadyReady) {
      this.shift.update((s) => ({
        ...s,
        cashSales: s.cashSales + cashPortion,
        vietQrSales: s.vietQrSales + qrPortion,
      }));
    }

    const buildCheckoutPayload = (): PosCheckoutApiRequest => {
      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const idempotencyId = uuidRe.test(order.clientOrderId)
        ? order.clientOrderId
        : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined);
      const matchedCustomer = order.customerPhone
        ? this.crmCustomers().find((c) => c.phone === order.customerPhone)
        : undefined;
      return {
        shiftId: this.serverShiftId() ?? 0,
        orderType: order.orderType,
        diningTableId: order.tableId,
        customerId: matchedCustomer?.customerId ?? null,
        voucherCode: order.voucherCode,
        subTotal: totals.subTotal,
        discountAmount: totals.lineDiscountTotal + totals.orderDiscountTotal + totals.loyaltyDiscount,
        roundingAmount: totals.roundingAmount,
        totalAmount: totals.finalTotal,
        cashAmount: cashPortion,
        vietQrAmount: qrPortion,
        clientOrderId: idempotencyId,
        items: order.items
          .filter((i) => i.kdsStatus !== 'Voided')
          .map((i) => {
            const toppingExtra = (i.toppings ?? []).reduce(
              (s, t) => s + (t.unitPrice || 0) * (t.quantity || 1),
              0,
            );
            return {
              variantId: i.variantId,
              productName: i.productName,
              sizeName: i.sizeName,
              unitPrice: i.unitPrice + toppingExtra,
              quantity: i.quantity,
              totalPrice: this.calcLineTotal(i),
              icePercent: i.icePercent >= 0 ? i.icePercent : 0,
              sugarPercent: i.sugarPercent,
              notes: i.notes,
            };
          }),
      };
    };

    const paymentMethodLabel =
      cashPortion > 0 && qrPortion > 0
        ? `Tiền mặt (${this.fmt(cashPortion)}) + VietQR (${this.fmt(qrPortion)})`
        : qrPortion > 0
          ? 'Chuyển khoản VietQR'
          : 'Tiền mặt';
    const activeItems = order.items.filter((i) => i.kdsStatus !== 'Voided');
    const earnedPoints = order.customerPhone ? Math.floor(totals.finalTotal / 10000) : 0;
    const vatBreakdown = this.calculateVatBreakdown(totals.finalTotal, 8, true);

    const buildReceiptPreview = (
      code: string,
      eInvoiceNo?: string,
      lookupCode?: string,
    ): PosPrintPreview => ({
      title: 'HÓA ĐƠN THANH TOÁN',
      type: 'RECEIPT',
      orderCode: code,
      tableName: order.tableName ?? 'Mang về',
      createdAt: this.nowTime(),
      cashierName: this.shift().cashierName,
      customerName: order.customerName ?? undefined,
      earnedPoints: earnedPoints > 0 ? earnedPoints : undefined,
      voucherCode: order.voucherCode ?? undefined,
      paymentMethodLabel,
      storeTaxCode: '0316891975',
      netTotal: vatBreakdown.netTotal,
      vatAmount: vatBreakdown.vatAmount,
      vatRate: 8,
      eInvoiceNo: eInvoiceNo || `1C26TFC-${code}`,
      lookupCode: lookupCode || `FNC-${code}`,
      items: this.buildReceiptItems(activeItems),
      lines: activeItems.map((i) => `${i.quantity}x ${i.productName} (${i.sizeName}) — ${this.fmt(this.calcLineTotal(i))}`),
      totals,
    });

    if (!this.isOnline()) {
      if (order.orderType !== 'Online') {
        this.enqueueOfflineOrder(buildCheckoutPayload());
      }
      if (shouldPrintReceipt) {
        this.printPreview.set(buildReceiptPreview(issuedCode));
      }
    } else if (order.orderType === 'Online' && order.serverOrderId && order.serverOrderId > 0) {
      // Đơn đặt từ Website đã tồn tại trong dbo.Orders -> gọi respondOnlineOrder('PayAndComplete') thay vì checkoutOrder mới (tránh trùng đơn & lỗi FK variantId)
      const srvOnlineId = order.serverOrderId;
      this.posApi.respondOnlineOrder(srvOnlineId, 'PayAndComplete').subscribe({
        next: () => {
          this.onlineOrders.update((list) =>
            list.map((o) => (o.orderId === srvOnlineId ? { ...o, status: 'Completed', paymentStatus: 'Paid' } : o))
          );
        },
        error: (err) => {
          this.notify(err?.error?.message || 'Lỗi xác nhận thanh toán đơn Online lên máy chủ.', 'error');
        },
      });
      if (shouldPrintReceipt) {
        this.printPreview.set(buildReceiptPreview(issuedCode));
      }
    } else if (this.serverShiftId()) {
      const payload = buildCheckoutPayload();
      this.posApi
        .checkoutOrder(payload)
        .subscribe({
          next: (res) => {
            const srvId = res?.data?.orderId;
            const serverCode = res?.data?.orderCode || issuedCode;
            if (srvId && srvId > 0) {
              this.patchOrder(order.clientOrderId, (o) => ({
                ...o,
                serverOrderId: srvId,
                orderCode: serverCode,
              }));
              if (allAlreadyReady) {
                this.posApi.completeHandoff(srvId).subscribe({
                  error: () => { /* non-blocking */ },
                });
              } else {
                this.syncKdsQueueFromServer(true);
              }
            }
            if (shouldPrintReceipt) {
              this.printPreview.set(
                buildReceiptPreview(serverCode, res?.data?.invoiceNumber, res?.data?.lookupCode),
              );
            }
          },
          error: (err) => {
            if (err?.status === 0) {
              this.isOnline.set(false);
              this.enqueueOfflineOrder(payload);
              this.notify('Mất kết nối — đơn đã lưu hàng đợi Offline và sẽ tự đồng bộ khi có mạng.', 'warning');
              if (shouldPrintReceipt) {
                this.printPreview.set(buildReceiptPreview(issuedCode));
              }
              return;
            }
            this.notify(err?.error?.message || 'Lỗi đồng bộ đơn hàng lên máy chủ.', 'error');
          },
        });
    } else {
      if (!allAlreadyReady && this.posConfig.enableKds() && this.posConfig.enableAutoKdsSimulation()) {
        const updatedOrder = this.orders().find((o) => o.clientOrderId === order.clientOrderId);
        if (updatedOrder) this.scheduleAutoKdsIfEnabled(updatedOrder);
      }
      if (shouldPrintReceipt) {
        this.printPreview.set(buildReceiptPreview(issuedCode));
      }
    }

    this.activeOrderId.set(null);

    // Tự động đẩy đơn nháp (Giữ tạm) cũ nhất lên xử lý tiếp; nếu không có thì mở sẵn đơn trống mới
    const queuedHeld = this.heldOrders();
    if (queuedHeld.length > 0) {
      const nextHeld = queuedHeld[queuedHeld.length - 1];
      this.patchOrder(nextHeld.clientOrderId, (o) => ({ ...o, status: 'Open' }));
      this.activeOrderId.set(nextHeld.clientOrderId);
      this.notify(
        `Thanh toán xong ${issuedCode} → Đã đẩy ${nextHeld.draftLabel || 'đơn nháp'} lên quầy.`,
        'success'
      );
    } else {
      this.ensureActiveDraftOrder();
      this.notify(`Thanh toán thành công ${issuedCode} (${this.fmt(totals.finalTotal)})`, 'success');
    }
  }

  approveOnlineOrder(onlineOrderId: number) {
    if (!this.isOnline()) {
      this.notify('Đang Offline — Không thể duyệt Đơn Online.');
      return;
    }
    const target = this.onlineOrders().find((o) => o.orderId === onlineOrderId);
    if (!target || target.status === 'Approved') return;

    this.posApi.respondOnlineOrder(onlineOrderId, 'Approve').subscribe({
      next: () => {
        this.onlineOrders.update((list) =>
          list.map((o) => (o.orderId === onlineOrderId ? { ...o, status: 'Approved' } : o))
        );

        const kdsOrder = this.createEmptyOrder('Online', null, `Online #${target.orderCode}`);
        kdsOrder.serverOrderId = target.orderId;
        kdsOrder.orderCode = target.orderCode;
        kdsOrder.paymentStatus = target.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid';
        if (target.paymentStatus === 'Paid') {
          kdsOrder.payments = [
            {
              method: 'VietQR',
              amount: target.totalAmount,
              verificationMode: 'Auto',
              referenceCode: `VQR-${target.orderCode}`,
              paidAt: this.nowTime(),
            },
          ];
        }
        kdsOrder.fulfillmentStatus = 'Preparing';
        kdsOrder.customerName = target.customerName;
        kdsOrder.customerPhone = target.customerPhone;
        const fallbackProduct = this.products()[0];
        const fallbackVariantId = fallbackProduct?.variants[0]?.variantId ?? 49;
        kdsOrder.items = target.itemsSummary.map((summary) => ({
          clientItemId: this.uid(),
          productId: fallbackProduct?.productId ?? 47,
          variantId: fallbackVariantId,
          productName: summary,
          sizeName: 'Online',
          isPerishable: true,
          unitPrice: Math.round(target.totalAmount / Math.max(1, target.itemsSummary.length)),
          quantity: 1,
          icePercent: 100,
          sugarPercent: 100,
          toppings: [],
          lineDiscountPercent: 0,
          notes: target.channel,
          kdsStatus: 'Sent',
          isStickerPrinted: true,
        }));

        this.orders.update((list) => [kdsOrder, ...list]);
        this.notify(`Đã duyệt đơn ${target.orderCode} → Đồng bộ lên Web & đẩy sang KDS!`, 'success');
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Không thể duyệt đơn Online.', 'error');
      },
    });
  }

  startDeliveryOnlineOrder(onlineOrderId: number, distanceKm = 2.5) {
    if (!this.isOnline()) {
      this.notify('Đang Offline — Không thể chuyển trạng thái giao hàng.');
      return;
    }
    const target = this.onlineOrders().find((o) => o.orderId === onlineOrderId);
    if (!target) return;

    this.posApi.respondOnlineOrder(onlineOrderId, 'StartDelivery', undefined, distanceKm).subscribe({
      next: () => {
        this.onlineOrders.update((list) =>
          list.map((o) => (o.orderId === onlineOrderId ? { ...o, status: 'Delivering' } : o))
        );
        this.notify(`Đơn ${target.orderCode} đã bàn giao shipper (ước tính ~${distanceKm} km)!`, 'success');
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Không thể bắt đầu giao đơn Online.', 'error');
      },
    });
  }

  completeOnlineOrderPayment(onlineOrderId: number) {
    if (!this.isOnline()) {
      this.notify('Đang Offline — Không thể xác nhận thanh toán đơn Online.');
      return;
    }
    const target = this.onlineOrders().find((o) => o.orderId === onlineOrderId);
    if (!target) return;

    this.posApi.respondOnlineOrder(onlineOrderId, 'PayAndComplete').subscribe({
      next: () => {
        const wasAlreadyPaid = target.paymentStatus === 'Paid';
        this.onlineOrders.update((list) =>
          list.map((o) =>
            o.orderId === onlineOrderId
              ? { ...o, status: 'Completed', paymentStatus: 'Paid' }
              : o
          )
        );
        // Đóng luôn thẻ KDS tương ứng nếu đang mở & cộng doanh thu ca
        const matchedKds = this.orders().find((o) => o.serverOrderId === onlineOrderId);
        if (matchedKds && matchedKds.fulfillmentStatus !== 'Completed') {
          this.patchOrder(matchedKds.clientOrderId, (o) => ({
            ...o,
            paymentStatus: 'Paid',
            fulfillmentStatus: 'Completed',
            items: o.items.map((i) => (i.kdsStatus !== 'Voided' ? { ...i, kdsStatus: 'Ready' } : i)),
          }));
        }
        this.shift.update((s) => ({
          ...s,
          cashSales: s.cashSales + (wasAlreadyPaid ? 0 : target.totalAmount),
          vietQrSales: s.vietQrSales + (wasAlreadyPaid ? target.totalAmount : 0),
        }));
        this.notify(
          `Đã hoàn tất đơn ${target.orderCode} (${this.fmt(target.totalAmount)}) — Đã chốt Doanh thu & đồng bộ về Web!`,
          'success'
        );
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Không thể xác nhận thanh toán đơn Online.', 'error');
      },
    });
  }

  rejectOnlineOrder(onlineOrderId: number, reason: string) {
    const target = this.onlineOrders().find((o) => o.orderId === onlineOrderId);
    if (!target || target.status !== 'Pending') return;
    const cleanReason = reason.trim() || 'Quán từ chối đơn';

    this.posApi.respondOnlineOrder(onlineOrderId, 'Reject', cleanReason).subscribe({
      next: () => {
        this.onlineOrders.update((list) =>
          list.map((o) =>
            o.orderId === onlineOrderId ? { ...o, status: 'Rejected', rejectReason: cleanReason } : o
          )
        );
        this.syncBootstrapFromServer();
        this.notify(`Đã từ chối đơn ${target.orderCode} & tự động hoàn nguyên liệu về kho!`, 'info');
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Không thể từ chối đơn Online.', 'error');
      },
    });
  }

  loadOnlineOrdersFromServer(): void {
    this.posApi.getOnlineOrders().subscribe({
      next: (res) => {
        const rows = res?.data ?? [];
        this.onlineOrders.set(
          rows.map((r) => {
            const rawStatus = String(r['orderStatus'] ?? 'Pending');
            const mappedStatus: 'Pending' | 'Approved' | 'Delivering' | 'Completed' | 'Rejected' =
              rawStatus === 'Cancelled'
                ? 'Rejected'
                : rawStatus === 'Completed'
                  ? 'Completed'
                  : rawStatus === 'Delivering'
                    ? 'Delivering'
                    : rawStatus === 'Pending' || rawStatus === 'Confirmed'
                      ? 'Pending'
                      : 'Approved';
            const rawSummary = String(r['itemsSummary'] ?? '');
            const itemsSummary = rawSummary ? rawSummary.split(' || ').filter(Boolean) : ['Đơn hàng Web'];
            const rawType = String(r['orderType'] ?? 'OnlineDelivery');
            const channel: 'Web FiinCoffee' | 'Mang về đặt trước' =
              rawType === 'OnlinePickUp' || rawType === 'TakeAway' ? 'Mang về đặt trước' : 'Web FiinCoffee';
            const createdRaw = String(r['createdAt'] ?? '');
            const createdAt = createdRaw.length >= 16 ? createdRaw.slice(11, 16) : this.nowTime();
            return {
              orderId: Number(r['orderId']),
              orderCode: String(r['orderCode'] ?? ''),
              channel,
              customerName: String(r['customerName'] ?? 'Khách đặt Web'),
              customerPhone: String(r['customerPhone'] ?? ''),
              itemsSummary,
              totalAmount: Number(r['totalAmount'] ?? 0),
              paymentStatus: String(r['paymentStatus'] ?? 'Unpaid') === 'Paid' ? ('Paid' as const) : ('COD' as const),
              status: mappedStatus,
              rejectReason: r['cancelReason'] ? String(r['cancelReason']) : undefined,
              createdAt,
            };
          })
        );
      },
      error: () => { /* keep existing */ },
    });
  }

  advanceKdsItem(clientOrderId: string, clientItemId: string, nextStatus: KdsItemStatus) {
    const before = this.orders().find((o) => o.clientOrderId === clientOrderId);
    const targetItem = before?.items.find((i) => i.clientItemId === clientItemId);

    this.patchOrder(clientOrderId, (o) => {
      const updatedItems = o.items.map((i) =>
        i.clientItemId === clientItemId ? { ...i, kdsStatus: nextStatus } : i
      );
      const activeItems = updatedItems.filter((i) => i.kdsStatus !== 'Voided');
      const allReady = activeItems.length > 0 && activeItems.every((i) => i.kdsStatus === 'Ready');
      return {
        ...o,
        items: updatedItems,
        fulfillmentStatus: allReady ? 'Ready' : 'Preparing',
      };
    });

    if (
      before?.serverOrderId &&
      before.serverOrderId > 0 &&
      this.isOnline() &&
      (nextStatus === 'Sent' || nextStatus === 'Preparing' || nextStatus === 'Ready')
    ) {
      this.posApi
        .updateKdsStatus(before.serverOrderId, nextStatus, targetItem?.serverItemId ?? null)
        .subscribe({
          error: () => {
            /* giữ trạng thái local và chờ lần đồng bộ kế tiếp */
          },
        });
    }
  }

  markOrderKdsStatus(clientOrderId: string, nextStatus: 'Preparing' | 'Ready', silent = false): void {
    const target = this.orders().find((o) => o.clientOrderId === clientOrderId);
    if (!target) return;

    this.clearAutoKdsTimers(target.serverOrderId ? `srv-${target.serverOrderId}` : target.clientOrderId);

    this.patchOrder(clientOrderId, (o) => ({
      ...o,
      fulfillmentStatus: nextStatus === 'Ready' ? 'Ready' : 'Preparing',
      items: o.items.map((i) =>
        i.kdsStatus !== 'Voided' && i.kdsStatus !== 'Draft' ? { ...i, kdsStatus: nextStatus } : i
      ),
    }));

    if (target.serverOrderId && target.serverOrderId > 0 && this.isOnline()) {
      this.posApi.updateKdsStatus(target.serverOrderId, nextStatus, null).subscribe({
        error: () => {
          /* non-blocking */
        },
      });
    }

    if (!silent) {
      this.notify(
        nextStatus === 'Ready'
          ? `KDS đã pha xong đơn ${target.orderCode} — sẵn sàng giao khách.`
          : `Đã hoàn tác đơn ${target.orderCode} về trạng thái Đang pha.`,
        'info',
      );
    }
  }

  syncKdsQueueFromServer(silent = true): void {
    if (!this.isOnline() || this.isFetchingKdsQueue || !this.boundTerminal()) return;
    if (!this.posConfig.enableKds()) return;

    this.isFetchingKdsQueue = true;
    this.posApi.getKdsQueue().subscribe({
      next: (res) => {
        this.isFetchingKdsQueue = false;
        const rows = res?.data ?? [];
        this.mergeServerKdsOrders(rows);
      },
      error: () => {
        this.isFetchingKdsQueue = false;
        if (!silent) {
          this.notify('Không thể tải hàng chờ KDS từ máy chủ.', 'warning');
        }
      },
    });
  }

  private mergeServerKdsOrders(rows: PosKdsQueueOrderApiDto[]): void {
    const serverById = new Map<number, PosKdsQueueOrderApiDto>();
    for (const r of rows) serverById.set(r.orderId, r);

    let hasNewPendingOrder = false;
    if (this.hasInitialKdsSync) {
      for (const r of rows) {
        if (!this.knownKdsOrderIds.has(r.orderId) && r.orderStatus !== 'Ready') {
          hasNewPendingOrder = true;
          break;
        }
      }
    }
    this.knownKdsOrderIds = new Set(rows.map((r) => r.orderId));
    this.hasInitialKdsSync = true;

    const existing = this.orders();
    const matchedServerIds = new Set<number>();
    const merged: PosOrder[] = [];

    for (const local of existing) {
      if (local.serverOrderId && local.serverOrderId > 0) {
        const srv = serverById.get(local.serverOrderId);
        if (srv) {
          matchedServerIds.add(srv.orderId);
          merged.push(this.mapServerKdsOrder(srv, local));
          continue;
        }
        // Đơn trước đó đang Preparing/Ready trên server nhưng nay không còn trong queue -> máy khác đã giao hoặc hủy
        if (local.fulfillmentStatus === 'Preparing' || local.fulfillmentStatus === 'Ready') {
          this.clearAutoKdsTimers(`srv-${local.serverOrderId}`);
          if (local.tableId) this.releaseTable(local.tableId);
          merged.push({
            ...local,
            fulfillmentStatus: 'Completed',
            items: local.items.map((i) => (i.kdsStatus !== 'Voided' ? { ...i, kdsStatus: 'Ready' } : i)),
          });
          continue;
        }
      }
      merged.push(local);
    }

    for (const srv of rows) {
      if (!matchedServerIds.has(srv.orderId)) {
        merged.push(this.mapServerKdsOrder(srv));
      }
    }

    this.orders.set(merged);

    if (hasNewPendingOrder) {
      this.playKdsChime();
    }

    if (this.posConfig.enableKds() && this.posConfig.enableAutoKdsSimulation()) {
      for (const o of merged) {
        if (o.fulfillmentStatus === 'Preparing') {
          this.scheduleAutoKdsIfEnabled(o);
        }
      }
    } else {
      this.clearAllAutoKdsTimers();
    }
  }

  private mapServerKdsOrder(srv: PosKdsQueueOrderApiDto, existing?: PosOrder): PosOrder {
    const orderType: PosServiceMode =
      srv.orderType === 'DineIn'
        ? 'DineIn'
        : srv.orderType === 'Online' || srv.orderType === 'OnlineDelivery' || srv.orderType === 'OnlinePickUp'
          ? 'Online'
          : 'TakeAway';

    const createdMs = Date.parse(srv.createdAt);
    const createdDate = Number.isFinite(createdMs) ? new Date(createdMs) : new Date();
    const createdHHMM = createdDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

    const payments: PosPaymentEntry[] = [];
    if (srv.cashAmount > 0) {
      payments.push({ method: 'Cash', amount: srv.cashAmount, verificationMode: 'Manual', paidAt: createdHHMM });
    }
    if (srv.vietQrAmount > 0) {
      payments.push({ method: 'VietQR', amount: srv.vietQrAmount, verificationMode: 'Auto', paidAt: createdHHMM });
    }
    if (payments.length === 0 && srv.paymentStatus === 'Paid' && srv.totalAmount > 0) {
      payments.push({ method: 'Cash', amount: srv.totalAmount, verificationMode: 'Manual', paidAt: createdHHMM });
    }

    const mappedItems: PosOrderItem[] = srv.items.map((it) => {
      const kdsStatus: KdsItemStatus =
        it.kdsStatus === 'Preparing' || it.kdsStatus === 'Ready' || it.kdsStatus === 'Voided'
          ? it.kdsStatus
          : 'Sent';
      return {
        clientItemId: `srv-item-${it.orderItemId}`,
        serverItemId: it.orderItemId,
        productId: it.productId,
        variantId: it.variantId,
        productName: it.productName,
        sizeName: it.sizeName,
        isPerishable: true,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        icePercent: it.icePercent,
        sugarPercent: it.sugarPercent,
        toppings: [],
        lineDiscountPercent: 0,
        notes: it.notes || '',
        kdsStatus,
        isStickerPrinted: it.isStickerPrinted,
        voidReason: it.voidReason ?? undefined,
      };
    });

    return {
      clientOrderId: existing?.clientOrderId ?? `srv-${srv.orderId}`,
      serverOrderId: srv.orderId,
      orderCode: srv.orderCode,
      draftLabel: existing?.draftLabel,
      orderType,
      tableId: srv.diningTableId,
      tableName: srv.tableName || (orderType === 'Online' ? `Online #${srv.orderCode}` : 'Mang về'),
      openedAtMs: Number.isFinite(createdMs) ? createdMs : existing?.openedAtMs ?? Date.now(),
      status: srv.paymentStatus === 'Paid' ? 'Paid' : 'Open',
      paymentStatus: srv.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
      fulfillmentStatus: srv.orderStatus === 'Ready' ? 'Ready' : 'Preparing',
      items: mappedItems.length > 0 ? mappedItems : existing?.items ?? [],
      voucherCode: srv.voucherCode,
      voucherDiscount: srv.discountAmount,
      manualDiscountPercent: existing?.manualDiscountPercent ?? 0,
      loyaltyPointsUsed: existing?.loyaltyPointsUsed ?? 0,
      customerPhone: srv.customerPhone,
      customerName: srv.customerName,
      payments: payments.length > 0 ? payments : existing?.payments ?? [],
      createdAt: createdHHMM,
      kdsAlertBanner: existing?.kdsAlertBanner,
    };
  }

  private scheduleAutoKdsIfEnabled(order: PosOrder): void {
    if (!this.posConfig.enableKds() || !this.posConfig.enableAutoKdsSimulation()) return;
    if (order.fulfillmentStatus !== 'Preparing') return;

    const key = order.serverOrderId ? `srv-${order.serverOrderId}` : order.clientOrderId;
    if (this.autoKdsTimers.has(key)) return;

    const itemCount = Math.max(1, order.items.filter((i) => i.kdsStatus !== 'Voided').length);
    const prepDelayMs = 2500;
    const readyDelayMs = prepDelayMs + Math.min(9000, 3500 + itemCount * 1500);

    const t1 = setTimeout(() => {
      if (!this.posConfig.enableAutoKdsSimulation()) return;
      const cur = this.orders().find(
        (o) => (order.serverOrderId ? o.serverOrderId === order.serverOrderId : o.clientOrderId === order.clientOrderId),
      );
      if (!cur || cur.fulfillmentStatus !== 'Preparing') return;
      const hasSent = cur.items.some((i) => i.kdsStatus === 'Sent');
      if (hasSent) {
        this.markOrderKdsStatus(cur.clientOrderId, 'Preparing', true);
      }
    }, prepDelayMs);

    const t2 = setTimeout(() => {
      this.autoKdsTimers.delete(key);
      if (!this.posConfig.enableAutoKdsSimulation()) return;
      const cur = this.orders().find(
        (o) => (order.serverOrderId ? o.serverOrderId === order.serverOrderId : o.clientOrderId === order.clientOrderId),
      );
      if (!cur || cur.fulfillmentStatus !== 'Preparing') return;
      this.markOrderKdsStatus(cur.clientOrderId, 'Ready', true);
      this.notify(`Barista (giả lập) đã pha xong đơn ${cur.orderCode} — sẵn sàng giao khách!`, 'success');
    }, readyDelayMs);

    this.autoKdsTimers.set(key, [t1, t2]);
  }

  private clearAutoKdsTimers(key: string): void {
    const timers = this.autoKdsTimers.get(key);
    if (!timers) return;
    for (const t of timers) clearTimeout(t);
    this.autoKdsTimers.delete(key);
  }

  private clearAllAutoKdsTimers(): void {
    for (const timers of this.autoKdsTimers.values()) {
      for (const t of timers) clearTimeout(t);
    }
    this.autoKdsTimers.clear();
  }

  private playKdsChime(): void {
    try {
      const AudioCtx =
        (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1175, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // Trình duyệt có thể chặn autoplay audio trước khi người dùng tương tác
    }
  }

  completeOrderHandoff(clientOrderId: string): boolean {
    const order = this.orders().find((o) => o.clientOrderId === clientOrderId);
    if (!order) return false;
    if (order.paymentStatus !== 'Paid') {
      this.notify(
        `Đơn ${order.orderCode} chưa thu tiền — vui lòng thu tiền trước khi Xác nhận giao món.`,
        'warning'
      );
      return false;
    }
    if (!this.canHandoffOrder(order)) {
      this.notify(
        `Đơn ${order.orderCode} đang được pha chế tại KDS — vui lòng chờ Barista bấm xong trước khi giao món.`,
        'warning'
      );
      return false;
    }
    if (order.fulfillmentStatus === 'Completed') return true;

    const cashPortion = order.payments
      .filter((p) => p.method === 'Cash')
      .reduce((s, p) => s + p.amount, 0);
    const qrPortion = order.payments
      .filter((p) => p.method === 'VietQR')
      .reduce((s, p) => s + p.amount, 0);

    this.patchOrder(clientOrderId, (o) => ({
      ...o,
      fulfillmentStatus: 'Completed',
      items: o.items.map((i) => (i.kdsStatus !== 'Voided' ? { ...i, kdsStatus: 'Ready' } : i)),
    }));
    if (order.tableId) {
      this.releaseTable(order.tableId);
    }
    this.shift.update((s) => ({
      ...s,
      cashSales: s.cashSales + cashPortion,
      vietQrSales: s.vietQrSales + qrPortion,
    }));

    // Đồng bộ trạng thái Hoàn tất (Completed) xuống Database để Web & Doanh thu ERP cập nhật ngay
    if (order.serverOrderId && order.serverOrderId > 0) {
      if (order.orderType === 'Online') {
        const srvId = order.serverOrderId;
        this.posApi.respondOnlineOrder(srvId, 'PayAndComplete').subscribe({
          next: () => {
            this.onlineOrders.update((list) =>
              list.map((o) => (o.orderId === srvId ? { ...o, status: 'Completed', paymentStatus: 'Paid' } : o))
            );
          },
          error: (err) => {
            this.notify(err?.error?.message || 'Lỗi đồng bộ hoàn tất đơn Online lên máy chủ.', 'error');
          },
        });
      } else {
        this.posApi.completeHandoff(order.serverOrderId).subscribe({
          error: (err) => {
            this.notify(err?.error?.message || 'Lỗi đồng bộ giao món lên máy chủ.', 'error');
          },
        });
      }
    }

    this.notify(
      `Đã giao món đơn ${order.orderCode} → Chốt vào Doanh thu (${this.fmt(this.computeBillTotals(order).finalTotal)}).`
    );
    return true;
  }

  refundOrCancelOrder(clientOrderId: string, reason: string) {
    const order = this.orders().find((o) => o.clientOrderId === clientOrderId);
    if (!order) return;

    const wasSettled = order.fulfillmentStatus === 'Completed' && order.paymentStatus === 'Paid';
    const wasPaid = order.paymentStatus === 'Paid';
    if (order.tableId) this.releaseTable(order.tableId);

    if (wasSettled) {
      const cashPortion = order.payments
        .filter((p) => p.method === 'Cash')
        .reduce((s, p) => s + p.amount, 0);
      const qrPortion = order.payments
        .filter((p) => p.method === 'VietQR')
        .reduce((s, p) => s + p.amount, 0);
      this.shift.update((s) => ({
        ...s,
        cashSales: Math.max(0, s.cashSales - cashPortion),
        vietQrSales: Math.max(0, s.vietQrSales - qrPortion),
      }));
    }

    const cleanReason = reason.trim() || 'Khách hủy / phản hồi món';
    this.patchOrder(clientOrderId, (o) => ({
      ...o,
      status: wasPaid ? 'Refunded' : 'Voided',
      paymentStatus: wasPaid ? 'Refunded' : o.paymentStatus,
      fulfillmentStatus: 'Cancelled',
      kdsAlertBanner: `${wasPaid ? 'HOÀN TIỀN' : 'HỦY ĐƠN'}: ${cleanReason}`,
    }));

    if (this.activeOrderId() === clientOrderId) {
      this.activeOrderId.set(null);
      this.ensureActiveDraftOrder();
    }
    this.recordAudit(wasPaid ? 'ORDER_REFUND' : 'ORDER_CANCEL', `${order.orderCode} - ${cleanReason}`, true);
    this.notify(`Đã chuyển ${order.orderCode} sang Hoàn/Hủy (${cleanReason}).`);
  }

  toggleSoldOut(productId: number) {
    this.products.update((list) =>
      list.map((p) => (p.productId === productId ? { ...p, isSoldOut: !p.isSoldOut } : p))
    );
  }

  recordWaste(productName: string, quantity: number, reason: string) {
    this.wasteLogs.update((list) => [
      { id: this.uid(), productName, quantity, reason, createdAt: this.nowTime() },
      ...list,
    ]);
    if (this.isOnline()) {
      const matched = this.products().find(
        (p) => p.productName.toLowerCase() === productName.trim().toLowerCase(),
      );
      const clientWasteId =
        typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined;
      this.posApi
        .recordWaste({
          shiftId: this.serverShiftId(),
          productId: matched?.productId ?? null,
          variantId: matched?.variants?.[0]?.variantId ?? null,
          quantity,
          reason: `${productName}: ${reason}`,
          clientWasteId,
        })
        .subscribe({
          error: (err) => {
            this.notify(err?.error?.message || 'Lỗi đồng bộ phiếu hủy hàng lên máy chủ.', 'error');
          },
        });
    }
  }

  recordAudit(actionType: string, reason: string, approvedByManager: boolean) {
    this.auditLogs.update((list) => [
      { id: this.uid(), actionType, reason, approvedByManager, createdAt: this.nowTime() },
      ...list,
    ]);
  }

  addCashDrawerTx(type: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN', amount: number, reason: string, pin?: string): boolean {
    if (type === 'NO_SALE_OPEN' && !this.verifyManagerPin(pin ?? '')) {
      this.notify('Mở két không bán hàng yêu cầu PIN Quản lý (Demo PIN: 1234).');
      return false;
    }
    this.shift.update((s) => ({
      ...s,
      cashTransactions: [
        { id: this.uid(), type, amount, reason, createdAt: this.nowTime() },
        ...s.cashTransactions,
      ],
    }));
    const shiftId = this.serverShiftId();
    if (this.isOnline() && shiftId) {
      const clientTxId =
        typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined;
      this.posApi
        .addCashDrawerTx({
          shiftId,
          txType: type,
          amount: type === 'NO_SALE_OPEN' ? 0 : amount,
          reason,
          clientTxId,
        })
        .subscribe({
          error: (err) => {
            this.notify(err?.error?.message || 'Lỗi lưu phiếu quỹ két lên máy chủ.', 'error');
          },
        });
    }
    if (type === 'NO_SALE_OPEN') {
      this.recordAudit('NO_SALE_DRAWER', reason, true);
      this.notify('Đã gửi xung bung két tiền (No-Sale) & ghi Audit Log.');
    } else {
      this.notify(`Đã lập phiếu ${type === 'CASH_IN' ? 'Thu' : 'Chi'} ${this.fmt(amount)} & bung két.`);
    }
    return true;
  }

  applyPinLogin(session: PosPinLoginApiResponse): PosStaffMember {
    const parts = session.fullName.trim().split(/\s+/);
    const initials =
      parts.length >= 2
        ? (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase()
        : session.fullName.slice(0, 2).toUpperCase();

    const isManager =
      session.roles.includes('Admin') ||
      session.roles.includes('StoreManager') ||
      session.permissions.includes('POS_OVERRIDE');
    const isBaristaOnly =
      session.permissions.includes('POS_KDS') &&
      !session.permissions.includes('POS_SELL') &&
      !isManager;

    const staff: PosStaffMember = {
      staffId: session.userId,
      fullName: session.fullName,
      initials,
      role: isManager ? 'Manager' : isBaristaOnly ? 'Barista' : 'Cashier',
      roleLabel: session.roles[0] || 'Nhân viên POS',
      pin: '',
      defaultRoute: session.defaultRoute === '/pos/kds' ? '/pos/kds' : '/pos/counter',
    };

    this.activeStaff.set(staff);
    this.staffPermissions.set(session.permissions);
    this.terminalLabel.set(`${session.terminalCode} · ${session.branchName}`);
    if (this.shift().isOpen) {
      this.shift.update((s) => ({ ...s, cashierName: staff.fullName }));
    }
    return staff;
  }

  hasPosPermission(code: string): boolean {
    const perms = this.staffPermissions();
    if (perms.length === 0) return true;
    return perms.includes(code) || perms.includes('POS_OVERRIDE');
  }

  toggleDemoShiftStatus() {
    this.shift.update((s) => ({ ...s, isOpen: !s.isOpen }));
  }

  openNewShift(openingFloat: number, cashierName?: string, onDone?: (ok: boolean) => void) {
    const resolvedCashier = cashierName ?? this.activeStaff().fullName;
    if (this.isOnline()) {
      this.posApi.openShift(openingFloat).subscribe({
        next: (res) => {
          const s = res?.data;
          if (!s?.shiftId) {
            this.notify('Không nhận được mã ca hợp lệ từ máy chủ.', 'error');
            onDone?.(false);
            return;
          }
          this.serverShiftId.set(s.shiftId);
          this.shift.set({
            isOpen: s.shiftStatus === 'Open',
            shiftCode: `CA-${s.shiftId}`,
            cashierName: s.cashierName || resolvedCashier,
            openedAt: this.formatServerTime(s.startTime),
            openingFloat: s.startingCash,
            cashSales: s.cashSales,
            vietQrSales: s.vietQrSales,
            cashTransactions: [],
          });
          this.ensureActiveDraftOrder();
          this.notify(`Đã mở ca #${s.shiftId} (${s.cashierName || resolvedCashier}) với tiền đầu ca ${this.fmt(s.startingCash)}.`, 'success');
          onDone?.(true);
        },
        error: (err) => {
          this.notify(err?.error?.message || 'Không thể mở ca trên máy chủ SQL.', 'error');
          onDone?.(false);
        },
      });
      return;
    }

    this.shift.set({
      isOpen: true,
      shiftCode: `CA-OFFLINE-${String(Math.floor(Math.random() * 90) + 10)}`,
      cashierName: resolvedCashier,
      openedAt: this.nowTime(),
      openingFloat,
      cashSales: 0,
      vietQrSales: 0,
      cashTransactions: [],
    });
    this.ensureActiveDraftOrder();
    this.notify(`Đang mất mạng — mở ca tạm Offline (${resolvedCashier}) với ${this.fmt(openingFloat)}.`, 'warning');
    onDone?.(true);
  }

  private formatServerTime(raw?: string | null): string {
    if (!raw) return this.nowTime();
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return this.nowTime();
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  closeShiftBlind(actualCountedCash: number): { ok: boolean; expected: number; diff: number; handoverTables: number } {
    if (this.heldOrders().length > 0) {
      this.notify(`Còn ${this.heldOrders().length} đơn Giữ tạm (Hold) — vui lòng xử lý hoặc hủy trước khi đóng ca.`);
      return { ok: false, expected: 0, diff: 0, handoverTables: 0 };
    }
    const expected = this.expectedDrawerCash();
    const diff = actualCountedCash - expected;
    const handoverTables = this.openDineInOrders().length;

    const currentShiftId = this.serverShiftId();
    if (this.isOnline() && currentShiftId) {
      this.posApi.closeShiftBlind(currentShiftId, actualCountedCash).subscribe({
        next: () => {
          this.serverShiftId.set(null);
        },
        error: (err) => {
          this.notify(err?.error?.message || 'Lỗi đồng bộ chốt ca lên máy chủ.', 'error');
        },
      });
    } else {
      this.serverShiftId.set(null);
    }

    this.shift.update((s) => ({ ...s, isOpen: false }));
    this.notify(`Đã chốt ca mù! Chênh lệch: ${this.fmt(diff)}. Chuyển giao ${handoverTables} bàn đang ngồi sang ca sau.`);
    return { ok: true, expected, diff, handoverTables };
  }

  calcLineTotal(item: PosOrderItem): number {
    const toppingsUnit = item.toppings.reduce((s, t) => s + t.unitPrice * t.quantity, 0);
    const gross = (item.unitPrice + toppingsUnit) * item.quantity;
    const discount = Math.round((gross * item.lineDiscountPercent) / 100);
    return gross - discount;
  }

  // TODO [Middle Drill]: Kiểm chứng & tinh chỉnh công thức làm tròn VND / chiết khấu khi bảo vệ đồ án.
  computeBillTotals(order: PosOrder): PosBillTotals {
    const activeItems = order.items.filter((i) => i.kdsStatus !== 'Voided');
    let subTotal = 0;
    let lineDiscountTotal = 0;

    for (const item of activeItems) {
      const toppingsUnit = item.toppings.reduce((s, t) => s + t.unitPrice * t.quantity, 0);
      const gross = (item.unitPrice + toppingsUnit) * item.quantity;
      const lineDisc = Math.round((gross * item.lineDiscountPercent) / 100);
      subTotal += gross;
      lineDiscountTotal += lineDisc;
    }

    const afterLine = subTotal - lineDiscountTotal;
    const orderDiscountTotal =
      order.voucherDiscount > 0
        ? Math.min(afterLine, order.voucherDiscount)
        : Math.round((afterLine * order.manualDiscountPercent) / 100);

    const loyaltyDiscount = Math.min(
      Math.max(0, afterLine - orderDiscountTotal),
      order.loyaltyPointsUsed * 1000
    );

    const rawTotal = Math.max(0, afterLine - orderDiscountTotal - loyaltyDiscount);
    const finalTotal = Math.floor(rawTotal / 1000) * 1000;
    const roundingAmount = rawTotal - finalTotal;
    const vatIncluded = Math.round(finalTotal - finalTotal / 1.08);

    return {
      subTotal,
      lineDiscountTotal,
      orderDiscountTotal,
      loyaltyDiscount,
      rawTotal,
      roundingAmount,
      finalTotal,
      vatIncluded,
    };
  }

  hydrateBootstrapFromOfflineCache(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(STORAGE_BOOTSTRAP_CACHE);
      if (!raw) return false;
      const data = JSON.parse(raw) as PosBootstrapApiDto;
      this.applyBootstrapPayload(data);
      return true;
    } catch {
      return false;
    }
  }

  manualSyncNow(): void {
    if (this.isSyncing()) return;
    this.isSyncing.set(true);
    this.posApi.getDeviceStatus().subscribe({
      next: (statusRes) => {
        if (statusRes?.data?.isActivated && statusRes.data.terminal) {
          const t = statusRes.data.terminal;
          this.boundTerminal.set(t);
          this.posApi.saveCachedTerminal(t);
          this.terminalLabel.set(`${t.terminalCode} · ${t.branchName}`);
        }
        this.syncBootstrapFromServer(this.boundTerminal()?.terminalCode, true);
      },
      error: () => {
        this.syncBootstrapFromServer(this.boundTerminal()?.terminalCode, true);
      },
    });
  }

  private applyBootstrapPayload(data: PosBootstrapApiDto): void {
    if (data.terminal) {
      this.terminalLabel.set(
        data.terminal.terminalCode && data.terminal.branchName
          ? `${data.terminal.terminalCode} · ${data.terminal.branchName}`
          : data.terminal.terminalName || 'Quầy 01',
      );
      if (data.terminal.branchAddress) {
        this.branchAddress.set(data.terminal.branchAddress);
      }
      this.posConfig.hydrateFromServer({
        enableFloorMap: data.terminal.enableFloorMap,
        enableKds: data.terminal.enableKds,
        allowMultiOrderPerTable: data.terminal.allowMultiOrderPerTable,
        enableAutoKdsSimulation: Boolean(data.terminal.enableAutoKdsSimulation),
      });
    }

    this.categories.set([
      { categoryId: 0, categoryName: 'Tất cả' },
      ...data.categories.map((c) => ({ categoryId: c.categoryId, categoryName: c.categoryName })),
    ]);

    this.products.set(
      data.products.map((p) => {
        const hasTrackedStock = p.variants.some((v) => v.maxSellableQty != null);
        const allOutOfStock = hasTrackedStock && p.variants.every((v) => (v.maxSellableQty ?? 0) <= 0);
        return {
          productId: p.productId,
          categoryId: p.categoryId,
          productCode: p.productCode,
          productName: p.productName,
          imageUrl: p.imageUrl ?? undefined,
          isPerishable: p.isPerishable,
          isSoldOut: allOutOfStock,
          variants: p.variants.map((v) => ({
            variantId: v.variantId,
            sizeName: v.sizeName,
            basePrice: v.basePrice,
          })),
        };
      }),
    );

    this.toppings.set(
      data.toppings.map((t) => ({
        toppingId: t.toppingId,
        toppingName: t.toppingName,
        price: t.price,
      })),
    );

    this.crmCustomers.set(
      data.customers.map((c) => ({
        customerId: c.customerId,
        phone: c.phoneNumber,
        fullName: c.fullName,
        tier: 'Thành viên',
        points: c.loyaltyPoints,
      })),
    );

    this.availableVouchers.set(
      data.vouchers.map((v) => ({
        code: v.voucherCode,
        label: `${v.voucherCode} · ${v.voucherName}`,
        discountAmount: v.discountValue,
        minOrderAmount: v.minOrderAmount,
      })),
    );

    this.areas.set(data.areas.map((a) => ({ areaId: a.areaId, areaName: a.areaName })));

    this.tables.set(
      data.tables.map((t) => ({
        tableId: t.tableId,
        areaId: t.areaId,
        tableCode: t.tableCode,
        tableName: t.tableName,
        capacity: 4,
        status: t.liveStatus,
        currentOrderId: null,
      })),
    );

    if (data.activeShift) {
      this.serverShiftId.set(data.activeShift.shiftId);
      this.shift.update((s) => ({
        ...s,
        isOpen: data.activeShift!.shiftStatus === 'Open',
        shiftCode: `CA-${data.activeShift!.shiftId}`,
        cashierName: data.activeShift!.cashierName || s.cashierName,
        openedAt: this.formatServerTime(data.activeShift!.startTime),
        openingFloat: data.activeShift!.startingCash,
        cashSales: data.activeShift!.cashSales,
        vietQrSales: data.activeShift!.vietQrSales,
      }));
      this.ensureActiveDraftOrder();
    } else {
      this.serverShiftId.set(null);
      this.shift.update((s) => ({
        ...s,
        isOpen: false,
        shiftCode: 'CHƯA MỞ CA',
        openingFloat: 0,
        cashSales: 0,
        vietQrSales: 0,
      }));
    }
  }

  syncBootstrapFromServer(terminalCode?: string, showSuccessToast = false, onComplete?: () => void): void {
    this.isSyncing.set(true);
    this.posApi.getBootstrap(terminalCode).subscribe({
      next: (res) => {
        this.isSyncing.set(false);
        const data = res?.data;
        if (!data) {
          onComplete?.();
          return;
        }

        this.isOnline.set(true);
        this.applyBootstrapPayload(data);

        const syncedIso = new Date().toISOString();
        this.lastSyncedAt.set(syncedIso);
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(STORAGE_BOOTSTRAP_CACHE, JSON.stringify(data));
            localStorage.setItem(STORAGE_LAST_SYNCED_AT, syncedIso);
          } catch {
            // ignore storage quota errors
          }
        }

        if (showSuccessToast) {
          this.notify('Đã đồng bộ thực đơn & cấu hình mới nhất từ máy chủ.', 'success');
        }
        this.loadOnlineOrdersFromServer();
        this.syncKdsQueueFromServer(true);
        this.flushOfflineOrderQueue();
        onComplete?.();
      },
      error: (err) => {
        this.isSyncing.set(false);
        if (err?.status === 0) {
          this.isOnline.set(false);
          const restored = this.hydrateBootstrapFromOfflineCache();
          if (restored && showSuccessToast) {
            this.notify('Đang mất mạng — tiếp tục sử dụng dữ liệu Offline đã lưu.', 'warning');
          }
          onComplete?.();
          return;
        }
        this.notify(
          err?.status === 401
            ? 'Phiên đăng nhập chưa xác thực — vui lòng nhập lại mã PIN nhân viên.'
            : err?.error?.message || 'Không thể tải dữ liệu POS từ máy chủ.',
          'error',
        );
        onComplete?.();
      },
    });
  }

  private readOfflineQueue(): PosCheckoutApiRequest[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_OFFLINE_QUEUE);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as PosCheckoutApiRequest[]) : [];
    } catch {
      return [];
    }
  }

  private saveOfflineQueue(items: PosCheckoutApiRequest[]): void {
    this.pendingSyncCount.set(items.length);
    if (typeof localStorage === 'undefined') return;
    try {
      if (items.length === 0) localStorage.removeItem(STORAGE_OFFLINE_QUEUE);
      else localStorage.setItem(STORAGE_OFFLINE_QUEUE, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }

  private enqueueOfflineOrder(payload: PosCheckoutApiRequest): void {
    const queue = this.readOfflineQueue();
    queue.push(payload);
    this.saveOfflineQueue(queue);
  }

  flushOfflineOrderQueue(): void {
    const shiftId = this.serverShiftId();
    if (!this.isOnline() || !shiftId) return;
    const queue = this.readOfflineQueue();
    if (queue.length === 0) return;

    const [head, ...rest] = queue;
    this.posApi.checkoutOrder({ ...head, shiftId }).subscribe({
      next: () => {
        this.saveOfflineQueue(rest);
        if (rest.length > 0) {
          this.flushOfflineOrderQueue();
        } else {
          this.failedSyncCount.set(0);
          this.notify('Đã đồng bộ toàn bộ đơn hàng Offline lên máy chủ SQL.', 'success');
          this.syncKdsQueueFromServer(true);
        }
      },
      error: () => {
        this.failedSyncCount.update((c) => c + 1);
      },
    });
  }

  fmt(amount: number): string {
    return `${amount.toLocaleString('vi-VN')}đ`;
  }

  createEmptyOrder(type: PosServiceMode, tableId: number | null, tableName: string): PosOrder {
    return {
      clientOrderId: this.uid(),
      orderCode: '',
      orderType: type,
      tableId,
      tableName,
      openedAtMs: Date.now(),
      status: 'Open',
      paymentStatus: 'Unpaid',
      fulfillmentStatus: 'Draft',
      items: [],
      voucherCode: null,
      voucherDiscount: 0,
      manualDiscountPercent: 0,
      loyaltyPointsUsed: 0,
      customerPhone: null,
      customerName: null,
      payments: [],
      createdAt: this.nowTime(),
    };
  }

  private releaseTable(tableId: number) {
    const remainingActive = this.orders().filter(
      (o) =>
        o.tableId === tableId &&
        (o.status === 'Open' ||
          o.status === 'Held' ||
          (o.status === 'Paid' &&
            o.fulfillmentStatus !== 'Completed' &&
            o.fulfillmentStatus !== 'Cancelled'))
    );
    this.tables.update((list) =>
      list.map((t) =>
        t.tableId === tableId
          ? {
              ...t,
              status: remainingActive.length > 0 ? 'Occupied' : 'Available',
              currentOrderId: remainingActive[0]?.clientOrderId ?? null,
            }
          : t
      )
    );
  }

  patchOrder(clientOrderId: string, updater: (o: PosOrder) => PosOrder) {
    this.orders.update((list) => list.map((o) => (o.clientOrderId === clientOrderId ? updater(o) : o)));
  }

  private emptyTotals(): PosBillTotals {
    return {
      subTotal: 0,
      lineDiscountTotal: 0,
      orderDiscountTotal: 0,
      loyaltyDiscount: 0,
      rawTotal: 0,
      roundingAmount: 0,
      finalTotal: 0,
      vatIncluded: 0,
    };
  }

  private uid(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  nowTime(): string {
    return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
}
