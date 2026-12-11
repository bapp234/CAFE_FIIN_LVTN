import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import {
  AdminFolderShellComponent,
  AdminFolderTab,
} from '../../../shared/components/admin_folder_shell/admin_folder_shell';
import { CmsAdminService } from '../services/cms_admin_service';

@Component({
  selector: 'app-cms-vault',
  templateUrl: './cms_vault.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminFolderShellComponent],
})
export class CmsVault implements OnInit {
  private readonly cmsService = inject(CmsAdminService);

  /**
   * 3 tab của Kho:
   * - Kho Media
   * - Kho bài viết
   * - Kho lưu nháp: ẩn/hiện động dựa trên UserId đang đăng nhập (khi có >= 1 bài nháp làm chủ hoặc được chia sẻ)
   */
  readonly visibleTabs = computed<readonly AdminFolderTab[]>(() => {
    const draftCount = this.cmsService.myDraftCount();
    const baseTabs: AdminFolderTab[] = [
      { label: 'Kho Media', route: 'media', permission: 'CMS_VAULT_MEDIA' },
      { label: 'Kho bài viết', route: 'bai-viet', permission: 'CMS_VAULT_ARTICLES' },
    ];
    if (draftCount > 0) {
      baseTabs.push({ label: `Kho lưu nháp (${draftCount})`, route: 'luu-nhap', permission: 'CMS_VAULT_DRAFTS' });
    }
    return baseTabs;
  });

  ngOnInit(): void {
    void this.cmsService.refreshMyDraftCount();
  }
}
