import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PosCashTx } from '../../../shared/models/pos.models';
import { PosConfigService } from '../../../shared/services/pos_config.service';
import { PosStateService } from '../../../shared/services/pos_state.service';

type ShiftTab = 'cash' | 'close' | 'waste' | 'audit' | 'config';

@Component({
  selector: 'app-pos-shift',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pos_shift.html',
  styleUrl: './pos_shift.css',
})
export class PosShiftComponent {
  readonly pos = inject(PosStateService);
  readonly config = inject(PosConfigService);

  activeTab: ShiftTab = 'cash';
  cashTxType: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN' = 'CASH_OUT';
  cashTxAmount = 50000;
  cashTxReason = '';
  cashTxPin = '';

  readonly selectedTxId = signal<string | null>(null);

  readonly selectedTx = computed<PosCashTx | null>(() => {
    const list = this.pos.shift().cashTransactions;
    if (list.length === 0) return null;
    const id = this.selectedTxId();
    return (id ? list.find((t) => t.id === id) : null) ?? list[0];
  });

  blindCountedCash = 0;
  openFloatInput = 1500000;
  readonly lastCloseResult = signal<{
    expected: number;
    counted: number;
    diff: number;
    handoverTables: number;
    closedAt: string;
  } | null>(null);

  wasteProductName = 'Cà Phê Sữa Đá Sài Gòn';
  wasteQty = 1;
  wasteReason = 'Đổ vỡ tại quầy';

  txTypeLabel(type: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN'): string {
    switch (type) {
      case 'CASH_IN':
        return 'Thu bổ sung';
      case 'CASH_OUT':
        return 'Chi vặt';
      default:
        return 'Mở két PIN QL';
    }
  }

  txVoucherTitle(type: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN'): string {
    switch (type) {
      case 'CASH_IN':
        return 'PHIẾU THU QUỸ KÉT';
      case 'CASH_OUT':
        return 'PHIẾU CHI QUỸ KÉT';
      default:
        return 'BIÊN BẢN MỞ KÉT (PIN QL)';
    }
  }

  selectTx(tx: PosCashTx): void {
    this.selectedTxId.set(tx.id);
  }

  submitCashTx(): void {
    if (!this.cashTxReason.trim()) {
      this.pos.notify('Vui lòng nhập lý do phiếu quỹ.', 'warning');
      return;
    }
    const amt = this.cashTxType === 'NO_SALE_OPEN' ? 0 : this.cashTxAmount;
    const ok = this.pos.addCashDrawerTx(this.cashTxType, amt, this.cashTxReason.trim(), this.cashTxPin);
    if (ok) {
      this.cashTxReason = '';
      this.cashTxPin = '';
      const latest = this.pos.shift().cashTransactions[0];
      if (latest) this.selectedTxId.set(latest.id);
    }
  }

  printSelectedVoucher(tx: PosCashTx): void {
    this.pos.notify(`Đã gửi lệnh in ${this.txVoucherTitle(tx.type)} (${tx.createdAt}) ra máy in K80.`, 'info');
  }

  submitBlindClose(): void {
    const counted = Number(this.blindCountedCash) || 0;
    const res = this.pos.closeShiftBlind(counted);
    if (res.ok) {
      this.lastCloseResult.set({
        expected: res.expected,
        counted,
        diff: res.diff,
        handoverTables: res.handoverTables,
        closedAt: this.pos.nowTime(),
      });
    }
  }

  printCloseSlip(): void {
    this.pos.notify(`Đã gửi lệnh in Phiếu bàn giao ca ${this.pos.shift().shiftCode} ra máy in K80.`, 'info');
  }

  submitQuickWaste(): void {
    if (!this.wasteReason.trim() || this.wasteQty <= 0) {
      this.pos.notify('Vui lòng nhập đủ số lượng và lý do hủy hàng.', 'warning');
      return;
    }
    this.pos.recordWaste(this.wasteProductName, this.wasteQty, this.wasteReason.trim());
    this.pos.notify(`Đã ghi nhận hủy hàng (Waste): ${this.wasteQty}× ${this.wasteProductName}.`, 'info');
  }
}
