import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, PLATFORM_ID } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterOutlet,
} from '@angular/router';
import { AdminSession, TAB_SESSION_STORAGE_KEY } from './admin/core/admin_session';
import { initGlobalCmsInspector } from './core/cms_inline_editor';
import { AppLoaderService } from './services/app_loader_service';
import { WidgetCartDrawer } from './widgets/widget_cart_drawer/cart_drawer';
import { WidgetGlobalLoader } from './widgets/widget_global_loader/globalLoader';
import { WidgetOdooCmsOverlay } from './widgets/widget_odoo_cms_overlay/odooCmsOverlay';

/**
 * Root component độc lập cho Website Khách Hàng (fiincoffee-storefront).
 * Hoàn toàn tách rời khỏi Cổng Quản Trị (/admin) và POS (/pos) để sau này có thể thay thế Web khác dễ dàng.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, WidgetCartDrawer, WidgetGlobalLoader, WidgetOdooCmsOverlay],
  template: `
    <app-widget-global-loader />
    <router-outlet />
    <app-widget-cart-drawer />
    @if (canUseOdooCms()) {
      <app-odoo-cms-overlay />
    }
  `,
})
export class StorefrontStandaloneApp {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly adminSession = inject(AdminSession);
  private readonly appLoader = inject(AppLoaderService);

  protected readonly canUseOdooCms = computed(() => {
    if (!this.adminSession.user()) return false;
    return this.adminSession.hasPermission('CMS_PAGES') || this.adminSession.can('cms');
  });

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const initialPath = window.location.pathname || '/';
      const initialVariant = this.appLoader.resolveVariantForUrl(initialPath);
      const cleanInit = initialPath.split('?')[0].split('#')[0].toLowerCase();
      const waitManualInit = cleanInit === '/' || cleanInit === '' || cleanInit === '/landing-v2';
      this.appLoader.startOverlay(initialVariant, waitManualInit);

      let firstNavHandled = false;
      const sub = this.router.events.subscribe((e) => {
        if (e instanceof NavigationStart) {
          if (firstNavHandled) {
            this.appLoader.onRouteStart(e.url);
          }
        } else if (e instanceof NavigationEnd) {
          firstNavHandled = true;
          this.appLoader.onRouteEnd(e.urlAfterRedirects || e.url || '/');
        } else if (e instanceof NavigationCancel || e instanceof NavigationError) {
          firstNavHandled = true;
          this.appLoader.onRouteError();
        }
      });
      this.destroyRef.onDestroy(() => sub.unsubscribe());

      initGlobalCmsInspector(this.http, this.router, this.destroyRef);
      const hashMatch = window.location.hash.match(/(?:^#|&)cmsToken=([^&]+)/);
      if (hashMatch?.[1]) {
        try {
          window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, decodeURIComponent(hashMatch[1]));
        } catch {
          // ignore storage errors
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      void this.adminSession.restoreSession();
    }
  }
}
