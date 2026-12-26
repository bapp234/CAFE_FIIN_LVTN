import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PosPrintPreview } from '../../models/pos.models';
import { PosStateService } from '../../services/pos_state.service';
import { AdminModal } from '../../../../admin/shared/components/admin_modal/admin_modal';
import { AdminButtonComponent } from '../../../../admin/shared/components/admin_button/admin_button';

interface WebView2PrintBridge {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
}

interface PrintResultModalState {
  success: boolean;
  title: string;
  message: string;
  orderCode: string;
  paperSize: string;
  printerName: string;
  pdfPath: string;
  mode: 'printer' | 'pdf' | 'browser';
}

function getWebViewBridge(): WebView2PrintBridge | null {
  const w = globalThis as { chrome?: { webview?: WebView2PrintBridge } };
  return w.chrome?.webview ?? null;
}

@Component({
  selector: 'app-pos-print-preview',
  standalone: true,
  imports: [CommonModule, AdminModal, AdminButtonComponent],
  templateUrl: './pos_print_preview.html',
  styleUrl: './pos_print_preview.css',
})
export class PosPrintPreviewComponent {
  readonly pos = inject(PosStateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isPrinting = signal(false);
  readonly printResult = signal<PrintResultModalState | null>(null);

  private activePrintCleanup: (() => void) | null = null;
  private desktopPrintTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastHandledPreview: PosPrintPreview | null = null;

  private readonly hostMessageListener = (event: { data: unknown }) => {
    const raw = event.data;
    let payload: Record<string, unknown> | null = null;
    if (typeof raw === 'string') {
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
    } else if (raw && typeof raw === 'object') {
      payload = raw as Record<string, unknown>;
    }

    if (!payload || payload['type'] !== 'print_result') return;

    this.clearDesktopTimeout();
    this.cleanupPrintPortal();
    this.isPrinting.set(false);
    this.pos.printPreview.set(null);

    const success = Boolean(payload['success']);
    const orderCode = String(payload['orderCode'] || '');
    const paperSize = String(payload['paperSize'] || this.paperSize);
    const printerName = String(payload['printerName'] || 'WebView2 PrintToPdf');
    const pdfPath = String(payload['pdfPath'] || '');
    const mode = (payload['mode'] === 'printer' ? 'printer' : 'pdf') as 'printer' | 'pdf';
    const message = String(
      payload['message'] ||
        (success
          ? `Đã in trực tiếp hóa đơn ${orderCode} khổ ${paperSize}.`
          : `Không thể in hóa đơn ${orderCode}.`),
    );

    this.printResult.set({
      success,
      title: success ? 'Đã in hóa đơn thành công' : 'Lỗi in hóa đơn POS',
      message,
      orderCode,
      paperSize,
      printerName,
      pdfPath,
      mode,
    });
  };

  constructor() {
    const bridge = getWebViewBridge();
    if (bridge) {
      bridge.addEventListener('message', this.hostMessageListener);
      this.destroyRef.onDestroy(() => {
        bridge.removeEventListener('message', this.hostMessageListener);
      });
    }

    this.destroyRef.onDestroy(() => {
      this.clearDesktopTimeout();
      this.cleanupPrintPortal();
    });

    // Tự động kích hoạt lệnh in ngay khi pos.printPreview() được gán (không bật modal xem trước trung gian)
    effect(() => {
      const preview = this.pos.printPreview();
      if (!preview || preview === this.lastHandledPreview) return;
      this.lastHandledPreview = preview;

      untracked(() => {
        this.printResult.set(null);
        // Chờ Angular render xong DOM ẩn #fiin-pos-print-source rồi mới đẩy sang Print Portal
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            this.dispatchDirectPrint(preview);
          });
        });
      });
    });
  }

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

  closeResultModal(): void {
    this.printResult.set(null);
  }

  openSavedPdf(): void {
    const result = this.printResult();
    const bridge = getWebViewBridge();
    if (!result?.pdfPath || !bridge) return;
    bridge.postMessage({ action: 'openReceiptFile', filePath: result.pdfPath });
  }

  private dispatchDirectPrint(preview: PosPrintPreview): void {
    const sourceEl = document.getElementById('fiin-pos-print-source');
    if (!sourceEl) {
      this.pos.printPreview.set(null);
      return;
    }

    const isSticker = preview.type === 'STICKERS';
    const paperKey = isSticker ? 'STICKER' : this.paperSize;
    const printClass = isSticker
      ? 'fiin-print-sticker'
      : this.paperSize === 'K58'
        ? 'fiin-print-k58'
        : 'fiin-print-k80';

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

    const pageStyle = document.createElement('style');
    pageStyle.id = 'fiin-pos-dynamic-page';
    pageStyle.textContent = isSticker
      ? '@media print { @page { size: 50mm 30mm; margin: 1mm; } }'
      : this.paperSize === 'K58'
        ? '@media print { @page { size: 58mm auto; margin: 1.5mm; } }'
        : '@media print { @page { size: 80mm auto; margin: 2mm; } }';
    document.head.appendChild(pageStyle);

    const prevTitle = document.title;
    document.title = `Fiin_${preview.orderCode || 'POS'}`;
    document.body.classList.add('fiin-print-mode', printClass);
    this.isPrinting.set(true);

    this.activePrintCleanup = () => {
      document.body.classList.remove('fiin-print-mode', 'fiin-print-k80', 'fiin-print-k58', 'fiin-print-sticker');
      document.title = prevTitle;
      document.getElementById('fiin-pos-dynamic-page')?.remove();
      const p = document.getElementById('fiin-print-portal');
      if (p) p.innerHTML = '';
      this.activePrintCleanup = null;
    };

    const bridge = getWebViewBridge();
    if (bridge) {
      // Chạy trong WPF Desktop WebView2: in trực tiếp không bật hộp thoại Windows
      bridge.postMessage({
        action: 'printReceipt',
        orderCode: preview.orderCode || 'POS',
        paperSize: paperKey,
        title: preview.title,
      });

      this.clearDesktopTimeout();
      this.desktopPrintTimeout = setTimeout(() => {
        if (!this.isPrinting()) return;
        this.cleanupPrintPortal();
        this.isPrinting.set(false);
        this.pos.printPreview.set(null);
        this.printResult.set({
          success: false,
          title: 'Hết thời gian chờ máy in POS',
          message: 'Không nhận được phản hồi từ tiến trình in WPF Desktop. Vui lòng kiểm tra phiên bản FiinCoffee.Pos.exe.',
          orderCode: preview.orderCode || 'POS',
          paperSize: paperKey,
          printerName: 'WPF Desktop Host',
          pdfPath: '',
          mode: 'pdf',
        });
      }, 15000);
      return;
    }

    // Fallback khi mở POS trên trình duyệt Web thường (không có WebView2)
    const onAfterPrint = () => {
      window.removeEventListener('afterprint', onAfterPrint);
      this.cleanupPrintPortal();
      this.isPrinting.set(false);
      this.pos.printPreview.set(null);
      this.printResult.set({
        success: true,
        title: isSticker ? 'Đã gửi lệnh in tem dán ly' : 'Đã in hóa đơn thành công',
        message: `Đã gửi lệnh in khổ ${paperKey} cho mã đơn ${preview.orderCode || 'POS'} qua trình duyệt.`,
        orderCode: preview.orderCode || 'POS',
        paperSize: paperKey,
        printerName: 'Trình duyệt Web',
        pdfPath: '',
        mode: 'browser',
      });
    };

    window.addEventListener('afterprint', onAfterPrint);
    window.print();
  }

  private cleanupPrintPortal(): void {
    if (this.activePrintCleanup) {
      this.activePrintCleanup();
    }
  }

  private clearDesktopTimeout(): void {
    if (this.desktopPrintTimeout !== null) {
      clearTimeout(this.desktopPrintTimeout);
      this.desktopPrintTimeout = null;
    }
  }
}
