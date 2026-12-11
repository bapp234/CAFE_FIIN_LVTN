import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideLayers,
  LucidePlus,
  LucideRotateCcw,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { API_V1_URL } from '../../../../../../core/api_config';

export interface MaterialRecipeRow {
  recipeId: number;
  variantId: number;
  productId: number;
  productCode: string;
  productName: string;
  sizeName: string;
  ingredientId: number;
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  averageCost: number;
  quantity: number;
  lineCost: number;
}

interface VariantOptionDto {
  variantId: number;
  productCode: string;
  productName: string;
  sizeName: string;
}

interface IngredientOptionDto {
  ingredientId: number;
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  averageCost: number;
  isActive: boolean;
}

const RECIPE_COLUMNS: GridColumn[] = [
  { key: 'productCode', label: 'MÃ SP', type: 'code', width: '7.5rem', align: 'center', sortable: true, mono: true },
  { key: 'productName', label: 'SẢN PHẨM', minWidth: '13rem', sortable: true, bold: true, filterable: true },
  { key: 'sizeName', label: 'SIZE', width: '6.5rem', align: 'center', filterable: true },
  { key: 'ingredientCode', label: 'MÃ KHO', type: 'code', width: '7.5rem', align: 'center', sortable: true, mono: true },
  { key: 'ingredientName', label: 'VẬT TƯ', minWidth: '12rem', sortable: true, filterable: true },
  { key: 'quantity', label: 'ĐỊNH LƯỢNG', type: 'number', align: 'right', width: '7.5rem', sortable: true, bold: true },
  { key: 'unit', label: 'ĐVT', width: '5rem', align: 'center', filterable: true },
  { key: 'lineCost', label: 'GIÁ VỐN', type: 'currency', align: 'right', width: '7.5rem', sortable: true },
];

@Component({
  selector: 'app-material-recipes',
  templateUrl: './material_recipes.html',
  styleUrl: './material_recipes.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideCheck,
    LucideLayers,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminSelectionBarComponent,
    AdminGridTableComponent,
  ],
})
export class MaterialRecipesTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly erpUrl = `${API_V1_URL}/erp`;

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly columns = RECIPE_COLUMNS;
  readonly searchQuery = signal('');
  readonly rows = signal<MaterialRecipeRow[]>([]);
  readonly selectedIds = signal<number[]>([]);
  readonly variants = signal<VariantOptionDto[]>([]);
  readonly ingredients = signal<IngredientOptionDto[]>([]);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);

  // ---- Modal Thêm / Sửa định mức ----
  readonly isModalOpen = signal(false);
  readonly editingRecipeId = signal<number | null>(null);
  readonly formVariantId = signal<number | null>(null);
  readonly formIngredientId = signal<number | null>(null);
  readonly formQuantity = signal<number>(1);

  readonly selectedIngredient = computed(() => {
    const id = this.formIngredientId();
    return this.ingredients().find((i) => i.ingredientId === id) ?? null;
  });

  readonly estimatedLineCost = computed(() => {
    const ing = this.selectedIngredient();
    const qty = Number(this.formQuantity()) || 0;
    return ing ? ing.averageCost * qty : 0;
  });

  readonly filteredRows = computed<MaterialRecipeRow[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.rows();
    return this.rows().filter(
      (r) =>
        r.productCode.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.ingredientCode.toLowerCase().includes(q) ||
        r.ingredientName.toLowerCase().includes(q),
    );
  });

  readonly gridRows = computed<GridRow[]>(() =>
    this.filteredRows().map((r) => ({
      id: r.recipeId,
      ...r,
      _raw: r,
    })),
  );

  ngOnInit(): void {
    void this.loadLookups();
    void this.loadData();
  }

  async loadLookups(): Promise<void> {
    try {
      const varRes = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(`${this.erpUrl}/variants`, { withCredentials: true }),
      );
      const allVars = (varRes.data ?? []).map((v) => ({
        variantId: Number(v['variantId']),
        productCode: String(v['productCode'] ?? ''),
        productName: String(v['productName'] ?? ''),
        sizeName: String(v['sizeName'] ?? 'Tiêu chuẩn'),
        unit: String(v['unit'] ?? 'Cái'),
        canBeSold: Boolean(v['canBeSold'] ?? true),
        trackInventory: Boolean(v['trackInventory'] ?? true),
        averageCost: Number(v['averageCost'] ?? 0),
      }));

      this.variants.set(
        allVars
          .filter((v) => v.canBeSold)
          .map((v) => ({
            variantId: v.variantId,
            productCode: v.productCode,
            productName: v.productName,
            sizeName: v.sizeName,
          })),
      );
      this.ingredients.set(
        allVars.map((v) => ({
          ingredientId: v.variantId,
          ingredientCode: v.productCode,
          ingredientName:
            v.sizeName && v.sizeName !== 'Tiêu chuẩn' ? `${v.productName} (${v.sizeName})` : v.productName,
          unit: v.unit,
          averageCost: v.averageCost,
          isActive: true,
        })),
      );
    } catch {
      // Bỏ qua lỗi lookup phụ
    }
  }

  async loadData(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(`${this.erpUrl}/recipes`, { params, withCredentials: true }),
      );
      this.rows.set(
        (res.data ?? []).map((r) => ({
          recipeId: Number(r['recipeId']),
          variantId: Number(r['variantId']),
          productId: Number(r['productId'] ?? 0),
          productCode: String(r['productCode'] ?? ''),
          productName: String(r['productName'] ?? ''),
          sizeName: String(r['sizeName'] ?? ''),
          ingredientId: Number(r['ingredientId']),
          ingredientCode: String(r['ingredientCode'] ?? ''),
          ingredientName: String(r['ingredientName'] ?? ''),
          unit: String(r['unit'] ?? ''),
          averageCost: Number(r['averageCost'] ?? 0),
          quantity: Number(r['quantity'] ?? 0),
          lineCost: Number(r['lineCost'] ?? 0),
        })),
      );
    } catch {
      this.toast.error('Không thể tải định mức vật tư.');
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
    void this.loadLookups();
    void this.loadData();
  }

  onRowClick(row: GridRow): void {
    const id = Number(row['recipeId'] || row['id']);
    if (!id) return;
    this.selectedIds.update((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  }

  selectAll(): void {
    this.selectedIds.set(this.filteredRows().map((r) => r.recipeId));
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  async openCreateModal(): Promise<void> {
    await this.loadLookups();
    this.editingRecipeId.set(null);
    this.formVariantId.set(this.variants()[0]?.variantId ?? null);
    this.formIngredientId.set(this.ingredients()[0]?.ingredientId ?? null);
    this.formQuantity.set(1);
    this.isModalOpen.set(true);
  }

  async openEditSelected(): Promise<void> {
    const ids = this.selectedIds();
    if (ids.length !== 1) return;
    const target = this.rows().find((r) => r.recipeId === ids[0]);
    if (!target) return;

    await this.loadLookups();
    this.editingRecipeId.set(target.recipeId);
    this.formVariantId.set(target.variantId);
    this.formIngredientId.set(target.ingredientId);
    this.formQuantity.set(target.quantity);
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  async saveRecipe(): Promise<void> {
    const variantId = this.formVariantId();
    const ingredientId = this.formIngredientId();
    const quantity = Number(this.formQuantity());

    if (!variantId || !ingredientId || !(quantity > 0)) {
      this.toast.error('Vui lòng chọn Sản phẩm, Vật tư và nhập định lượng > 0.');
      return;
    }

    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          `${this.erpUrl}/recipes`,
          {
            recipeId: this.editingRecipeId(),
            variantId,
            ingredientId,
            quantity,
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(this.editingRecipeId() ? 'Đã cập nhật định mức.' : 'Đã thêm định mức vật tư.');
      this.isModalOpen.set(false);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể lưu định mức.');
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
        await firstValueFrom(this.http.delete(`${this.erpUrl}/recipes/${id}`, { withCredentials: true }));
      }
      this.toast.success(`Đã xóa ${ids.length} dòng định mức.`);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await this.loadData();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Không thể xóa định mức.');
    } finally {
      this.isDeleting.set(false);
    }
  }
}
