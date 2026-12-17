import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PosStateService } from '../../services/pos_state.service';

@Component({
  selector: 'app-pos-print-preview',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pos_print_preview.html',
  styleUrl: './pos_print_preview.css',
})
export class PosPrintPreviewComponent {
  readonly pos = inject(PosStateService);

  get paperSize(): 'K80' | 'K58' {
    return (this.pos.boundTerminal()?.paperSize || 'K80').toUpperCase() === 'K58' ? 'K58' : 'K80';
  }

  get storeHeaderName(): string {
    const branch = this.pos.boundTerminal()?.branchName?.trim();
    return branch ? `FIIN COFFEE · ${branch.toUpperCase()}` : 'FIIN COFFEE SÀI GÒN';
  }

  get storeAddress(): string {
    return this.pos.branchAddress().trim() || '128 Nguyễn Huệ, Q.1, TP. Hồ Chí Minh';
  }

  get wifiLine(): string | null {
    const t = this.pos.boundTerminal();
    if (!t) return 'Wi-Fi: FiinCoffee_SG · Pass: saigon1975';
    const name = t.receiptWifiName?.trim();
    if (!name) return null;
    const pass = t.receiptWifiPassword?.trim();
    return pass ? `Wi-Fi: ${name} · Pass: ${pass}` : `Wi-Fi: ${name}`;
  }

  get footerNote(): string {
    return this.pos.boundTerminal()?.receiptFooterNote?.trim() || 'Cảm ơn quý khách & hẹn gặp lại!';
  }

  get todayStr(): string {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  printNow() {
    this.pos.notify(`Đã gửi lệnh in tới máy in nhiệt ${this.paperSize}.`, 'success');
    this.pos.printPreview.set(null);
  }
}
