import * as THREE from 'three';
import { resolveBackendUrl } from '../../core/api_config';
import type { DiaryBookConfig, DiaryBookPage } from '../../entities/diary_book_models';

export type DiarySpreadSide = 'left' | 'right';

export interface DiaryCanvasMetrics {
  readonly width: number;
  readonly height: number;
  readonly padX: number;
  readonly padY: number;
}

const FONT_DISPLAY = '"Rokkitt", Georgia, serif';
const FONT_HEADING = '"Roboto Slab", Georgia, serif';
const FONT_BODY = '"Lora", Georgia, serif';
const FONT_UI = '"Be Vietnam Pro", system-ui, sans-serif';

const COLOR_INK = '#231F1C';
const COLOR_MUTED = '#6B6157';
const COLOR_RED = '#9B2D20';
const COLOR_TEAL = '#2F5D58';
const COLOR_CREAM = '#F2E8D0';
const COLOR_TAPE = '#E3D45A';
const COLOR_BORDER = 'rgba(107, 97, 87, 0.35)';

/**
 * Quản lý cache ảnh & Windowed CanvasTexture cho cuốn sổ 3D.
 * Chỉ giữ texture ở VRAM cho các trang lân cận trang đang mở (±2 trang)
 * để đảm bảo dù CMS tạo 20 trang vẫn nhẹ RAM/GPU trên máy 8 GB & Tablet.
 */
export class DiaryPageTextureManager {
  private readonly imageCache = new Map<string, Promise<HTMLImageElement | null>>();
  private readonly textureCache = new Map<string, THREE.CanvasTexture>();
  private readonly metrics: DiaryCanvasMetrics;

  constructor(isCompactDevice: boolean) {
    // Khớp tỷ lệ ~1:1.02 với khổ sổ rộng 9.4 x 4.8 để chữ sắc nét, không kéo giãn
    this.metrics = isCompactDevice
      ? { width: 744, height: 760, padX: 48, padY: 44 }
      : { width: 930, height: 950, padX: 60, padY: 54 };
  }

  /**
   * Trả về texture (từ cache nếu có) và cập nhật bất đồng bộ khi ảnh hoặc font tải xong.
   */
  getPageTexture(
    cfg: DiaryBookConfig,
    pageIndex: number,
    side: DiarySpreadSide,
    onAsyncReady?: () => void,
  ): THREE.CanvasTexture {
    const page = cfg.pages[pageIndex] ?? cfg.pages[0];
    const cacheKey = this.buildCacheKey(cfg, page, pageIndex, side);
    const existing = this.textureCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.metrics.width;
    canvas.height = this.metrics.height;
    const ctx = canvas.getContext('2d');

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;

    if (ctx) {
      // Vẽ ngay lần 1 (text & khung) để không bị trắng trang khi chờ ảnh
      this.paintPage(ctx, cfg, page, pageIndex, side, null);
      texture.needsUpdate = true;

      // Chờ font & ảnh rồi vẽ lại bản sắc nét cuối cùng
      void this.hydrateAsync(canvas, ctx, texture, cfg, page, pageIndex, side, cacheKey, onAsyncReady);
    }

    this.textureCache.set(cacheKey, texture);
    return texture;
  }

  /**
   * Giải phóng các texture nằm xa cửa sổ trang đang xem (±2) để chống phình VRAM.
   */
  pruneOutsideWindow(cfg: DiaryBookConfig, activePageIndex: number, radius = 2): void {
    const keepKeys = new Set<string>();
    const minIdx = Math.max(0, activePageIndex - radius);
    const maxIdx = Math.min(cfg.pages.length - 1, activePageIndex + radius);

    for (let i = minIdx; i <= maxIdx; i++) {
      const page = cfg.pages[i];
      if (!page) continue;
      keepKeys.add(this.buildCacheKey(cfg, page, i, 'left'));
      keepKeys.add(this.buildCacheKey(cfg, page, i, 'right'));
    }

    for (const [key, tex] of this.textureCache.entries()) {
      if (!keepKeys.has(key)) {
        tex.dispose();
        this.textureCache.delete(key);
      }
    }
  }

  disposeAll(): void {
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
  }

  private async hydrateAsync(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    texture: THREE.CanvasTexture,
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    side: DiarySpreadSide,
    cacheKey: string,
    onAsyncReady?: () => void,
  ): Promise<void> {
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      const img = await this.loadImage(page.imageUrl);
      // Nếu texture đã bị prune/dispose trong lúc tải ảnh thì bỏ qua
      if (this.textureCache.get(cacheKey) !== texture) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.paintPage(ctx, cfg, page, pageIndex, side, img);
      texture.needsUpdate = true;
      onAsyncReady?.();
    } catch {
      // Giữ bản vẽ văn bản đã render sẵn
    }
  }

  private loadImage(rawUrl: string): Promise<HTMLImageElement | null> {
    const trimmed = rawUrl?.trim();
    if (!trimmed) return Promise.resolve(null);

    const resolved = resolveBackendUrl(trimmed);
    const cached = this.imageCache.get(resolved);
    if (cached) return cached;

    const promise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = resolved;
    });

    this.imageCache.set(resolved, promise);
    return promise;
  }

  private buildCacheKey(
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    side: DiarySpreadSide,
  ): string {
    return [
      side,
      pageIndex,
      cfg.pages.length,
      cfg.paperColor,
      cfg.colophonLeft,
      page.layout,
      page.pageNo,
      page.year,
      page.stampText,
      page.title,
      page.detail,
      page.highlight,
      page.imageUrl,
      page.handwrittenNote,
    ].join('|');
  }

  private paintPage(
    ctx: CanvasRenderingContext2D,
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    side: DiarySpreadSide,
    img: HTMLImageElement | null,
  ): void {
    const { width: w, height: h } = this.metrics;
    const total = cfg.pages.length;

    // 1. Nền giấy kem vintage
    ctx.fillStyle = cfg.paperColor || '#FAF4E4';
    ctx.fillRect(0, 0, w, h);

    // 2. Đổ bóng khe gáy sổ tinh tế (mép phải của trang trái, mép trái của trang phải)
    const spineGrad =
      side === 'left'
        ? ctx.createLinearGradient(w - 58, 0, w, 0)
        : ctx.createLinearGradient(0, 0, 58, 0);
    if (side === 'left') {
      spineGrad.addColorStop(0, 'rgba(28, 21, 18, 0)');
      spineGrad.addColorStop(1, 'rgba(28, 21, 18, 0.14)');
      ctx.fillStyle = spineGrad;
      ctx.fillRect(w - 58, 0, 58, h);
    } else {
      spineGrad.addColorStop(0, 'rgba(28, 21, 18, 0.14)');
      spineGrad.addColorStop(1, 'rgba(28, 21, 18, 0)');
      ctx.fillStyle = spineGrad;
      ctx.fillRect(0, 0, 58, h);
    }

    // 3. Viền mảnh mép giấy
    ctx.strokeStyle = 'rgba(107, 97, 87, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    // 4. Điều phối vẽ theo bố cục CMS đã chọn
    switch (page.layout) {
      case 'photo-right':
        if (side === 'left') {
          this.renderStorySide(ctx, cfg, page, pageIndex, total);
        } else {
          this.renderFramedPhotoSide(ctx, cfg, page, pageIndex, total, img);
        }
        break;

      case 'full-bleed-photo':
        if (side === 'left') {
          this.renderFullBleedPhotoSide(ctx, cfg, page, pageIndex, total, img);
        } else {
          this.renderStorySide(ctx, cfg, page, pageIndex, total);
        }
        break;

      case 'editorial-quote':
        this.renderEditorialQuoteSide(ctx, cfg, page, pageIndex, total, side, img);
        break;

      case 'classic-split':
      default:
        if (side === 'left') {
          this.renderFramedPhotoSide(ctx, cfg, page, pageIndex, total, img);
        } else {
          this.renderStorySide(ctx, cfg, page, pageIndex, total);
        }
        break;
    }
  }

  /** Bố cục chuẩn: Trang ảnh đóng khung lưu bút + băng dính vàng chanh */
  private renderFramedPhotoSide(
    ctx: CanvasRenderingContext2D,
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    total: number,
    img: HTMLImageElement | null,
  ): void {
    const { width: w, height: h, padX, padY } = this.metrics;
    const scale = w / 930;

    this.drawHeaderMeta(ctx, `LƯU BÚT · ${page.year}`, page.stampText);

    // Khung ảnh trung tâm rộng thoáng
    const cardX = padX;
    const cardY = padY + 98 * scale;
    const cardW = w - padX * 2;
    const cardH = h - cardY - 132 * scale;

    ctx.fillStyle = COLOR_CREAM;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    // Miếng băng dính vàng chanh phía trên khung
    const tapeW = 128 * scale;
    const tapeH = 28 * scale;
    ctx.fillStyle = COLOR_TAPE;
    ctx.fillRect(cardX + (cardW - tapeW) / 2, cardY - tapeH * 0.52, tapeW, tapeH);

    // Khung chứa ảnh sản phẩm / kỷ niệm (object-fit: contain, không cắt méo)
    const artPad = 44 * scale;
    const artBoxH = cardH - 122 * scale;
    this.drawImageContained(
      ctx,
      img,
      cardX + artPad,
      cardY + 34 * scale,
      cardW - artPad * 2,
      artBoxH,
    );

    // Lời ghi chú tay phía dưới ảnh
    if (page.handwrittenNote) {
      ctx.fillStyle = COLOR_MUTED;
      ctx.font = `italic 500 ${Math.round(28 * scale)}px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      this.drawWrappedText(
        ctx,
        `“${page.handwrittenNote}”`,
        w / 2,
        cardY + cardH - 74 * scale,
        cardW - 64 * scale,
        34 * scale,
        2,
      );
      ctx.textAlign = 'left';
    }

    this.drawFooterColophon(
      ctx,
      cfg.colophonLeft,
      `${String(pageIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    );
  }

  /** Bố cục chuẩn: Trang câu chuyện cột mốc năm + tiêu đề + nội dung + chân trang */
  private renderStorySide(
    ctx: CanvasRenderingContext2D,
    _cfg: DiaryBookConfig,
    page: DiaryBookPage,
    _pageIndex: number,
    _total: number,
  ): void {
    const { width: w, height: h, padX, padY } = this.metrics;
    const scale = w / 930;

    this.drawHeaderMeta(ctx, page.pageNo, page.stampText);

    let cursorY = padY + 128 * scale;

    // Năm cỡ lớn nổi bật
    ctx.fillStyle = COLOR_TEAL;
    ctx.font = `700 ${Math.round(112 * scale)}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(page.year, padX, cursorY);
    cursorY += 120 * scale;

    // Tiêu đề cột mốc
    ctx.fillStyle = COLOR_INK;
    ctx.font = `700 ${Math.round(42 * scale)}px ${FONT_HEADING}`;
    cursorY = this.drawWrappedText(
      ctx,
      page.title,
      padX,
      cursorY,
      w - padX * 2,
      54 * scale,
      2,
    );
    cursorY += 24 * scale;

    // Đoạn nội dung chi tiết
    ctx.fillStyle = COLOR_MUTED;
    ctx.font = `400 ${Math.round(29 * scale)}px ${FONT_BODY}`;
    this.drawWrappedText(
      ctx,
      page.detail,
      padX,
      cursorY,
      w - padX * 2,
      46 * scale,
      7,
    );

    // Chân trang nét đứt + dòng điểm nhấn
    const footY = h - padY - 46 * scale;
    this.drawDashedDivider(ctx, padX, footY - 22 * scale, w - padX);
    ctx.fillStyle = COLOR_TEAL;
    ctx.font = `700 ${Math.round(25 * scale)}px ${FONT_UI}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(page.highlight, padX, footY);
  }

  /** Bố cục Ảnh tràn trang: Khung ảnh lớn chiếm 70% mặt giấy + chú thích kiểu ấn phẩm */
  private renderFullBleedPhotoSide(
    ctx: CanvasRenderingContext2D,
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    total: number,
    img: HTMLImageElement | null,
  ): void {
    const { width: w, height: h, padX, padY } = this.metrics;
    const scale = w / 1024;

    this.drawHeaderMeta(ctx, `ẤN PHẨM · ${page.year}`, page.stampText);

    const frameX = padX * 0.7;
    const frameY = padY + 108 * scale;
    const frameW = w - frameX * 2;
    const frameH = h - frameY - 255 * scale;

    // Nền khung đậm tạo tương phản mạnh cho ảnh PNG trong suốt
    ctx.fillStyle = '#231F1C';
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.strokeStyle = COLOR_TEAL;
    ctx.lineWidth = 5 * scale;
    ctx.strokeRect(frameX, frameY, frameW, frameH);

    this.drawImageContained(
      ctx,
      img,
      frameX + 36 * scale,
      frameY + 36 * scale,
      frameW - 72 * scale,
      frameH - 72 * scale,
    );

    // Dải nhãn năm phía dưới khung tối
    ctx.fillStyle = COLOR_INK;
    ctx.font = `italic 600 ${Math.round(31 * scale)}px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    this.drawWrappedText(
      ctx,
      page.handwrittenNote ? `“${page.handwrittenNote}”` : page.highlight,
      w / 2,
      frameY + frameH + 34 * scale,
      frameW - 40 * scale,
      40 * scale,
      2,
    );
    ctx.textAlign = 'left';

    this.drawFooterColophon(
      ctx,
      cfg.colophonLeft,
      `${String(pageIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    );
  }

  /**
   * Bố cục thứ 4: Trích dẫn tạp chí (`editorial-quote`).
   */
  private renderEditorialQuoteSide(
    ctx: CanvasRenderingContext2D,
    cfg: DiaryBookConfig,
    page: DiaryBookPage,
    pageIndex: number,
    total: number,
    side: DiarySpreadSide,
    img: HTMLImageElement | null,
  ): void {
    const { width: w, height: h, padX, padY } = this.metrics;
    const scale = w / 930;

    if (side === 'right') {
      this.renderStorySide(ctx, cfg, page, pageIndex, total);
      return;
    }

    this.drawHeaderMeta(ctx, `TRÍCH DẪN · ${page.year}`, page.stampText);

    // Dấu ngoặc kép mở cỡ lớn màu đỏ gạch làm điểm nhấn tạp chí
    ctx.fillStyle = COLOR_RED;
    ctx.font = `700 ${Math.round(138 * scale)}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('“', padX - 4 * scale, padY + 86 * scale);

    // Câu trích dẫn cỡ lớn bằng font serif nghiêng
    const quoteText = (page.handwrittenNote || page.title || '').trim();
    ctx.fillStyle = COLOR_INK;
    ctx.font = `italic 600 ${Math.round(40 * scale)}px ${FONT_BODY}`;
    const afterQuoteY = this.drawWrappedText(
      ctx,
      quoteText,
      padX,
      padY + 196 * scale,
      w - padX * 2,
      54 * scale,
      4,
    );

    // Đường kẻ trang trí ngang màu xanh đậm
    const ruleY = Math.min(afterQuoteY + 24 * scale, h - padY - 375 * scale);
    ctx.fillStyle = COLOR_TEAL;
    ctx.fillRect(padX, ruleY, 120 * scale, 4 * scale);

    // Phần dưới chia 2 cột: trái thông tin cột mốc, phải khung ảnh polaroid thu nhỏ
    const lowerY = ruleY + 34 * scale;
    const polaroidW = 340 * scale;
    const polaroidH = 265 * scale;
    const polaroidX = w - padX - polaroidW;

    // Cột trái: năm + ghi chú điểm nhấn
    ctx.fillStyle = COLOR_TEAL;
    ctx.font = `700 ${Math.round(74 * scale)}px ${FONT_DISPLAY}`;
    ctx.fillText(page.year, padX, lowerY + 12 * scale);

    ctx.fillStyle = COLOR_MUTED;
    ctx.font = `600 ${Math.round(24 * scale)}px ${FONT_UI}`;
    this.drawWrappedText(
      ctx,
      page.highlight,
      padX,
      lowerY + 100 * scale,
      polaroidX - padX - 32 * scale,
      34 * scale,
      3,
    );

    // Cột phải: khung ảnh polaroid + băng dính vàng chanh
    ctx.fillStyle = COLOR_CREAM;
    ctx.fillRect(polaroidX, lowerY, polaroidW, polaroidH);
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(polaroidX, lowerY, polaroidW, polaroidH);

    const tapeW = 86 * scale;
    const tapeH = 20 * scale;
    ctx.fillStyle = COLOR_TAPE;
    ctx.fillRect(polaroidX + (polaroidW - tapeW) / 2, lowerY - tapeH * 0.5, tapeW, tapeH);

    this.drawImageContained(
      ctx,
      img,
      polaroidX + 24 * scale,
      lowerY + 22 * scale,
      polaroidW - 48 * scale,
      polaroidH - 44 * scale,
    );

    this.drawFooterColophon(
      ctx,
      cfg.colophonLeft,
      `${String(pageIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    );
  }

  private drawHeaderMeta(ctx: CanvasRenderingContext2D, leftLabel: string, stampText: string): void {
    const { width: w, padX, padY } = this.metrics;
    const scale = w / 1024;

    ctx.fillStyle = COLOR_TEAL;
    ctx.font = `700 ${Math.round(24 * scale)}px ${FONT_UI}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(leftLabel.toUpperCase(), padX, padY + 24 * scale);

    // Tem đóng khung đỏ bên phải
    const stampLabel = (stampText || 'FIIN').toUpperCase();
    ctx.font = `700 ${Math.round(22 * scale)}px ${FONT_UI}`;
    const textW = ctx.measureText(stampLabel).width;
    const boxW = textW + 34 * scale;
    const boxH = 44 * scale;
    const boxX = w - padX - boxW;
    const boxY = padY + 2 * scale;

    ctx.strokeStyle = COLOR_RED;
    ctx.lineWidth = 2.5 * scale;
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = COLOR_RED;
    ctx.textAlign = 'center';
    ctx.fillText(stampLabel, boxX + boxW / 2, boxY + boxH / 2 + 1 * scale);
    ctx.textAlign = 'left';

    // Đường kẻ dưới header
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(padX, padY + 76 * scale);
    ctx.lineTo(w - padX, padY + 76 * scale);
    ctx.stroke();
  }

  private drawFooterColophon(ctx: CanvasRenderingContext2D, leftText: string, rightText: string): void {
    const { width: w, height: h, padX, padY } = this.metrics;
    const scale = w / 1024;
    const footY = h - padY - 52 * scale;

    this.drawDashedDivider(ctx, padX, footY - 24 * scale, w - padX);
    ctx.fillStyle = COLOR_MUTED;
    ctx.font = `500 ${Math.round(24 * scale)}px ${FONT_UI}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(leftText, padX, footY);

    ctx.textAlign = 'right';
    ctx.fillText(rightText, w - padX, footY);
    ctx.textAlign = 'left';
  }

  private drawDashedDivider(ctx: CanvasRenderingContext2D, x1: number, y: number, x2: number): void {
    ctx.save();
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  private drawImageContained(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement | null,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
  ): void {
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      // Khung chờ tinh tế khi ảnh chưa có hoặc đang tải
      ctx.strokeStyle = COLOR_BORDER;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX + 12, boxY + 12, boxW - 24, boxH - 24);
      return;
    }

    const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const dx = boxX + (boxW - drawW) / 2;
    const dy = boxY + (boxH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  }

  /**
   * Helper xuống dòng tự động hỗ trợ tiếng Việt, trả về tọa độ Y ngay sau dòng cuối cùng.
   */
  protected drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines: number,
  ): number {
    const words = (text || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return y;

    const lines: string[] = [];
    let current = words[0];

    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines) {
      lines.push(current);
    }

    let cursorY = y;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      if (i === maxLines - 1 && lines.length === maxLines && words.length > 1) {
        while (line.length > 3 && ctx.measureText(line).width > maxWidth) {
          line = `${line.slice(0, -2)}…`;
        }
      }
      ctx.fillText(line, x, cursorY);
      cursorY += lineHeight;
    }
    return cursorY;
  }
}
