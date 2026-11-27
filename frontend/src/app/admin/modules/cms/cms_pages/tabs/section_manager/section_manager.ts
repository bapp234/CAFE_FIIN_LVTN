import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  LucideExternalLink,
  LucideMonitor,
  LucidePenTool,
  LucideSave,
  LucideSmartphone,
  LucideUndo2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../../../components/cms_media_picker_modal/cms_media_picker_modal';
import { CmsPlacementDto } from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

@Component({
  selector: 'app-cms-section-manager-tab',
  templateUrl: './section_manager.html',
  styleUrl: './section_manager.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    AdminSubHeaderComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    CmsMediaPickerModalComponent,
    LucidePenTool,
    LucideExternalLink,
    LucideSave,
    LucideMonitor,
    LucideSmartphone,
    LucideUndo2,
  ],
})
export class CmsSectionManagerTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  readonly previewFrame = viewChild<ElementRef<HTMLIFrameElement>>('previewFrame');

  readonly isSaving = signal<boolean>(false);
  readonly previewViewport = signal<'desktop' | 'mobile'>('desktop');
  readonly isInspectMode = signal<boolean>(false);
  readonly placements = signal<CmsPlacementDto[]>([]);

  readonly savedOverrides = signal<Record<string, string>>({});
  readonly draftOverrides = signal<Record<string, string>>({});
  readonly dirtyOverrideCount = signal<number>(0);
  readonly pickingImageKey = signal<string>('');
  readonly isMediaPickerOpen = signal<boolean>(false);

  readonly pageFilter = signal<string>('LANDING');
  readonly activePreviewGroup = signal<string>('LANDING');

  readonly hasUnsavedChanges = computed<boolean>(() => this.dirtyOverrideCount() > 0);
  readonly dirtyCount = computed<number>(() => this.dirtyOverrideCount());
  readonly targetPageGroup = computed<string>(
    () => this.activePreviewGroup() || this.pageFilter() || 'LANDING',
  );

  readonly pageOptions = computed<ComboOption[]>(() => {
    const groups = new Map<string, string>();
    for (const p of this.placements()) {
      if (p.pageGroup !== 'GLOBAL' && !groups.has(p.pageGroup)) {
        groups.set(p.pageGroup, p.pageRoute);
      }
    }
    const list: ComboOption[] = [];
    for (const [grp, route] of groups.entries()) {
      list.push({ value: grp, label: this.formatPageLabel(grp, route) });
    }
    if (list.length === 0) {
      list.push({ value: 'LANDING', label: 'Trang Landing (/)' });
    }
    return list;
  });

  readonly livePreviewPath = computed<string>(() => {
    const grp = this.pageFilter();
    const match = this.placements().find((p) => p.pageGroup === grp);
    const route = match?.pageRoute || (grp === 'HOME' ? '/home' : '/');
    return route.startsWith('/') ? route : '/';
  });

  readonly liveIframeUrl = computed<SafeResourceUrl>(() => {
    const path = this.livePreviewPath();
    const sep = path.includes('?') ? '&' : '?';
    return this.sanitizer.bypassSecurityTrustResourceUrl(`${path}${sep}cmsPreview=1`);
  });

  ngOnInit(): void {
    void this.loadPlacements();
    void this.loadPageOverrides(this.targetPageGroup());

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'CMS_INLINE_OVERRIDE' && event.data?.key) {
        const key = String(event.data.key);
        const value = String(event.data.value ?? '');
        this.draftOverrides.update((prev) => ({ ...prev, [key]: value }));
        this.dirtyOverrideCount.update((n) => n + 1);
      } else if (event.data?.type === 'CMS_PICK_IMAGE' && event.data?.key) {
        this.pickingImageKey.set(String(event.data.key));
        this.isMediaPickerOpen.set(true);
      } else if (event.data?.type === 'CMS_PREVIEW_READY') {
        this.syncPreviewState();
      } else if (event.data?.type === 'CMS_PREVIEW_ROUTE_CHANGED' && event.data?.pageGroup) {
        const nextGroup = String(event.data.pageGroup).toUpperCase();
        if (nextGroup !== this.activePreviewGroup()) {
          this.activePreviewGroup.set(nextGroup);
          this.dirtyOverrideCount.set(0);
          void this.loadPageOverrides(nextGroup);
        }
        this.postToLiveIframe({ type: 'CMS_SET_INSPECT_MODE', enabled: this.isInspectMode() });
      }
    };
    window.addEventListener('message', onMessage);
    this.destroyRef.onDestroy(() => window.removeEventListener('message', onMessage));
  }

  onPageChanged(pageGroup: string): void {
    this.pageFilter.set(pageGroup);
    this.activePreviewGroup.set(pageGroup);
    this.dirtyOverrideCount.set(0);
    void this.loadPageOverrides(pageGroup);
  }

  toggleInspectMode(): void {
    const next = !this.isInspectMode();
    this.isInspectMode.set(next);
    this.postToLiveIframe({ type: 'CMS_SET_INSPECT_MODE', enabled: next });
  }

  onLiveIframeLoad(): void {
    setTimeout(() => this.syncPreviewState(), 150);
  }

  onMediaPicked(url: string): void {
    const imgKey = this.pickingImageKey();
    if (!imgKey) return;
    this.draftOverrides.update((prev) => ({ ...prev, [imgKey]: url }));
    this.dirtyOverrideCount.update((n) => n + 1);
    this.postToLiveIframe({
      type: 'CMS_APPLY_DRAFT_OVERRIDES',
      overrides: { [imgKey]: url },
    });
    this.pickingImageKey.set('');
    this.isMediaPickerOpen.set(false);
    this.toast.info('Đã cập nhật ảnh xem trước. Bấm "Lưu thay đổi" để áp dụng ra Web thật.');
  }

  discardDraftChanges(): void {
    this.draftOverrides.set({ ...this.savedOverrides() });
    this.dirtyOverrideCount.set(0);
    this.postToLiveIframe({ type: 'CMS_RELOAD_SECTIONS' });
    this.toast.info('Đã hoàn tác toàn bộ thay đổi nháp về bản đang chạy thật.');
  }

  async saveAllDraftChanges(): Promise<void> {
    if (this.dirtyOverrideCount() === 0 || this.isSaving()) return;
    this.isSaving.set(true);
    try {
      const grp = this.targetPageGroup().toUpperCase();
      await firstValueFrom(
        this.cmsService.saveStaticPage({
          pageCode: `CMS_OVERRIDES_${grp}`,
          title: `Nội dung tùy chỉnh trang ${grp}`,
          summary: 'Lưu các chỉnh sửa chữ và hình ảnh trực tiếp từ Web Builder.',
          contentJson: JSON.stringify(this.draftOverrides(), null, 2),
          isActive: true,
        }),
      );
      this.toast.success('Đã lưu và cập nhật thay đổi ra Website thật.');
      await this.loadPageOverrides(grp);
      this.dirtyOverrideCount.set(0);
      this.postToLiveIframe({ type: 'CMS_RELOAD_SECTIONS' });
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi lưu thay đổi ra Website.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openPublicPage(routeOrGroup: string): void {
    let url = '/';
    if (routeOrGroup.startsWith('/')) url = routeOrGroup;
    else if (routeOrGroup === 'HOME') url = '/home';
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  private async loadPlacements(): Promise<void> {
    try {
      const res = await firstValueFrom(this.cmsService.getPlacements());
      if (res.success && res.data) {
        this.placements.set(res.data);
      }
    } catch {
      // fallback to default Landing option
    }
  }

  private async loadPageOverrides(pageGroup: string): Promise<void> {
    try {
      const pageCode = `CMS_OVERRIDES_${pageGroup.toUpperCase()}`;
      const res = await firstValueFrom(this.cmsService.getStaticPageByCode(pageCode));
      if (res.success && res.data?.contentJson) {
        const parsed = JSON.parse(res.data.contentJson) as Record<string, string>;
        this.savedOverrides.set(parsed);
        this.draftOverrides.set({ ...parsed });
        return;
      }
    } catch {
      // chưa có override cho trang này
    }
    this.savedOverrides.set({});
    this.draftOverrides.set({});
  }

  private syncPreviewState(): void {
    this.postToLiveIframe({ type: 'CMS_SET_INSPECT_MODE', enabled: this.isInspectMode() });
    this.postToLiveIframe({
      type: 'CMS_APPLY_DRAFT_OVERRIDES',
      overrides: this.draftOverrides(),
    });
  }

  private postToLiveIframe(payload: {
    type: string;
    overrides?: Record<string, string>;
    enabled?: boolean;
  }): void {
    const frame = this.previewFrame()?.nativeElement;
    frame?.contentWindow?.postMessage(payload, window.location.origin);
  }

  private formatPageLabel(group: string, route: string): string {
    if (group === 'LANDING') return 'Trang Landing (/)';
    if (group === 'HOME') return 'Trang Đặt món (/home)';
    return `${group} (${route})`;
  }
}
