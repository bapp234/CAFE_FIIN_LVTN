import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideEye,
  LucideImage,
  LucideLayoutGrid,
  LucideList,
  LucidePencil,
  LucidePlus,
  LucideRotateCcw,
  LucideSave,
  LucideStar,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { resolveBackendUrl } from '../../../../core/api_config';
import { AdminButtonComponent } from '../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminDrawer } from '../../../shared/components/admin_drawer/admin_drawer';
import { AdminSearchBoxComponent } from '../../../shared/components/admin_search_box/admin_search_box';
import { AdminStatusBadge } from '../../../shared/components/admin_status_badge/admin_status_badge';
import { AdminSubHeaderComponent } from '../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToggleComponent } from '../../../shared/components/admin_toggle/admin_toggle';
import { AdminToastService } from '../../../shared/services/admin_toast_service';
import { CmsMediaPickerModalComponent } from '../components/cms_media_picker_modal/cms_media_picker_modal';
import { CmsProductShowcaseItem } from '../models/cms_models';
import { CmsAdminService } from '../services/cms_admin_service';

export interface MergedCmsProduct {
  productId: number;
  productCode: string;
  categoryName: string;
  erpProductName: string;
  erpDescription: string;
  erpImageUrl: string;
  basePrice: number;
  showcase: CmsProductShowcaseItem;
  effectiveCoverUrl: string;
  hasCustomCmsDesign: boolean;
}

@Component({
  selector: 'app-cms-products',
  templateUrl: './cms_products.html',
  styleUrl: './cms_products.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminStatusBadge,
    AdminToggleComponent,
    AdminDrawer,
    CmsMediaPickerModalComponent,
    LucideRotateCcw,
    LucidePencil,
    LucideSave,
    LucideImage,
    LucideStar,
    LucideEye,
    LucideLayoutGrid,
    LucideList,
    LucidePlus,
    LucideX,
  ],
})
export class CmsProducts implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toast = inject(AdminToastService);

  readonly isLoading = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);

  readonly erpProducts = signal<any[]>([]);
  readonly showcaseMap = signal<Record<number, CmsProductShowcaseItem>>({});

  readonly searchQuery = signal<string>('');
  readonly categoryFilter = signal<string>('ALL');
  /** Toggle lọc: true = Đang bán trên Web, false = Ngừng bán trên Web */
  readonly filterOnWeb = signal<boolean>(true);
  /** Chế độ hiển thị: 'grid' (dạng thẻ) | 'table' (dạng bảng lưới) */
  readonly viewMode = signal<'grid' | 'table'>('grid');

  readonly isDrawerOpen = signal<boolean>(false);
  readonly editingProduct = signal<MergedCmsProduct | null>(null);
  readonly isMediaPickerOpen = signal<boolean>(false);
  readonly mediaPickerTarget = signal<'cover' | 'gallery'>('cover');

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const names = new Set<string>();
    for (const p of this.mergedProducts()) {
      if (p.categoryName) names.add(p.categoryName);
    }
    return [
      { value: 'ALL', label: 'Tất cả danh mục' },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((name) => ({ value: name, label: name })),
    ];
  });

  readonly badgePresets = ['Best Seller', 'Món Mới', 'Signature', 'Phin Truyền Thống', 'Ưu Đãi Mùa'];

  readonly mergedProducts = computed<MergedCmsProduct[]>(() => {
    const map = this.showcaseMap();
    return this.erpProducts().map((p) => {
      const id = Number(p.productId ?? p.ProductId ?? 0);
      const rawErpImg = String(p.imageUrl ?? p.ImageUrl ?? '');
      const existing = map[id];
      const sc: CmsProductShowcaseItem = existing
        ? {
            ...existing,
            productId: id,
            galleryImages: Array.isArray(existing.galleryImages) ? existing.galleryImages : [],
            isFeaturedOnWeb: Boolean(existing.isFeaturedOnWeb),
            isHiddenOnWeb: Boolean(existing.isHiddenOnWeb),
          }
        : {
            productId: id,
            cmsDisplayTitle: '',
            cmsDisplayImageUrl: '',
            galleryImages: [],
            marketingSubtitle: '',
            marketingStory: '',
            tastingNotes: '',
            badgeText: '',
            isFeaturedOnWeb: false,
            isHiddenOnWeb: false,
          };
      const hasCustom = Boolean(
        sc.cmsDisplayImageUrl ||
          (sc.galleryImages && sc.galleryImages.length > 0) ||
          sc.marketingStory ||
          sc.cmsDisplayTitle ||
          sc.badgeText,
      );
      const coverRaw = (sc.cmsDisplayImageUrl || rawErpImg || '').trim();
      return {
        productId: id,
        productCode: String(p.productCode ?? p.ProductCode ?? `SP-${id}`),
        categoryName: String(p.categoryName ?? p.CategoryName ?? 'Chưa phân loại').trim() || 'Chưa phân loại',
        erpProductName: String(p.productName ?? p.ProductName ?? ''),
        erpDescription: String(p.description ?? p.Description ?? ''),
        erpImageUrl: rawErpImg,
        basePrice: Number(p.basePrice ?? p.BasePrice ?? 0),
        showcase: sc,
        effectiveCoverUrl: coverRaw ? resolveBackendUrl(coverRaw) : '',
        hasCustomCmsDesign: hasCustom,
      };
    });
  });

  readonly filteredProducts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.categoryFilter();
    const wantOnWeb = this.filterOnWeb();
    return this.mergedProducts().filter((item) => {
      const isOnWeb = !item.showcase.isHiddenOnWeb;
      const matchSale = isOnWeb === wantOnWeb;
      const matchCat = cat === 'ALL' || item.categoryName === cat;
      const matchSearch =
        !q ||
        item.erpProductName.toLowerCase().includes(q) ||
        item.productCode.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        (item.showcase.cmsDisplayTitle || '').toLowerCase().includes(q);
      return matchSale && matchCat && matchSearch;
    });
  });

  readonly onWebCount = computed(
    () => this.mergedProducts().filter((p) => !p.showcase.isHiddenOnWeb).length,
  );

  readonly customizedCount = computed(
    () => this.mergedProducts().filter((p) => p.hasCustomCmsDesign).length,
  );

  ngOnInit(): void {
    void this.loadAll();
  }

  resolveImg(url: string | null | undefined): string {
    return resolveBackendUrl(url);
  }

  async loadAll(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [erpRes, pagesRes] = await Promise.all([
        firstValueFrom(this.cmsService.getErpProducts(200)).catch(() =>
          firstValueFrom(this.cmsService.getProductPool()),
        ),
        firstValueFrom(this.cmsService.getStaticPages()).catch(() => ({
          success: true,
          data: [],
        })),
      ]);

      if (erpRes.success && erpRes.data) {
        const list = Array.isArray(erpRes.data)
          ? erpRes.data
          : Array.isArray((erpRes.data as any).items)
            ? (erpRes.data as any).items
            : [];
        this.erpProducts.set(list);
      }

      if (pagesRes.success && pagesRes.data) {
        const cfg = pagesRes.data.find((p: any) => p.pageCode === 'CMS_PRODUCT_SHOWCASES');
        if (cfg?.contentJson) {
          const parsed = JSON.parse(cfg.contentJson) as Record<number, CmsProductShowcaseItem>;
          if (parsed && typeof parsed === 'object') {
            this.showcaseMap.set(parsed);
          }
        }
      }
    } catch {
      this.toast.error('Không thể tải danh sách sản phẩm từ ERP & cấu hình CMS.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openDesignDrawer(item: MergedCmsProduct): void {
    this.editingProduct.set({
      ...item,
      showcase: {
        ...item.showcase,
        galleryImages: [...(item.showcase.galleryImages || [])],
      },
    });
    this.isDrawerOpen.set(true);
  }

  closeDrawer(): void {
    this.isDrawerOpen.set(false);
    this.editingProduct.set(null);
  }

  updateShowcase<K extends keyof CmsProductShowcaseItem>(
    key: K,
    value: CmsProductShowcaseItem[K],
  ): void {
    const cur = this.editingProduct();
    if (!cur) return;
    this.editingProduct.set({
      ...cur,
      showcase: { ...cur.showcase, [key]: value },
    });
  }

  openMediaPicker(target: 'cover' | 'gallery'): void {
    this.mediaPickerTarget.set(target);
    this.isMediaPickerOpen.set(true);
  }

  onMediaPicked(url: string): void {
    const cur = this.editingProduct();
    if (!cur || !url) return;
    if (this.mediaPickerTarget() === 'cover') {
      this.updateShowcase('cmsDisplayImageUrl', url);
    } else {
      const existing = cur.showcase.galleryImages || [];
      if (!existing.includes(url)) {
        this.updateShowcase('galleryImages', [...existing, url]);
      }
    }
    this.isMediaPickerOpen.set(false);
  }

  removeGalleryImage(index: number): void {
    const cur = this.editingProduct();
    if (!cur) return;
    const next = [...(cur.showcase.galleryImages || [])];
    next.splice(index, 1);
    this.updateShowcase('galleryImages', next);
  }

  async setWebSale(item: MergedCmsProduct, isOnWeb: boolean): Promise<void> {
    const nextHidden = !isOnWeb;
    if (!nextHidden && !item.effectiveCoverUrl) {
      this.toast.warning(
        `Món "${item.erpProductName}" chưa có ảnh bìa. Vui lòng chọn ít nhất 1 ảnh bìa trước khi mở bán trên Web.`,
      );
      this.openDesignDrawer(item);
      return;
    }

    const updatedMap: Record<number, CmsProductShowcaseItem> = {
      ...this.showcaseMap(),
      [item.productId]: {
        ...item.showcase,
        productId: item.productId,
        isHiddenOnWeb: nextHidden,
        updatedAt: new Date().toISOString(),
      },
    };
    await this.persistShowcaseMap(
      updatedMap,
      nextHidden
        ? `Đã tạm ẩn món "${item.erpProductName}" khỏi Website.`
        : `Đã mở bán món "${item.erpProductName}" trên Website.`,
    );
  }

  async saveShowcase(): Promise<void> {
    const ed = this.editingProduct();
    if (!ed) return;

    const effectiveCover = (ed.showcase.cmsDisplayImageUrl || ed.erpImageUrl || '').trim();
    if (!effectiveCover) {
      this.toast.error('Bắt buộc phải có ít nhất 1 ảnh làm bìa sản phẩm trước khi lưu.');
      return;
    }

    const updatedMap: Record<number, CmsProductShowcaseItem> = {
      ...this.showcaseMap(),
      [ed.productId]: {
        ...ed.showcase,
        productId: ed.productId,
        cmsDisplayImageUrl: (ed.showcase.cmsDisplayImageUrl || '').trim(),
        galleryImages: (ed.showcase.galleryImages || []).filter((u) => !!u.trim()),
        updatedAt: new Date().toISOString(),
      },
    };

    const ok = await this.persistShowcaseMap(
      updatedMap,
      `Đã lưu cấu hình hiển thị CMS cho món "${ed.erpProductName}".`,
    );
    if (ok) {
      this.closeDrawer();
    }
  }

  private async persistShowcaseMap(
    updatedMap: Record<number, CmsProductShowcaseItem>,
    successMsg: string,
  ): Promise<boolean> {
    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.saveStaticPage({
          pageCode: 'CMS_PRODUCT_SHOWCASES',
          title: 'Cấu Hình Hình Ảnh & Mô Tả Trưng Bày Sản Phẩm CMS',
          summary:
            'Quyết định sản phẩm ERP nào được bán trên Website, ảnh bìa bắt buộc, thư viện ảnh mô tả và mô tả chi tiết.',
          contentJson: JSON.stringify(updatedMap, null, 2),
          isActive: true,
        }),
      );
      if (res.success) {
        this.showcaseMap.set(updatedMap);
        this.toast.success(successMsg);
        return true;
      }
      this.toast.error(res.message || 'Không thể lưu cấu hình sản phẩm.');
      return false;
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lỗi kết nối khi lưu thiết kế sản phẩm.');
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }
}
