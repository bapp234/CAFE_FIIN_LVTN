import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { buildAdminUrl, resolveAdminOrigin } from '../../core/api_config';
import {
  LucideArrowLeft,
  LucideChevronRight,
  LucideEye,
  LucideGlobe,
  LucideImage,
  LucideLink,
  LucideList,
  LucidePanelRightClose,
  LucidePanelRightOpen,
  LucidePenTool,
  LucideRotateCcw,
  LucideSave,
  LucideSlidersHorizontal,
  LucideTrash2,
  LucideUndo2,
  LucideX,
} from '@lucide/angular';
import { CmsMediaPickerModalComponent } from '../../admin/modules/cms/components/cms_media_picker_modal/cms_media_picker_modal';
import { resolveBackendUrl } from '../../core/api_config';
import { CmsLiveEditorService, CmsOverrideListItem } from '../../core/cms_inline_editor';

interface QuickPageRoute {
  path: string;
  label: string;
  group: string;
}

@Component({
  selector: 'app-odoo-cms-overlay',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    CmsMediaPickerModalComponent,
    LucideArrowLeft,
    LucideChevronRight,
    LucideEye,
    LucideGlobe,
    LucideImage,
    LucideLink,
    LucideList,
    LucidePanelRightClose,
    LucidePanelRightOpen,
    LucidePenTool,
    LucideRotateCcw,
    LucideSave,
    LucideSlidersHorizontal,
    LucideTrash2,
    LucideUndo2,
    LucideX,
  ],
  templateUrl: './odooCmsOverlay.html',
  styleUrl: './odooCmsOverlay.css',
})
export class WidgetOdooCmsOverlay implements OnInit {
  readonly editor = inject(CmsLiveEditorService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  readonly drawerOpen = signal<boolean>(true);
  readonly activeTab = signal<'inspector' | 'changes'>('inspector');
  readonly confirmResetAll = signal<boolean>(false);

  readonly pageRoutes: QuickPageRoute[] = [
    { path: '/', label: 'Trang Giới Thiệu (/)', group: 'LANDING' },
    { path: '/home', label: 'Trang Đặt Món (/home)', group: 'HOME' },
    { path: '/san-pham', label: 'Thực Đơn (/san-pham)', group: 'SAN_PHAM' },
    { path: '/tin-tuc', label: 'Tin Tức (/tin-tuc)', group: 'TIN_TUC' },
    { path: '/uu-dai', label: 'Ưu Đãi (/uu-dai)', group: 'UU_DAI' },
    { path: '/chinh-sach-doi-tra', label: 'Chính Sách (/chinh-sach-doi-tra)', group: 'CHINH_SACH_DOI_TRA' },
    { path: '/landing-cms', label: 'Trang CMS Cũ (/landing-cms)', group: 'LANDING_CMS' },
  ];

  readonly quickHrefPresets = [
    { label: 'Giới thiệu', href: '/' },
    { label: 'Đặt món', href: '/home' },
    { label: 'Thực đơn', href: '/san-pham' },
    { label: 'Tin tức', href: '/tin-tuc' },
    { label: 'Ưu đãi', href: '/uu-dai' },
    { label: 'Chính sách', href: '/chinh-sach-doi-tra' },
  ];

  readonly activePageRoute = computed(() => {
    const p = this.editor.currentPath().split('?')[0].replace(/\/+$/, '') || '/';
    return this.pageRoutes.some((r) => r.path === p) ? p : '/';
  });

  readonly resolvedPreviewSrc = computed(() => {
    const sel = this.editor.selectedTarget();
    if (!sel || sel.kind !== 'img') return '';
    return resolveBackendUrl(sel.src);
  });

  constructor() {
    effect(() => {
      if (this.editor.selectedTarget()) {
        this.activeTab.set('inspector');
        this.drawerOpen.set(true);
      }
    });
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (window.location.search.includes('cmsEdit=1')) {
      this.editor.setEditMode(true);
    }
  }

  onSwitchPage(targetPath: string): void {
    if (!targetPath) return;
    if (this.router.url.split('?')[0].replace(/\/+$/, '') === '/admin/cms/live-editor') {
      void this.router.navigate([], {
        queryParams: { page: targetPath },
        queryParamsHandling: 'merge',
      });
      return;
    }

    const keepEdit = this.editor.isEditMode();
    void this.router.navigate([targetPath], {
      queryParams: keepEdit ? { cmsEdit: '1' } : undefined,
    });
  }

  openAdminCms(): void {
    this.editor.setEditMode(false);
    if (this.router.url.split('?')[0].replace(/\/+$/, '') === '/admin/cms/live-editor') {
      void this.router.navigateByUrl('/admin/cms/trang-va-section');
      return;
    }

    if (resolveAdminOrigin()) {
      window.location.href = buildAdminUrl('/admin/cms/trang-va-section');
      return;
    }
    void this.router.navigate(['/admin/cms/trang-va-section']);
  }

  async onPublish(): Promise<void> {
    await this.editor.publishChanges();
  }

  onDiscard(): void {
    this.editor.discardDrafts();
    this.confirmResetAll.set(false);
  }

  onResetOverrideItem(item: CmsOverrideListItem): void {
    this.editor.resetOverride(item.scope, item.key);
  }

  onConfirmResetAll(): void {
    if (!this.confirmResetAll()) {
      this.confirmResetAll.set(true);
      return;
    }
    this.editor.resetAllForCurrentPage();
    this.confirmResetAll.set(false);
  }
}
