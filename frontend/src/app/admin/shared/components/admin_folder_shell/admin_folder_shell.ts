import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdminSession } from '../../../core/admin_session';

export interface AdminFolderTab {
  label: string;
  /** Dùng cho điều hướng theo sub-route (mặc định render <router-outlet />). */
  route?: string | readonly string[];
  /** Dùng cho chuyển tab nội bộ theo signal (khi useRouterOutlet = false). */
  id?: string;
  /** Mã quyền bắt buộc để hiển thị tab con này. */
  permission?: string;
  /** Danh sách mã quyền (chỉ cần có ít nhất 1). */
  anyPermissions?: readonly string[];
  /** Chỉ hiển thị tab trên thiết bị di động (<= 768px), ẩn trên desktop. */
  mobileOnly?: boolean;
}

/**
 * Khung thẻ hồ sơ dạng thư mục (Folder Shell) dùng chung cho các màn hình nhiều tab trong Admin.
 */
@Component({
  selector: 'app-admin-folder-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './admin_folder_shell.html',
  styleUrl: './admin_folder_shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminFolderShellComponent {
  private readonly session = inject(AdminSession);

  readonly tabs = input.required<readonly AdminFolderTab[]>();
  readonly useRouterOutlet = input<boolean>(true);
  readonly activeTabId = input<string | null>(null);
  readonly ariaLabel = input<string>('Thanh điều hướng tab');

  readonly tabSelect = output<string>();

  readonly visibleTabs = computed<readonly AdminFolderTab[]>(() =>
    this.tabs().filter((tab) => {
      if (tab.permission && !this.session.hasPermission(tab.permission)) return false;
      if (tab.anyPermissions && tab.anyPermissions.length > 0 && !this.session.hasAnyPermission(tab.anyPermissions)) {
        return false;
      }
      return true;
    }),
  );
}
