import { isPlatformBrowser } from '@angular/common';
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
import { WidgetGlobalLoader } from '../widgets/widget_global_loader/globalLoader';

/**
 * Root component riêng cho bản đóng gói độc lập FiinCoffee POS Desktop.
 * Không nạp bất kỳ trang Web khách hàng hay cổng Admin nào.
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
export class PosStandaloneApp {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly appLoader = inject(AppLoaderService);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.appLoader.startOverlay('ticket', false);

      let firstNavHandled = false;
      const sub = this.router.events.subscribe((e) => {
        if (e instanceof NavigationStart) {
          if (firstNavHandled) {
            this.appLoader.onRouteStart(e.url);
          }
        } else if (e instanceof NavigationEnd) {
          firstNavHandled = true;
          this.appLoader.onRouteEnd(e.urlAfterRedirects || e.url || '/pos/start');
        } else if (e instanceof NavigationCancel || e instanceof NavigationError) {
          firstNavHandled = true;
          this.appLoader.onRouteError();
        }
      });
      this.destroyRef.onDestroy(() => sub.unsubscribe());
    }
  }
}
