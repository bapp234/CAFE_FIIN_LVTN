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

  get todayStr(): string {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  printNow() {
    this.pos.notify('Đã gửi lệnh in tới máy in nhiệt K80.', 'success');
    this.pos.printPreview.set(null);
  }
}
