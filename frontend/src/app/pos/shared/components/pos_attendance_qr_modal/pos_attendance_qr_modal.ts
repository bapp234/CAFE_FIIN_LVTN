import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import QRCode from 'qrcode';
import { firstValueFrom } from 'rxjs';
import { PosApiService, PosAttendanceTokenApiDto } from '../../services/pos_api.service';

@Component({
  selector: 'app-pos-attendance-qr-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pos_attendance_qr_modal.html',
  styleUrl: './pos_attendance_qr_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosAttendanceQrModalComponent {
  private readonly posApi = inject(PosApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isOpen = input.required<boolean>();
  readonly closed = output<void>();

  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly token = signal<PosAttendanceTokenApiDto | null>(null);
  readonly qrDataUrl = signal<string | null>(null);
  readonly remainingSeconds = signal<number>(60);

  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.startRotation();
      } else {
        this.stopRotation();
      }
    });

    this.destroyRef.onDestroy(() => this.stopRotation());
  }

  close(): void {
    this.stopRotation();
    this.closed.emit();
  }

  /**
   * Helper tạo ảnh QR DataURL chuẩn ISO từ chuỗi payload (đã làm sẵn cho bạn)
   */
  protected async renderQrImage(payload: string): Promise<string> {
    return QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1c1512', light: '#ffffff' },
    });
  }

  /**
   * Gọi API xin mã QR động 60s từ máy chủ (gắn sẵn X-Pos-Device-Token)
   */
  async fetchNewToken(): Promise<void> {
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const res = await firstValueFrom(this.posApi.getAttendanceToken());
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Không lấy được mã QR chấm công.');
      }

      this.token.set(res.data);
      this.remainingSeconds.set(res.data.expiresInSeconds > 0 ? res.data.expiresInSeconds : 60);
      const img = await this.renderQrImage(res.data.qrPayload);
      this.qrDataUrl.set(img);
    } catch (err: unknown) {
      const msg =
        (err as { error?: { message?: string }; message?: string })?.error?.message ||
        (err instanceof Error ? err.message : 'Không thể tạo mã QR chấm công.');
      this.errorMessage.set(msg);
    } finally {
      this.isLoading.set(false);
    }
  }

  private startRotation(): void {
    this.stopRotation();
    void this.fetchNewToken();

    this.countdownTimer = setInterval(() => {
      if (this.isLoading() || !this.token()) return;
      const next = this.remainingSeconds() - 1;
      if (next <= 0) {
        this.remainingSeconds.set(0);
        void this.fetchNewToken();
      } else {
        this.remainingSeconds.set(next);
      }
    }, 1000);
  }

  private stopRotation(): void {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }
}
