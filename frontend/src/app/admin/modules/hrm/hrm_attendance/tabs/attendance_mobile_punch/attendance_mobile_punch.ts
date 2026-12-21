import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  LucideCheck,
  LucideLogIn,
  LucideLogOut,
  LucideMapPin,
  LucideRotateCcw,
  LucideShieldCheck,
  LucideSmartphone,
  LucideUnplug,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  HrmAttendanceOpsApi,
  MobileAttendanceHistoryItem,
  MobileAttendanceSummary,
} from '../../../services/hrm_attendance_ops_api';

interface GpsReading {
  lat: number;
  lng: number;
  accuracy: number;
  capturedAt: number;
}

@Component({
  selector: 'app-attendance-mobile-punch',
  templateUrl: './attendance_mobile_punch.html',
  styleUrl: './attendance_mobile_punch.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideCheck,
    LucideLogIn,
    LucideLogOut,
    LucideMapPin,
    LucideRotateCcw,
    LucideShieldCheck,
    LucideSmartphone,
    LucideUnplug,
    AdminMobileCardListComponent,
    AdminModal,
  ],
})
export class AttendanceMobilePunch implements OnInit {
  private readonly api = inject(HrmAttendanceOpsApi);
  private readonly toast = inject(AdminToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(false);
  readonly isLocating = signal(false);
  readonly isSubmitting = signal(false);
  readonly isResetConfirmOpen = signal(false);

  readonly challenge = signal('');
  readonly summary = signal<MobileAttendanceSummary | null>(null);
  readonly history = signal<MobileAttendanceHistoryItem[]>([]);
  readonly gps = signal<GpsReading | null>(null);
  readonly gpsError = signal('');
  readonly now = signal(new Date());

  readonly isWebAuthnSupported =
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.credentials;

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
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  async refreshState(): Promise<void> {
    this.isLoading.set(true);
    try {
      const state = await firstValueFrom(this.api.getMobileAttendanceState());
      this.challenge.set(state.challenge);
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
        this.gpsError.set('Bạn đã từ chối quyền vị trí. Vui lòng bật GPS cho trình duyệt.');
      } else if (code === 3) {
        this.gpsError.set('Định vị GPS quá thời gian. Vui lòng thử lại ở nơi thoáng hơn.');
      } else {
        this.gpsError.set('Không lấy được tín hiệu GPS hiện tại.');
      }
      return null;
    } finally {
      this.isLocating.set(false);
    }
  }

  async registerBiometric(): Promise<void> {
    if (this.isSubmitting()) return;
    if (!this.isWebAuthnSupported) {
      this.toast.error('Trình duyệt này chưa hỗ trợ xác thực Face ID / Vân tay (WebAuthn).');
      return;
    }

    const s = this.summary();
    if (!s) return;

    this.isSubmitting.set(true);
    try {
      await this.refreshState();
      const ch = this.challenge();
      if (!ch) throw new Error('Không khởi tạo được phiên xác thực.');

      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: base64UrlToBuffer(ch),
          rp: { name: 'Cà Phê Fiin' },
          user: {
            id: new TextEncoder().encode(`emp-${s.employeeId}`),
            name: s.employeeCode || `emp-${s.employeeId}`,
            displayName: s.fullName || s.employeeCode,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) throw new Error('Đã hủy đăng ký sinh trắc học.');

      const attRes = cred.response as AuthenticatorAttestationResponse & {
        getPublicKey?: () => ArrayBuffer | null;
      };
      const spkiBuf = attRes.getPublicKey?.();
      if (!spkiBuf) {
        throw new Error('Thiết bị không trả về khóa công khai chuẩn WebAuthn.');
      }

      await firstValueFrom(
        this.api.registerBiometricDevice({
          credentialId: cred.id,
          publicKeySpki: bufferToBase64Url(spkiBuf),
          clientDataJson: bufferToBase64Url(attRes.clientDataJSON),
        })
      );

      this.toast.success('Đã liên kết Face ID / Vân tay cho thiết bị này.');
      await this.refreshState();
    } catch (err: unknown) {
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError') {
        this.toast.error('Bạn đã hủy hoặc xác thực Face ID / Vân tay không thành công.');
      } else {
        this.toast.error(err instanceof Error ? err.message : 'Đăng ký Face ID / Vân tay thất bại.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async confirmResetBiometric(): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    try {
      await firstValueFrom(this.api.resetBiometricDevice());
      this.isResetConfirmOpen.set(false);
      this.toast.success('Đã gỡ thiết bị chấm công. Bạn có thể đăng ký lại trên máy mới.');
      await this.refreshState();
    } catch (err: unknown) {
      this.toast.error(err instanceof Error ? err.message : 'Không thể gỡ thiết bị.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async punch(punchType: 'check_in' | 'check_out'): Promise<void> {
    if (this.isSubmitting()) return;
    const s = this.summary();
    if (!s) return;

    if (!s.hasBiometricDevice || !s.webAuthnCredentialId) {
      this.toast.error('Vui lòng đăng ký Face ID / Vân tay trên thiết bị này trước khi chấm công.');
      return;
    }

    if (!this.isWebAuthnSupported) {
      this.toast.error('Trình duyệt không hỗ trợ xác thực Face ID / Vân tay.');
      return;
    }

    this.isSubmitting.set(true);
    try {
      const reading = await this.locateGps();
      if (!reading) {
        throw new Error(this.gpsError() || 'Không lấy được vị trí GPS.');
      }

      if (s.branchLatitude == null || s.branchLongitude == null) {
        throw new Error('Chi nhánh chưa được cấu hình tọa độ GPS.');
      }

      const dist = Math.round(haversineMeters(reading.lat, reading.lng, s.branchLatitude, s.branchLongitude));
      const allowed = s.allowedRadiusMeters || 150;
      if (dist > allowed) {
        throw new Error(`Bạn đang cách ${s.branchName || 'chi nhánh'} ${dist}m (vượt giới hạn ${allowed}m).`);
      }

      if (reading.accuracy > (s.maxGpsAccuracyMeters || 150)) {
        throw new Error(`Sai số GPS quá lớn (${reading.accuracy}m). Vui lòng đứng nơi thoáng và thử lại.`);
      }

      await this.refreshState();
      const ch = this.challenge();
      if (!ch) throw new Error('Không lấy được mã thử thách xác thực.');

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToBuffer(ch),
          allowCredentials: [
            {
              id: base64UrlToBuffer(s.webAuthnCredentialId),
              type: 'public-key',
            },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion) throw new Error('Đã hủy xác thực sinh trắc học.');

      const res = assertion.response as AuthenticatorAssertionResponse;
      const punchRes = await firstValueFrom(
        this.api.mobilePunch({
          punchType,
          latitude: reading.lat,
          longitude: reading.lng,
          accuracyMeters: reading.accuracy,
          credentialId: assertion.id,
          clientDataJson: bufferToBase64Url(res.clientDataJSON),
          authenticatorData: bufferToBase64Url(res.authenticatorData),
          signature: bufferToBase64Url(res.signature),
        })
      );

      this.toast.success(punchRes.message);
      await this.refreshState();
    } catch (err: unknown) {
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError') {
        this.toast.error('Xác thực Face ID / Vân tay bị hủy hoặc không khớp thiết bị đã đăng ký.');
      } else {
        this.toast.error(err instanceof Error ? err.message : 'Chấm công thất bại.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  formatTimeOnly(val: string | null | undefined): string {
    if (!val) return '--:--';
    const m = String(val).match(/(\d{2}:\d{2})/);
    return m ? m[1] : String(val).slice(0, 5);
  }

  getStatusLabel(item: { attendanceStatus: string; lateMinutes?: number; earlyLeaveMinutes?: number }): string {
    switch (item.attendanceStatus) {
      case 'on_time':
        return 'Đúng giờ';
      case 'late':
        return item.lateMinutes ? `Đi muộn ${item.lateMinutes}p` : 'Đi muộn';
      case 'early_leave':
        return item.earlyLeaveMinutes ? `Về sớm ${item.earlyLeaveMinutes}p` : 'Về sớm';
      case 'missing_punch':
        return 'Quên chấm';
      case 'absent':
        return 'Vắng mặt';
      default:
        return item.attendanceStatus || '--';
    }
  }

  getStatusTone(status: string): string {
    if (status === 'on_time') return 'success';
    if (status === 'late' || status === 'early_leave') return 'warning';
    return 'danger';
  }
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
