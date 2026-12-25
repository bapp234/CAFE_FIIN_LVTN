import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideDownload,
  LucideImage,
  LucidePackage,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminGridTableComponent, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL, resolveBackendUrl } from '../../../../../../core/api_config';
import {
  CategoryOptionDto,
  EditableVariantForm,
  PRODUCTS_LIST_COLUMNS,
  ProductListItem,
  getOdooRoleKind,
  getOdooRoleLabel,
} from './products_list.helpers';

interface ApiRes<T> {
  success: boolean;
  message?: string;
  data?: T;
}

@Component({
  selector: 'app-products-list',
  templateUrl: './products_list.html',
  styleUrl: './products_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideDownload,
    LucideImage,
    LucidePackage,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSelectionBarComponent,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
  ],
})
export class ProductsListTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly apiUrl = `${API_V1_URL}/erp/products`;
  private readonly catUrl = `${API_V1_URL}/erp/categories`;

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly columns = PRODUCTS_LIST_COLUMNS;
  readonly searchQuery = signal('');
  readonly items = signal<ProductListItem[]>([]);
  readonly selectedIds = signal<number[]>([]);
  readonly categories = signal<CategoryOptionDto[]>([]);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly isExporting = signal(false);
  readonly isUploadingImg = signal(false);

  // ---- Modal Thêm / Sửa mặt hàng chuẩn Odoo (1 nơi duy nhất — không chọn mã kho!) ----
  readonly isModalOpen = signal(false);
  readonly isDetailLoading = signal(false);
  readonly editingProductId = signal<number | null>(null);
  readonly formCode = signal('');
  readonly formName = signal('');
  readonly formCategoryId = signal<number | null>(null);
  readonly formUnit = signal('Ly');
  readonly formImageUrl = signal('');
  readonly formCanBeSold = signal(true);
  readonly formCanBePurchased = signal(false);
  readonly formTrackInventory = signal(false);
  readonly formRequiresRecipe = signal(true);
  readonly formIsActive = signal(true);
  readonly formVariants = signal<EditableVariantForm[]>([]);
  readonly activeRecipeSizeIdx = signal(0);
  readonly materialOptions = signal<{ variantId: number; productCode: string; productName: string; unit: string; averageCost: number }[]>([]);

  readonly filteredItems = computed<ProductListItem[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.items();
    return this.items().filter(
      (p) =>
        p.productCode.toLowerCase().includes(q) ||
        p.productName.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q),
    );
  });

  readonly gridRows = computed<GridRow[]>(() =>
    this.filteredItems().map((p) => ({
      id: p.productId,
      productId: p.productId,
      imageUrl: p.imageUrl,
      productCode: p.productCode,
      productName: p.productName,
      categoryId: p.categoryId,
      categoryName: p.categoryId ? p.categoryName : 'Chưa phân loại',
      roleLabel: getOdooRoleLabel(p.trackInventory, p.requiresRecipe, p.missingRecipe),
      roleKind: getOdooRoleKind(p.trackInventory, p.requiresRecipe, p.missingRecipe),
      unit: p.unit,
      basePrice: p.canBeSold ? p.basePrice : 0,
      estimatedCost: p.estimatedCost,
      stockDisplay: p.trackInventory ? String(p.currentStock) : '—',
      statusKey: p.isActive ? 'active' : 'inactive',
      statusLabel: p.isActive ? 'Đang bán' : 'Ngưng bán',
      _raw: p,
    })),
  );

  isRowSelected(row: GridRow): boolean {
    return this.selectedIds().includes(Number(row['productId']));
  }

  ngOnInit(): void {
    void this.loadCategories();
    void this.loadMaterialOptions();
    void this.loadData();
  }

  async loadMaterialOptions(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<ApiRes<{ variantId: number; productCode: string; productName: string; unit: string; averageCost: number; trackInventory?: boolean }[]>>(
          `${API_V1_URL}/erp/variants`,
          { withCredentials: true },
        ),
      );
      this.materialOptions.set((res.data ?? []).filter((v) => v.trackInventory !== false));
    } catch {
      this.materialOptions.set([]);
    }
  }

  async loadCategories(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<ApiRes<CategoryOptionDto[]>>(this.catUrl, { withCredentials: true }),
      );
      this.categories.set(res.data ?? []);
    } catch {
      this.categories.set([]);
    }
  }

  async loadData(): Promise<void> {
    this.isLoading.set(true);
    try {
      const params = new HttpParams().set('offset', '0').set('limit', '200').set('sortOrder', 'newest');
      const res = await firstValueFrom(
        this.http.get<ApiRes<Record<string, unknown>[]>>(this.apiUrl, { params, withCredentials: true }),
      );
      this.items.set(
        (res.data ?? []).map((r) => ({
          productId: Number(r['productId']),
          variantId: r['variantId'] != null ? Number(r['variantId']) : null,
          productCode: String(r['productCode'] ?? ''),
          productName: String(r['productName'] ?? ''),
          unit: String(r['unit'] ?? 'Cái'),
          inventoryGroup: String(r['inventoryGroup'] ?? ''),
          canBeSold: Boolean(r['canBeSold'] ?? true),
          canBePurchased: Boolean(r['canBePurchased'] ?? false),
          trackInventory: Boolean(r['trackInventory'] ?? false),
          requiresRecipe: Boolean(r['requiresRecipe'] ?? false),
          missingRecipe: Boolean(r['missingRecipe'] ?? false),
          categoryId: r['categoryId'] != null ? Number(r['categoryId']) : null,
          categoryName: String(r['categoryName'] ?? 'Chưa phân loại'),
          imageUrl: resolveBackendUrl(String(r['imageUrl'] ?? '')),
          sizeName: String(r['sizeName'] ?? 'Tiêu chuẩn'),
          basePrice: Number(r['basePrice'] ?? 0),
          currentStock: Number(r['totalStock'] ?? r['currentStock'] ?? 0),
          reorderLevel: Number(r['reorderLevel'] ?? 0),
          averageCost: Number(r['averageCost'] ?? 0),
          estimatedCost: Number(r['estimatedCost'] ?? 0),
          bomCount: Number(r['recipeCount'] ?? r['bomCount'] ?? 0),
          variantCount: Number(r['variantCount'] ?? 1),
          isActive: Boolean(r['isActive'] ?? true),
        })),
      );
    } catch {
      this.toast.error('Không thể tải danh sách sản phẩm.');
    } finally {
      this.isLoading.set(false);
    }
  }

  onSearchChange(q: string): void {
    this.searchQuery.set(q);
    this.selectedIds.set([]);
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedIds.set([]);
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    void this.loadCategories();
    void this.loadData();
  }

  onRowClick(row: GridRow): void {
    const id = Number(row['productId'] || row['id']);
    if (!id) return;
    this.selectedIds.update((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  }

  selectAll(): void {
    this.selectedIds.set(this.filteredItems().map((p) => p.productId));
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  private createEmptyVariant(sizeName = 'Size M'): EditableVariantForm {
    return {
      localId: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      variantId: null,
      sizeName,
      basePrice: 0,
      currentStock: 0,
      reorderLevel: 10,
      averageCost: 0,
      savedBomCost: 0,
      isActive: true,
      recipes: [],
    };
  }

  async openCreateModal(): Promise<void> {
    await Promise.all([this.loadCategories(), this.loadMaterialOptions()]);
    this.editingProductId.set(null);
    this.formCode.set('');
    this.formName.set('');
    this.formCategoryId.set(null);
    this.formUnit.set('Ly');
    this.formImageUrl.set('');
    this.formCanBeSold.set(true);
    this.formCanBePurchased.set(false);
    this.formTrackInventory.set(false);
    this.formRequiresRecipe.set(true);
    this.formIsActive.set(true);
    this.activeRecipeSizeIdx.set(0);
    this.formVariants.set([this.createEmptyVariant('Size M')]);
    this.isModalOpen.set(true);
  }

  async openEditSelected(): Promise<void> {
    const ids = this.selectedIds();
    if (ids.length !== 1) return;
    const productId = ids[0];

    this.editingProductId.set(productId);
    this.isModalOpen.set(true);
    this.isDetailLoading.set(true);

    try {
      await Promise.all([this.loadCategories(), this.loadMaterialOptions()]);
      const res = await firstValueFrom(
        this.http.get<ApiRes<{
          product: Record<string, unknown>;
          variants: Record<string, unknown>[];
          recipes?: Record<string, unknown>[];
        }>>(`${this.apiUrl}/${productId}`, { withCredentials: true }),
      );

      const d = res.data;
      if (!d?.product) {
        this.toast.error('Không tìm thấy sản phẩm.');
        this.isModalOpen.set(false);
        return;
      }

      this.formCode.set(String(d.product['productCode'] ?? ''));
      this.formName.set(String(d.product['productName'] ?? ''));
      this.formCategoryId.set(d.product['categoryId'] != null ? Number(d.product['categoryId']) : null);
      this.formUnit.set(String(d.product['unit'] ?? 'Ly'));
      this.formImageUrl.set(String(d.product['imageUrl'] ?? ''));
      this.formCanBeSold.set(Boolean(d.product['canBeSold'] ?? true));
      this.formCanBePurchased.set(Boolean(d.product['canBePurchased'] ?? false));
      this.formTrackInventory.set(Boolean(d.product['trackInventory'] ?? false));
      this.formRequiresRecipe.set(Boolean(d.product['requiresRecipe'] ?? false));
      this.formIsActive.set(Boolean(d.product['isActive'] ?? true));
      this.activeRecipeSizeIdx.set(0);

      const allRecipes = d.recipes ?? [];
      const mappedVariants: EditableVariantForm[] = (d.variants ?? []).map((v) => {
        const vid = Number(v['variantId']);
        const vRecipes = allRecipes
          .filter((r) => Number(r['variantId']) === vid)
          .map((r) => ({ ingredientId: Number(r['ingredientId']), quantity: Number(r['quantity'] ?? 0) }));
        return {
          localId: `db_${vid}`,
          variantId: vid,
          sizeName: String(v['sizeName'] ?? 'Tiêu chuẩn'),
          basePrice: Number(v['basePrice'] ?? 0),
          currentStock: Number(v['currentStock'] ?? 0),
          reorderLevel: Number(v['reorderLevel'] ?? 0),
          averageCost: Number(v['averageCost'] ?? 0),
          savedBomCost: Number(v['estimatedCost'] ?? 0),
          isActive: Boolean(v['isActive'] ?? true),
          recipes: vRecipes,
        };
      });

      this.formVariants.set(mappedVariants.length > 0 ? mappedVariants : [this.createEmptyVariant()]);
    } catch {
      this.toast.error('Không thể tải chi tiết sản phẩm.');
      this.isModalOpen.set(false);
    } finally {
      this.isDetailLoading.set(false);
    }
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  addVariant(): void {
    const count = this.formVariants().length;
    this.formVariants.update((list) => [...list, this.createEmptyVariant(count === 1 ? 'Size L' : `Size ${count + 1}`)]);
  }

  removeVariant(localId: string): void {
    if (this.formVariants().length <= 1) return;
    this.formVariants.update((list) => list.filter((v) => v.localId !== localId));
    if (this.activeRecipeSizeIdx() >= this.formVariants().length) {
      this.activeRecipeSizeIdx.set(0);
    }
  }

  addRecipeLineToActiveSize(): void {
    const firstMat = this.materialOptions()[0];
    const idx = this.activeRecipeSizeIdx();
    this.formVariants.update((list) =>
      list.map((v, i) =>
        i === idx
          ? { ...v, recipes: [...v.recipes, { ingredientId: firstMat?.variantId ?? 0, quantity: 1 }] }
          : v,
      ),
    );
  }

  removeRecipeLine(sizeIdx: number, lineIdx: number): void {
    this.formVariants.update((list) =>
      list.map((v, i) => (i === sizeIdx ? { ...v, recipes: v.recipes.filter((_, ri) => ri !== lineIdx) } : v)),
    );
  }

  getVariantLiveBomCost(v: EditableVariantForm): number {
    if (this.formTrackInventory()) return v.averageCost;
    if (!this.formRequiresRecipe()) return 0;
    const mats = this.materialOptions();
    return v.recipes.reduce((sum, r) => {
      const m = mats.find((x) => x.variantId === Number(r.ingredientId));
      return sum + Number(r.quantity || 0) * Number(m?.averageCost || 0);
    }, 0);
  }

  getMaterialUnit(ingredientId: number): string {
    return this.materialOptions().find((m) => m.variantId === Number(ingredientId))?.unit ?? '';
  }

  async onModalImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    this.isUploadingImg.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<ApiRes<{ imageUrl: string }>>(`${this.apiUrl}/upload-image`, formData, { withCredentials: true }),
      );
      if (res.data?.imageUrl) {
        this.formImageUrl.set(res.data.imageUrl);
      }
    } catch {
      this.toast.error('Tải ảnh thất bại.');
    } finally {
      this.isUploadingImg.set(false);
      input.value = '';
    }
  }

  async saveProduct(): Promise<void> {
    const code = this.formCode().trim().toUpperCase();
    const name = this.formName().trim();
    const unit = this.formUnit().trim() || 'Cái';
    const variants = this.formVariants();

    if (!code || !name) {
      this.toast.error('Vui lòng nhập Mã SP và Tên mặt hàng.');
      return;
    }
    if (!this.formCanBeSold() && !this.formCanBePurchased() && !this.formTrackInventory()) {
      this.toast.error('Cần chọn ít nhất 1 vai trò (Có thể bán hoặc Nhập / Theo dõi kho).');
      return;
    }

    for (const v of variants) {
      if (!v.sizeName.trim()) {
        this.toast.error('Vui lòng nhập tên Size / Biến thể.');
        return;
      }
      if (Number(v.basePrice) < 0 || Number(v.currentStock) < 0 || Number(v.averageCost) < 0) {
        this.toast.error('Giá bán, tồn kho và giá vốn không được âm.');
        return;
      }
    }

    const track = this.formTrackInventory();
    const requiresRecipe = !track && this.formRequiresRecipe();
    const payload = {
      productId: this.editingProductId(),
      productCode: code,
      productName: name,
      categoryId: this.formCategoryId(),
      unit,
      canBeSold: true,
      canBePurchased: track,
      trackInventory: track,
      requiresRecipe,
      basePrice: Number(variants[0]?.basePrice) || 0,
      imageUrl: this.formImageUrl().trim() || null,
      isActive: this.formIsActive(),
      variants: variants.map((v) => ({
        variantId: v.variantId,
        sizeName: v.sizeName.trim(),
        basePrice: Number(v.basePrice) || 0,
        currentStock: v.currentStock,
        reorderLevel: v.reorderLevel,
        averageCost: v.averageCost,
        isActive: v.isActive,
        recipes: requiresRecipe
          ? v.recipes
              .filter((r) => Number(r.ingredientId) > 0 && Number(r.quantity) > 0)
              .map((r) => ({ ingredientId: Number(r.ingredientId), quantity: Number(r.quantity) }))
          : [],
      })),
    };

    this.isSaving.set(true);
    try {
      await firstValueFrom(this.http.post(this.apiUrl, payload, { withCredentials: true }));
      const hasMissing = requiresRecipe && variants.some((v) => v.recipes.filter((r) => r.ingredientId > 0 && r.quantity > 0).length === 0);
      this.toast.success(
        hasMissing
          ? 'Đã lưu nháp món (đang gắn cảnh báo Thiếu công thức — chưa đẩy lên Web).'
          : this.editingProductId()
            ? 'Đã cập nhật sản phẩm.'
            : 'Đã thêm món mới thành công.',
      );
      this.isModalOpen.set(false);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Lưu sản phẩm thất bại.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async deleteSelected(): Promise<void> {
    const ids = this.selectedIds();
    if (ids.length === 0) return;

    this.isDeleting.set(true);
    try {
      for (const id of ids) {
        await firstValueFrom(this.http.delete(`${this.apiUrl}/${id}`, { withCredentials: true }));
      }
      this.toast.success(`Đã xóa ${ids.length} mặt hàng.`);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể xóa mặt hàng.');
      await this.loadData();
    } finally {
      this.isDeleting.set(false);
    }
  }

  // TODO [Middle Drill]: Tính và hiển thị % biên lợi nhuận ((basePrice - averageCost) / basePrice * 100) cho từng size.

  async exportExcel(): Promise<void> {
    const data = this.filteredItems();
    if (data.length === 0) return;

    this.isExporting.set(true);
    try {
      const payload = data.map((r) => ({
        productCode: r.productCode,
        productName: r.productName,
        categoryName: r.categoryName,
        sizeName: r.sizeName,
        basePrice: r.basePrice,
        isActive: r.isActive,
        imageUrl: r.imageUrl,
      }));
      const blob = await firstValueFrom(
        this.http.post(`${this.apiUrl}/export-excel`, payload, { responseType: 'blob', withCredentials: true }),
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `SanPham_Fiin_${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      this.isExporting.set(false);
    }
  }
}
