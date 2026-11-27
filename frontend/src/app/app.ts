import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { initGlobalCmsInspector } from './core/cms_inline_editor';
import { WidgetCartDrawer } from './widgets/widget_cart_drawer/cart_drawer';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, WidgetCartDrawer],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly title = signal('coffee-shop-web');

  protected readonly isCustomerRoute = computed(() => {
    const url = this.router.url;
    return !url.startsWith('/admin') && !url.startsWith('/staff');
  });

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      initGlobalCmsInspector(this.http, this.router, this.destroyRef);
    }
  }
}
