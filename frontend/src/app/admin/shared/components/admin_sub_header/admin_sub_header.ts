import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type SubHeaderVariant = 'card' | 'stripe';

/**
 * AdminSubHeaderComponent - Thanh điều khiển / bộ lọc dùng chung cho trang Admin.
 *
 * Thiết kế theo chuẩn HRM phong cách Cafe Saigon Vintage:
 * - Hỗ trợ 2 biến thể:
 *   + 'card': bo tròn, viền xung quanh, bóng mờ nhẹ (dùng cho các trang Dashboard)
 *   + 'stripe': viền đáy, tràn mép (dùng cho thanh toolbar đầu các Folder Tab)
 * - Sử dụng Content Projection (ng-content) linh hoạt:
 *   + Vị trí bên trái [start] hoặc [left]: truyền combobox lọc, search box, nút làm mới,...
 *   + Vị trí bên phải [end] hoặc [right]: truyền thẻ kỳ báo cáo, count badge, nút xuất/nhập/thêm mới,...
 */
@Component({
  selector: 'app-admin-sub-header',
  templateUrl: './admin_sub_header.html',
  styleUrl: './admin_sub_header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class AdminSubHeaderComponent {
  /** Biến thể hiển thị: 'card' (mặc định) cho Dashboard hoặc 'stripe' cho Folder Tabs */
  readonly variant = input<SubHeaderVariant>('card');

  /** Nhãn ARIA mô tả thanh công cụ cho trợ năng */
  readonly ariaLabel = input<string>('Thanh công cụ bộ lọc và điều khiển');
}
