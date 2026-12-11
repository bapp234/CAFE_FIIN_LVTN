import { MenuVariantDto } from '../../services/customer_order_service';

export type SortOption = 'newest' | 'price-asc' | 'price-desc' | 'name-asc';

export interface ProductItem {
  id: string;
  productId: number;
  defaultVariantId?: number;
  name: string;
  price: number;
  image: string;
  badge?: string;
  category: string;
  description: string;
  isSoldOut: boolean;
  variants: MenuVariantDto[];
}

export interface CategoryItem {
  id: string;
  name: string;
}
