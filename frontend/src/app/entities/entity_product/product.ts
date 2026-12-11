export interface ProductItem {
  id: string;
  name: string;
  brand: string;
  price: number;
  originalPrice?: number;
  image: string;
  badge?: 'BÁN CHẠY!' | 'THỬ NGAY!' | 'MỚI' | 'GIÁ MỚI' | '-50%' | string;
  category: string;
  categoryName?: string;
  servingType: 'ice' | 'hot' | 'both';
  description: string;
  sku?: string;
  inStock?: boolean;
  galleryImages?: string[];
  detailedDescription?: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  icon: string;
}
