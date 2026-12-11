import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Root component riêng cho bản đóng gói độc lập FiinCoffee POS Desktop.
 * Không nạp bất kỳ trang Web khách hàng hay cổng Admin nào.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class PosStandaloneApp {}
