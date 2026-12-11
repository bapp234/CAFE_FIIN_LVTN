import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_V1_URL } from '../../../core/api_config';
import { PosStoreConfig } from '../models/pos.models';

export interface PosApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface PosTerminalConfigApiDto {
  branchId: number;
  branchCode: string;
  branchName: string;
  branchAddress: string;
  terminalId: number | null;
  terminalCode: string | null;
  terminalName: string | null;
  enableFloorMap: boolean;
  allowMultiOrderPerTable: boolean;
  enableKds: boolean;
  storeTaxCode: string;
  invoiceSeries: string;
}

export interface PosShiftSummaryApiDto {
  shiftId: number;
  branchId: number;
  terminalId: number | null;
  cashierId: number;
  cashierName: string;
  startTime: string;
  endTime: string | null;
  shiftStatus: string;
  startingCash: number;
  cashSales: number;
  vietQrSales: number;
  totalCashIn: number;
  totalCashOut: number;
  expectedCash: number;
}

export interface PosDiningAreaApiDto {
  areaId: number;
  areaName: string;
  displayOrder: number;
}

export interface PosTableStatusApiDto {
  tableId: number;
  areaId: number;
  areaName: string;
  tableCode: string;
  tableName: string;
  activeOrderCount: number;
  waitingHandoffCount: number;
  activeTotalAmount: number;
  earliestOpenedAt: string | null;
  liveStatus: 'Available' | 'Occupied';
}

export interface PosTaxRateApiDto {
  taxRateId: number;
  taxCode: string;
  taxName: string;
  ratePercent: number;
  isTaxInclusive: boolean;
}

export interface PosCategoryApiDto {
  categoryId: number;
  categoryName: string;
}

export interface PosVariantApiDto {
  variantId: number;
  productId: number;
  sizeName: string;
  basePrice: number;
  maxSellableQty?: number | null;
}

export interface PosProductApiDto {
  productId: number;
  categoryId: number;
  productCode: string;
  productName: string;
  productType?: 'STANDARD' | 'ASSEMBLED' | 'COMBO' | string;
  imageUrl?: string | null;
  isPerishable: boolean;
  variants: PosVariantApiDto[];
}

export interface PosToppingApiDto {
  toppingId: number;
  toppingName: string;
  price: number;
}

export interface PosCustomerApiDto {
  customerId: number;
  fullName: string;
  phoneNumber: string;
  loyaltyPoints: number;
}

export interface PosVoucherApiDto {
  voucherCode: string;
  voucherName: string;
  discountType: string;
  discountValue: number;
  minOrderAmount: number;
}

export interface PosBootstrapApiDto {
  terminal: PosTerminalConfigApiDto | null;
  activeShift: PosShiftSummaryApiDto | null;
  areas: PosDiningAreaApiDto[];
  tables: PosTableStatusApiDto[];
  defaultTaxRate: PosTaxRateApiDto | null;
  categories: PosCategoryApiDto[];
  products: PosProductApiDto[];
  toppings: PosToppingApiDto[];
  customers: PosCustomerApiDto[];
  vouchers: PosVoucherApiDto[];
}

export interface PosCheckoutItemApiRequest {
  variantId: number;
  productName: string;
  sizeName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  icePercent?: number;
  sugarPercent?: number;
  notes?: string;
}

export interface PosCheckoutApiRequest {
  shiftId: number;
  orderType: string;
  diningTableId: number | null;
  customerId: number | null;
  voucherCode: string | null;
  subTotal: number;
  discountAmount: number;
  roundingAmount: number;
  totalAmount: number;
  cashAmount: number;
  vietQrAmount: number;
  items: PosCheckoutItemApiRequest[];
  buyerTaxCode?: string;
  buyerName?: string;
  buyerAddress?: string;
}

export interface PosCheckoutApiResult {
  orderId: number;
  orderCode: string;
  invoiceNumber: string;
  lookupCode: string;
  netAmount: number;
  vatAmount: number;
  grandTotal: number;
  vatRate: number;
}

export interface PosCloseShiftApiResult {
  shiftId: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  handoverTables: number;
}

export interface PosBoundTerminalApiDto {
  terminalId: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  terminalCode: string;
  terminalName: string;
  terminalType: string;
  deviceLabel: string | null;
  printerMode: string;
  printerAddress: string | null;
  activatedAt: string | null;
}

export interface PosDeviceStatusApiDto {
  isActivated: boolean;
  terminal: PosBoundTerminalApiDto | null;
}

export interface PosActivateDeviceApiResponse {
  terminal: PosBoundTerminalApiDto;
  deviceToken: string;
}

export interface PosPinLoginApiResponse {
  userId: number;
  username: string;
  fullName: string;
  branchId: number;
  branchName: string;
  terminalId: number;
  terminalCode: string;
  terminalName: string;
  roles: string[];
  permissions: string[];
  defaultRoute: string;
}

/**
 * Tầng gọi API thật cho POS (${API_V1_URL}/pos/* — HttpOnly Cookie + Device Token).
 */
@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/pos`;

  getDeviceStatus(): Observable<PosApiResponse<PosDeviceStatusApiDto>> {
    return this.http.get<PosApiResponse<PosDeviceStatusApiDto>>(`${this.baseUrl}/device/status`, {
      withCredentials: true,
    });
  }

  activateDevice(
    activationCode: string,
    deviceLabel?: string,
  ): Observable<PosApiResponse<PosActivateDeviceApiResponse>> {
    return this.http.post<PosApiResponse<PosActivateDeviceApiResponse>>(
      `${this.baseUrl}/device/activate`,
      { activationCode, deviceLabel },
      { withCredentials: true },
    );
  }

  loginByPin(pin: string): Observable<PosApiResponse<PosPinLoginApiResponse>> {
    return this.http.post<PosApiResponse<PosPinLoginApiResponse>>(
      `${this.baseUrl}/auth/pin`,
      { pin },
      { withCredentials: true },
    );
  }

  logoutPos(): Observable<PosApiResponse<unknown>> {
    return this.http.post<PosApiResponse<unknown>>(
      `${this.baseUrl}/auth/logout`,
      {},
      { withCredentials: true },
    );
  }

  getBootstrap(terminalCode?: string): Observable<PosApiResponse<PosBootstrapApiDto>> {
    let params = new HttpParams();
    if (terminalCode) params = params.set('terminalCode', terminalCode);
    return this.http.get<PosApiResponse<PosBootstrapApiDto>>(`${this.baseUrl}/bootstrap`, {
      params,
      withCredentials: true,
    });
  }

  updateStoreConfig(payload: PosStoreConfig): Observable<PosApiResponse<PosTerminalConfigApiDto | null>> {
    return this.http.put<PosApiResponse<PosTerminalConfigApiDto | null>>(
      `${this.baseUrl}/store-config`,
      payload,
      { withCredentials: true }
    );
  }

  checkoutOrder(payload: PosCheckoutApiRequest): Observable<PosApiResponse<PosCheckoutApiResult>> {
    return this.http.post<PosApiResponse<PosCheckoutApiResult>>(
      `${this.baseUrl}/orders/checkout`,
      payload,
      { withCredentials: true }
    );
  }

  completeHandoff(orderId: number): Observable<PosApiResponse<unknown>> {
    return this.http.post<PosApiResponse<unknown>>(
      `${this.baseUrl}/orders/${orderId}/handoff`,
      {},
      { withCredentials: true }
    );
  }

  moveOrderToTable(orderId: number, targetTableId: number): Observable<PosApiResponse<unknown>> {
    return this.http.put<PosApiResponse<unknown>>(
      `${this.baseUrl}/orders/${orderId}/table`,
      { targetTableId },
      { withCredentials: true }
    );
  }

  closeShiftBlind(
    shiftId: number,
    countedCash: number,
    notes?: string
  ): Observable<PosApiResponse<PosCloseShiftApiResult>> {
    return this.http.post<PosApiResponse<PosCloseShiftApiResult>>(
      `${this.baseUrl}/shifts/close-blind`,
      { shiftId, countedCash, notes },
      { withCredentials: true }
    );
  }

  getOnlineOrders(): Observable<PosApiResponse<Record<string, unknown>[]>> {
    return this.http.get<PosApiResponse<Record<string, unknown>[]>>(
      `${this.baseUrl}/online-orders`,
      { withCredentials: true }
    );
  }

  respondOnlineOrder(
    orderId: number,
    action: 'Approve' | 'PayAndComplete' | 'Reject',
    reason?: string
  ): Observable<PosApiResponse<Record<string, unknown>>> {
    return this.http.post<PosApiResponse<Record<string, unknown>>>(
      `${this.baseUrl}/online-orders/${orderId}/respond`,
      { action, reason },
      { withCredentials: true }
    );
  }
}
