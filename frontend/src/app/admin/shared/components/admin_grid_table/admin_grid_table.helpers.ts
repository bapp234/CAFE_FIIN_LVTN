// ===========================================================================
// KIỂU DỮ LIỆU & HÀM THUẦN TÚY DÙNG CHUNG CHO ADMIN GRID TABLE
// ===========================================================================

/** Một dòng dữ liệu bất kỳ. Khóa bắt đầu bằng "_" (vd: _raw) bị ẩn khỏi bảng. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GridRow = Record<string, any>;

export type GridCellType =
  | 'text'
  | 'number'
  | 'currency'
  | 'percent'
  | 'date'
  | 'datetime'
  | 'boolean'
  | 'badge' // dùng badgeMap để đổi giá trị -> nhãn + màu
  | 'code' // mã dạng huy hiệu (vd: mã nhân viên)
  | 'pill'; // nhãn bo tròn (vd: chi nhánh)

export type GridAlign = 'left' | 'center' | 'right';
export type GridTone = 'muted' | 'success' | 'dark' | 'info';
export type GridBadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type GridSortOrder = 'asc' | 'desc';
export type GridSummaryKind = 'sum' | 'avg' | 'count';

export interface GridBadge {
  label: string;
  variant: GridBadgeVariant;
}

/**
 * Mô tả một cột. Tất cả trường đều tùy chọn trừ `key`, nên proc / API chỉ cần
 * trả về mảng này (kèm dữ liệu) là bảng tự dựng đủ cột.
 */
export interface GridColumn {
  key: string;
  /** Tiêu đề; mặc định tự suy ra từ key (fullName -> "Full Name"). */
  label?: string;
  type?: GridCellType;
  align?: GridAlign;
  width?: string;
  minWidth?: string;
  sortable?: boolean;
  /** Khóa gửi đi khi sắp xếp, mặc định = key. */
  sortKey?: string;
  /** Cho phép bật lọc nhanh trực tiếp trên tiêu đề cột (tương tự `sortable`). */
  filterable?: boolean;
  /** Khóa gửi đi khi lọc, mặc định = key. */
  filterKey?: string;
  /** Danh sách tùy chọn lọc cố định; nếu bỏ trống bảng tự trích giá trị duy nhất từ dữ liệu cột. */
  filterOptions?: string[];
  /** Nhãn hiển thị tiếng Việt cho từng giá trị lọc (vd: { VIP: 'Thượng Khách' }); mặc định lấy từ badgeMap hoặc giá trị gốc. */
  filterOptionLabels?: Record<string, string>;
  /** true: chỉ chọn 1 giá trị tại 1 thời điểm (phù hợp bộ lọc server-side đơn trị) và tự đóng menu sau khi chọn. */
  filterSingle?: boolean;
  hidden?: boolean;
  mono?: boolean;
  bold?: boolean;
  strike?: boolean;
  tone?: GridTone;
  /** Tên trường trong dòng dữ liệu quy định tone riêng cho từng dòng. */
  toneKey?: string;
  /** Hậu tố sau giá trị, vd: ' VND/h'. Mặc định ' VND' cho type 'currency'. */
  suffix?: string;
  /** Dòng phụ nhỏ bên dưới giá trị chính (vd: "Vào làm: ..."). */
  subKey?: string;
  subPrefix?: string;
  subType?: GridCellType;
  /** Hiện giá trị tổng hợp ở hàng tổng kết chân bảng. */
  summary?: GridSummaryKind;
  /** Với type 'badge': giá trị -> nhãn + màu. */
  badgeMap?: Record<string, GridBadge>;
  /** Cờ cho phép nhập / chỉnh sửa dữ liệu trên cột này (Editable Column). Mặc định false. */
  editable?: boolean;
}

/** Gói trả về của proc / API: danh sách cột + dữ liệu. */
export interface GridDataset {
  columns: GridColumn[];
  rows: GridRow[];
}

export interface GridSort {
  key: string;
  order: GridSortOrder;
}

export type GridColumnFilters = Record<string, string[]>;

export interface GridActionsContext {
  $implicit: GridRow;
  index: number;
}

export type ResolvedColumn = GridColumn & {
  label: string;
  type: GridCellType;
  align: GridAlign;
  mono: boolean;
};

export interface ViewCell {
  col: ResolvedColumn;
  type: GridCellType;
  text: string;
  textClass: string;
  sub: string;
  badge: GridBadge | null;
}

export interface ViewRow {
  row: GridRow;
  key: string;
  cells: ViewCell[];
}

export interface SummaryModel {
  labelSpan: number;
  cells: { text: string; align: GridAlign }[];
}

const NUMERIC: GridCellType[] = ['number', 'currency', 'percent'];
const MONO: GridCellType[] = ['number', 'currency', 'percent', 'date', 'datetime', 'code'];
const CENTERED: GridCellType[] = ['date', 'datetime', 'boolean', 'badge', 'code'];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

const pad = (n: number): string => String(n).padStart(2, '0');

export function humanizeGridKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
}

export function isGridEmpty(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

export function parseCssSizeToPx(raw: string | undefined, fallbackPx: number): number {
  if (!raw) return fallbackPx;
  const trimmed = raw.trim().toLowerCase();
  const num = parseFloat(trimmed);
  if (Number.isNaN(num) || num <= 0) return fallbackPx;
  if (trimmed.endsWith('rem') || trimmed.endsWith('em')) {
    return Math.round(num * 16);
  }
  if (trimmed.endsWith('px')) {
    return Math.round(num);
  }
  return fallbackPx;
}

export function inferGridColumns(rows: GridRow[], hidden: string[]): GridColumn[] {
  if (!rows.length) return [];
  const keys = Object.keys(rows[0]).filter((k) => !k.startsWith('_') && !hidden.includes(k));
  return keys.map((key) => {
    const sample = rows.find((r) => !isGridEmpty(r[key]))?.[key];
    return { key, label: humanizeGridKey(key), type: inferGridType(sample), sortable: true };
  });
}

function inferGridType(v: unknown): GridCellType {
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number') return 'number';
  if (v instanceof Date) return 'datetime';
  if (typeof v === 'string') {
    if (ISO_DATETIME.test(v)) return 'datetime';
    if (ISO_DATE.test(v)) return 'date';
  }
  return 'text';
}

export function resolveGridColumn(c: GridColumn): ResolvedColumn {
  const type = c.type ?? 'text';
  return {
    ...c,
    label: c.label ?? humanizeGridKey(c.key),
    type,
    align: c.align ?? (NUMERIC.includes(type) ? 'right' : CENTERED.includes(type) ? 'center' : 'left'),
    mono: c.mono ?? MONO.includes(type),
  };
}

export function buildGridCell(row: GridRow, col: ResolvedColumn): ViewCell {
  const raw = row[col.key];

  if (isGridEmpty(raw)) {
    return { col, type: 'text', text: '—', textClass: 'gt-text gt-tone-muted', sub: '', badge: null };
  }

  if (col.type === 'badge') {
    const badge = col.badgeMap?.[String(raw)] ?? { label: String(raw), variant: 'neutral' as const };
    return { col, type: 'badge', text: badge.label, textClass: '', sub: '', badge };
  }

  const tone = col.toneKey ? row[col.toneKey] : col.tone;
  const textClass = [
    'gt-text',
    col.mono && col.type !== 'code' ? 'gt-mono' : '',
    col.bold ? 'gt-bold' : '',
    col.strike ? 'gt-strike' : '',
    tone ? `gt-tone-${tone}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const subRaw = col.subKey ? row[col.subKey] : null;
  const sub = isGridEmpty(subRaw)
    ? ''
    : (col.subPrefix ?? '') + formatGridValue(subRaw, col.subType ?? 'text', undefined);

  return {
    col,
    type: col.type,
    text: formatGridValue(raw, col.type, col.suffix),
    textClass,
    sub,
    badge: null,
  };
}

function formatGridValue(value: unknown, type: GridCellType, suffix: string | undefined): string {
  switch (type) {
    case 'currency': {
      const n = Number(value);
      if (Number.isNaN(n)) return String(value);
      const unit = suffix ?? ' VND';
      return Math.round(n).toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + unit;
    }
    case 'number':
    case 'percent': {
      const n = Number(value);
      if (Number.isNaN(n)) return String(value);
      const unit = suffix ?? (type === 'percent' ? '%' : '');
      return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + unit;
    }
    case 'date':
      return formatGridDate(value, false);
    case 'datetime':
      return formatGridDate(value, true);
    case 'boolean':
      return value ? 'Có' : 'Không';
    default:
      return String(value) + (suffix ?? '');
  }
}

function formatGridDate(value: unknown, withTime: boolean): string {
  let d: Date | null = null;
  if (value instanceof Date) {
    d = value;
  } else if (typeof value === 'string') {
    if (ISO_DATE.test(value)) {
      const [y, m, day] = value.split('-').map(Number);
      d = new Date(y, m - 1, day);
    } else if (ISO_DATETIME.test(value)) {
      d = new Date(value);
    }
  }
  if (!d || Number.isNaN(d.getTime())) return String(value);
  const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  return withTime ? `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}

export function getGridFilterValue(row: GridRow, col: ResolvedColumn): string {
  const raw = col.filterKey ? row[col.filterKey] : row[col.key];
  if (isGridEmpty(raw)) return '(Trống)';
  if (!col.filterKey && col.type === 'badge') {
    return col.badgeMap?.[String(raw)]?.label ?? String(raw);
  }
  if (col.filterKey) {
    return String(raw).trim() || '(Trống)';
  }
  return formatGridValue(raw, col.type, col.suffix).trim() || '(Trống)';
}

export function aggregateGridColumn(rows: GridRow[], col: ResolvedColumn): string {
  const nums = rows.map((r) => Number(r[col.key])).filter((n) => !Number.isNaN(n));
  const isCurrency = col.type === 'currency';
  const unit = col.suffix ?? (isCurrency ? ' VND' : col.type === 'percent' ? '%' : '');
  const fmt = (n: number) =>
    (isCurrency ? Math.round(n) : n).toLocaleString('vi-VN', {
      maximumFractionDigits: isCurrency ? 0 : 2,
    }) + unit;

  switch (col.summary) {
    case 'sum':
      return 'Σ ' + fmt(nums.reduce((a, b) => a + b, 0));
    case 'avg':
      return 'TB: ' + fmt(nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : 0);
    case 'count':
      return String(rows.filter((r) => !isGridEmpty(r[col.key])).length);
    default:
      return '';
  }
}
