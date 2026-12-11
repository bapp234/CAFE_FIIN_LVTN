import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PosOrderItem, PosProduct } from '../../models/pos.models';
import { PosConfigService } from '../../services/pos_config.service';
import { PosStateService } from '../../services/pos_state.service';
import { PosFloorService } from '../../../modules/floor/services/pos_floor.service';
import { PosModifierModalComponent } from '../pos_modifier_modal/pos_modifier_modal';
import { PosPinVoidModalComponent } from '../pos_pin_void_modal/pos_pin_void_modal';
import { PosPaymentModalComponent } from '../pos_payment_modal/pos_payment_modal';
import { AdminButtonComponent } from '../../../../admin/shared/components/admin_button/admin_button';
import { AdminModal } from '../../../../admin/shared/components/admin_modal/admin_modal';

@Component({
  selector: 'app-pos-bill-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PosModifierModalComponent,
    PosPinVoidModalComponent,
    PosPaymentModalComponent,
    AdminButtonComponent,
    AdminModal,
  ],
  templateUrl: './pos_bill_panel.html',
  styleUrl: './pos_bill_panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosBillPanelComponent {
  readonly pos = inject(PosStateService);
  readonly config = inject(PosConfigService);
  readonly floor = inject(PosFloorService);
  private readonly router = inject(Router);

  readonly showAssignModal = signal(false);

  readonly modifierProduct = signal<PosProduct | null>(null);
  readonly editingOrderItem = signal<PosOrderItem | null>(null);
  readonly voidTargetItem = signal<PosOrderItem | null>(null);
  readonly showPaymentModal = signal(false);

  readonly tableModalMode = signal<'split' | null>(null);
  readonly splitTargetItem = signal<PosOrderItem | null>(null);
  readonly renamingOrderId = signal<string | null>(null);
  readonly expandedNoteIds = signal<Set<string>>(new Set());
  renameDraftText = '';
  splitQty = 1;

  isNoteExpanded(clientItemId: string): boolean {
    return this.expandedNoteIds().has(clientItemId);
  }

  toggleNoteExpand(clientItemId: string) {
    this.expandedNoteIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(clientItemId)) next.delete(clientItemId);
      else next.add(clientItemId);
      return next;
    });
  }

  readonly hasDraftItems = computed(() => {
    const order = this.pos.activeOrder();
    return !!order && order.items.some((i) => i.kdsStatus === 'Draft');
  });

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent) {
    if (event.key === 'F9' && !this.showPaymentModal() && this.activeItemCount() > 0) {
      event.preventDefault();
      this.openPayment();
    }
  }

  orderTabLabel(order: { draftLabel?: string; tableName: string | null; orderType: string }, idx: number): string {
    if (order.orderType === 'DineIn' && order.tableName) return order.tableName;
    return order.draftLabel || `Đơn ${idx + 1}`;
  }

  orderActiveCount(order: { items: PosOrderItem[] }): number {
    return order.items
      .filter((i) => i.kdsStatus !== 'Voided')
      .reduce((sum, i) => sum + i.quantity, 0);
  }

  startRenameTab(event: Event, orderId: string, currentLabel: string) {
    event.stopPropagation();
    this.renamingOrderId.set(orderId);
    this.renameDraftText = currentLabel;
  }

  commitRenameTab(orderId: string) {
    if (this.renamingOrderId() !== orderId) return;
    this.pos.renameOrderDraftLabel(orderId, this.renameDraftText);
    this.renamingOrderId.set(null);
  }

  closeTab(event: Event, orderId: string) {
    event.stopPropagation();
    this.pos.closeDraftOrder(orderId);
  }

  readonly activeItemCount = computed(() => {
    const order = this.pos.activeOrder();
    if (!order) return 0;
    return order.items
      .filter((i) => i.kdsStatus !== 'Voided')
      .reduce((sum, i) => sum + i.quantity, 0);
  });

  readonly tableModalTitle = computed(() =>
    this.tableModalMode() === 'split' ? 'Tách món sang bill mới' : ''
  );

  readonly tableModalSubtitle = computed(() =>
    this.tableModalMode() === 'split' ? 'Không bắn lại phiếu pha chế sang KDS' : ''
  );

  clearDraftCart() {
    const order = this.pos.activeOrder();
    if (!order) return;
    const drafts = order.items.filter((i) => i.kdsStatus === 'Draft');
    for (const item of drafts) {
      this.pos.voidOrderItem(item.clientItemId, 'Xóa giỏ');
    }
  }

  openExpandItem(item: PosOrderItem) {
    const product = this.pos.products().find((p) => p.productId === item.productId);
    if (!product) return;
    this.editingOrderItem.set(item);
    this.modifierProduct.set(product);
  }

  closeModifierModal() {
    this.modifierProduct.set(null);
    this.editingOrderItem.set(null);
  }

  onVoidClick(item: PosOrderItem) {
    const order = this.pos.activeOrder();
    if (!order) return;
    if (item.kdsStatus === 'Draft') {
      this.pos.voidOrderItem(item.clientItemId, 'Xóa nháp');
      return;
    }
    this.voidTargetItem.set(item);
  }

  openSplit(item: PosOrderItem) {
    this.splitTargetItem.set(item);
    this.splitQty = 1;
    this.tableModalMode.set('split');
  }

  confirmSplit() {
    const item = this.splitTargetItem();
    if (!item) return;
    this.pos.splitItemToNewOrder(item.clientItemId, this.splitQty);
    this.tableModalMode.set(null);
    this.splitTargetItem.set(null);
  }

  openPayment() {
    const order = this.pos.activeOrder();
    if (!order || order.items.filter((i) => i.kdsStatus !== 'Voided').length === 0) {
      this.pos.notify('Giỏ hàng chưa có món nào để thanh toán.');
      return;
    }
    this.showPaymentModal.set(true);
  }

  goToFloor() {
    void this.router.navigate(['/pos/floor']);
  }

  kdsLabel(status: string): string {
    switch (status) {
      case 'Sent':
        return 'Đã gửi Bar';
      case 'Preparing':
        return 'Đang pha';
      case 'Ready':
        return 'Đã xong';
      case 'Voided':
        return 'Đã hủy';
      default:
        return '';
    }
  }

  isDrinkItem(item: PosOrderItem): boolean {
    const product = this.pos.products().find((p) => p.productId === item.productId);
    return product ? product.categoryId === 1 || product.categoryId === 2 : item.isPerishable;
  }

  hasCustomModifiers(item: PosOrderItem): boolean {
    const customDrink = this.isDrinkItem(item) && (item.sugarPercent !== 100 || item.icePercent !== 100);
    return customDrink || item.toppings.length > 0 || !!item.notes?.trim();
  }

  modifierParts(item: PosOrderItem): string[] {
    const parts: string[] = [];
    if (this.isDrinkItem(item)) {
      if (item.sugarPercent !== 100) parts.push(`${item.sugarPercent}% đường`);
      if (item.icePercent === 0) parts.push('Không đá');
      else if (item.icePercent === 50) parts.push('Ít đá');
      else if (item.icePercent === -1) parts.push('Đá riêng');
      else if (item.icePercent !== 100) parts.push(`${item.icePercent}% đá`);
    }
    for (const tp of item.toppings) {
      parts.push(`+${tp.toppingName}`);
    }
    return parts;
  }

  itemUnitPrice(item: PosOrderItem): number {
    const toppingSum = item.toppings.reduce((s, t) => s + t.unitPrice * t.quantity, 0);
    return item.unitPrice + toppingSum;
  }

  serviceTargetLabel(): string {
    const order = this.pos.activeOrder();
    if (order?.orderType === 'DineIn' && order.tableName) {
      return order.tableName;
    }
    return 'Tại quầy';
  }

  assignTable(tableId: number): void {
    const order = this.pos.activeOrder();
    if (!order) return;
    if (this.floor.moveOrderToTable(order.clientOrderId, tableId)) {
      this.showAssignModal.set(false);
    }
  }

  clearTableAssignment(): void {
    const order = this.pos.activeOrder();
    if (!order) return;
    const oldTableId = order.tableId;
    this.pos.patchOrder(order.clientOrderId, (o) => ({
      ...o,
      orderType: 'TakeAway',
      tableId: null,
      tableName: 'Mang về',
    }));
    if (oldTableId !== null) {
      this.floor.syncTableStatus(oldTableId);
    }
    this.pos.notify('Đã chuyển đơn về Tại quầy / Mang về', 'info');
    this.showAssignModal.set(false);
  }
}
