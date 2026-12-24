import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { PosApiService } from '../../shared/services/pos_api.service';
import { PosConfigService } from '../../shared/services/pos_config.service';
import { PosStateService } from '../../shared/services/pos_state.service';
import { PosPrintPreviewComponent } from '../../shared/components/pos_print_preview/pos_print_preview';
import { PosBillPanelComponent } from '../../shared/components/pos_bill_panel/pos_bill_panel';
import { PosUpdateModalComponent } from '../../shared/components/pos_update_modal/pos_update_modal';
import { PosAttendanceQrModalComponent } from '../../shared/components/pos_attendance_qr_modal/pos_attendance_qr_modal';
import { PosDesktopUpdaterService } from '../../shared/services/pos_desktop_updater.service';
import { AdminToast } from '../../../admin/shared/components/admin_toast/admin_toast';

@Component({
  selector: 'app-pos-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    PosPrintPreviewComponent,
    PosBillPanelComponent,
    PosUpdateModalComponent,
    PosAttendanceQrModalComponent,
    AdminToast,
  ],
  templateUrl: './pos_layout.html',
  styleUrl: './pos_layout.css',
})
export class PosLayoutComponent {
  readonly pos = inject(PosStateService);
  readonly config = inject(PosConfigService);
  readonly updater = inject(PosDesktopUpdaterService);
  private readonly posApi = inject(PosApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly showOpenTablesMenu = signal(false);
  readonly showAttendanceQr = signal(false);
  readonly isRouteLoading = signal(false);
  readonly currentTime = signal(this.formatClock());

  constructor() {
    this.pos.syncBootstrapFromServer();
    const timer = setInterval(() => this.currentTime.set(this.formatClock()), 15000);
    const kdsPollTimer = setInterval(() => this.pos.syncKdsQueueFromServer(true), 3000);
    let hideLoaderTimer: ReturnType<typeof setTimeout> | null = null;

    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e instanceof NavigationStart) {
        if (hideLoaderTimer) clearTimeout(hideLoaderTimer);
        this.isRouteLoading.set(true);
      } else if (
        e instanceof NavigationEnd ||
        e instanceof NavigationCancel ||
        e instanceof NavigationError
      ) {
        if (hideLoaderTimer) clearTimeout(hideLoaderTimer);
        hideLoaderTimer = setTimeout(() => this.isRouteLoading.set(false), 180);
      }
    });

    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      clearInterval(kdsPollTimer);
      if (hideLoaderTimer) clearTimeout(hideLoaderTimer);
    });
  }

  private formatClock(): string {
    return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url)
    ),
    { initialValue: this.router.url }
  );

  readonly showCashierPanel = computed(() => {
    const url = this.currentUrl();
    return url.startsWith('/pos/counter') || url.startsWith('/pos/floor');
  });

  switchOrder(clientOrderId: string) {
    this.pos.selectActiveOrder(clientOrderId);
    this.showOpenTablesMenu.set(false);
    if (!this.showCashierPanel()) {
      void this.router.navigate(['/pos/counter']);
    }
  }

  lockTerminal() {
    // Xóa sạch phiên nhân viên & quyền trên client để nút Back không thể quay lại phiên cũ
    this.pos.activeStaff.set({
      staffId: 0,
      fullName: 'Chưa đăng nhập',
      initials: 'NV',
      role: 'Cashier',
      roleLabel: 'Thu ngân',
      pin: '',
      defaultRoute: '/pos/counter',
    });
    this.pos.staffPermissions.set([]);
    this.pos.serverShiftId.set(null);
    this.pos.shift.update((s) => ({ ...s, isOpen: false, cashierName: 'Chưa mở ca' }));

    this.posApi.logoutPos().subscribe({
      next: () => void this.router.navigate(['/pos/start']),
      error: () => void this.router.navigate(['/pos/start']),
    });
  }

  shortCashierName(): string {
    const parts = this.pos.shift().cashierName.trim().split(/\s+/);
    return parts.length >= 2 ? parts.slice(-2).join(' ') : this.pos.shift().cashierName;
  }

  cashierInitials(): string {
    const parts = this.pos.shift().cashierName.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return this.pos.shift().cashierName.slice(0, 2).toUpperCase();
  }

  syncTooltip(): string {
    const last = this.pos.lastSyncedAt();
    if (!last) return 'Đồng bộ thực đơn, cấu hình máy in & VietQR từ ERP';
    const d = new Date(last);
    const formatted = Number.isNaN(d.getTime())
      ? last
      : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `Đồng bộ cấu hình & thực đơn (lần cuối: ${formatted})`;
  }
}
