import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_V1_URL, FiinPosDesktopRuntime } from '../../../core/api_config';
import { PosStoreConfig } from '../models/pos.models';

const STORAGE_DEVICE_TOKEN = 'fiin_pos_device_token_v1';
const STORAGE_HARDWARE_ID = 'fiin_pos_hardware_id_v1';
const STORAGE_BOUND_TERMINAL = 'fiin_pos_bound_terminal_v1';

export interface PosApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface PosAttendanceTokenApiDto {
  code: string;
  qrPayload: string;
  branchId: number;
  branchName: string;
  terminalCode: string;
  expiresInSeconds: number;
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
  enableAutoKdsSimulation?: boolean;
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
  clientOrderId?: string;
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
  paperSize?: string | null;
  autoPrintReceipt?: boolean;
  autoPrintSticker?: boolean;
  receiptWifiName?: string | null;
  receiptWifiPassword?: string | null;
  receiptFooterNote?: string | null;
  vietQrBankBin?: string | null;
  vietQrAccountNo?: string | null;
  vietQrAccountName?: string | null;
  hardwareId?: string | null;
  machineName?: string | null;
  lastSyncedAt?: string | null;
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

export interface PosPairingRequestApiDto {
  pairingRequestId: number;
  pairingCode: string;
  hardwareId: string;
  machineName: string;
  appVersion: string | null;
  ipAddress: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
  expiresInSeconds?: number;
}

export interface PosVerifyAdminApiResponse {
  verified: boolean;
  fullName: string;
  roleName: string;
}

export interface PosPairingClaimResultApiDto {
  status: 'Pending' | 'Approved' | 'Rejected' | 'Expired' | string;
  deviceToken: string | null;
  terminalId: number | null;
  branchId: number | null;
  branchCode: string | null;
  branchName: string | null;
  terminalCode: string | null;
  terminalName: string | null;
  terminalType: string | null;
  printerMode: string | null;
  printerAddress: string | null;
  paperSize: string | null;
  autoPrintReceipt: boolean;
  autoPrintSticker: boolean;
  receiptWifiName: string | null;
  receiptWifiPassword: string | null;
  receiptFooterNote: string | null;
  vietQrBankBin: string | null;
  vietQrAccountNo: string | null;
  vietQrAccountName: string | null;
}

export interface PosKdsQueueItemApiDto {
  orderItemId: number;
  orderId: number;
  variantId: number;
  productId: number;
  productName: string;
  sizeName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  icePercent: number;
  sugarPercent: number;
  notes: string;
  kdsStatus: 'Sent' | 'Preparing' | 'Ready' | 'Voided' | string;
  isStickerPrinted: boolean;
  voidReason: string | null;
}

export interface PosKdsQueueOrderApiDto {
  orderId: number;
  orderCode: string;
  orderType: string;
  orderStatus: string;
  paymentStatus: string;
  diningTableId: number | null;
  tableName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  voucherCode: string | null;
  subTotal: number;
  discountAmount: number;
  roundingAmount: number;
  totalAmount: number;
  cashAmount: number;
  vietQrAmount: number;
  createdAt: string;
  updatedAt: string;
  items: PosKdsQueueItemApiDto[];
}

export interface PosKdsStatusResultApiDto {
  orderId: number;
  orderStatus: string;
  activeItemCount: number;
  readyItemCount: number;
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

function getDesktopRuntime(): FiinPosDesktopRuntime | undefined {
  return (globalThis as { __FIIN_POS_DESKTOP__?: FiinPosDesktopRuntime }).__FIIN_POS_DESKTOP__;
}

/**
 * Tầng gọi API thật cho POS (${API_V1_URL}/pos/* — HttpOnly Cookie + Hardware-Bound Device Token).
 */
@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/pos`;

  getHardwareId(): string {
    const desktopHw = getDesktopRuntime()?.hardwareId?.trim();
    if (desktopHw) return desktopHw;

    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(STORAGE_HARDWARE_ID)?.trim();
      if (existing) return existing;
      const generated = `WEB-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`;
      localStorage.setItem(STORAGE_HARDWARE_ID, generated);
      return generated;
    }
    return 'WEB-POS-LOCAL';
  }

  getMachineName(): string {
    const desktopName = getDesktopRuntime()?.machineName?.trim();
    if (desktopName) return desktopName;
    return getDesktopRuntime()?.isDesktop ? 'Máy POS Windows' : 'Trình duyệt POS Web';
  }

  getAppVersion(): string {
    return getDesktopRuntime()?.version?.trim() || 'Web Dev';
  }

  getDeviceToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_DEVICE_TOKEN)?.trim();
    return raw || null;
  }

  saveDeviceToken(token: string | null | undefined): void {
    if (typeof localStorage === 'undefined') return;
    const clean = token?.trim();
    if (clean) {
      localStorage.setItem(STORAGE_DEVICE_TOKEN, clean);
    }
  }

  clearDeviceBindingLocal(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(STORAGE_DEVICE_TOKEN);
    localStorage.removeItem(STORAGE_BOUND_TERMINAL);
  }

  saveCachedTerminal(terminal: PosBoundTerminalApiDto): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_BOUND_TERMINAL, JSON.stringify(terminal));
    } catch {
      // ignore quota errors
    }
  }

  getCachedTerminal(): PosBoundTerminalApiDto | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_BOUND_TERMINAL);
      if (!raw) return null;
      return JSON.parse(raw) as PosBoundTerminalApiDto;
    } catch {
      return null;
    }
  }

  private buildDeviceHeaders(): HttpHeaders {
    let headers = new HttpHeaders()
      .set('X-Pos-Hardware-Id', this.getHardwareId())
      .set('X-Pos-App-Version', this.getAppVersion());
    const token = this.getDeviceToken();
    if (token) {
      headers = headers.set('X-Pos-Device-Token', token);
    }
    return headers;
  }

  getDeviceStatus(): Observable<PosApiResponse<PosDeviceStatusApiDto>> {
    return this.http.get<PosApiResponse<PosDeviceStatusApiDto>>(`${this.baseUrl}/device/status`, {
      withCredentials: true,
      headers: this.buildDeviceHeaders(),
    });
  }

  createPairingRequest(
    hardwareId: string,
    machineName: string,
    appVersion?: string,
  ): Observable<PosApiResponse<PosPairingRequestApiDto>> {
    return this.http.post<PosApiResponse<PosPairingRequestApiDto>>(
      `${this.baseUrl}/pairing/request`,
      { hardwareId, machineName, appVersion: appVersion || this.getAppVersion() },
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  pollPairingResult(
    pairingCode: string,
    hardwareId: string,
  ): Observable<PosApiResponse<PosPairingClaimResultApiDto>> {
    const params = new HttpParams()
      .set('pairingCode', pairingCode.trim())
      .set('hardwareId', hardwareId.trim());
    return this.http.get<PosApiResponse<PosPairingClaimResultApiDto>>(
      `${this.baseUrl}/pairing/poll`,
      { params, withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  activateDevice(
    activationCode: string,
    deviceLabel?: string,
  ): Observable<PosApiResponse<PosActivateDeviceApiResponse>> {
    return this.http.post<PosApiResponse<PosActivateDeviceApiResponse>>(
      `${this.baseUrl}/device/activate`,
      { activationCode, deviceLabel },
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  loginByPin(pin: string): Observable<PosApiResponse<PosPinLoginApiResponse>> {
    return this.http.post<PosApiResponse<PosPinLoginApiResponse>>(
      `${this.baseUrl}/auth/pin`,
      { pin },
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  logoutPos(): Observable<PosApiResponse<unknown>> {
    return this.http.post<PosApiResponse<unknown>>(
      `${this.baseUrl}/auth/logout`,
      {},
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  verifyPosAdmin(identifier: string, password: string): Observable<PosApiResponse<PosVerifyAdminApiResponse>> {
    return this.http.post<PosApiResponse<PosVerifyAdminApiResponse>>(
      `${this.baseUrl}/verify-admin`,
      { identifier: identifier.trim(), password },
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  getAttendanceToken(): Observable<PosApiResponse<PosAttendanceTokenApiDto>> {
    return this.http.get<PosApiResponse<PosAttendanceTokenApiDto>>(
      `${this.baseUrl}/attendance-token`,
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }

  getBootstrap(terminalCode?: string): Observable<PosApiResponse<PosBootstrapApiDto>> {
    let params = new HttpParams();
    if (terminalCode) params = params.set('terminalCode', terminalCode);
    return this.http.get<PosApiResponse<PosBootstrapApiDto>>(`${this.baseUrl}/bootstrap`, {
      params,
      withCredentials: true,
      headers: this.buildDeviceHeaders(),
    });
  }

  updateStoreConfig(payload: PosStoreConfig): Observable<PosApiResponse<PosTerminalConfigApiDto | null>> {
    return this.http.put<PosApiResponse<PosTerminalConfigApiDto | null>>(
      `${this.baseUrl}/store-config`,
      payload,
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  checkoutOrder(payload: PosCheckoutApiRequest): Observable<PosApiResponse<PosCheckoutApiResult>> {
    return this.http.post<PosApiResponse<PosCheckoutApiResult>>(
      `${this.baseUrl}/orders/checkout`,
      payload,
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  completeHandoff(orderId: number): Observable<PosApiResponse<unknown>> {
    return this.http.post<PosApiResponse<unknown>>(
      `${this.baseUrl}/orders/${orderId}/handoff`,
      {},
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  moveOrderToTable(orderId: number, targetTableId: number): Observable<PosApiResponse<unknown>> {
    return this.http.put<PosApiResponse<unknown>>(
      `${this.baseUrl}/orders/${orderId}/table`,
      { targetTableId },
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  openShift(startingCash: number, notes?: string): Observable<PosApiResponse<PosShiftSummaryApiDto>> {
    return this.http.post<PosApiResponse<PosShiftSummaryApiDto>>(
      `${this.baseUrl}/shifts/open`,
      { startingCash, notes },
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  addCashDrawerTx(payload: {
    shiftId: number;
    txType: 'CASH_IN' | 'CASH_OUT' | 'NO_SALE_OPEN';
    amount: number;
    reason: string;
    clientTxId?: string;
  }): Observable<PosApiResponse<{ cashTxId: number }>> {
    return this.http.post<PosApiResponse<{ cashTxId: number }>>(
      `${this.baseUrl}/shifts/cash-tx`,
      payload,
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  recordWaste(payload: {
    shiftId: number | null;
    productId?: number | null;
    variantId?: number | null;
    quantity: number;
    reason: string;
    clientWasteId?: string;
  }): Observable<PosApiResponse<{ wasteId: number }>> {
    return this.http.post<PosApiResponse<{ wasteId: number }>>(
      `${this.baseUrl}/shifts/waste`,
      payload,
      { withCredentials: true, headers: this.buildDeviceHeaders() }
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
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  getOnlineOrders(): Observable<PosApiResponse<Record<string, unknown>[]>> {
    return this.http.get<PosApiResponse<Record<string, unknown>[]>>(
      `${this.baseUrl}/online-orders`,
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  respondOnlineOrder(
    orderId: number,
    action: 'Approve' | 'MarkReady' | 'StartDelivery' | 'PayAndComplete' | 'Reject',
    reason?: string,
    distanceKm?: number
  ): Observable<PosApiResponse<Record<string, unknown>>> {
    return this.http.post<PosApiResponse<Record<string, unknown>>>(
      `${this.baseUrl}/online-orders/${orderId}/respond`,
      { action, reason, distanceKm },
      { withCredentials: true, headers: this.buildDeviceHeaders() }
    );
  }

  getKdsQueue(): Observable<PosApiResponse<PosKdsQueueOrderApiDto[]>> {
    return this.http.get<PosApiResponse<PosKdsQueueOrderApiDto[]>>(`${this.baseUrl}/kds/queue`, {
      withCredentials: true,
      headers: this.buildDeviceHeaders(),
    });
  }

  updateKdsStatus(
    orderId: number,
    nextStatus: 'Sent' | 'Preparing' | 'Ready',
    orderItemId?: number | null,
  ): Observable<PosApiResponse<PosKdsStatusResultApiDto>> {
    return this.http.put<PosApiResponse<PosKdsStatusResultApiDto>>(
      `${this.baseUrl}/kds/orders/${orderId}/status`,
      { orderItemId: orderItemId ?? null, nextStatus },
      { withCredentials: true, headers: this.buildDeviceHeaders() },
    );
  }
}
