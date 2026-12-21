import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { FiinPosDesktopRuntime } from '../../../core/api_config';

export type PosUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'applying'
  | 'error';

export interface PosDesktopHostMessage {
  type:
    | 'info'
    | 'update_status'
    | 'update_progress'
    | 'backend_saved'
    | 'error';
  version?: string;
  backendUrl?: string;
  repo?: string;
  status?: PosUpdateStatus;
  latestVersion?: string;
  releaseTag?: string;
  releaseNotes?: string;
  publishedAt?: string;
  downloadSizeBytes?: number;
  progressPercent?: number;
  message?: string;
}

interface WebView2Bridge {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
}

function getWebViewBridge(): WebView2Bridge | null {
  const w = globalThis as { chrome?: { webview?: WebView2Bridge } };
  return w.chrome?.webview ?? null;
}

function getDesktopRuntime(): FiinPosDesktopRuntime | undefined {
  return (globalThis as { __FIIN_POS_DESKTOP__?: FiinPosDesktopRuntime }).__FIIN_POS_DESKTOP__;
}

/**
 * Cầu nối Angular POS <-> WPF WebView2 Auto-Updater (GitHub Releases).
 * Khi chạy trên trình duyệt Web thường, service tự fallback an toàn không báo lỗi.
 */
@Injectable({ providedIn: 'root' })
export class PosDesktopUpdaterService {
  private readonly destroyRef = inject(DestroyRef);

  readonly isDesktop = signal<boolean>(Boolean(getDesktopRuntime()?.isDesktop || getWebViewBridge()));
  readonly currentVersion = signal<string>(getDesktopRuntime()?.version || 'Web Dev');
  readonly backendUrl = signal<string>(
    getDesktopRuntime()?.backendUrl || 'https://fiin-gnfahebwetave4bg.eastasia-01.azurewebsites.net',
  );
  readonly repo = signal<string>(getDesktopRuntime()?.repo || '');

  readonly showModal = signal<boolean>(false);
  readonly status = signal<PosUpdateStatus>('idle');
  readonly latestVersion = signal<string>('');
  readonly releaseTag = signal<string>('');
  readonly releaseNotes = signal<string>('');
  readonly publishedAt = signal<string>('');
  readonly downloadSizeBytes = signal<number>(0);
  readonly progressPercent = signal<number>(0);
  readonly statusMessage = signal<string>('');
  readonly backendSavedNotice = signal<string>('');

  readonly hasUpdate = computed(() => this.status() === 'available');
  readonly isBusy = computed(
    () =>
      this.status() === 'checking' ||
      this.status() === 'downloading' ||
      this.status() === 'applying',
  );

  private readonly messageListener = (event: { data: unknown }) => {
    const payload = this.parseHostMessage(event.data);
    if (!payload) return;
    this.handleHostMessage(payload);
  };

  constructor() {
    const bridge = getWebViewBridge();
    if (bridge) {
      this.isDesktop.set(true);
      bridge.addEventListener('message', this.messageListener);
      this.postToHost({ action: 'getInfo' });
      this.destroyRef.onDestroy(() => {
        bridge.removeEventListener('message', this.messageListener);
      });
    }
  }

  openModal(): void {
    this.backendSavedNotice.set('');
    this.showModal.set(true);
    if (this.isDesktop() && this.status() === 'idle') {
      this.checkForUpdates();
    }
  }

  closeModal(): void {
    if (this.status() === 'applying') return;
    this.showModal.set(false);
  }

  checkForUpdates(): void {
    if (!this.isDesktop()) {
      this.status.set('idle');
      this.statusMessage.set(
        'Bạn đang mở POS trên trình duyệt Web. Để dùng tính năng cập nhật tự động, hãy chạy ứng dụng FiinCoffee.Pos.exe.',
      );
      return;
    }

    this.status.set('checking');
    this.progressPercent.set(0);
    this.statusMessage.set('Đang kiểm tra bản phát hành mới nhất...');
    this.postToHost({ action: 'checkUpdate' });
  }

  downloadAndInstallUpdate(): void {
    if (!this.isDesktop() || this.isBusy()) return;
    this.status.set('downloading');
    this.progressPercent.set(0);
    this.statusMessage.set('Đang tải gói cập nhật phần mềm POS...');
    this.postToHost({ action: 'downloadUpdate' });
  }

  validateBackendUrlSecurity(rawUrl: string): string | null {
    const trimmed = rawUrl.trim().replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return 'Địa chỉ máy chủ không hợp lệ. Ví dụ: https://domain.com hoặc http://192.168.1.10:5107';
    }

    if (parsed.protocol === 'https:') {
      return null;
    }
    if (parsed.protocol !== 'http:') {
      return 'Chỉ chấp nhận giao thức https:// (hoặc http:// trong mạng nội bộ LAN/localhost).';
    }

    const host = parsed.hostname.toLowerCase();
    const isLocalOrPrivateLan =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host);

    if (!isLocalOrPrivateLan) {
      return 'Máy chủ ngoài mạng nội bộ bắt buộc sử dụng kết nối mã hóa HTTPS (https://).';
    }
    return null;
  }

  saveBackendUrl(rawUrl: string): boolean {
    const trimmed = rawUrl.trim().replace(/\/+$/, '');
    const validationErr = this.validateBackendUrlSecurity(trimmed);
    if (validationErr) {
      this.backendSavedNotice.set(validationErr);
      return false;
    }

    this.backendUrl.set(trimmed);
    if (!this.isDesktop()) {
      this.backendSavedNotice.set('Chỉ áp dụng đổi máy chủ trực tiếp trên app POS Desktop (.exe).');
      return false;
    }

    this.backendSavedNotice.set('Đang lưu cấu hình máy chủ...');
    this.postToHost({ action: 'saveBackendUrl', backendUrl: trimmed });
    return true;
  }

  /**
   * Hàm thuần phân tích thông điệp JSON từ WebView2 Host (dùng được cho unit test).
   */
  parseHostMessage(raw: unknown): PosDesktopHostMessage | null {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as PosDesktopHostMessage;
      } catch {
        return null;
      }
    }
    if (typeof raw === 'object' && 'type' in (raw as Record<string, unknown>)) {
      return raw as PosDesktopHostMessage;
    }
    return null;
  }

  /**
   * Xử lý sự kiện từ C# WPF Host gửi sang Angular POS.
   */
  handleHostMessage(msg: PosDesktopHostMessage): void {
    switch (msg.type) {
      case 'info':
        if (msg.version) this.currentVersion.set(msg.version);
        if (msg.backendUrl) this.backendUrl.set(msg.backendUrl);
        if (msg.repo) this.repo.set(msg.repo);
        break;

      case 'update_status':
        if (msg.status) this.status.set(msg.status);
        if (msg.latestVersion !== undefined) this.latestVersion.set(msg.latestVersion);
        if (msg.releaseTag !== undefined) this.releaseTag.set(msg.releaseTag);
        if (msg.releaseNotes !== undefined) this.releaseNotes.set(msg.releaseNotes);
        if (msg.publishedAt !== undefined) this.publishedAt.set(msg.publishedAt);
        if (msg.downloadSizeBytes !== undefined) this.downloadSizeBytes.set(msg.downloadSizeBytes);
        if (msg.message !== undefined) this.statusMessage.set(msg.message);
        break;

      case 'update_progress':
        this.status.set(msg.status ?? 'downloading');
        if (typeof msg.progressPercent === 'number') {
          this.progressPercent.set(Math.max(0, Math.min(100, Math.round(msg.progressPercent))));
        }
        if (msg.message) this.statusMessage.set(msg.message);
        break;

      case 'backend_saved':
        if (msg.backendUrl) this.backendUrl.set(msg.backendUrl);
        this.backendSavedNotice.set(
          msg.message || 'Đã lưu địa chỉ máy chủ Backend. Tải lại màn hình để áp dụng ngay.',
        );
        break;

      case 'error':
        this.status.set('error');
        this.statusMessage.set(msg.message || 'Có lỗi xảy ra khi kiểm tra/cập nhật.');
        break;
    }
  }

  formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  }

  private postToHost(payload: Record<string, unknown>): void {
    const bridge = getWebViewBridge();
    bridge?.postMessage(payload);
  }
}
