export interface ImportedVoucherLine {
  itemName: string;
  unit: string;
  orderedQty: number;
  unitPrice: number;
  vatPercent: number | null; // null = giữ mặc định, -1 = KCT
  notes?: string;
}

export interface ImportedTaxInvoiceXml {
  invoiceSerial?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  invoiceLookupCode?: string;
  supplierTaxCode?: string;
  supplierName?: string;
  items: ImportedVoucherLine[];
}

/**
 * Tải file CSV mẫu UTF-8 BOM (Excel mở tiếng Việt chuẩn không lỗi font).
 */
export function downloadVoucherCsvTemplate(fileName = 'mau_nhap_phieu_hang.csv'): void {
  const rows = [
    ['TenHang', 'DonViTinh', 'SoLuong', 'DonGiaChuaVAT', 'ThueSuatVAT', 'GhiChu'],
    ['Hạt cà phê Robusta rang mộc', 'Kg', '50', '165000', '8', 'Bao 10kg'],
    ['Sữa đặc có đường', 'Lon', '120', '21500', '8', 'Thùng 48 lon'],
    ['Bánh quy bơ đóng hộp', 'Hộp', '40', '42000', '10', 'Hàng bán lẻ 1-1'],
  ];
  const csv = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) return `"${val.replace(/"/g, '""')}"`;
  return val;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseVoucherCsv(csvText: string): ImportedVoucherLine[] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  const result: ImportedVoucherLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 2) continue;
    // Bỏ qua dòng tiêu đề
    if (i === 0 && /tenhang|tên hàng|item/i.test(cols[0])) continue;

    const itemName = cols[0];
    if (!itemName) continue;
    const unit = cols[1] || 'Cái';
    const orderedQty = Math.max(0, Number((cols[2] ?? '1').replace(/[^0-9.-]/g, '')) || 1);
    const unitPrice = Math.max(0, Number((cols[3] ?? '0').replace(/[^0-9.-]/g, '')) || 0);
    const rawVat = (cols[4] ?? '').trim().toUpperCase();
    let vatPercent: number | null = null;
    if (rawVat === 'KCT') vatPercent = -1;
    else if (rawVat !== '') {
      const parsed = Number(rawVat.replace(/[^0-9.]/g, ''));
      if (!Number.isNaN(parsed)) vatPercent = parsed;
    }
    const notes = cols[5] ?? '';
    result.push({ itemName, unit, orderedQty, unitPrice, vatPercent, notes });
  }
  return result;
}

/**
 * Parse file .xml Hóa đơn điện tử chuẩn Tổng cục Thuế Việt Nam (Nghị định 123/2020/NĐ-CP & TT 78)
 * bằng DOMParser có sẵn của trình duyệt (0 thư viện ngoài).
 */
export function parseVietnameseTaxInvoiceXml(xmlText: string): ImportedTaxInvoiceXml {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('File XML không hợp lệ hoặc bị lỗi cấu trúc.');
  }

  const getTag = (parent: ParentNode, tagName: string): string =>
    parent.querySelector(tagName)?.textContent?.trim() ?? '';

  const khMS = getTag(doc, 'KHMSHDon');
  const khHD = getTag(doc, 'KHHDon');
  const invoiceSerial = `${khMS}${khHD}` || getTag(doc, 'KHHDon') || undefined;
  const invoiceNumber = getTag(doc, 'SHDon') || undefined;
  const invoiceDate = getTag(doc, 'NLap') || undefined;
  const invoiceLookupCode = getTag(doc, 'MCCQT') || getTag(doc, 'MaTraCuu') || undefined;

  const nban = doc.querySelector('NBan');
  const supplierName = nban ? getTag(nban, 'Ten') || undefined : undefined;
  const supplierTaxCode = nban ? getTag(nban, 'MST') || undefined : undefined;

  const items: ImportedVoucherLine[] = [];
  const lineNodes = Array.from(doc.querySelectorAll('HHDVu'));
  for (const node of lineNodes) {
    const itemName = getTag(node, 'THHDVu');
    if (!itemName) continue;
    const unit = getTag(node, 'DVTinh') || 'Cái';
    const orderedQty = Number(getTag(node, 'SLuong')) || 1;
    const unitPrice = Number(getTag(node, 'DGia')) || 0;
    const rawVat = getTag(node, 'TSuat').toUpperCase();
    let vatPercent: number | null = null;
    if (rawVat.includes('KCT') || rawVat.includes('KKKNT')) {
      vatPercent = -1;
    } else if (rawVat) {
      const n = Number(rawVat.replace(/[^0-9.]/g, ''));
      if (!Number.isNaN(n)) vatPercent = n;
    }
    items.push({ itemName, unit, orderedQty, unitPrice, vatPercent });
  }

  return {
    invoiceSerial,
    invoiceNumber,
    invoiceDate,
    invoiceLookupCode,
    supplierTaxCode,
    supplierName,
    items,
  };
}
