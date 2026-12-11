import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PosOrder } from '../../../shared/models/pos.models';
import { PosStateService } from '../../../shared/services/pos_state.service';
import { PosPaymentModalComponent } from '../../../shared/components/pos_payment_modal/pos_payment_modal';

type OrdersSubTab = 'serving' | 'completed' | 'refunded';

@Component({
  selector: 'app-pos-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PosPaymentModalComponent],
  templateUrl: './pos_orders.html',
  styleUrl: './pos_orders.css',
})
export class PosOrdersComponent {
  readonly pos = inject(PosStateService);

  readonly activeTab = signal<OrdersSubTab>('serving');
  readonly searchQuery = signal('');
  readonly showPaymentModal = signal(false);
  readonly refundTargetOrder = signal<PosOrder | null>(null);
  refundReason = 'Khách phản hồi pha nhầm';
  refundPin = '';

  readonly currentList = computed<PosOrder[]>(() => {
    let base: PosOrder[];
    switch (this.activeTab()) {
      case 'serving':
        base = this.pos.provisionalOrders();
        break;
      case 'completed':
        base = this.pos.settledRevenueOrders();
        break;
      case 'refunded':
        base = this.pos.refundedOrCancelledOrders();
        break;
    }

    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (o) =>
        o.orderCode.toLowerCase().includes(q) ||
        (o.tableName ?? '').toLowerCase().includes(q) ||
        (o.customerName ?? '').toLowerCase().includes(q) ||
        (o.customerPhone ?? '').includes(q)
    );
  });

  openPayment(order: PosOrder) {
    this.pos.selectActiveOrder(order.clientOrderId);
    this.showPaymentModal.set(true);
  }

  confirmHandoff(order: PosOrder) {
    this.pos.completeOrderHandoff(order.clientOrderId);
  }

  reprintReceipt(order: PosOrder) {
    const totals = this.pos.computeBillTotals(order);
    const activeItems = order.items.filter((i) => i.kdsStatus !== 'Voided');
    const vat = this.pos.calculateVatBreakdown(totals.finalTotal, 8, true);
    const cashSum = order.payments.filter((p) => p.method === 'Cash').reduce((s, p) => s + p.amount, 0);
    const qrSum = order.payments.filter((p) => p.method === 'VietQR').reduce((s, p) => s + p.amount, 0);
    const paymentMethodLabel =
      cashSum > 0 && qrSum > 0
        ? `Tiền mặt (${this.pos.fmt(cashSum)}) + VietQR (${this.pos.fmt(qrSum)})`
        : qrSum > 0
          ? 'Chuyển khoản VietQR'
          : 'Tiền mặt';

    this.pos.printPreview.set({
      title: 'HÓA ĐƠN THANH TOÁN (IN LẠI)',
      type: 'RECEIPT',
      orderCode: order.orderCode,
      tableName: order.tableName ?? 'Mang về',
      createdAt: order.createdAt,
      cashierName: this.pos.shift().cashierName,
      customerName: order.customerName ?? undefined,
      voucherCode: order.voucherCode ?? undefined,
      paymentMethodLabel,
      storeTaxCode: '0316891975',
      netTotal: vat.netTotal,
      vatAmount: vat.vatAmount,
      vatRate: 8,
      eInvoiceNo: `1C26TFC-${order.orderCode}`,
      lookupCode: `FNC-${order.orderCode}`,
      items: activeItems.map((i) => ({
        name: i.productName,
        size: i.sizeName,
        qty: i.quantity,
        unitPrice: i.unitPrice + i.toppings.reduce((s, t) => s + t.unitPrice, 0),
        total: this.pos.calcLineTotal(i),
      })),
      lines: activeItems.map(
        (i) => `${i.quantity}x ${i.productName} (${i.sizeName}) — ${this.pos.fmt(this.pos.calcLineTotal(i))}`
      ),
      totals,
    });
  }

  openRefundModal(order: PosOrder) {
    this.refundTargetOrder.set(order);
    this.refundReason = 'Khách phản hồi pha nhầm';
    this.refundPin = '';
  }

  confirmRefundOrCancel() {
    const target = this.refundTargetOrder();
    if (!target) return;
    if (!this.refundReason.trim()) {
      this.pos.notify('Vui lòng nhập lý do hoàn / hủy đơn.', 'warning');
      return;
    }
    if (target.paymentStatus === 'Paid' && !this.pos.verifyManagerPin(this.refundPin)) {
      this.pos.notify('PIN Quản lý không chính xác (Demo PIN: 1234).', 'error');
      return;
    }
    this.pos.refundOrCancelOrder(target.clientOrderId, this.refundReason.trim());
    this.refundTargetOrder.set(null);
    this.refundPin = '';
  }

  fulfillmentLabel(order: PosOrder): string {
    switch (order.fulfillmentStatus) {
      case 'Preparing':
        return 'Đang pha chế';
      case 'Ready':
        return 'Đã pha xong';
      case 'Completed':
        return 'Đã giao khách';
      case 'Cancelled':
        return 'Đã hủy / hoàn';
      default:
        return 'Chờ xử lý';
    }
  }
}
