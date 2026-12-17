import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';

export type AppLoaderVariant = 'landing' | 'store' | 'admin' | 'ticket';

export interface LoaderChecklistItem {
  readonly label: string;
  readonly done: boolean;
}

const MAX_OVERLAY_MS = 3400;
const REVEAL_TRANSITION_MS = 520;

/**
 * Dịch vụ điều phối màn hình tải & preload tài nguyên toàn hệ thống (4 biến thể: Mẫu 1, 2, 3, 6).
 * - Lần tải đầu / đổi phân vùng lớn: hiển thị màn che preload thật (chặn giật lag & nhảy layout).
 * - Chuyển trang trong cùng phân vùng: chạy thanh tiến độ mảnh 2.5px sát mép trên (không chắn thao tác).
 */
@Injectable({ providedIn: 'root' })
export class AppLoaderService {
  private readonly platformId = inject(PLATFORM_ID);

  readonly variant = signal<AppLoaderVariant>('landing');
  readonly overlayVisible = signal<boolean>(false);
  readonly isRevealing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly statusMessage = signal<string>('Đang chuẩn bị dữ liệu...');

  readonly topBarVisible = signal<boolean>(false);
  readonly topBarProgress = signal<number>(0);

  readonly ticketSteps = computed<readonly LoaderChecklistItem[]>(() => {
    const p = this.progress();
    return [
      { label: '1. Phông chữ & Giao diện', done: p >= 30 },
      { label: '2. Thực đơn & Ảnh CMS', done: p >= 68 },
      { label: '3. Phiên & Khởi tạo', done: p >= 95 },
    ];
  });

  private activeZone: AppLoaderVariant | null = null;
  private creepTimer: ReturnType<typeof setInterval> | null = null;
  private failsafeTimer: ReturnType<typeof setTimeout> | null = null;
  private revealTimer: ReturnType<typeof setTimeout> | null = null;
  private topBarTimer: ReturnType<typeof setInterval> | null = null;
  private pendingManualComplete = false;
  private overlayStartedAt = 0;

  /** Xác định đúng biến thể theo URL (Mẫu 1 / 2 / 3 / 6) */
  resolveVariantForUrl(url: string): AppLoaderVariant {
    const clean = (url || '/').split('?')[0].split('#')[0].toLowerCase();
    if (clean === '/' || clean === '' || clean === '/landing-v2' || clean === '/landing-cms') {
      return 'landing';
    }
    if (clean.startsWith('/admin') || clean.startsWith('/staff')) {
      return 'admin';
    }
    if (clean.startsWith('/pos')) {
      return 'ticket';
    }
    return 'store';
  }

  /**
   * Bắt đầu màn che preload toàn màn hình cho lần tải đầu hoặc khi đổi phân vùng lớn.
   * Nếu `awaitManualComplete = true`, màn sẽ đợi trang gọi `completeOverlay()` (có trần an toàn 3.4s).
   */
  startOverlay(variant: AppLoaderVariant, awaitManualComplete = false): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.clearTimers();
    this.activeZone = variant;
    this.variant.set(variant);
    this.pendingManualComplete = awaitManualComplete;
    this.isRevealing.set(false);
    this.overlayVisible.set(true);
    this.overlayStartedAt = performance.now();
    this.progress.set(12);
    this.statusMessage.set(this.defaultStartMessage(variant));

    // Nhích mượt tối đa đến 88% trong khi chờ tác vụ thật hoàn tất
    this.creepTimer = setInterval(() => {
      const cur = this.progress();
      if (cur < 88) {
        const step = cur < 50 ? 4 : cur < 75 ? 2.2 : 0.8;
        this.progress.set(Math.min(88, Number((cur + step).toFixed(1))));
      }
    }, 90);

    // Chốt an toàn tuyệt đối: không bao giờ kẹt màn hình quá MAX_OVERLAY_MS
    this.failsafeTimer = setTimeout(() => {
      this.completeOverlay();
    }, MAX_OVERLAY_MS);
  }

  /** Cập nhật mốc tiến độ thật từ trang đang preload (chỉ tăng, không lùi) */
  setProgress(value: number, message?: string): void {
    const clamped = Math.max(0, Math.min(99, Math.round(value)));
    if (clamped > this.progress()) {
      this.progress.set(clamped);
    }
    if (message) {
      this.statusMessage.set(message);
    }
  }

  /** Kết thúc màn che preload và chạy hiệu ứng vén màn mượt */
  completeOverlay(doneMessage?: string): void {
    if (!this.overlayVisible() || this.isRevealing()) return;

    this.pendingManualComplete = false;
    if (this.creepTimer) {
      clearInterval(this.creepTimer);
      this.creepTimer = null;
    }
    if (this.failsafeTimer) {
      clearTimeout(this.failsafeTimer);
      this.failsafeTimer = null;
    }

    this.progress.set(100);
    this.statusMessage.set(doneMessage || this.defaultDoneMessage(this.variant()));

    // Giữ tối thiểu 320ms tổng thời gian hiển thị để mắt không bị chớp giật khi cache đã ấm
    const elapsed = performance.now() - this.overlayStartedAt;
    const minHold = this.variant() === 'landing' ? 420 : 280;
    const waitBeforeReveal = Math.max(120, minHold - elapsed);

    this.revealTimer = setTimeout(() => {
      this.isRevealing.set(true);
      this.revealTimer = setTimeout(() => {
        this.overlayVisible.set(false);
        this.isRevealing.set(false);
      }, REVEAL_TRANSITION_MS);
    }, waitBeforeReveal);
  }

  /** Xử lý tự động khi Angular Router bắt đầu chuyển trang */
  onRouteStart(targetUrl: string): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const nextVariant = this.resolveVariantForUrl(targetUrl);
    const isZoneSwitch = this.activeZone === null || this.activeZone !== nextVariant;

    if (isZoneSwitch) {
      const cleanTarget = (targetUrl || '/').split('?')[0].split('#')[0].toLowerCase();
      const waitManual = cleanTarget === '/' || cleanTarget === '' || cleanTarget === '/landing-v2';
      this.startOverlay(nextVariant, waitManual);
    } else {
      this.startTopBar(nextVariant);
    }
  }

  /** Xử lý tự động khi Angular Router kết thúc chuyển trang */
  onRouteEnd(finalUrl: string): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const finalVariant = this.resolveVariantForUrl(finalUrl);
    this.activeZone = finalVariant;

    if (this.topBarVisible()) {
      this.finishTopBar();
    }

    // Nếu màn che đang chạy và KHÔNG chờ trang tự gọi completeOverlay() -> đợi fonts rồi mở màn
    if (this.overlayVisible() && !this.pendingManualComplete) {
      void this.waitFontsThenComplete();
    }
  }

  onRouteError(): void {
    this.finishTopBar();
    this.completeOverlay();
  }

  /** Preload sẵn danh sách URL ảnh vào cache trình duyệt (an toàn, có timeout riêng) */
  preloadImages(urls: readonly string[], timeoutMs = 1600): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || urls.length === 0) {
      return Promise.resolve();
    }

    const unique = Array.from(new Set(urls.map((u) => u?.trim()).filter(Boolean)));
    if (unique.length === 0) return Promise.resolve();

    const loaders = unique.map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = src;
        }),
    );

    const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
    return Promise.race([Promise.all(loaders).then(() => undefined), timeout]);
  }

  private async waitFontsThenComplete(): Promise<void> {
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise<void>((resolve) => setTimeout(resolve, 650)),
        ]);
      }
    } catch {
      // Bỏ qua lỗi trình duyệt không hỗ trợ FontFaceSet
    }
    this.completeOverlay();
  }

  private startTopBar(variant: AppLoaderVariant): void {
    this.variant.set(variant);
    if (this.topBarTimer) clearInterval(this.topBarTimer);
    this.topBarVisible.set(true);
    this.topBarProgress.set(18);
    this.topBarTimer = setInterval(() => {
      const cur = this.topBarProgress();
      if (cur < 86) {
        this.topBarProgress.set(cur + 6);
      }
    }, 80);
  }

  private finishTopBar(): void {
    if (this.topBarTimer) {
      clearInterval(this.topBarTimer);
      this.topBarTimer = null;
    }
    this.topBarProgress.set(100);
    setTimeout(() => {
      this.topBarVisible.set(false);
      this.topBarProgress.set(0);
    }, 220);
  }

  private defaultStartMessage(variant: AppLoaderVariant): string {
    switch (variant) {
      case 'landing':
        return 'Đang chuẩn bị mẻ rang & sân khấu 10 năm...';
      case 'store':
        return 'Đang đồng bộ thực đơn & ưu đãi...';
      case 'admin':
        return 'Đang xác thực phiên & phân quyền RBAC...';
      case 'ticket':
        return 'Đang khởi tạo phiếu quầy & phiên làm việc...';
    }
  }

  private defaultDoneMessage(variant: AppLoaderVariant): string {
    switch (variant) {
      case 'landing':
        return 'Sẵn sàng thưởng thức vị phin!';
      case 'store':
        return 'Thực đơn đã sẵn sàng!';
      case 'admin':
        return 'Đã sẵn sàng vào không gian làm việc.';
      case 'ticket':
        return 'Khởi tạo hoàn tất!';
    }
  }

  private clearTimers(): void {
    if (this.creepTimer) {
      clearInterval(this.creepTimer);
      this.creepTimer = null;
    }
    if (this.failsafeTimer) {
      clearTimeout(this.failsafeTimer);
      this.failsafeTimer = null;
    }
    if (this.revealTimer) {
      clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
  }
}
