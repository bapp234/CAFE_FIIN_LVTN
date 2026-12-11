import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Root component độc lập cho Cổng Quản Trị Hệ Thống (fiincoffee-admin).
 * Không nạp bất kỳ trang hay widget nào của Website Khách Hàng.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class AdminStandaloneApp {}
