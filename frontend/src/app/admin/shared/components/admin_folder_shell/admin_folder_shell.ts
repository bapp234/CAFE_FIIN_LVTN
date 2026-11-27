import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

export interface AdminFolderTab {
  label: string;
  /** Dùng cho điều hướng theo sub-route (mặc định render <router-outlet />). */
  route?: string | readonly string[];
  /** Dùng cho chuyển tab nội bộ theo signal (khi useRouterOutlet = false). */
  id?: string;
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
  readonly tabs = input.required<readonly AdminFolderTab[]>();
  readonly useRouterOutlet = input<boolean>(true);
  readonly activeTabId = input<string | null>(null);
  readonly ariaLabel = input<string>('Thanh điều hướng tab');

  readonly tabSelect = output<string>();
}
