export interface Product {
  id: string;
  name: string;
  brand: string;
  price: number;
  image: string;
  badge?: 'BÁN CHẠY!' | 'THỬ NGAY!' | 'MỚI' | 'GIÁ MỚI' | '-50%' | string;
  category: string;
}

export interface Voucher {
  code: string;
  discount: string;
  condition: string;
  copied?: boolean;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  children?: Category[];
}

export interface CartItem {
  product: Product;
  size: 'S' | 'M' | 'L';
  sugar: string;
  ice: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}
