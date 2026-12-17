import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_V1_URL } from '../../../../core/api_config';

export interface ErpApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface ErpPosTerminalDto {
  terminalId: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  terminalCode: string;
  terminalName: string;
  terminalType: 'Counter' | 'KDS' | 'SelfOrder' | string;
  isActive: boolean;
  isActivated: boolean;
  deviceLabel: string | null;
  activatedAt: string | null;
  activationCode: string | null;
  activationExpiresAt: string | null;
  printerMode: 'Browser' | 'WebView2EscPos' | 'NetworkRaw' | string;
  printerAddress: string | null;
  paperSize: 'K80' | 'K58' | string;
  autoPrintReceipt: boolean;
  autoPrintSticker: boolean;
  receiptWifiName: string | null;
  receiptWifiPassword: string | null;
  receiptFooterNote: string | null;
  vietQrBankBin: string | null;
  vietQrAccountNo: string | null;
  vietQrAccountName: string | null;
  hardwareId: string | null;
  machineName: string | null;
  appVersion: string | null;
  lastIpAddress: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface ErpUpsertTerminalRequest {
  terminalId?: number | null;
  branchId: number;
  terminalCode: string;
  terminalName: string;
  terminalType: string;
  printerMode: string;
  printerAddress?: string | null;
  paperSize?: 'K80' | 'K58';
  autoPrintReceipt?: boolean;
  autoPrintSticker?: boolean;
  receiptWifiName?: string | null;
  receiptWifiPassword?: string | null;
  receiptFooterNote?: string | null;
  vietQrBankBin?: string | null;
  vietQrAccountNo?: string | null;
  vietQrAccountName?: string | null;
  isActive: boolean;
}

export interface ErpPosPairingRequestDto {
  pairingRequestId: number;
  pairingCode: string;
  hardwareId: string;
  machineName: string;
  appVersion: string | null;
  ipAddress: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface ErpActivationCodeResult {
  terminalId: number;
  terminalCode: string;
  terminalName: string;
  activationCode: string;
  activationExpiresAt: string;
}

export interface ErpPosStoreConfigRow {
  branchId: number;
  branchCode: string;
  branchName: string;
  branchAddress: string;
  enableFloorMap: boolean;
  allowMultiOrderPerTable: boolean;
  enableKds: boolean;
  enableAutoKdsSimulation?: boolean;
  storeTaxCode: string;
  invoiceSeries: string;
}

export interface ErpPosStaffPinItem {
  userId: number;
  username: string;
  fullName: string;
  employeeId: number | null;
  employeeCode: string | null;
  branchId: number | null;
  branchName: string;
  employeeStatus: string;
  hasPosPin: boolean;
  posPinLockedUntil: string | null;
  roleNames: string;
  posPermissions: string;
}

@Injectable({ providedIn: 'root' })
export class ErpPosDevicesApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_V1_URL}/pos`;

  getTerminals(branchId?: number | null): Observable<ErpApiResponse<ErpPosTerminalDto[]>> {
    let params = new HttpParams();
    if (branchId && branchId > 0) params = params.set('branchId', branchId);
    return this.http.get<ErpApiResponse<ErpPosTerminalDto[]>>(`${this.baseUrl}/terminals`, {
      params,
      withCredentials: true,
    });
  }

  upsertTerminal(payload: ErpUpsertTerminalRequest): Observable<ErpApiResponse<ErpPosTerminalDto[]>> {
    return this.http.post<ErpApiResponse<ErpPosTerminalDto[]>>(`${this.baseUrl}/terminals`, payload, {
      withCredentials: true,
    });
  }

  deleteTerminal(terminalId: number): Observable<ErpApiResponse<unknown>> {
    return this.http.delete<ErpApiResponse<unknown>>(`${this.baseUrl}/terminals/${terminalId}`, {
      withCredentials: true,
    });
  }

  generateActivationCode(
    terminalId: number,
    revokeExisting = true,
  ): Observable<ErpApiResponse<ErpActivationCodeResult>> {
    return this.http.post<ErpApiResponse<ErpActivationCodeResult>>(
      `${this.baseUrl}/terminals/${terminalId}/activation-code?revokeExisting=${revokeExisting}`,
      {},
      { withCredentials: true },
    );
  }

  revokeTerminalDevice(terminalId: number): Observable<ErpApiResponse<unknown>> {
    return this.http.post<ErpApiResponse<unknown>>(
      `${this.baseUrl}/terminals/${terminalId}/revoke`,
      {},
      { withCredentials: true },
    );
  }

  getPendingPairingRequests(): Observable<ErpApiResponse<ErpPosPairingRequestDto[]>> {
    return this.http.get<ErpApiResponse<ErpPosPairingRequestDto[]>>(`${this.baseUrl}/pairing/pending`, {
      withCredentials: true,
    });
  }

  approvePairingRequest(pairingRequestId: number, terminalId: number): Observable<ErpApiResponse<unknown>> {
    return this.http.post<ErpApiResponse<unknown>>(
      `${this.baseUrl}/pairing/${pairingRequestId}/approve`,
      { terminalId },
      { withCredentials: true },
    );
  }

  rejectPairingRequest(pairingRequestId: number): Observable<ErpApiResponse<unknown>> {
    return this.http.post<ErpApiResponse<unknown>>(
      `${this.baseUrl}/pairing/${pairingRequestId}/reject`,
      {},
      { withCredentials: true },
    );
  }

  getStoreConfigs(branchId?: number | null): Observable<ErpApiResponse<ErpPosStoreConfigRow[]>> {
    let params = new HttpParams();
    if (branchId && branchId > 0) params = params.set('branchId', branchId);
    return this.http.get<ErpApiResponse<ErpPosStoreConfigRow[]>>(`${this.baseUrl}/store-configs`, {
      params,
      withCredentials: true,
    });
  }

  updateBranchStoreConfig(
    branchId: number,
    payload: {
      enableFloorMap: boolean;
      allowMultiOrderPerTable: boolean;
      enableKds: boolean;
      enableAutoKdsSimulation?: boolean;
    },
  ): Observable<ErpApiResponse<unknown>> {
    return this.http.put<ErpApiResponse<unknown>>(
      `${this.baseUrl}/store-configs/${branchId}`,
      payload,
      { withCredentials: true },
    );
  }

  getStaffPinList(
    branchId?: number | null,
    search?: string,
  ): Observable<ErpApiResponse<ErpPosStaffPinItem[]>> {
    let params = new HttpParams();
    if (branchId && branchId > 0) params = params.set('branchId', branchId);
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get<ErpApiResponse<ErpPosStaffPinItem[]>>(`${this.baseUrl}/staff-pins`, {
      params,
      withCredentials: true,
    });
  }

  setStaffPin(userId: number, pin: string): Observable<ErpApiResponse<unknown>> {
    return this.http.put<ErpApiResponse<unknown>>(
      `${this.baseUrl}/staff/${userId}/pin`,
      { pin },
      { withCredentials: true },
    );
  }
}
