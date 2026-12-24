import { Routes } from '@angular/router';
import { posShiftOpenGuard, posStaffAuthGuard } from './core/pos_guards';
import { PosLayoutComponent } from './layout/pos_layout/pos_layout';

/**
 * Cổng Bán Hàng Quầy (/pos) — Kiến trúc phân tầng đồng bộ với /admin.
 */
export const POS_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'start' },
  {
    path: 'start',
    loadComponent: () =>
      import('./pages/pos_start/pos_start').then((m) => m.PosStartComponent),
    title: 'Mở khóa & Nhận ca · FiinCoffee POS',
  },
  {
    path: '',
    component: PosLayoutComponent,
    canActivate: [posStaffAuthGuard],
    children: [
      {
        path: 'floor',
        canActivate: [posShiftOpenGuard],
        loadComponent: () =>
          import('./modules/floor/pos_floor/pos_floor').then((m) => m.PosFloorComponent),
        title: 'Sơ đồ bàn · FiinCoffee POS',
      },
      {
        path: 'counter',
        canActivate: [posShiftOpenGuard],
        loadComponent: () =>
          import('./modules/counter/pos_counter/pos_counter').then((m) => m.PosCounterComponent),
        title: 'Bán hàng quầy · FiinCoffee POS',
      },
      {
        path: 'orders',
        loadComponent: () =>
          import('./modules/orders/pos_orders/pos_orders').then((m) => m.PosOrdersComponent),
        title: 'Đơn hàng · FiinCoffee POS',
      },
      {
        path: 'online',
        loadComponent: () =>
          import('./modules/online/pos_online/pos_online').then((m) => m.PosOnlineComponent),
        title: 'Đơn Online · FiinCoffee POS',
      },
      {
        path: 'kds',
        loadComponent: () =>
          import('./modules/kds/pos_kds/pos_kds').then((m) => m.PosKdsComponent),
        title: 'Barista KDS · FiinCoffee POS',
      },
      {
        path: 'shift',
        loadComponent: () =>
          import('./modules/shift/pos_shift/pos_shift').then((m) => m.PosShiftComponent),
        title: 'Ca & Két tiền · FiinCoffee POS',
      },
    ],
  },
];
