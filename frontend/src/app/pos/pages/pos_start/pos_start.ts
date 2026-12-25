import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PosApiService, PosBoundTerminalApiDto } from '../../shared/services/pos_api.service';
import { PosConfigService } from '../../shared/services/pos_config.service';
import { PosDesktopUpdaterService } from '../../shared/services/pos_desktop_updater.service';
import { PosStateService } from '../../shared/services/pos_state.service';
import { PosUpdateModalComponent } from '../../shared/components/pos_update_modal/pos_update_modal';
import { PosAttendanceQrModalComponent } from '../../shared/components/pos_attendance_qr_modal/pos_attendance_qr_modal';

@Component({
  selector: 'app-pos-start',
  standalone: true,
  imports: [CommonModule, FormsModule, PosUpdateModalComponent, PosAttendanceQrModalComponent],
  templateUrl: './pos_start.html',
  styleUrl: './pos_start.css',
})
export class PosStartComponent {
  readonly pos = inject(PosStateService);
  readonly posConfig = inject(PosConfigService);
  readonly updater = inject(PosDesktopUpdaterService);
  private readonly posApi = inject(PosApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly step = signal<'checking' | 'activate' | 'pin' | 'open_shift'>('checking');
  readonly activateMode = signal<'pair' | 'code'>('pair');
  readonly boundTerminal = signal<PosBoundTerminalApiDto | null>(null);
  readonly activationCode = signal('');
  readonly deviceLabel = signal(this.posApi.getMachineName());
  readonly isSubmitting = signal(false);
  readonly showAttendanceQr = signal(false);

  readonly machineName = signal(this.posApi.getMachineName());
  readonly hardwareId = signal(this.posApi.getHardwareId());
  readonly pairingCode = signal<string | null>(null);
  readonly pairingExpiresAt = signal<number | null>(null);
  readonly pairingCountdown = signal<string>('10:00');
  readonly pairingStatus = signal<'idle' | 'requesting' | 'waiting' | 'expired' | 'rejected' | 'error'>('idle');
  private pairingPollTimer: ReturnType<typeof setInterval> | null = null;
  private pairingTickTimer: ReturnType<typeof setInterval> | null = null;

  readonly pinDigits = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly shakePad = signal(false);

  readonly openingFloat = signal<number>(1500000);
  readonly handoverNote = signal<string>('');
  readonly quickFloats = [500000, 1000000, 1500000, 2000000, 3000000];
  readonly keypadKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  readonly pinSlots = [0, 1, 2, 3];

  readonly currentTime = signal(this.formatTime(new Date()));
  readonly currentDate = signal(this.formatDate(new Date()));

  readonly netCheck = signal<'checking' | 'ready'>('checking');
  readonly kdsCheck = signal<'checking' | 'ready'>('checking');
  readonly printerCheck = signal<'checking' | 'ready'>('checking');
  readonly checkProgress = signal<number>(18);
  readonly allChecksReady = computed(
    () => this.netCheck() === 'ready' && this.kdsCheck() === 'ready' && this.printerCheck() === 'ready',
  );
  private checkTimers: ReturnType<typeof setTimeout>[] = [];

  readonly terminalBadge = computed(() => {
    const t = this.boundTerminal();
    return t ? `${t.terminalCode} · ${t.branchName}` : 'CHƯA KÍCH HOẠT';
  });

  constructor() {
    const timer = setInterval(() => {
      const now = new Date();
      this.currentTime.set(this.formatTime(now));
      this.currentDate.set(this.formatDate(now));
    }, 1000);
    this.runConnectionChecks();
    this.checkDeviceBinding();
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.clearCheckTimers();
      this.stopPairingWatchers();
    });
  }

  checkDeviceBinding(): void {
    this.step.set('checking');
    this.errorMessage.set(null);
    this.posApi.getDeviceStatus().subscribe({
      next: (res) => {
        const status = res?.data;
        if (status?.isActivated && status.terminal) {
          this.stopPairingWatchers();
          this.posApi.saveCachedTerminal(status.terminal);
          this.boundTerminal.set(status.terminal);
          this.pos.boundTerminal.set(status.terminal);
          this.pos.terminalLabel.set(`${status.terminal.terminalCode} · ${status.terminal.branchName}`);
          this.pos.isOnline.set(true);
          this.step.set('pin');
        } else {
          this.posApi.clearDeviceBindingLocal();
          this.boundTerminal.set(null);
          this.pos.boundTerminal.set(null);
          this.pos.terminalLabel.set('Chưa kích hoạt');
          this.step.set('activate');
          if (this.activateMode() === 'pair') {
            this.requestPairingCode();
          }
        }
      },
      error: (err) => {
        const cached = this.posApi.getCachedTerminal();
        const isNetworkOffline = err?.status === 0 || (typeof navigator !== 'undefined' && !navigator.onLine);
        if (isNetworkOffline && cached) {
          this.stopPairingWatchers();
          this.boundTerminal.set(cached);
          this.pos.boundTerminal.set(cached);
          this.pos.terminalLabel.set(`${cached.terminalCode} · ${cached.branchName}`);
          this.pos.isOnline.set(false);
          this.pos.hydrateBootstrapFromOfflineCache();
          this.pos.notify('Mất kết nối máy chủ — đang chạy Offline LAN bằng cấu hình đã lưu.', 'warning');
          this.step.set('pin');
          return;
        }
        this.pairingStatus.set('error');
        this.errorMessage.set('Không thể kết nối máy chủ POS. Kiểm tra Backend API đang chạy.');
        this.step.set('activate');
      },
    });
  }

  setActivateMode(mode: 'pair' | 'code'): void {
    this.activateMode.set(mode);
    this.errorMessage.set(null);
    if (mode === 'pair') {
      const st = this.pairingStatus();
      if (!this.pairingCode() || st === 'idle' || st === 'expired' || st === 'rejected' || st === 'error') {
        this.requestPairingCode();
      }
    } else {
      this.stopPairingWatchers();
    }
  }

  requestPairingCode(): void {
    this.stopPairingWatchers();
    this.errorMessage.set(null);
    this.pairingStatus.set('requesting');
    this.pairingCode.set(null);

    this.posApi.createPairingRequest(this.hardwareId(), this.machineName()).subscribe({
      next: (res) => {
        const req = res?.data;
        if (!req?.pairingCode) {
          this.pairingStatus.set('error');
          this.errorMessage.set('Phản hồi tạo mã ghép nối không hợp lệ.');
          return;
        }
        this.pairingCode.set(req.pairingCode);
        this.pairingExpiresAt.set(this.resolvePairingExpiryMs(req.expiresAt, req.expiresInSeconds));
        this.pairingStatus.set('waiting');
        this.updatePairingCountdown();
        this.startPairingWatchers(req.pairingCode);
      },
      error: (err) => {
        this.pairingStatus.set('error');
        this.errorMessage.set(err?.error?.message || 'Không thể tạo mã ghép nối. Kiểm tra Backend API.');
      },
    });
  }

  private resolvePairingExpiryMs(expiresAt?: string | null, expiresInSeconds?: number | null): number {
    const now = Date.now();
    if (typeof expiresInSeconds === 'number' && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0) {
      return now + Math.round(expiresInSeconds) * 1000;
    }
    if (expiresAt) {
      const hasZone = /[zZ]|[+-]\d{2}:\d{2}$/.test(expiresAt);
      const parsed = Date.parse(expiresAt);
      if (Number.isFinite(parsed) && parsed > now + 5000) {
        return parsed;
      }
      if (!hasZone) {
        const parsedUtc = Date.parse(`${expiresAt}Z`);
        if (Number.isFinite(parsedUtc) && parsedUtc > now + 5000) {
          return parsedUtc;
        }
      }
    }
    return now + 10 * 60 * 1000;
  }

  private startPairingWatchers(code: string): void {
    this.stopPairingWatchers();
    this.pairingTickTimer = setInterval(() => this.updatePairingCountdown(), 1000);
    this.pairingPollTimer = setInterval(() => this.pollPairingStatus(code), 2500);
  }

  private stopPairingWatchers(): void {
    if (this.pairingPollTimer) {
      clearInterval(this.pairingPollTimer);
      this.pairingPollTimer = null;
    }
    if (this.pairingTickTimer) {
      clearInterval(this.pairingTickTimer);
      this.pairingTickTimer = null;
    }
  }

  private updatePairingCountdown(): void {
    const exp = this.pairingExpiresAt();
    if (!exp) return;
    const remainSec = Math.max(0, Math.floor((exp - Date.now()) / 1000));
    const mm = String(Math.floor(remainSec / 60)).padStart(2, '0');
    const ss = String(remainSec % 60).padStart(2, '0');
    this.pairingCountdown.set(`${mm}:${ss}`);
    if (remainSec <= 0 && this.pairingStatus() === 'waiting') {
      this.stopPairingWatchers();
      this.pairingStatus.set('expired');
      this.errorMessage.set('Mã ghép nối đã hết hạn sau 10 phút. Bấm "Tạo mã ghép nối mới" để thử lại.');
    }
  }

  private pollPairingStatus(code: string): void {
    if (this.step() !== 'activate' || this.activateMode() !== 'pair') {
      this.stopPairingWatchers();
      return;
    }
    this.posApi.pollPairingResult(code, this.hardwareId()).subscribe({
      next: (res) => {
        const claim = res?.data;
        if (!claim) return;
        if (claim.status === 'Approved' && claim.deviceToken && claim.terminalId && claim.branchId) {
          this.stopPairingWatchers();
          this.posApi.saveDeviceToken(claim.deviceToken);
          const terminal: PosBoundTerminalApiDto = {
            terminalId: claim.terminalId,
            branchId: claim.branchId,
            branchCode: claim.branchCode ?? '',
            branchName: claim.branchName ?? '',
            terminalCode: claim.terminalCode ?? 'POS',
            terminalName: claim.terminalName ?? 'Quầy POS',
            terminalType: claim.terminalType ?? 'CASHIER',
            deviceLabel: this.machineName(),
            printerMode: claim.printerMode ?? 'USB',
            printerAddress: claim.printerAddress,
            paperSize: claim.paperSize ?? 'K80',
            autoPrintReceipt: claim.autoPrintReceipt,
            autoPrintSticker: claim.autoPrintSticker,
            receiptWifiName: claim.receiptWifiName,
            receiptWifiPassword: claim.receiptWifiPassword,
            receiptFooterNote: claim.receiptFooterNote,
            vietQrBankBin: claim.vietQrBankBin,
            vietQrAccountNo: claim.vietQrAccountNo,
            vietQrAccountName: claim.vietQrAccountName,
            hardwareId: this.hardwareId(),
            machineName: this.machineName(),
            lastSyncedAt: new Date().toISOString(),
            activatedAt: new Date().toISOString(),
          };
          this.posApi.saveCachedTerminal(terminal);
          this.boundTerminal.set(terminal);
          this.pos.boundTerminal.set(terminal);
          this.pos.terminalLabel.set(`${terminal.terminalCode} · ${terminal.branchName}`);
          this.pos.isOnline.set(true);
          this.errorMessage.set(null);
          this.pos.notify(`Đã ghép nối thành công ${terminal.terminalCode} (${terminal.branchName}).`, 'success');
          this.step.set('pin');
        } else if (claim.status === 'Rejected') {
          this.stopPairingWatchers();
          this.pairingStatus.set('rejected');
          this.errorMessage.set('Quản trị viên đã từ chối yêu cầu ghép nối này. Bấm tạo mã mới để gửi lại.');
        } else if (claim.status === 'Expired') {
          this.stopPairingWatchers();
          this.pairingStatus.set('expired');
          this.errorMessage.set('Mã ghép nối đã hết hạn. Bấm tạo mã mới để tiếp tục.');
        }
      },
      error: () => {
        // Bỏ qua lỗi mạng tạm thời trong lúc chờ Admin duyệt ghép nối
      },
    });
  }

  submitActivation(): void {
    const code = this.activationCode().trim().toUpperCase();
    if (!code) {
      this.errorMessage.set('Vui lòng nhập mã kết nối 15 phút từ ERP · Thiết lập POS.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    const label = this.deviceLabel().trim() || this.machineName();

    this.posApi.activateDevice(code, label).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        const terminal = res?.data?.terminal;
        if (!terminal) {
          this.errorMessage.set('Phản hồi kích hoạt không hợp lệ.');
          return;
        }
        this.stopPairingWatchers();
        this.posApi.saveDeviceToken(res?.data?.deviceToken);
        this.posApi.saveCachedTerminal(terminal);
        this.boundTerminal.set(terminal);
        this.pos.boundTerminal.set(terminal);
        this.pos.terminalLabel.set(`${terminal.terminalCode} · ${terminal.branchName}`);
        this.pos.isOnline.set(true);
        this.activationCode.set('');
        this.errorMessage.set(null);
        this.pos.notify(`Đã kích hoạt ${terminal.terminalCode} (${terminal.branchName}).`, 'success');
        this.step.set('pin');
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(err?.error?.message || 'Mã kết nối không hợp lệ hoặc đã hết hạn.');
      },
    });
  }

  runConnectionChecks(): void {
    this.clearCheckTimers();
    this.netCheck.set('checking');
    this.kdsCheck.set('checking');
    this.printerCheck.set('checking');
    this.checkProgress.set(20);

    this.checkTimers.push(
      setTimeout(() => {
        this.netCheck.set('ready');
        this.checkProgress.set(55);
      }, 420),
      setTimeout(() => {
        this.kdsCheck.set('ready');
        this.checkProgress.set(82);
      }, 860),
      setTimeout(() => {
        this.printerCheck.set('ready');
        this.checkProgress.set(100);
      }, 1280),
    );
  }

  private clearCheckTimers(): void {
    for (const t of this.checkTimers) clearTimeout(t);
    this.checkTimers = [];
  }

  pressDigit(digit: string) {
    if (this.step() !== 'pin' || this.isSubmitting()) return;
    if (this.pinDigits().length >= 4) return;
    const next = this.pinDigits() + digit;
    this.pinDigits.set(next);
    this.errorMessage.set(null);

    if (next.length === 4) {
      this.submitPin(next);
    }
  }

  backspacePin() {
    if (this.isSubmitting()) return;
    this.pinDigits.update((v) => v.slice(0, -1));
    this.errorMessage.set(null);
  }

  clearPin() {
    if (this.isSubmitting()) return;
    this.pinDigits.set('');
    this.errorMessage.set(null);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent) {
    if (this.step() !== 'pin') return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (event.key >= '0' && event.key <= '9') {
      event.preventDefault();
      this.pressDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      this.backspacePin();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.clearPin();
    }
  }

  private submitPin(pin: string) {
    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    this.posApi.loginByPin(pin).subscribe({
      next: (res) => {
        const session = res?.data;
        if (!session) {
          this.isSubmitting.set(false);
          this.triggerPinError('Phản hồi đăng nhập không hợp lệ.');
          return;
        }
        const staff = this.pos.applyPinLogin(session);
        this.pos.syncBootstrapFromServer(session.terminalCode, false, () => {
          this.isSubmitting.set(false);
          if ((this.pos.shift().isOpen && (!this.pos.isOnline() || this.pos.serverShiftId())) || staff.role === 'Barista') {
            this.pos.notify(`Xin chào ${staff.fullName} (${staff.roleLabel}).`, 'success');
            void this.router.navigate([staff.defaultRoute]);
            return;
          }
          this.step.set('open_shift');
        });
      },
      error: (err) => {
        this.isSubmitting.set(false);
        if (err?.error?.code === 'DEVICE_NOT_ACTIVATED') {
          this.posApi.clearDeviceBindingLocal();
          this.boundTerminal.set(null);
          this.pos.boundTerminal.set(null);
          this.pos.terminalLabel.set('Chưa kích hoạt');
          this.pinDigits.set('');
          this.errorMessage.set(err.error.message);
          this.step.set('activate');
          if (this.activateMode() === 'pair') {
            this.requestPairingCode();
          }
          return;
        }
        this.triggerPinError(err?.error?.message || 'Mã PIN không hợp lệ. Vui lòng thử lại.');
      },
    });
  }

  private triggerPinError(message: string) {
    this.errorMessage.set(message);
    this.shakePad.set(true);
    setTimeout(() => {
      this.shakePad.set(false);
      this.pinDigits.set('');
    }, 360);
  }

  setQuickFloat(amount: number) {
    this.openingFloat.set(amount);
  }

  confirmOpenShift() {
    if (this.isSubmitting()) return;
    const amount = Number(this.openingFloat()) || 0;
    if (amount < 0) {
      this.errorMessage.set('Tiền đầu ca không được âm.');
      return;
    }
    const staff = this.pos.activeStaff();
    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    this.pos.openNewShift(amount, staff.fullName, (ok) => {
      this.isSubmitting.set(false);
      if (ok) {
        void this.router.navigate([staff.defaultRoute]);
      } else {
        this.errorMessage.set('Không thể mở ca làm việc trên máy chủ. Vui lòng thử lại.');
      }
    });
  }

  backToPin() {
    this.step.set('pin');
    this.pinDigits.set('');
    this.errorMessage.set(null);
  }

  private formatTime(d: Date): string {
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  private formatDate(d: Date): string {
    return d.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }
}
