import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AdminFolderShellComponent, AdminFolderTab } from '../../../shared/components/admin_folder_shell/admin_folder_shell';

@Component({
  selector: 'app-cms-articles',
  templateUrl: './cms_articles.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class CmsArticles {
  readonly tabs: readonly AdminFolderTab[] = [
    { label: 'Quy trình & Lên lịch', route: 'quy-trinh-xuat-ban' },
    { label: 'Chuyên mục bài viết', route: 'chuyen-muc-bai-viet' },
  ];
}
