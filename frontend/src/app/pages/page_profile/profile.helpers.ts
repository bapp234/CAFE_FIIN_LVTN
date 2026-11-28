import { ComboBoxOption } from '../../components/combo_box_multi/combo_box_multi';
import { CustomerProfile } from '../../services/customer_auth_service';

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
  if (v.discountType === 'Percentage') {
    const raw = Math.round((subtotal * v.discountValue) / 100);
    return v.maxDiscountAmount ? Math.min(raw, v.maxDiscountAmount) : raw;
  }
  return Math.min(v.discountValue, subtotal);
}

export function buildFallbackCustomerProfile(sessionUser: {
  customerId?: number | null;
  userId: number;
  username: string;
  fullName: string;
  phoneNumber?: string | null;
  email: string;
}): CustomerProfile {
  const now = new Date().toISOString();
  return {
    customerId: sessionUser.customerId ?? 0,
    userId: sessionUser.userId,
    username: sessionUser.username,
    fullName: sessionUser.fullName,
    phoneNumber: sessionUser.phoneNumber ?? '',
    email: sessionUser.email,
    defaultAddress: null,
    membershipTier: 'Standard',
    loyaltyPoints: 0,
    totalOrders: 0,
    totalSpent: 0,
    dateOfBirth: null,
    gender: '',
    createdAt: now,
    updatedAt: now,
  };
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

export function formatVnd(amount: number): string {
  return amount.toLocaleString('vi-VN') + 'đ';
}
