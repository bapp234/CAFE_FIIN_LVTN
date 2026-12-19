import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, Routes } from '@angular/router';
import { adminAuthInterceptor } from './app/admin/core/admin_auth_interceptor';
import { AdminSession, TAB_SESSION_STORAGE_KEY } from './app/admin/core/admin_session';
import { AdminStandaloneApp } from './app/admin/admin.standalone.app';

const STANDALONE_ADMIN_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'admin' },
  {
    path: 'admin',
    loadChildren: () => import('./app/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: 'staff',
    loadChildren: () => import('./app/admin/staff.routes').then((m) => m.STAFF_ROUTES),
  },
  {
    path: 'supplier-quote/:token',
    loadComponent: () =>
      import('./app/pages/page_supplier_quote/supplier_quote').then((m) => m.PageSupplierQuote),
    title: 'Phiếu Báo Giá Nhà Cung Cấp · FiinCoffee',
  },
  { path: '**', redirectTo: 'admin' },
];

bootstrapApplication(AdminStandaloneApp, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(STANDALONE_ADMIN_ROUTES),
    provideHttpClient(withFetch(), withInterceptors([adminAuthInterceptor])),
    provideAppInitializer(() => {
      if (typeof window !== 'undefined') {
        const m = window.location.hash.match(/(?:^#|&)cmsToken=([^&]+)/);
        if (m?.[1]) {
          try {
            window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, decodeURIComponent(m[1]));
          } catch {
            // ignore storage errors
          }
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      }
      return inject(AdminSession).restoreSession();
    }),
  ],
}).catch((err) => console.error(err));
