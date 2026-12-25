import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideImage,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL, resolveBackendUrl } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

export interface BomProductSummary {
  productId: number;
  productCode: string;
  productName: string;
  categoryName: string;
  imageUrl: string;
  variantCount: number;
  recipeCount: number;
  missingRecipe: boolean;
  trackInventory: boolean;
  requiresRecipe: boolean;
}

export interface BomVariantTab {
  variantId: number;
  sizeName: string;
  basePrice: number;
}

export interface EditableBomLine {
  recipeId: number | null;
  variantId: number;
  ingredientId: number;
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  quantity: number;
  averageCost: number;
  _localKey: string;
  _isDirty: boolean;
  _isNew: boolean;
}

export interface MaterialLookupItem {
  variantId: number;
  productCode: string;
  productName: string;
  unit: string;
  averageCost: number;
}

interface ApiRes<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

const DISCRETE_UNITS = new Set([
  'cái',
  'gói',
  'quả',
  'hũ',
  'phần',
  'miếng',
  'lon',
  'chai',
  'hộp',
  'bao',
  'vỉ',
  'cây',
  'bịch',
  'xấp',
  'thùng',
]);

@Component({
  selector: 'app-material-recipes',
  templateUrl: './material_recipes.html',
  styleUrl: './material_recipes.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    LucideAlertTriangle,
    LucideCheck,
    LucideImage,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminComboBoxComponent,
    AdminButtonComponent,
    AdminMobileCardListComponent,
    AdminModal,
  ],
})
export class MaterialRecipesTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly erpApi = `${API_V1_URL}/erp`;

  readonly searchQuery = signal('');
  readonly selectedCategory = signal('ALL');
  readonly showMobileFilter = signal(false);
  readonly draftCategory = signal('ALL');
  readonly activeMobileFilterCount = computed(() => (this.selectedCategory() !== 'ALL' ? 1 : 0));

  readonly products = signal<BomProductSummary[]>([]);
  readonly materials = signal<MaterialLookupItem[]>([]);

  readonly selectedProductId = signal<number | null>(null);
  readonly activeVariants = signal<BomVariantTab[]>([]);
  readonly selectedVariantId = signal<number | null>(null);
  readonly allProductLines = signal<EditableBomLine[]>([]);

  readonly isListLoading = signal(false);
  readonly isDetailLoading = signal(false);
  readonly isSaving = signal(false);
  readonly deleteTarget = signal<EditableBomLine | null>(null);
  readonly isLossConfirmOpen = signal(false);

  readonly categoryOptions = computed<ComboOption[]>(() => {
    const set = new Set<string>();
    for (const p of this.products()) {
      if (p.categoryName) set.add(p.categoryName);
    }
    return [
      { value: 'ALL', label: 'Tất cả danh mục' },
      ...Array.from(set)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((c) => ({ value: c, label: c })),
    ];
  });

  readonly materialComboOptions = computed<ComboOption[]>(() =>
    this.materials().map((m) => ({
      value: String(m.variantId),
      label: m.productName,
    })),
  );

  readonly materialMap = computed(() => {
    const map = new Map<number, MaterialLookupItem>();
    for (const m of this.materials()) map.set(m.variantId, m);
    return map;
  });

  readonly filteredProducts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.selectedCategory();
    return this.products().filter((p) => {
      if (cat !== 'ALL' && p.categoryName !== cat) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  });

  readonly selectedProduct = computed(
    () => this.products().find((p) => p.productId === this.selectedProductId()) ?? null,
  );

  readonly selectedVariant = computed(
    () => this.activeVariants().find((v) => v.variantId === this.selectedVariantId()) ?? null,
  );

  readonly activeSizeLines = computed(() => {
    const vid = this.selectedVariantId();
    if (!vid) return [];
    return this.allProductLines().filter((l) => l.variantId === vid);
  });

  readonly activeSizeBomCost = computed(() => {
    let total = 0;
    for (const line of this.activeSizeLines()) {
      total += this.getLineCost(line);
    }
    return Math.round(total);
  });

  readonly activeSizeProfit = computed(() => {
    const price = this.selectedVariant()?.basePrice ?? 0;
    return Math.round(price - this.activeSizeBomCost());
  });

  readonly activeSizeMarginPct = computed(() => {
    const price = this.selectedVariant()?.basePrice ?? 0;
    if (price <= 0) return 0;
    const cost = this.activeSizeBomCost();
    return Math.round(((price - cost) * 100) / price);
  });

  readonly isLossWarning = computed(() => {
    const price = this.selectedVariant()?.basePrice ?? 0;
    return price > 0 && this.activeSizeBomCost() >= price;
  });

  readonly canDeleteSavedLine = computed(() => {
    const savedCount = this.activeSizeLines().filter((l) => !l._isNew).length;
    return savedCount > 1;
  });

  isDiscreteUnit(unit: string): boolean {
    return DISCRETE_UNITS.has((unit ?? '').trim().toLowerCase());
  }

  isInvalidDiscreteQty(line: EditableBomLine): boolean {
    return this.isDiscreteUnit(line.unit) && !Number.isInteger(Number(line.quantity));
  }

  formatVnd(value: number): string {
    return `${Math.round(Number(value) || 0).toLocaleString('vi-VN')} VND`;
  }

  formatUnitPrice(value: number): string {
    const n = Number(value) || 0;
    return `${n.toLocaleString('vi-VN', { maximumFractionDigits: n < 10 ? 1 : 0 })} VND`;
  }

  readonly dirtyLines = computed(() => this.allProductLines().filter((l) => l._isDirty));
  readonly dirtyCount = computed(() => this.dirtyLines().length);

  openMobileFilter(): void {
    this.draftCategory.set(this.selectedCategory());
    this.showMobileFilter.set(true);
  }

  applyMobileFilter(): void {
    this.selectedCategory.set(this.draftCategory() || 'ALL');
    this.showMobileFilter.set(false);
  }

  resetMobileFilter(): void {
    this.draftCategory.set('ALL');
    this.selectedCategory.set('ALL');
    this.showMobileFilter.set(false);
  }

  ngOnInit(): void {
    void this.loadInitialData();
  }

  async loadInitialData(): Promise<void> {
    this.isListLoading.set(true);
    try {
      const params = new HttpParams().set('offset', '0').set('limit', '200').set('sortOrder', 'name_asc');
      const [prodRes, varRes] = await Promise.all([
        firstValueFrom(this.http.get<ApiRes<Record<string, unknown>[]>>(`${this.erpApi}/products`, { params, withCredentials: true })),
        firstValueFrom(this.http.get<ApiRes<Record<string, unknown>[]>>(`${this.erpApi}/variants`, { withCredentials: true })),
      ]);

      const mats: MaterialLookupItem[] = (varRes.data ?? [])
        .filter((v) => Boolean(v['trackInventory'] ?? false))
        .map((v) => ({
          variantId: Number(v['variantId']),
          productCode: String(v['productCode'] ?? ''),
          productName: String(v['productName'] ?? ''),
          unit: String(v['unit'] ?? ''),
          averageCost: Number(v['averageCost'] ?? 0),
        }))
        .sort((a, b) => a.productCode.localeCompare(b.productCode));
      this.materials.set(mats);

      const list: BomProductSummary[] = (prodRes.data ?? [])
        .map((r) => ({
          productId: Number(r['productId']),
          productCode: String(r['productCode'] ?? ''),
          productName: String(r['productName'] ?? ''),
          categoryName: String(r['categoryName'] ?? 'Chưa phân loại'),
          imageUrl: resolveBackendUrl(String(r['imageUrl'] ?? '')),
          variantCount: Number(r['variantCount'] ?? 1),
          recipeCount: Number(r['recipeCount'] ?? 0),
          missingRecipe: Boolean(r['missingRecipe'] ?? false),
          trackInventory: Boolean(r['trackInventory'] ?? false),
          requiresRecipe: Boolean(r['requiresRecipe'] ?? false),
        }))
        .filter((p) => !p.trackInventory && p.requiresRecipe);

      this.products.set(list);

      const currentId = this.selectedProductId();
      const stillExists = currentId && list.some((p) => p.productId === currentId);
      if (stillExists) {
        await this.loadProductDetail(currentId, this.selectedVariantId());
      } else if (list.length > 0) {
        await this.selectProduct(list[0].productId);
      } else {
        this.selectedProductId.set(null);
        this.activeVariants.set([]);
        this.selectedVariantId.set(null);
        this.allProductLines.set([]);
      }
    } catch {
      this.toast.error('Không thể tải dữ liệu định mức vật tư.');
    } finally {
      this.isListLoading.set(false);
    }
  }

  async selectProduct(productId: number): Promise<void> {
    if (this.selectedProductId() === productId && this.activeVariants().length > 0) return;
    this.selectedProductId.set(productId);
    await this.loadProductDetail(productId, null);
  }

  async loadProductDetail(productId: number, keepVariantId: number | null): Promise<void> {
    this.isDetailLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<ApiRes<{
          product: Record<string, unknown>;
          variants: Record<string, unknown>[];
          recipes?: Record<string, unknown>[];
        }>>(`${this.erpApi}/products/${productId}`, { withCredentials: true }),
      );

      const d = res.data;
      const vars: BomVariantTab[] = (d?.variants ?? [])
        .filter((v) => v['isActive'] !== false)
        .map((v) => ({
          variantId: Number(v['variantId']),
          sizeName: String(v['sizeName'] ?? 'Tiêu chuẩn'),
          basePrice: Number(v['basePrice'] ?? 0),
        }));

      const matLookup = this.materialMap();
      const lines: EditableBomLine[] = (d?.recipes ?? []).map((r) => {
        const ingId = Number(r['ingredientId']);
        const mat = matLookup.get(ingId);
        return {
          recipeId: Number(r['recipeId']),
          variantId: Number(r['variantId']),
          ingredientId: ingId,
          ingredientCode: String(r['ingredientCode'] ?? mat?.productCode ?? ''),
          ingredientName: String(r['ingredientName'] ?? mat?.productName ?? ''),
          unit: String(r['unit'] ?? mat?.unit ?? ''),
          quantity: Number(r['quantity'] ?? 0),
          averageCost: Number(r['averageCost'] ?? mat?.averageCost ?? 0),
          _localKey: `db_${r['recipeId']}`,
          _isDirty: false,
          _isNew: false,
        };
      });

      this.activeVariants.set(vars);
      this.allProductLines.set(lines);

      if (keepVariantId && vars.some((v) => v.variantId === keepVariantId)) {
        this.selectedVariantId.set(keepVariantId);
      } else {
        this.selectedVariantId.set(vars[0]?.variantId ?? null);
      }
    } catch {
      this.toast.error('Không thể tải chi tiết công thức của món đang chọn.');
    } finally {
      this.isDetailLoading.set(false);
    }
  }

  getSizeLineCount(variantId: number): number {
    return this.allProductLines().filter((l) => l.variantId === variantId).length;
  }

  getLineCost(line: EditableBomLine): number {
    return Math.max(0, Number(line.quantity) || 0) * (Number(line.averageCost) || 0);
  }

  onIngredientSelected(line: EditableBomLine, newVal: string): void {
    const ingId = Number(newVal);
    if (!ingId || Number.isNaN(ingId)) return;
    const mat = this.materialMap().get(ingId);
    line.ingredientId = ingId;
    if (mat) {
      line.ingredientCode = mat.productCode;
      line.ingredientName = mat.productName;
      line.unit = mat.unit;
      line.averageCost = mat.averageCost;
    }
    line._isDirty = true;
    this.allProductLines.update((list) => [...list]);
  }

  onQuantityChanged(line: EditableBomLine, val: number): void {
    line.quantity = Number(val);
    line._isDirty = true;
    this.allProductLines.update((list) => [...list]);
  }

  addLineToActiveSize(): void {
    const vid = this.selectedVariantId();
    if (!vid) return;
    const usedIds = new Set(this.activeSizeLines().map((l) => l.ingredientId));
    const fallback = this.materials().find((m) => !usedIds.has(m.variantId)) ?? this.materials()[0];
    if (!fallback) {
      this.toast.error('Kho chưa có nguyên liệu để thêm.');
      return;
    }

    const newLine: EditableBomLine = {
      recipeId: null,
      variantId: vid,
      ingredientId: fallback.variantId,
      ingredientCode: fallback.productCode,
      ingredientName: fallback.productName,
      unit: fallback.unit,
      quantity: 1,
      averageCost: fallback.averageCost,
      _localKey: `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      _isDirty: true,
      _isNew: true,
    };
    this.allProductLines.update((list) => [...list, newLine]);
  }

  requestDeleteLine(line: EditableBomLine): void {
    if (line._isNew) {
      this.allProductLines.update((list) => list.filter((x) => x._localKey !== line._localKey));
      return;
    }
    if (!this.canDeleteSavedLine()) {
      this.toast.error('Không thể xóa dòng nguyên liệu cuối cùng khi món đang bán. Hãy thêm nguyên liệu thay thế trước.');
      return;
    }
    this.deleteTarget.set(line);
  }

  async executeDeleteLine(): Promise<void> {
    const target = this.deleteTarget();
    if (!target?.recipeId) return;
    try {
      await firstValueFrom(this.http.delete(`${this.erpApi}/recipes/${target.recipeId}`, { withCredentials: true }));
      this.toast.success('Đã xóa thành phần khỏi công thức.');
      this.deleteTarget.set(null);
      const pid = this.selectedProductId();
      if (pid) await this.loadProductDetail(pid, this.selectedVariantId());
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể xóa thành phần công thức.';
      this.toast.error(msg);
      this.deleteTarget.set(null);
    }
  }

  discardChanges(): void {
    const pid = this.selectedProductId();
    if (pid) void this.loadProductDetail(pid, this.selectedVariantId());
  }

  async saveAllChanges(bypassLossWarning = false): Promise<void> {
    const toSave = this.dirtyLines();
    if (toSave.length === 0) return;

    const invalidQty = toSave.find((x) => !x.ingredientId || !x.quantity || x.quantity <= 0);
    if (invalidQty) {
      this.toast.error('Định lượng nguyên liệu phải lớn hơn 0.');
      return;
    }

    const invalidInt = toSave.find((x) => this.isDiscreteUnit(x.unit) && !Number.isInteger(Number(x.quantity)));
    if (invalidInt) {
      this.toast.error(
        `"${invalidInt.ingredientName}" tính theo đơn vị "${invalidInt.unit}" phải nhập số nguyên dương.`,
      );
      return;
    }

    if (!bypassLossWarning && this.isLossWarning()) {
      this.isLossConfirmOpen.set(true);
      return;
    }

    this.isLossConfirmOpen.set(false);
    this.isSaving.set(true);
    try {
      for (const item of toSave) {
        await firstValueFrom(
          this.http.post(
            `${this.erpApi}/recipes`,
            {
              recipeId: item.recipeId,
              variantId: Number(item.variantId),
              ingredientId: Number(item.ingredientId),
              quantity: Number(item.quantity),
            },
            { withCredentials: true },
          ),
        );
      }
      this.toast.success(`Đã lưu ${toSave.length} dòng định mức.`);
      const pid = this.selectedProductId();
      if (pid) await this.loadProductDetail(pid, this.selectedVariantId());
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Lưu công thức thất bại.';
      this.toast.error(msg);
    } finally {
      this.isSaving.set(false);
    }
  }
}
