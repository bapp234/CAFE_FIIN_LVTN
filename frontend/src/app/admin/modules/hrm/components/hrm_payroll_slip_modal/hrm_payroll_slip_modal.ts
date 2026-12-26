import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucidePrinter, LucideX } from '@lucide/angular';
import { PayrollSlip } from '../../models/payroll';

@Component({
  selector: 'app-hrm-payroll-slip-modal',
  templateUrl: './hrm_payroll_slip_modal.html',
  styleUrl: './hrm_payroll_slip_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LucideX, LucidePrinter],
})
export class HrmPayrollSlipModal {
  readonly Math = Math;
  readonly isOpen = input.required<boolean>();
  readonly slip = input<PayrollSlip | null>(null);
  readonly slips = input<PayrollSlip[]>([]);

  readonly close = output<void>();

  readonly activeSlips = computed<PayrollSlip[]>(() => {
    const batch = this.slips();
    if (batch && batch.length > 0) return batch;
    const single = this.slip();
    return single ? [single] : [];
  });

  readonly isBatchMode = computed(() => this.activeSlips().length > 1);

  readonly totalBatchNetPay = computed(() =>
    this.activeSlips().reduce((sum, item) => sum + Number(item.netPay || 0), 0),
  );

  formatBankInfo(s: PayrollSlip): string {
    const bank = (s.bankName || '').trim();
    const acc = (s.bankAccountNumber || '').trim();
    if (bank && acc) return `${bank} · ${acc}`;
    if (acc) return acc;
    if (bank) return bank;
    return 'Nhận tiền mặt / Chưa cập nhật';
  }

  /**
   * In sạch khổ A4 thông qua #fiin-print-portal (ẩn hoàn toàn Admin shell,
   * hỗ trợ cả 1 phiếu cá nhân lẫn in hàng loạt nhiều nhân viên mỗi người 1 trang A4).
   */
  printSlip(): void {
    const sourceEl = document.getElementById('fiin-payslip-print-source');
    if (!sourceEl) {
      window.print();
      return;
    }

    const clone = sourceEl.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');

    let portal = document.getElementById('fiin-print-portal');
    if (!portal) {
      portal = document.createElement('div');
      portal.id = 'fiin-print-portal';
      document.body.appendChild(portal);
    }
    portal.innerHTML = '';
    portal.appendChild(clone);

    const list = this.activeSlips();
    const prevTitle = document.title;
    if (list.length === 1) {
      document.title = `Fiin_PhieuLuong_${list[0].employeeCode}_${list[0].period}`;
    } else if (list.length > 1) {
      document.title = `Fiin_PhieuLuong_${list.length}NV_${list[0].period}`;
    }

    document.body.classList.add('fiin-print-mode', 'fiin-print-payslip');

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove('fiin-print-mode', 'fiin-print-payslip');
      document.title = prevTitle;
      const p = document.getElementById('fiin-print-portal');
      if (p) p.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    window.print();
  }
}
