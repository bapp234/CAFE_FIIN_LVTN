import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterOutlet,
} from '@angular/router';
import { AdminSession } from './admin/core/admin_session';
import { initGlobalCmsInspector } from './core/cms_inline_editor';
import { initSmartTelHandler } from './core/smart_tel_handler';
import { AppLoaderService } from './services/app_loader_service';
import { WidgetCartDrawer } from './widgets/widget_cart_drawer/cart_drawer';
import { WidgetGlobalLoader } from './widgets/widget_global_loader/globalLoader';
import { WidgetOdooCmsOverlay } from './widgets/widget_odoo_cms_overlay/odooCmsOverlay';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, WidgetCartDrawer, WidgetOdooCmsOverlay, WidgetGlobalLoader],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly adminSession = inject(AdminSession);
  private readonly appLoader = inject(AppLoaderService);

  protected readonly title = signal('coffee-shop-web');
  protected readonly currentUrl = signal<string>('/');

  protected readonly isCustomerRoute = computed(() => {
    const url = this.currentUrl();
    return !url.startsWith('/admin') && !url.startsWith('/staff') && !url.startsWith('/pos');
  });

  protected readonly canUseOdooCms = computed(() => {
    if (!this.adminSession.user()) return false;
    return this.adminSession.hasPermission('CMS_PAGES') || this.adminSession.can('cms');
  });

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const initialPath = window.location.pathname || '/';
      this.currentUrl.set(initialPath);

      // Kích hoạt màn hình preload ngay khung hình đầu theo đúng khu vực (Mẫu 1 · 2 · 3 · 6)
      const initialVariant = this.appLoader.resolveVariantForUrl(initialPath);
      const cleanInit = initialPath.split('?')[0].split('#')[0].toLowerCase();
      const waitManualInit =
        cleanInit === '/' || cleanInit === '' || cleanInit === '/landing-v2' || initialVariant === 'admin';
      this.appLoader.startOverlay(initialVariant, waitManualInit);

      let firstNavHandled = false;
      const sub = this.router.events.subscribe((e) => {
        if (e instanceof NavigationStart) {
          if (firstNavHandled) {
            this.appLoader.onRouteStart(e.url);
          }
        } else if (e instanceof NavigationEnd) {
          firstNavHandled = true;
          const finalUrl = e.urlAfterRedirects || e.url || '/';
          this.currentUrl.set(finalUrl);
          this.appLoader.onRouteEnd(finalUrl);
        } else if (e instanceof NavigationCancel || e instanceof NavigationError) {
          firstNavHandled = true;
          this.appLoader.onRouteError();
        }
      });
      this.destroyRef.onDestroy(() => sub.unsubscribe());

      initGlobalCmsInspector(this.http, this.router, this.destroyRef);
      initSmartTelHandler(this.destroyRef);
      void this.adminSession.restoreSession().finally(() => {
        if (initialVariant === 'admin') {
          this.appLoader.setProgress(92, 'Đang mở giao diện phân hệ...');
          this.appLoader.completeOverlay();
        }
      });
    }
  }
}
