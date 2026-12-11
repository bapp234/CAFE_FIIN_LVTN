import { GridColumn } from '../../../../../shared/components/admin_grid_table/admin_grid_table';

export interface ProductListItem {
  productId: number;
  variantId?: number | null;
  productCode: string;
  productName: string;
  unit: string;
  inventoryGroup: string;
  canBeSold: boolean;
  canBePurchased: boolean;
  trackInventory: boolean;
  requiresRecipe: boolean;
  missingRecipe: boolean;
  categoryId: number | null;
  categoryName: string;
  imageUrl: string;
  sizeName: string;
  basePrice: number;
  currentStock: number;
  reorderLevel: number;
  averageCost: number;
  estimatedCost: number;
  bomCount: number;
  variantCount: number;
  isActive: boolean;
}

export interface CategoryOptionDto {
  categoryId: number;
  categoryName: string;
}

export interface InlineRecipeLine {
  ingredientId: number;
  quantity: number;
}

export interface EditableVariantForm {
  localId: string;
  variantId: number | null;
  sizeName: string;
  basePrice: number;
  currentStock: number;
  reorderLevel: number;
  averageCost: number;
  savedBomCost: number;
  isActive: boolean;
  recipes: InlineRecipeLine[];
}

export const PRODUCTS_LIST_COLUMNS: GridColumn[] = [
  { key: 'imageUrl', label: 'ẢNH', width: '4rem', align: 'center' },
  { key: 'productCode', label: 'MÃ SP', type: 'code', width: '7.25rem', align: 'center', sortable: true, mono: true },
  { key: 'productName', label: 'TÊN SẢN PHẨM', minWidth: '13rem', sortable: true, bold: true },
  { key: 'categoryName', label: 'DANH MỤC', width: '9.5rem', sortable: true, filterable: true },
  { key: 'roleLabel', label: 'NGUỒN / CÔNG THỨC', width: '10.5rem', align: 'center', sortable: true, filterable: true },
  { key: 'unit', label: 'ĐVT', width: '4.5rem', align: 'center', filterable: true },
  { key: 'basePrice', label: 'GIÁ BÁN', type: 'currency', align: 'right', width: '7.25rem', sortable: true, bold: true },
  { key: 'estimatedCost', label: 'GIÁ VỐN', type: 'currency', align: 'right', width: '7.25rem', sortable: true },
  { key: 'stockDisplay', label: 'TỒN KHO', align: 'right', width: '6.5rem', sortable: true, mono: true },
  {
    key: 'statusKey',
    label: 'TRẠNG THÁI',
    type: 'badge',
    align: 'center',
    width: '7rem',
    filterable: true,
    filterKey: 'statusLabel',
    badgeMap: {
      active: { label: 'Đang bán', variant: 'success' },
      inactive: { label: 'Ngưng bán', variant: 'neutral' },
    },
  },
];

export function getOdooRoleLabel(trackInventory: boolean, requiresRecipe: boolean, missingRecipe: boolean): string {
  if (trackInventory) return 'Bán từ kho (1-1)';
  if (!requiresRecipe) return 'Không trừ kho';
  return missingRecipe ? 'Thiếu công thức' : 'Pha chế (Công thức)';
}

export function getOdooRoleKind(
  trackInventory: boolean,
  requiresRecipe: boolean,
  missingRecipe: boolean,
): 'retail' | 'bom' | 'missing' | 'service' {
  if (trackInventory) return 'retail';
  if (!requiresRecipe) return 'service';
  return missingRecipe ? 'missing' : 'bom';
}
