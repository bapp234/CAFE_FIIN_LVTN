import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideEye,
  LucideList,
  LucidePenTool,
  LucideRotateCcw,
  LucideTrash2,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { TAB_SESSION_STORAGE_KEY } from '../../../../../core/admin_session';
import { buildStorefrontUrl, resolveStorefrontOrigin } from '../../../../../../core/api_config';
import {
  CmsOverridesMap,
  normalizeOverrideEntry,
} from '../../../../../../core/cms_inline_editor';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminDrawer } from '../../../../../shared/components/admin_drawer/admin_drawer';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsStaticPageDto } from '../../../models/cms_models';
import { CmsAdminService } from '../../../services/cms_admin_service';

export interface OdooManagedPage {
  pageGroup: string;
  pageCode: string;
  name: string;
  path: string;
  scopeLabel: 'Toàn web' | 'Theo trang';
  description: string;
}

interface OverridePreviewRow {
  key: string;
  valuePreview: string;
  types: string[];
}

interface PageOverrideState {
  overrides: CmsOverridesMap;
  count: number;
  updatedAt?: string;
  updatedByUsername?: string;
}

const MANAGED_PAGES: OdooManagedPage[] = [
  {
    pageGroup: 'GLOBAL',
    pageCode: 'CMS_OVERRIDES_GLOBAL',
    name: 'Header & Menu dùng chung',
    path: '/',
    scopeLabel: 'Toàn web',
    description: 'Logo, thanh điều hướng & nút đặt món đồng bộ trên tất cả các trang khách hàng.',
  },
  {
    pageGroup: 'LANDING',
    pageCode: 'CMS_OVERRIDES_LANDING',
    name: 'Trang Giới Thiệu · Tri Ân 10 Năm',
    path: '/',
    scopeLabel: 'Theo trang',
    description: '6 slide GSAP, Hero Cắt Dán Sài Gòn, Nhật ký 3D 2016–2026 & Bộ sưu tập thập kỷ.',
  },
  {
    pageGroup: 'HOME',
    pageCode: 'CMS_OVERRIDES_HOME',
    name: 'Trang Đặt Món',
    path: '/home',
    scopeLabel: 'Theo trang',
    description: 'Mặt tiền đặt món, banner khuyến mãi, kệ món nổi bật & thanh điều hướng nhanh.',
  },
  {
    pageGroup: 'SAN_PHAM',
    pageCode: 'CMS_OVERRIDES_SAN_PHAM',
    name: 'Thực Đơn Sản Phẩm',
    path: '/san-pham',
    scopeLabel: 'Theo trang',
    description: 'Tiêu đề thực đơn, bộ lọc nhóm món, nút đặt nhanh & ghi chú giao hàng.',
  },
  {
    pageGroup: 'TIN_TUC',
    pageCode: 'CMS_OVERRIDES_TIN_TUC',
    name: 'Chuyện Phiếm & Tin Tức',
    path: '/tin-tuc',
    scopeLabel: 'Theo trang',
    description: 'Trang danh sách bài viết, tiêu đề chuyên mục & liên kết đọc thêm.',
  },
  {
    pageGroup: 'UU_DAI',
    pageCode: 'CMS_OVERRIDES_UU_DAI',
    name: 'Ưu Đãi Thành Viên',
    path: '/uu-dai',
    scopeLabel: 'Theo trang',
    description: 'Quyền lợi hạng thành viên, mã ưu đãi & nút đăng ký.',
  },
  {
    pageGroup: 'CHINH_SACH_DOI_TRA',
    pageCode: 'CMS_OVERRIDES_CHINH_SACH_DOI_TRA',
    name: 'Chính Sách Đặt Hàng & Đổi Trả',
    path: '/chinh-sach-doi-tra',
    scopeLabel: 'Theo trang',
    description: 'Điều khoản giao hàng, đổi trả & hỗ trợ khách hàng.',
  },
  {
    pageGroup: 'LANDING_CMS',
    pageCode: 'CMS_OVERRIDES_LANDING_CMS',
    name: 'Bản Landing CMS Cũ',
    path: '/landing-cms',
    scopeLabel: 'Theo trang',
    description: 'Trang lưu trữ bố cục CMS dạng block cũ để đối chiếu khi cần.',
  },
];

@Component({
  selector: 'app-cms-section-manager',
  standalone: true,
  templateUrl: './section_manager.html',
  styleUrl: './section_manager.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminGridTableComponent,
    AdminDrawer,
    LucideEye,
    LucideList,
    LucidePenTool,
    LucideRotateCcw,
    LucideTrash2,
  ],
})
export class CmsSectionManagerTab implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);
  private readonly router = inject(Router);

  readonly managedPages = MANAGED_PAGES;
  readonly searchQuery = signal<string>('');
  readonly isLoading = signal<boolean>(false);
  readonly busyPageCode = signal<string>('');
  readonly detailPageCode = signal<string>('');
  readonly confirmResetCode = signal<string>('');

  readonly pageStates = signal<Record<string, PageOverrideState>>({});

  readonly columns: GridColumn[] = [
    {
      key: 'name',
      label: 'Trang Website',
      bold: true,
      subKey: 'description',
      minWidth: '18rem',
      sortable: true,
    },
    {
      key: 'path',
      label: 'Đường dẫn',
      type: 'code',
      width: '10.5rem',
      sortable: true,
    },
    {
      key: 'scopeLabel',
      label: 'Phạm vi',
      type: 'pill',
      width: '7.5rem',
      filterable: true,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      type: 'badge',
      width: '9rem',
      filterable: true,
      badgeMap: {
        CUSTOMIZED: { label: 'Đã tùy chỉnh', variant: 'info' },
        DEFAULT: { label: 'Nguyên bản', variant: 'neutral' },
      },
    },
    {
      key: 'overrideCount',
      label: 'Mục đã sửa',
      type: 'number',
      align: 'right',
      width: '7rem',
      sortable: true,
    },
    {
      key: 'updatedAt',
      label: 'Cập nhật gần nhất',
      type: 'datetime',
      subKey: 'updatedByText',
      width: '11.5rem',
      sortable: true,
    },
  ];

  readonly gridRows = computed<GridRow[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const states = this.pageStates();

    return this.managedPages
      .filter((page) => {
        if (!q) return true;
        return (
          page.name.toLowerCase().includes(q) ||
          page.path.toLowerCase().includes(q) ||
          page.pageCode.toLowerCase().includes(q) ||
          page.description.toLowerCase().includes(q)
        );
      })
      .map((page) => {
        const st = states[page.pageCode] ?? { overrides: {}, count: 0 };
        return {
          _code: page.pageCode,
          _path: page.path,
          _page: page,
          name: page.name,
          description: page.description,
          path: page.path,
          scopeLabel: page.scopeLabel,
          status: st.count > 0 ? 'CUSTOMIZED' : 'DEFAULT',
          overrideCount: st.count,
          updatedAt: st.updatedAt || null,
          updatedByText: st.updatedByUsername ? `bởi ${st.updatedByUsername}` : '',
        };
      });
  });

  readonly activeDetailPage = computed<OdooManagedPage | null>(() => {
    const code = this.detailPageCode();
    if (!code) return null;
    return this.managedPages.find((p) => p.pageCode === code) ?? null;
  });

  readonly activeDetailRows = computed<OverridePreviewRow[]>(() => {
    const code = this.detailPageCode();
    if (!code) return [];
    const map = this.pageStates()[code]?.overrides ?? {};
    return Object.entries(map).map(([key, raw]) => {
      const isImg = key.includes('::img:');
      const entry = normalizeOverrideEntry(raw, isImg);
      const types: string[] = [];
      if (entry.text !== undefined) types.push('Chữ');
      if (entry.href !== undefined) types.push('Link');
      if (entry.src !== undefined) types.push('Ảnh');
      return {
        key,
        valuePreview: entry.text || entry.href || entry.src || '',
        types,
      };
    });
  });

  ngOnInit(): void {
    void this.loadOverrideStats();
  }

  async loadOverrideStats(): Promise<void> {
    this.isLoading.set(true);
    try {
      const targetCodes = this.managedPages.map((p) => p.pageCode);

      const listRes = await firstValueFrom(this.cmsService.getStaticPages()).catch(() => null);
      const listByCode = new Map<string, CmsStaticPageDto>();
      if (listRes?.success && Array.isArray(listRes.data)) {
        for (const item of listRes.data) {
          if (item?.pageCode) {
            listByCode.set(item.pageCode.toUpperCase(), item);
          }
        }
      }

      const nextStates: Record<string, PageOverrideState> = {};

      await Promise.all(
        targetCodes.map(async (code) => {
          let dto: CmsStaticPageDto | null = listByCode.get(code) ?? null;

          if (!dto || dto.contentJson === undefined) {
            const detailRes = await firstValueFrom(
              this.cmsService.getStaticPageByCode(code),
            ).catch(() => null);
            if (detailRes?.success && detailRes.data) {
              dto = detailRes.data;
            }
          }

          const parsed = this.parseOverrides(dto?.contentJson);
          nextStates[code] = {
            overrides: parsed,
            count: Object.keys(parsed).length,
            updatedAt: dto?.updatedAt,
            updatedByUsername: dto?.updatedByUsername,
          };
        }),
      );

      this.pageStates.set(nextStates);
    } catch {
      this.toast.error('Không thể tải danh sách trang CMS.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openOdooLiveEdit(path: string): void {
    if (resolveStorefrontOrigin()) {
      const tabToken =
        typeof window !== 'undefined' && window.sessionStorage
          ? window.sessionStorage.getItem(TAB_SESSION_STORAGE_KEY)
          : null;
      const hash = tabToken ? `#cmsToken=${encodeURIComponent(tabToken)}` : '';
      window.location.href = `${buildStorefrontUrl(path, 'cmsEdit=1')}${hash}`;
      return;
    }
    void this.router.navigate([path], { queryParams: { cmsEdit: '1' } });
  }

  openLivePreview(path: string): void {
    if (resolveStorefrontOrigin()) {
      window.open(buildStorefrontUrl(path), '_blank', 'noopener,noreferrer');
      return;
    }
    void this.router.navigate([path]);
  }

  onRowDblClick(row: GridRow): void {
    const path = String(row['_path'] || '/');
    this.openOdooLiveEdit(path);
  }

  openDetailDrawer(pageCode: string): void {
    this.detailPageCode.set(pageCode);
    this.confirmResetCode.set('');
  }

  closeDetailDrawer(): void {
    this.detailPageCode.set('');
    this.confirmResetCode.set('');
  }

  async deleteSingleOverrideKey(pageCode: string, key: string): Promise<void> {
    const state = this.pageStates()[pageCode];
    if (!state?.overrides[key]) return;

    const nextOverrides: CmsOverridesMap = { ...state.overrides };
    delete nextOverrides[key];

    await this.saveOverridesMap(pageCode, nextOverrides, `Đã khôi phục gốc mục "${key}".`);
  }

  async resetPageOverrides(pageCode: string, label: string): Promise<void> {
    if (this.confirmResetCode() !== pageCode) {
      this.confirmResetCode.set(pageCode);
      return;
    }
    this.confirmResetCode.set('');
    await this.saveOverridesMap(pageCode, {}, `Đã đặt lại toàn bộ tùy chỉnh của ${label}.`);
  }

  private async saveOverridesMap(
    pageCode: string,
    nextMap: CmsOverridesMap,
    successMessage: string,
  ): Promise<void> {
    if (this.busyPageCode()) return;
    this.busyPageCode.set(pageCode);
    try {
      const title =
        pageCode === 'CMS_OVERRIDES_GLOBAL'
          ? 'Nội dung dùng chung (Header / Footer)'
          : `Nội dung tùy chỉnh ${pageCode.replace('CMS_OVERRIDES_', '')}`;

      await firstValueFrom(
        this.cmsService.saveStaticPage({
          pageCode,
          title,
          summary: 'Quản lý qua Odoo Live CMS Studio.',
          contentJson: JSON.stringify(nextMap, null, 2),
          isActive: true,
        }),
      );

      this.pageStates.update((prev) => ({
        ...prev,
        [pageCode]: {
          overrides: nextMap,
          count: Object.keys(nextMap).length,
          updatedAt: new Date().toISOString(),
          updatedByUsername: prev[pageCode]?.updatedByUsername,
        },
      }));
      this.toast.success(successMessage);
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi khi lưu thay đổi CMS.');
    } finally {
      this.busyPageCode.set('');
    }
  }

  private parseOverrides(contentJson?: string): CmsOverridesMap {
    if (!contentJson) return {};
    try {
      const parsed = JSON.parse(contentJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as CmsOverridesMap;
      }
    } catch {
      // ignore malformed JSON
    }
    return {};
  }
}
