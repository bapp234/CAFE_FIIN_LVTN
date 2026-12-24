import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCamera,
  LucideCheck,
  LucideLogIn,
  LucideLogOut,
  LucideMapPin,
  LucideQrCode,
  LucideRotateCcw,
  LucideScanFace,
  LucideSmartphone,
  LucideUnplug,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { FaceRecognitionService } from '../../../services/face_recognition.service';
import {
  HrmAttendanceOpsApi,
  MobileAttendanceHistoryItem,
  MobileAttendanceSummary,
} from '../../../services/hrm_attendance_ops_api';
import { QrScannerService } from '../../../services/qr_scanner.service';

interface GpsReading {
  lat: number;
  lng: number;
  accuracy: number;
  capturedAt: number;
}

type PunchMode = 'gps' | 'pos_qr';
type CameraTask = 'none' | 'qr_scan' | 'face_register' | 'face_check_in' | 'face_check_out';

@Component({
  selector: 'app-attendance-mobile-punch',
  templateUrl: './attendance_mobile_punch.html',
  styleUrl: './attendance_mobile_punch.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCamera,
    LucideCheck,
    LucideLogIn,
    LucideLogOut,
    LucideMapPin,
    LucideQrCode,
    LucideRotateCcw,
    LucideScanFace,
    LucideSmartphone,
    LucideUnplug,
    LucideX,
    AdminMobileCardListComponent,
    AdminModal,
  ],
})
export class AttendanceMobilePunch implements OnInit {
  private readonly api = inject(HrmAttendanceOpsApi);
  private readonly faceAi = inject(FaceRecognitionService);
  private readonly qrScanner = inject(QrScannerService);
  private readonly toast = inject(AdminToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly cameraVideo = viewChild<ElementRef<HTMLVideoElement>>('cameraVideo');

  readonly isLoading = signal(false);
  readonly isLocating = signal(false);
  readonly isSubmitting = signal(false);
  readonly isResetConfirmOpen = signal(false);
  readonly isModelLoading = signal(false);

  readonly punchMode = signal<PunchMode>('gps');
  readonly posCodeInput = signal('');
  readonly cameraTask = signal<CameraTask>('none');
  readonly cameraHint = signal('');

  readonly summary = signal<MobileAttendanceSummary | null>(null);
  readonly history = signal<MobileAttendanceHistoryItem[]>([]);
  readonly gps = signal<GpsReading | null>(null);
  readonly gpsError = signal('');
  readonly now = signal(new Date());

  private activeStream: MediaStream | null = null;
  private qrRafId: number | null = null;

  readonly distanceMeters = computed<number | null>(() => {
    const pos = this.gps();
    const s = this.summary();
    if (!pos || !s || s.branchLatitude == null || s.branchLongitude == null) return null;
    return Math.round(haversineMeters(pos.lat, pos.lng, s.branchLatitude, s.branchLongitude));
  });

  readonly isWithinRadius = computed<boolean>(() => {
    const d = this.distanceMeters();
    const pos = this.gps();
    const s = this.summary();
    if (d === null || !pos || !s) return false;
    return d <= (s.allowedRadiusMeters || 150) && pos.accuracy <= (s.maxGpsAccuracyMeters || 150);
  });

  readonly normalizedPosCode = computed(() =>
    this.qrScanner.extractPosCode(this.posCodeInput()) ?? ''
  );

  readonly isLocationReady = computed<boolean>(() => {
    return this.punchMode() === 'gps' ? this.isWithinRadius() : this.normalizedPosCode().length === 6;
  });

  readonly canCheckIn = computed(() => {
    const s = this.summary();
    return !!s && !s.checkInTime;
  });

  readonly canCheckOut = computed(() => {
    const s = this.summary();
    return !!s && !!s.checkInTime && !s.checkOutTime;
  });

  readonly isShiftCompleted = computed(() => {
    const s = this.summary();
    return !!s && !!s.checkInTime && !!s.checkOutTime;
  });

  ngOnInit(): void {
    void this.refreshState();
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      void this.locateGps();
    }
    const timer = setInterval(() => this.now.set(new Date()), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.closeCamera();
    });
  }

  setPunchMode(mode: PunchMode): void {
    if (this.punchMode() === mode) return;
    this.closeCamera();
    this.punchMode.set(mode);
    if (mode === 'gps' && !this.gps()) {
      void this.locateGps();
    }
  }

  async refreshState(): Promise<void> {
    this.isLoading.set(true);
    try {
      const state = await firstValueFrom(this.api.getMobileAttendanceState());
      this.summary.set(state.summary);
      this.history.set(state.history ?? []);
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Không thể tải dữ liệu chấm công.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async locateGps(): Promise<GpsReading | null> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.gpsError.set('Trình duyệt không hỗ trợ định vị GPS.');
      return null;
    }

    this.isLocating.set(true);
    this.gpsError.set('');
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        });
      });

      const reading: GpsReading = {
        lat: Number(pos.coords.latitude.toFixed(7)),
        lng: Number(pos.coords.longitude.toFixed(7)),
        accuracy: Math.round(pos.coords.accuracy || 0),
        capturedAt: Date.now(),
      };
      this.gps.set(reading);
      return reading;
    } catch (err: unknown) {
      const code = (err as GeolocationPositionError)?.code;
      if (code === 1) {
        this.gpsError.set('Bạn đã từ chối quyền vị trí. Có thể chuyển sang Quét QR POS.');
      } else if (code === 3) {
        this.gpsError.set('Định vị GPS quá thời gian. Vui lòng thử lại hoặc dùng QR POS.');
      } else {
        this.gpsError.set('Không lấy được tín hiệu GPS hiện tại.');
      }
      return null;
    } finally {
      this.isLocating.set(false);
    }
  }

  async openCameraFor(task: Exclude<CameraTask, 'none'>): Promise<void> {
    this.closeCamera();

    if ((task === 'face_check_in' || task === 'face_check_out') && !this.isLocationReady()) {
      this.toast.error(
        this.punchMode() === 'gps'
          ? 'Vị trí GPS chưa nằm trong bán kính chi nhánh.'
          : 'Vui lòng quét QR hoặc nhập đủ mã 6 ký tự trên máy POS.'
      );
      return;
    }

    this.cameraTask.set(task);
    this.cameraHint.set(
      task === 'qr_scan'
        ? 'Đưa khung hình vào mã QR trên màn hình POS'
        : 'Giữ khuôn mặt ở giữa khung hình, đủ sáng'
    );

    // Đợi Angular render thẻ <video>
    await new Promise((r) => setTimeout(r, 40));
    const videoEl = this.cameraVideo()?.nativeElement;
    if (!videoEl) {
      this.closeCamera();
      return;
    }

    try {
      if (task !== 'qr_scan') {
        this.isModelLoading.set(true);
        await this.faceAi.ensureModelsLoaded();
        this.isModelLoading.set(false);
      }

      const facing = task === 'qr_scan' ? 'environment' : 'user';
      this.activeStream = await this.faceAi.openCamera(videoEl, facing);

      if (task === 'qr_scan') {
        this.startQrScanLoop(videoEl);
      }
    } catch (err: unknown) {
      this.isModelLoading.set(false);
      this.closeCamera();
      this.toast.error(err instanceof Error ? err.message : 'Không mở được camera.');
    }
  }

  closeCamera(): void {
    if (this.qrRafId !== null) {
      cancelAnimationFrame(this.qrRafId);
      this.qrRafId = null;
    }
    this.faceAi.stopStream(this.activeStream, this.cameraVideo()?.nativeElement ?? null);
    this.activeStream = null;
    this.cameraTask.set('none');
    this.cameraHint.set('');
  }

  private startQrScanLoop(videoEl: HTMLVideoElement): void {
    const tick = () => {
      if (this.cameraTask() !== 'qr_scan') return;
      const raw = this.qrScanner.scanVideoFrame(videoEl);
      const code = this.qrScanner.extractPosCode(raw);
      if (code) {
        this.posCodeInput.set(code);
        this.closeCamera();
        this.toast.success(`Đã nhận mã POS: ${code}`);
        return;
      }
      this.qrRafId = requestAnimationFrame(tick);
    };
    this.qrRafId = requestAnimationFrame(tick);
  }

  async captureFaceAction(): Promise<void> {
    const task = this.cameraTask();
    const videoEl = this.cameraVideo()?.nativeElement;
    if (!videoEl || task === 'none' || task === 'qr_scan') return;

    if (task === 'face_register') {
      await this.registerFaceFromCamera(videoEl);
    } else if (task === 'face_check_in') {
      await this.punchWithFace(videoEl, 'check_in');
    } else if (task === 'face_check_out') {
      await this.punchWithFace(videoEl, 'check_out');
    }
  }

  private async registerFaceFromCamera(videoEl: HTMLVideoElement): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    try {
      const sampleCount = 3;
      const samples: number[][] = [];

      for (let i = 0; i < sampleCount; i++) {
        this.cameraHint.set(`Đang lấy mẫu khuôn mặt (${i + 1}/${sampleCount})...`);
        const vec = await this.faceAi.detectSingleFaceDescriptor(videoEl);
        samples.push(vec);
        if (i < sampleCount - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      const avg = new Array<number>(128);
      for (let k = 0; k < 128; k++) {
        let sum = 0;
        for (let i = 0; i < sampleCount; i++) {
          sum += samples[i][k];
        }
        avg[k] = Number((sum / sampleCount).toFixed(6));
      }

      this.cameraHint.set('Đang lưu dữ liệu khuôn mặt...');
      await firstValueFrom(this.api.registerFace(avg));
      this.closeCamera();
      this.toast.success('Đã đăng ký khuôn mặt chấm công thành công.');
      await this.refreshState();
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Đăng ký khuôn mặt thất bại.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private async punchWithFace(
    videoEl: HTMLVideoElement,
    punchType: 'check_in' | 'check_out'
  ): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    try {
      this.cameraHint.set('Giữ yên mặt nhìn thẳng để xác thực...');
      const faceDescriptor = await this.faceAi.captureStableFaceDescriptor(videoEl);
      const mode = this.punchMode();

      let res: { message: string };
      if (mode === 'gps') {
        let pos = this.gps();
        if (!pos || Date.now() - pos.capturedAt > 60000) {
          pos = await this.locateGps();
        }
        if (!pos) {
          throw new Error(this.gpsError() || 'Không lấy được tọa độ GPS hiện tại.');
        }

        res = await firstValueFrom(
          this.api.mobilePunch({
            punchType,
            mode: 'gps',
            latitude: pos.lat,
            longitude: pos.lng,
            accuracyMeters: pos.accuracy,
            faceDescriptor,
          })
        );
      } else {
        const code = this.normalizedPosCode();
        if (code.length !== 6) {
          throw new Error('Vui lòng quét QR hoặc nhập đủ mã 6 ký tự trên máy POS.');
        }

        res = await firstValueFrom(
          this.api.mobilePunch({
            punchType,
            mode: 'pos_qr',
            posCode: code,
            faceDescriptor,
          })
        );
      }

      this.closeCamera();
      this.posCodeInput.set('');
      this.toast.success(res.message);
      await this.refreshState();
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Chấm công thất bại.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async confirmResetFace(): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    try {
      await firstValueFrom(this.api.resetFace());
      this.isResetConfirmOpen.set(false);
      this.toast.success('Đã gỡ khuôn mặt. Bạn có thể đăng ký lại ngay.');
      await this.refreshState();
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Không thể gỡ dữ liệu khuôn mặt.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  formatTimeOnly(val: string | null): string {
    if (!val) return '--:--';
    return val.length >= 5 ? val.slice(0, 5) : val;
  }

  getStatusLabel(item: MobileAttendanceHistoryItem): string {
    if (item.lateMinutes > 0) return `Trễ ${item.lateMinutes}p`;
    if (item.earlyLeaveMinutes > 0) return `Về sớm ${item.earlyLeaveMinutes}p`;
    if (item.attendanceStatus === 'missing_punch') return 'Thiếu chấm';
    if (item.attendanceStatus === 'absent') return 'Vắng';
    return 'Đúng giờ';
  }

  getStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
    if (status === 'on_time') return 'success';
    if (status === 'late' || status === 'early_leave') return 'warning';
    if (status === 'missing_punch' || status === 'absent') return 'danger';
    return 'neutral';
  }

  getMethodBadge(item: MobileAttendanceHistoryItem): string {
    if (item.attendanceMethod === 'PosQrFaceAi') return 'QR POS';
    if (item.checkInDistanceMeters != null) return `${item.checkInDistanceMeters}m`;
    return 'GPS';
  }
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
