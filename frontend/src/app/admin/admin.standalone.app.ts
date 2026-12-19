import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, PLATFORM_ID } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterOutlet,
} from '@angular/router';
import { AppLoaderService } from '../services/app_loader_service';
import { initGlobalCmsInspector } from '../core/cms_inline_editor';
import { WidgetGlobalLoader } from '../widgets/widget_global_loader/globalLoader';

/**
 * Root component độc lập cho Cổng Quản Trị Hệ Thống (fiincoffee-admin).
 * Không nạp bất kỳ trang hay widget nào của Website Khách Hàng.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, WidgetGlobalLoader],
  template: `
    <app-widget-global-loader />
    <router-outlet />
  `,
})
export class AdminStandaloneApp {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly appLoader = inject(AppLoaderService);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.appLoader.startOverlay('admin', false);

      let firstNavHandled = false;
      const sub = this.router.events.subscribe((e) => {
        if (e instanceof NavigationStart) {
          if (firstNavHandled) {
            this.appLoader.onRouteStart(e.url);
          }
        } else if (e instanceof NavigationEnd) {
          firstNavHandled = true;
          this.appLoader.onRouteEnd(e.urlAfterRedirects || e.url || '/admin');
        } else if (e instanceof NavigationCancel || e instanceof NavigationError) {
          firstNavHandled = true;
          this.appLoader.onRouteError();
        }
      });
      this.destroyRef.onDestroy(() => sub.unsubscribe());
      initGlobalCmsInspector(this.http, this.router, this.destroyRef);
    }
  }
}
