export type PosServiceMode = 'DineIn' | 'TakeAway' | 'Online';
export type KdsItemStatus = 'Draft' | 'Sent' | 'Preparing' | 'Ready' | 'Voided';
export type PosPaymentStatus = 'Unpaid' | 'Paid' | 'Refunded';
export type PosFulfillmentStatus = 'Draft' | 'Preparing' | 'Ready' | 'Completed' | 'Cancelled';
export type TableStatus = 'Available' | 'Occupied';
export type PaymentMethod = 'Cash' | 'VietQR';
export type PosStaffRole = 'Cashier' | 'Barista' | 'Manager';

export interface PosStaffMember {
  staffId: number;
  fullName: string;
  initials: string;
  role: PosStaffRole;
  roleLabel: string;
  pin: string;
  defaultRoute: '/pos/counter' | '/pos/kds';
}

export interface PosCategory {
  categoryId: number;
  categoryName: string;
}

export interface PosVariant {
  variantId: number;
  sizeName: string;
  basePrice: number;
}

export interface PosProduct {
  productId: number;
  categoryId: number;
  productCode: string;
  productName: string;
  imageUrl?: string;
  isPerishable: boolean;
  isSoldOut: boolean;
  variants: PosVariant[];
}

export interface PosTopping {
  toppingId: number;
  toppingName: string;
  price: number;
}

export interface PosStoreConfig {
  enableFloorMap: boolean;
  enableKds: boolean;
  allowMultiOrderPerTable: boolean;
  enableAutoKdsSimulation?: boolean;
}

export interface PosDiningArea {
  areaId: number;
  areaName: string;
}

export interface PosDiningTable {
  tableId: number;
  areaId: number;
  tableCode: string;
  tableName: string;
  capacity: number;
  status: TableStatus;
  currentOrderId: string | null;
}

export interface PosSelectedTopping {
  toppingId: number;
  toppingName: string;
  unitPrice: number;
  quantity: number;
}

export interface PosOrderItem {
  clientItemId: string;
  serverItemId?: number;
  productId: number;
  variantId: number;
  productName: string;
  sizeName: string;
  isPerishable: boolean;
  unitPrice: number;
  quantity: number;
  icePercent: number;
  sugarPercent: number;
  toppings: PosSelectedTopping[];
  lineDiscountPercent: number;
  notes: string;
  kdsStatus: KdsItemStatus;
  isStickerPrinted: boolean;
  voidReason?: string;
}

export interface PosPaymentEntry {
  method: PaymentMethod;
  amount: number;
  verificationMode: 'Auto' | 'Manual';
  referenceCode?: string;
  paidAt: string;
}

export interface PosOrder {
  clientOrderId: string;
  serverOrderId?: number;
  orderCode: string;
  draftLabel?: string;
  orderType: PosServiceMode;
  tableId: number | null;
  tableName: string | null;
  openedAtMs?: number;
  status: 'Open' | 'Held' | 'Paid' | 'Refunded' | 'Voided';
  paymentStatus: PosPaymentStatus;
  fulfillmentStatus: PosFulfillmentStatus;
  items: PosOrderItem[];
  voucherCode: string | null;
  voucherDiscount: number;
  manualDiscountPercent: number;
  loyaltyPointsUsed: number;
  customerPhone: string | null;
  customerName: string | null;
  payments: PosPaymentEntry[];
  createdAt: string;
  kdsAlertBanner?: string;
}

export interface PosOnlineOrder {
  orderId: number;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  channel: 'Web FiinCoffee' | 'Mang về đặt trước';
  paymentStatus: 'Paid' | 'COD';
  status: 'Pending' | 'Approved' | 'Delivering' | 'Completed' | 'Rejected';
  rejectReason?: string;
  totalAmount: number;
  createdAt: string;
  itemsSummary: string[];
}

export interface PosCashTx {
  id: string;
  type: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN';
  amount: number;
  reason: string;
  createdAt: string;
}

export interface PosShiftState {
  isOpen: boolean;
  shiftCode: string;
  cashierName: string;
  openedAt: string;
  openingFloat: number;
  cashSales: number;
  vietQrSales: number;
  cashTransactions: PosCashTx[];
}

export interface PosAuditEntry {
  id: string;
  actionType: string;
  reason: string;
  approvedByManager: boolean;
  createdAt: string;
}

export interface PosWasteEntry {
  id: string;
  productName: string;
  quantity: number;
  reason: string;
  createdAt: string;
}

export interface PosBillTotals {
  subTotal: number;
  lineDiscountTotal: number;
  orderDiscountTotal: number;
  loyaltyDiscount: number;
  rawTotal: number;
  roundingAmount: number;
  finalTotal: number;
  vatIncluded: number;
}

export interface PosPrintReceiptItem {
  name: string;
  size: string;
  qty: number;
  unitPrice: number;
  total: number;
  meta?: string;
}

export interface PosVatBuyerInfo {
  companyName: string;
  taxCode: string;
  address: string;
  email?: string;
}

export interface PosPrintPreview {
  title: string;
  type: 'PREBILL' | 'RECEIPT' | 'STICKERS';
  orderCode: string;
  tableName: string;
  createdAt: string;
  lines: string[];
  items?: PosPrintReceiptItem[];
  cashierName?: string;
  customerName?: string;
  earnedPoints?: number;
  voucherCode?: string;
  paymentMethodLabel?: string;
  drawerOpened?: boolean;
  storeTaxCode?: string;
  vatBuyer?: PosVatBuyerInfo;
  netTotal?: number;
  vatAmount?: number;
  vatRate?: number;
  eInvoiceNo?: string;
  lookupCode?: string;
  stickers?: { index: string; productName: string; meta: string; toppings: string; notes: string }[];
  totals?: PosBillTotals;
}
