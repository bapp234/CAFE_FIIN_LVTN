import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ComboOption } from '../components/admin_combo_box/admin_combo_box';

interface VietQrBankItem {
  bin?: string;
  code?: string;
  shortName?: string;
  name?: string;
}

export interface BankDirectoryItem {
  bin: string;
  code: string;
  shortName: string;
  name: string;
}

const FALLBACK_DIRECTORY: BankDirectoryItem[] = [
  { bin: '970436', code: 'VCB', shortName: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
  { bin: '970415', code: 'ICB', shortName: 'VietinBank', name: 'Ngân hàng TMCP Công thương Việt Nam' },
  { bin: '970418', code: 'BIDV', shortName: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { bin: '970405', code: 'VBA', shortName: 'Agribank', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam' },
  { bin: '970407', code: 'TCB', shortName: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  { bin: '970422', code: 'MB', shortName: 'MBBank', name: 'Ngân hàng TMCP Quân đội' },
  { bin: '970416', code: 'ACB', shortName: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
  { bin: '970432', code: 'VPB', shortName: 'VPBank', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  { bin: '970423', code: 'TPB', shortName: 'TPBank', name: 'Ngân hàng TMCP Tiên Phong' },
  { bin: '970403', code: 'STB', shortName: 'Sacombank', name: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  { bin: '970437', code: 'HDB', shortName: 'HDBank', name: 'Ngân hàng TMCP Phát triển TP.HCM' },
  { bin: '970441', code: 'VIB', shortName: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  { bin: '970443', code: 'SHB', shortName: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  { bin: '970448', code: 'OCB', shortName: 'OCB', name: 'Ngân hàng TMCP Phương Đông' },
  { bin: '970426', code: 'MSB', shortName: 'MSB', name: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
];

function toComboOptions(list: BankDirectoryItem[]): ComboOption[] {
  return list.map((b) => ({
    value: b.shortName,
    label: b.code && b.code.toLowerCase() !== b.shortName.toLowerCase() ? `${b.shortName} (${b.code})` : b.shortName,
  }));
}

function normalizeBankKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

@Injectable({ providedIn: 'root' })
export class VietnamBankService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://api.vietqr.io/v2/banks';

  readonly directory = signal<BankDirectoryItem[]>(FALLBACK_DIRECTORY);
  readonly banks = signal<ComboOption[]>(toComboOptions(FALLBACK_DIRECTORY));
  private loaded = false;

  async ensureLoaded(): Promise<ComboOption[]> {
    if (this.loaded) return this.banks();
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: VietQrBankItem[] }>(this.apiUrl),
      );
      const mapped = (res?.data ?? [])
        .map((b) => {
          const shortName = (b.shortName || b.name || '').trim();
          const code = (b.code || '').trim();
          const bin = (b.bin || '').trim();
          if (!shortName) return null;
          return {
            bin,
            code,
            shortName,
            name: (b.name || shortName).trim(),
          } as BankDirectoryItem;
        })
        .filter((x): x is BankDirectoryItem => x !== null);

      if (mapped.length > 0) {
        this.directory.set(mapped);
        this.banks.set(toComboOptions(mapped));
        this.loaded = true;
      }
    } catch {
      // Giữ danh sách dự phòng (có đủ 15 BIN ngân hàng lớn) khi offline
    }
    return this.banks();
  }

  addCustomBank(name: string): void {
    const clean = name.trim();
    if (!clean) return;
    this.banks.update((prev) =>
      prev.some((b) => b.value.toLowerCase() === clean.toLowerCase())
        ? prev
        : [...prev, { value: clean, label: clean }],
    );
  }

  resolveBankBin(bankName?: string | null): string | null {
    const raw = (bankName ?? '').trim();
    if (!raw) return null;
    if (/^\d{6}$/.test(raw)) return raw;

    const key = normalizeBankKey(raw);
    const list = this.directory();
    const exact = list.find(
      (b) =>
        normalizeBankKey(b.shortName) === key ||
        normalizeBankKey(b.code) === key ||
        normalizeBankKey(b.name) === key,
    );
    if (exact?.bin) return exact.bin;

    const partial = list.find(
      (b) =>
        (b.shortName && key.includes(normalizeBankKey(b.shortName))) ||
        (b.code && key === normalizeBankKey(b.code)) ||
        (b.name && normalizeBankKey(b.name).includes(key)),
    );
    return partial?.bin || null;
  }

  buildVietQrUrl(
    bankName?: string | null,
    accountNo?: string | null,
    amount = 0,
    addInfo = '',
    accountName = '',
  ): string | null {
    const bin = this.resolveBankBin(bankName);
    const cleanAcc = (accountNo ?? '').replace(/\s+/g, '').trim();
    if (!bin || !cleanAcc) return null;

    const params = new URLSearchParams();
    if (amount > 0) params.set('amount', String(Math.round(amount)));
    if (addInfo.trim()) params.set('addInfo', addInfo.trim());
    if (accountName.trim()) params.set('accountName', accountName.trim());
    const qs = params.toString();
    return `https://img.vietqr.io/image/${bin}-${encodeURIComponent(cleanAcc)}-compact2.png${qs ? '?' + qs : ''}`;
  }
}
