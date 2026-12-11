import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PosApiService, PosBoundTerminalApiDto } from '../../shared/services/pos_api.service';
import { PosDesktopUpdaterService } from '../../shared/services/pos_desktop_updater.service';
import { PosStateService } from '../../shared/services/pos_state.service';
import { PosUpdateModalComponent } from '../../shared/components/pos_update_modal/pos_update_modal';

@Component({
  selector: 'app-pos-start',
  standalone: true,
  imports: [CommonModule, FormsModule, PosUpdateModalComponent],
  templateUrl: './pos_start.html',
  styleUrl: './pos_start.css',
})
export class PosStartComponent {
  readonly pos = inject(PosStateService);
  readonly updater = inject(PosDesktopUpdaterService);
  private readonly posApi = inject(PosApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly step = signal<'checking' | 'activate' | 'pin' | 'open_shift'>('checking');
  readonly boundTerminal = signal<PosBoundTerminalApiDto | null>(null);
  readonly activationCode = signal('');
  readonly deviceLabel = signal('');
  readonly isSubmitting = signal(false);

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
    });
  }

  checkDeviceBinding(): void {
    this.step.set('checking');
    this.errorMessage.set(null);
    this.posApi.getDeviceStatus().subscribe({
      next: (res) => {
        const status = res?.data;
        if (status?.isActivated && status.terminal) {
          this.boundTerminal.set(status.terminal);
          this.pos.boundTerminal.set(status.terminal);
          this.pos.terminalLabel.set(`${status.terminal.terminalCode} · ${status.terminal.branchName}`);
          this.step.set('pin');
        } else {
          this.boundTerminal.set(null);
          this.step.set('activate');
        }
      },
      error: () => {
        this.errorMessage.set('Không thể kết nối máy chủ POS. Kiểm tra Backend API đang chạy.');
        this.step.set('activate');
      },
    });
  }

  submitActivation(): void {
    const code = this.activationCode().trim().toUpperCase();
    if (!code) {
      this.errorMessage.set('Vui lòng nhập mã kích hoạt từ ERP -> Thiết bị & Kết nối POS.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    const label = this.deviceLabel().trim() || 'Trình duyệt POS';

    this.posApi.activateDevice(code, label).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        const terminal = res?.data?.terminal;
        if (!terminal) {
          this.errorMessage.set('Phản hồi kích hoạt không hợp lệ.');
          return;
        }
        this.boundTerminal.set(terminal);
        this.pos.boundTerminal.set(terminal);
        this.pos.terminalLabel.set(`${terminal.terminalCode} · ${terminal.branchName}`);
        this.activationCode.set('');
        this.pos.notify(`Đã kích hoạt ${terminal.terminalCode} (${terminal.branchName}).`, 'success');
        this.step.set('pin');
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(err?.error?.message || 'Mã kích hoạt không hợp lệ hoặc đã hết hạn.');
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
        this.isSubmitting.set(false);
        const session = res?.data;
        if (!session) {
          this.triggerPinError('Phản hồi đăng nhập không hợp lệ.');
          return;
        }
        const staff = this.pos.applyPinLogin(session);
        this.pos.syncBootstrapFromServer(session.terminalCode);

        if (this.pos.shift().isOpen || staff.role === 'Barista') {
          this.pos.notify(`Xin chào ${staff.fullName} (${staff.roleLabel}).`, 'success');
          void this.router.navigate([staff.defaultRoute]);
          return;
        }
        this.step.set('open_shift');
      },
      error: (err) => {
        this.isSubmitting.set(false);
        if (err?.error?.code === 'DEVICE_NOT_ACTIVATED') {
          this.boundTerminal.set(null);
          this.pinDigits.set('');
          this.errorMessage.set(err.error.message);
          this.step.set('activate');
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
    const amount = Number(this.openingFloat()) || 0;
    if (amount < 0) {
      this.errorMessage.set('Tiền đầu ca không được âm.');
      return;
    }
    const staff = this.pos.activeStaff();
    this.pos.openNewShift(amount, staff.fullName);
    void this.router.navigate([staff.defaultRoute]);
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
