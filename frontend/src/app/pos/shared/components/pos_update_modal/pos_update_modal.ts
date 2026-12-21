import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PosApiService } from '../../services/pos_api.service';
import { PosDesktopUpdaterService } from '../../services/pos_desktop_updater.service';

const DEFAULT_CLOUD_BACKEND_URL = 'https://fiin-gnfahebwetave4bg.eastasia-01.azurewebsites.net';
const LOCAL_DEV_BACKEND_URL = 'http://localhost:5107';

@Component({
  selector: 'app-pos-update-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pos_update_modal.html',
  styleUrl: './pos_update_modal.css',
})
export class PosUpdateModalComponent {
  readonly updater = inject(PosDesktopUpdaterService);
  private readonly posApi = inject(PosApiService);

  readonly isAdminUnlocked = signal(false);
  readonly unlockedByName = signal('');
  readonly unlockedByRole = signal('');

  readonly adminIdentifier = signal('');
  readonly adminPassword = signal('');
  readonly isVerifyingAdmin = signal(false);
  readonly verifyError = signal<string | null>(null);
  readonly backendUnreachable = signal(false);
  readonly offlineRecoveryOpen = signal(false);

  readonly backendUrlDraft = signal('');
  readonly showRawUrl = signal(false);
  readonly urlError = signal<string | null>(null);

  readonly connectionProfile = computed<{ label: string; tone: 'secure' | 'lan' | 'custom' }>(() => {
    const raw = (this.updater.backendUrl() || '').trim();
    try {
      const u = new URL(raw);
      const host = u.hostname.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
      if (isLocal) {
        return { label: 'Máy chủ nội bộ · LAN / Local', tone: 'lan' };
      }
      if (u.protocol === 'https:') {
        return { label: 'Máy chủ đám mây · HTTPS mã hóa', tone: 'secure' };
      }
    } catch {
      // ignore invalid URL
    }
    return { label: 'Máy chủ tùy chỉnh', tone: 'custom' };
  });

  constructor() {
    effect(() => {
      const open = this.updater.showModal();
      // Luôn khóa lại và xóa thông tin nhạy cảm mỗi khi mở/đóng hộp thoại
      this.resetSecurityState();
      if (open) {
        this.updater.backendSavedNotice.set('');
      }
    });
  }

  private resetSecurityState(): void {
    this.isAdminUnlocked.set(false);
    this.unlockedByName.set('');
    this.unlockedByRole.set('');
    this.adminIdentifier.set('');
    this.adminPassword.set('');
    this.isVerifyingAdmin.set(false);
    this.verifyError.set(null);
    this.backendUnreachable.set(false);
    this.offlineRecoveryOpen.set(false);
    this.backendUrlDraft.set('');
    this.showRawUrl.set(false);
    this.urlError.set(null);
  }

  unlockAdminSettings(): void {
    const id = this.adminIdentifier().trim();
    const pwd = this.adminPassword();
    if (!id || !pwd) {
      this.verifyError.set('Vui lòng nhập đầy đủ tài khoản và mật khẩu Quản trị / Quản lý.');
      return;
    }

    this.isVerifyingAdmin.set(true);
    this.verifyError.set(null);
    this.backendUnreachable.set(false);

    this.posApi.verifyPosAdmin(id, pwd).subscribe({
      next: (res) => {
        this.isVerifyingAdmin.set(false);
        this.adminPassword.set('');
        const data = res?.data;
        if (!data?.verified) {
          this.verifyError.set('Xác thực quản trị thất bại.');
          return;
        }
        this.isAdminUnlocked.set(true);
        this.unlockedByName.set(data.fullName || id);
        this.unlockedByRole.set(data.roleName || 'Quản trị');
        this.backendUrlDraft.set(this.updater.backendUrl());
        this.showRawUrl.set(false);
        this.urlError.set(null);
      },
      error: (err) => {
        this.isVerifyingAdmin.set(false);
        this.adminPassword.set('');
        const status = err?.status ?? 0;
        if (status === 0 || status >= 502) {
          this.backendUnreachable.set(true);
          this.verifyError.set(
            'Không thể kết nối máy chủ hiện tại để xác thực. Bạn có thể dùng chế độ khôi phục kết nối bên dưới.',
          );
          return;
        }
        this.verifyError.set(err?.error?.message || 'Tài khoản không đúng hoặc không có quyền quản trị POS.');
      },
    });
  }

  lockAdminSettings(): void {
    this.resetSecurityState();
  }

  openOfflineRecovery(): void {
    // Không điền sẵn URL cũ nhằm tránh lộ địa chỉ máy chủ khi cố tình ngắt mạng
    this.offlineRecoveryOpen.set(true);
    this.backendUrlDraft.set('');
    this.urlError.set(null);
  }

  applyCloudPreset(): void {
    this.backendUrlDraft.set(DEFAULT_CLOUD_BACKEND_URL);
    this.urlError.set(null);
  }

  applyLocalPreset(): void {
    this.backendUrlDraft.set(LOCAL_DEV_BACKEND_URL);
    this.urlError.set(null);
  }

  restoreDefaultCloudServer(): void {
    this.urlError.set(null);
    this.updater.saveBackendUrl(DEFAULT_CLOUD_BACKEND_URL);
  }

  saveProtectedBackendUrl(): void {
    const draft = this.backendUrlDraft().trim();
    const err = this.updater.validateBackendUrlSecurity(draft);
    if (err) {
      this.urlError.set(err);
      return;
    }
    this.urlError.set(null);
    this.updater.saveBackendUrl(draft);
  }

  triggerProtectedUpdate(): void {
    if (!this.isAdminUnlocked()) return;
    this.updater.downloadAndInstallUpdate();
  }

  reloadPosWindow(): void {
    window.location.reload();
  }
}
