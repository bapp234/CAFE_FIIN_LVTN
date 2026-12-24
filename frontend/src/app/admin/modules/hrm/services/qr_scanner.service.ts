import { Injectable } from '@angular/core';
import jsQR from 'jsqr';

/**
 * Service lõi quét mã QR động từ camera (chạy được trên cả iOS Safari & Android Chrome).
 */
@Injectable({ providedIn: 'root' })
export class QrScannerService {
  private readonly qrPrefix = 'FIIN-POS-ATT:';
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  scanVideoFrame(videoEl: HTMLVideoElement): string | null {
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    if (!w || !h) return null;

    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!this.ctx) return null;

    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.drawImage(videoEl, 0, 0, w, h);
    const imageData = this.ctx.getImageData(0, 0, w, h);
    const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
    return decoded?.data?.trim() || null;
  }

  extractPosCode(rawInput: string | null | undefined): string | null {
    if (!rawInput) return null;
    let s = rawInput.trim().toUpperCase();
    if (s.startsWith(this.qrPrefix)) {
      s = s.slice(this.qrPrefix.length).trim();
    }
    const clean = s.replace(/[^A-Z0-9]/g, '');
    return clean.length === 6 ? clean : null;
  }
}
