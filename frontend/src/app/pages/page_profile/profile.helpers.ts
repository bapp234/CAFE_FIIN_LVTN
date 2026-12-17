import { ComboBoxOption } from '../../components/combo_box_multi/combo_box_multi';

export type ProfileTab = 'info' | 'password' | 'addresses' | 'vouchers' | 'cart' | 'orders';

export const VALID_PROFILE_TABS: ProfileTab[] = ['info', 'password', 'addresses', 'vouchers', 'cart', 'orders'];

export interface AddressDraft {
  id: number;
  label: string;
  receiverName: string;
  receiverPhone: string;
  fullAddress: string;
  isDefault: boolean;
}

export interface ProvinceOption {
  provinceId: string;
  name: string;
}

export interface WardOption {
  wardId: string;
  provinceId: string;
  name: string;
}

export const TIER_LABELS: Record<string, string> = {
  Standard: 'Đồng Điệu (Standard)',
  Silver: 'Hạng Bạc (Silver)',
  Gold: 'Hạng Vàng (Gold)',
  VIP: 'Thượng Khách (VIP)',
};

export const PROFILE_GENDER_OPTIONS: ComboBoxOption[] = [
  { value: 'Nam', label: 'Nam' },
  { value: 'Nữ', label: 'Nữ' },
  { value: 'Khác', label: 'Khác' },
];

export function isPercentDiscount(discountType: string | null | undefined): boolean {
  const norm = (discountType || '').trim().toLowerCase();
  return norm === 'percent' || norm === 'percentage';
}

export function computeEstimatedDiscount(
  customerVoucherId: number | null,
  subtotal: number,
  vouchers: Array<{
    customerVoucherId: number;
    minOrderAmount: number;
    discountType: string;
    discountValue: number;
    maxDiscountAmount?: number | null;
  }>
): number {
  if (!customerVoucherId || subtotal <= 0) return 0;
  const v = vouchers.find((item) => item.customerVoucherId === customerVoucherId);
  if (!v || subtotal < v.minOrderAmount) return 0;
  if (isPercentDiscount(v.discountType)) {
    const raw = Math.round((subtotal * v.discountValue) / 100);
    return v.maxDiscountAmount ? Math.min(raw, v.maxDiscountAmount) : raw;
  }
  return Math.min(v.discountValue, subtotal);
}

export function getOrderStepIndex(status: string): number {
  switch (status) {
    case 'Pending':
    case 'Confirmed':
      return 1;
    case 'Processing':
    case 'Ready':
      return 2;
    case 'Delivering':
      return 3;
    case 'Completed':
      return 4;
    default:
      return 0;
  }
}

export function getOrderStatusLabel(status: string): string {
  switch (status) {
    case 'Pending':
      return 'Lên món (Chờ pha chế)';
    case 'Confirmed':
      return 'Đã xác nhận';
    case 'Processing':
      return 'Đang làm món';
    case 'Ready':
      return 'Đã pha xong';
    case 'Delivering':
      return 'Đang giao món';
    case 'Completed':
      return 'Hoàn thành';
    case 'Cancelled':
      return 'Đã hủy';
    default:
      return status;
  }
}

export function extractHttpErrorMessage(err: unknown, fallback: string): string {
  return (err as { error?: { message?: string } })?.error?.message ?? fallback;
}

export function canCancelOrderDirectly(status: string): boolean {
  return status === 'Pending' || status === 'Confirmed';
}

export function canRequestOrderReturn(status: string): boolean {
  return status === 'Processing' || status === 'Ready' || status === 'Delivering';
}

export function formatVoucherShort(discountType: string | null | undefined, value: number): string {
  if (isPercentDiscount(discountType)) {
    return `-${Math.round(value)}%`;
  }
  if (value >= 1000 && value % 1000 === 0) {
    return `-${value / 1000}K`;
  }
  return `-${formatVnd(value)}`;
}

export function formatVnd(amount: number): string {
  return amount.toLocaleString('vi-VN') + 'đ';
}
