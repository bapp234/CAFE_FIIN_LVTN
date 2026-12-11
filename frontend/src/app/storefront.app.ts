import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { WidgetCartDrawer } from './widgets/widget_cart_drawer/cart_drawer';

/**
 * Root component độc lập cho Website Khách Hàng (fiincoffee-storefront).
 * Hoàn toàn tách rời khỏi Cổng Quản Trị (/admin) và POS (/pos) để sau này có thể thay thế Web khác dễ dàng.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, WidgetCartDrawer],
  template: `
    <router-outlet />
    <app-widget-cart-drawer />
  `,
})
export class StorefrontStandaloneApp {}
