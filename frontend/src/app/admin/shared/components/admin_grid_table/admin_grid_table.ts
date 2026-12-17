import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  TemplateRef,
  computed,
  contentChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { LucideInbox, LucideListFilter } from '@lucide/angular';
import {
  GridActionsContext,
  GridAlign,
  GridBadge,
  GridBadgeVariant,
  GridCellType,
  GridColumn,
  GridColumnFilters,
  GridDataset,
  GridRow,
  GridSort,
  GridSortOrder,
  GridSummaryKind,
  GridTone,
  ResolvedColumn,
  SummaryModel,
  ViewCell,
  ViewRow,
  aggregateGridColumn,
  buildGridCell,
  getGridFilterValue,
  inferGridColumns,
  isGridEmpty,
  parseCssSizeToPx,
  resolveGridColumn,
} from './admin_grid_table.helpers';

export type {
  GridRow,
  GridCellType,
  GridAlign,
  GridTone,
  GridBadgeVariant,
  GridSortOrder,
  GridSummaryKind,
  GridBadge,
  GridColumn,
  GridColumnFilters,
  GridDataset,
  GridSort,
  GridActionsContext,
};

/**
 * Bảng dữ liệu dùng chung cho toàn bộ trang admin.
 * Hỗ trợ:
 * - Kéo giãn độ rộng cột & chiều cao dòng kiểu bảng tính Excel (resizable = true)
 * - Ghim cố định N cột đầu tiên khi cuộn ngang (frozenCount = 3 mặc định)
 */
@Component({
  selector: 'app-admin-grid-table',
  templateUrl: './admin_grid_table.html',
  styleUrl: './admin_grid_table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [NgTemplateOutlet, LucideInbox, LucideListFilter],
})
export class AdminGridTableComponent {
  private readonly destroyRef = inject(DestroyRef);

  // ---- dữ liệu ----
  readonly rows = input<GridRow[]>([]);
  /** Bỏ trống thì tự sinh cột từ dữ liệu. */
  readonly columns = input<GridColumn[]>([]);
  /** Chỉ dùng khi tự sinh cột: các khóa không muốn hiển thị. */
  readonly hiddenKeys = input<string[]>([]);
  /** Tên trường định danh dòng (dùng cho chọn dòng và track). */
  readonly rowKey = input('id');

  // ---- trạng thái ----
  readonly loading = input(false);
  readonly selectedKey = input<string | number | null>(null);
  readonly selectedKeys = input<(string | number)[]>([]);
  /** Làm mờ toàn bộ dòng (vd: tab lưu trữ). */
  readonly muted = input(false);

  // ---- hiển thị ----
  readonly showIndex = input(true);
  readonly indexLabel = input('STT');
  readonly ariaLabel = input('');
  readonly maxHeight = input('');
  readonly loadingText = input('Đang tải dữ liệu...');
  readonly emptyTitle = input('Không có dữ liệu');
  readonly emptyDescription = input('');
  readonly actionsLabel = input('Thao tác');
  readonly actionsWidth = input('6.5rem');
  readonly stickyActions = input(false);
  /** Hiển thị đường kẻ dọc phân tách các cột giúp đối soát dễ nhìn hơn (mặc định: true). */
  readonly bordered = input(true);

  // ---- tính năng kiểu Excel: kéo giãn cột/dòng & cố định cột đầu/cuối ----
  /** Cho phép kéo giãn độ rộng cột và chiều cao dòng như Excel (mặc định: true). */
  readonly resizable = input(true);
  /** Số lượng cột đầu tiên được ghim cố định khi cuộn ngang (mặc định: 3 cột đầu tiên). */
  readonly frozenCount = input(3);
  /** Số lượng cột dữ liệu ở cuối bảng (bên trái cột Thao tác) được ghim cố định bên phải (mặc định: 0). */
  readonly frozenRightCount = input(0);

  // ---- tổng kết chân bảng ----
  readonly showSummary = input(false);
  readonly summaryLabel = input('');
  readonly showEndOfList = input(true);
  readonly endOfListText = input('- Đã hiển thị toàn bộ -');

  // ---- phân trang cuộn lười (Infinite Scroll / Lazy Load) ----
  readonly loadingMore = input(false);
  readonly loadingMoreText = input('Đang tải thêm 50 nhân sự tiếp theo...');
  readonly hasMore = input(false);

  // ---- sắp xếp ----
  readonly sortBy = input('');
  readonly sortOrder = input<GridSortOrder>('asc');
  /** true: bảng tự sắp xếp trên dữ liệu đang có. false: chỉ phát sự kiện, page tự gọi lại API. */
  readonly clientSort = input(false);

  // ---- lọc theo cột ----
  /** true: bảng tự lọc trên dữ liệu đang có (mặc định). false: chỉ phát sự kiện filterChange. */
  readonly clientFilter = input(true);
  readonly activeFilters = input<GridColumnFilters>({});

  /** Cho phép click vào ô có cờ editable để chọn dòng (chỉ bỏ qua input/select/button/textarea). */
  readonly allowEditableRowClick = input(false);

  readonly rowClick = output<GridRow>();
  readonly rowDblClick = output<GridRow>();
  readonly sortChange = output<GridSort>();
  readonly filterChange = output<GridColumnFilters>();
  readonly scrolledToBottom = output<void>();

  readonly actionsTpl = contentChild<TemplateRef<GridActionsContext>>('actions');

  /** Bản đồ các TemplateRef tùy biến theo key của cột (áp dụng khi cột có cờ editable: true hoặc custom cell). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly cellTemplates = input<Record<string, TemplateRef<any>>>({});

  private readonly localSort = signal<GridSort | null>(null);
  private readonly localFilters = signal<GridColumnFilters>({});
  readonly openFilterColKey = signal<string | null>(null);
  readonly filterPopoverPos = signal<{ top: number; left: number }>({ top: 0, left: 0 });
  readonly filterSearchText = signal('');

  // ---- Trạng thái kéo giãn cột & dòng (Excel resize) ----
  readonly colWidths = signal<Record<string, number>>({});
  readonly rowHeights = signal<Record<string, number>>({});
  readonly resizingColKey = signal<string | null>(null);
  readonly resizingRowKey = signal<string | null>(null);
  private suppressNextSortClick = false;
  private activeCleanup: (() => void) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.activeCleanup) {
        this.activeCleanup();
        this.activeCleanup = null;
      }
    });
  }

  // =========================================================================
  // CỘT & GHIM CỐ ĐỊNH 3 CỘT ĐẦU TIÊN (STICKY / FROZEN COLUMNS)
  // =========================================================================
  readonly resolvedColumns = computed<ResolvedColumn[]>(() => {
    const given = this.columns();
    const base = given.length ? given : inferGridColumns(this.rows(), this.hiddenKeys());
    return base.filter((c) => !c.hidden).map((c) => resolveGridColumn(c));
  });

  readonly colSpan = computed(
    () => (this.showIndex() ? 1 : 0) + this.resolvedColumns().length + (this.actionsTpl() ? 1 : 0)
  );

  /** Độ rộng (px) của cột STT */
  readonly indexColWidthPx = computed<number>(() => {
    return this.colWidths()['__index'] ?? 48;
  });

  /** Độ rộng (px) cho từng cột dữ liệu để tính toán sticky left và resize */
  readonly dataColWidthsPx = computed<number[]>(() => {
    const cols = this.resolvedColumns();
    const custom = this.colWidths();
    return cols.map((col, idx) => {
      if (custom[col.key] !== undefined) {
        return custom[col.key];
      }
      const fallback = idx === 0 ? 112 : idx === 1 ? 216 : 140;
      return parseCssSizeToPx(col.width ?? col.minWidth, fallback);
    });
  });

  /** Số cột dữ liệu được ghim cố định (trừ cột STT nếu có) */
  readonly frozenDataColCount = computed<number>(() => {
    const totalFrozen = Math.max(0, this.frozenCount());
    if (totalFrozen === 0) return 0;
    return this.showIndex() ? Math.max(0, totalFrozen - 1) : totalFrozen;
  });

  /** Cột STT có được ghim cố định không */
  readonly isIndexFrozen = computed<boolean>(() => {
    return this.showIndex() && this.frozenCount() >= 1;
  });

  /** Cột STT có phải là cột ghim cuối cùng không */
  readonly isIndexFrozenLast = computed<boolean>(() => {
    return this.isIndexFrozen() && (this.frozenDataColCount() === 0 || this.resolvedColumns().length === 0);
  });

  /** Tọa độ left (px) cho từng cột dữ liệu được ghim */
  readonly frozenDataColLeftsPx = computed<number[]>(() => {
    const widths = this.dataColWidthsPx();
    const startLeft = this.isIndexFrozen() ? this.indexColWidthPx() : 0;
    const lefts: number[] = [];
    let acc = startLeft;
    for (let i = 0; i < widths.length; i++) {
      lefts.push(acc);
      acc += widths[i];
    }
    return lefts;
  });

  isDataColFrozen(colIndex: number): boolean {
    return colIndex < this.frozenDataColCount();
  }

  isDataColFrozenLast(colIndex: number): boolean {
    const count = Math.min(this.frozenDataColCount(), this.resolvedColumns().length);
    return count > 0 && colIndex === count - 1;
  }

  getDataColStickyLeft(colIndex: number): number | null {
    if (!this.isDataColFrozen(colIndex)) return null;
    return this.frozenDataColLeftsPx()[colIndex] ?? 0;
  }

  /** Trả về độ rộng (px) áp dụng cho cột dữ liệu nếu là cột ghim hoặc đã được người dùng kéo giãn */
  getAppliedColWidthPx(col: ResolvedColumn, colIndex: number): number | null {
    const custom = this.colWidths()[col.key];
    if (custom !== undefined) return custom;
    if (this.isDataColFrozen(colIndex) || this.isDataColFrozenRight(colIndex)) {
      return this.dataColWidthsPx()[colIndex];
    }
    return null;
  }

  /** Độ rộng (px) của cột Thao tác bên phải cùng */
  readonly actionsColWidthPx = computed<number>(() => {
    if (!this.actionsTpl()) return 0;
    return parseCssSizeToPx(this.actionsWidth(), 104);
  });

  /** Cột Thao tác có được ghim cố định bên phải không */
  readonly isActionsStickyRight = computed<boolean>(() => {
    return !!this.actionsTpl() && (this.stickyActions() || this.frozenRightCount() > 0);
  });

  /** Số cột dữ liệu ở cuối bảng được ghim cố định bên phải */
  readonly frozenRightDataColCount = computed<number>(() => {
    return Math.max(0, Math.min(this.frozenRightCount(), this.resolvedColumns().length));
  });

  /** Tọa độ right (px) cho từng cột dữ liệu được ghim bên phải */
  readonly frozenDataColRightsPx = computed<number[]>(() => {
    const widths = this.dataColWidthsPx();
    const len = widths.length;
    const rights: number[] = new Array(len).fill(0);
    let acc = this.isActionsStickyRight() ? this.actionsColWidthPx() : 0;
    for (let i = len - 1; i >= 0; i--) {
      rights[i] = acc;
      acc += widths[i];
    }
    return rights;
  });

  isDataColFrozenRight(colIndex: number): boolean {
    const count = this.frozenRightDataColCount();
    const len = this.resolvedColumns().length;
    return count > 0 && colIndex >= len - count;
  }

  isDataColFrozenRightFirst(colIndex: number): boolean {
    const count = this.frozenRightDataColCount();
    const len = this.resolvedColumns().length;
    return count > 0 && colIndex === len - count;
  }

  getDataColStickyRight(colIndex: number): number | null {
    if (!this.isDataColFrozenRight(colIndex)) return null;
    return this.frozenDataColRightsPx()[colIndex] ?? 0;
  }

  // =========================================================================
  // KÉO GIÃN ĐỘ RỘNG CỘT & CHIỀU CAO DÒNG (EXCEL RESIZING)
  // =========================================================================
  onColResizeStart(event: MouseEvent, colKey: string, fallbackWidthPx?: number): void {
    if (!this.resizable()) return;
    event.preventDefault();
    event.stopPropagation();

    const handleEl = event.target as HTMLElement | null;
    const thEl = handleEl?.closest('th');
    const startWidth =
      this.colWidths()[colKey] ??
      (thEl ? Math.round(thEl.getBoundingClientRect().width) : fallbackWidthPx ?? 140);
    const startX = event.clientX;

    this.resizingColKey.set(colKey);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const minW = colKey === '__index' ? 38 : 56;
      const nextWidth = Math.max(minW, Math.round(startWidth + deltaX));
      this.colWidths.update((prev) => ({ ...prev, [colKey]: nextWidth }));
    };

    const onMouseUp = () => {
      this.resizingColKey.set(null);
      this.suppressNextSortClick = true;
      setTimeout(() => {
        this.suppressNextSortClick = false;
      }, 80);
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (this.activeCleanup === cleanup) {
        this.activeCleanup = null;
      }
    };

    if (this.activeCleanup) this.activeCleanup();
    this.activeCleanup = cleanup;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  onColResizeReset(event: MouseEvent, colKey: string): void {
    if (!this.resizable()) return;
    event.preventDefault();
    event.stopPropagation();
    this.colWidths.update((prev) => {
      const copy = { ...prev };
      delete copy[colKey];
      return copy;
    });
  }

  onRowResizeStart(event: MouseEvent, rowKey: string): void {
    if (!this.resizable()) return;
    event.preventDefault();
    event.stopPropagation();

    const handleEl = event.target as HTMLElement | null;
    const trEl = handleEl?.closest('tr');
    const startHeight =
      this.rowHeights()[rowKey] ??
      (trEl ? Math.round(trEl.getBoundingClientRect().height) : 38);
    const startY = event.clientY;

    this.resizingRowKey.set(rowKey);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const nextHeight = Math.max(28, Math.round(startHeight + deltaY));
      this.rowHeights.update((prev) => ({ ...prev, [rowKey]: nextHeight }));
    };

    const onMouseUp = () => {
      this.resizingRowKey.set(null);
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (this.activeCleanup === cleanup) {
        this.activeCleanup = null;
      }
    };

    if (this.activeCleanup) this.activeCleanup();
    this.activeCleanup = cleanup;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  onRowResizeReset(event: MouseEvent, rowKey: string): void {
    if (!this.resizable()) return;
    event.preventDefault();
    event.stopPropagation();
    this.rowHeights.update((prev) => {
      const copy = { ...prev };
      delete copy[rowKey];
      return copy;
    });
  }

  // =========================================================================
  // DÒNG & LỌC CỘT
  // =========================================================================
  readonly effectiveFilters = computed<GridColumnFilters>(() =>
    this.clientFilter() ? this.localFilters() : this.activeFilters(),
  );

  readonly openFilterCol = computed<ResolvedColumn | null>(() => {
    const key = this.openFilterColKey();
    if (!key) return null;
    return this.resolvedColumns().find((c) => c.key === key) ?? null;
  });

  readonly openFilterAllOptions = computed<string[]>(() => {
    const col = this.openFilterCol();
    if (!col) return [];
    if (col.filterOptions?.length) return col.filterOptions;
    const distinct = new Set<string>();
    for (const row of this.rows()) {
      distinct.add(getGridFilterValue(row, col));
    }
    return [...distinct].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  });

  readonly openFilterOptions = computed<string[]>(() => {
    const col = this.openFilterCol();
    const all = this.openFilterAllOptions();
    const q = this.filterSearchText().trim().toLowerCase();
    if (!q || !col) return all;
    return all.filter((opt) => {
      const label = this.getFilterOptionLabel(col, opt).toLowerCase();
      return label.includes(q) || opt.toLowerCase().includes(q);
    });
  });

  private readonly filteredRows = computed<GridRow[]>(() => {
    const rows = this.rows();
    if (!this.clientFilter()) return rows;
    const filters = this.localFilters();
    const entries = Object.entries(filters).filter(([, vals]) => vals.length > 0);
    if (entries.length === 0) return rows;

    const colMap = new Map<string, ResolvedColumn>();
    for (const col of this.resolvedColumns()) {
      colMap.set(col.filterKey ?? col.key, col);
    }

    return rows.filter((row) =>
      entries.every(([filterKey, selectedVals]) => {
        const col = colMap.get(filterKey);
        if (!col) return true;
        return selectedVals.includes(getGridFilterValue(row, col));
      }),
    );
  });

  readonly activeSort = computed<GridSort | null>(() => {
    if (this.clientSort()) return this.localSort();
    return this.sortBy() ? { key: this.sortBy(), order: this.sortOrder() } : null;
  });

  private readonly sortedRows = computed<GridRow[]>(() => {
    const rows = this.filteredRows();
    const sort = this.clientSort() ? this.localSort() : null;
    if (!sort) return rows;
    const dir = sort.order === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (isGridEmpty(va) && isGridEmpty(vb)) return 0;
      if (isGridEmpty(va)) return 1;
      if (isGridEmpty(vb)) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'vi', { numeric: true }) * dir;
    });
  });

  readonly viewRows = computed<ViewRow[]>(() => {
    const cols = this.resolvedColumns();
    const keyField = this.rowKey();
    return this.sortedRows().map((row, i) => ({
      row,
      key: isGridEmpty(row[keyField]) ? `__${i}` : String(row[keyField]),
      cells: cols.map((c) => this.buildCell(row, c)),
    }));
  });

  readonly selectedKeyStr = computed(() =>
    this.selectedKey() === null ? null : String(this.selectedKey())
  );

  readonly selectedKeySet = computed(() => {
    const set = new Set<string>();
    const single = this.selectedKey();
    if (single !== null && single !== undefined) set.add(String(single));
    for (const k of this.selectedKeys()) {
      if (k !== null && k !== undefined) set.add(String(k));
    }
    return set;
  });

  onViewportScroll(event: Event): void {
    if (this.openFilterColKey() !== null) {
      this.closeFilterMenu();
    }
    const el = event.target as HTMLElement;
    if (!el || this.loading() || this.loadingMore() || !this.hasMore()) return;

    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceToBottom <= 80) {
      this.scrolledToBottom.emit();
    }
  }

  onRowClicked(event: MouseEvent, row: GridRow): void {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.closest('input') ||
        target.closest('select') ||
        target.closest('button') ||
        target.closest('textarea') ||
        (!this.allowEditableRowClick() && target.closest('.gt-editable')) ||
        target.closest('.cell-excel-wrap') ||
        target.closest('.gt-row-resizer'))
    ) {
      return;
    }
    this.rowClick.emit(row);
  }

  onRowDblClicked(event: MouseEvent, row: GridRow): void {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.closest('input') ||
        target.closest('select') ||
        target.closest('button') ||
        target.closest('textarea') ||
        target.closest('.gt-row-resizer'))
    ) {
      return;
    }
    this.rowDblClick.emit(row);
  }

  isRowSelected(key: string): boolean {
    return this.selectedKeySet().has(key);
  }

  // =========================================================================
  // HÀNG TỔNG KẾT
  // =========================================================================
  readonly summary = computed<SummaryModel | null>(() => {
    if (!this.showSummary()) return null;
    const cols = this.resolvedColumns();
    const first = cols.findIndex((c) => !!c.summary);
    const lead = (this.showIndex() ? 1 : 0) + (first < 0 ? cols.length : first);
    if (first < 0) return { labelSpan: this.colSpan(), cells: [] };

    const rows = this.filteredRows();
    const cells = cols.slice(first).map((c) => ({
      text: c.summary ? aggregateGridColumn(rows, c) : '',
      align: c.align,
    }));
    if (this.actionsTpl()) cells.push({ text: '', align: 'center' });
    return { labelSpan: lead, cells };
  });

  // =========================================================================
  // SỰ KIỆN
  // =========================================================================
  onSort(col: ResolvedColumn): void {
    if (this.suppressNextSortClick || !col.sortable) return;
    const key = col.sortKey ?? col.key;
    const current = this.activeSort();
    const order: GridSortOrder = current?.key === key && current.order === 'asc' ? 'desc' : 'asc';
    const next: GridSort = { key, order };
    if (this.clientSort()) this.localSort.set(next);
    this.sortChange.emit(next);
  }

  toggleFilterMenu(event: MouseEvent, col: ResolvedColumn): void {
    event.stopPropagation();
    if (!col.filterable) return;
    if (this.openFilterColKey() === col.key) {
      this.closeFilterMenu();
      return;
    }

    const trigger = event.currentTarget as HTMLElement | null;
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      const popoverWidth = 224;
      const maxLeft = Math.max(8, window.innerWidth - popoverWidth - 12);
      const left = Math.min(Math.max(8, rect.left - 160), maxLeft);
      const top = Math.min(rect.bottom + 6, window.innerHeight - 260);
      this.filterPopoverPos.set({ top: Math.max(8, top), left });
    }
    this.filterSearchText.set('');
    this.openFilterColKey.set(col.key);
  }

  closeFilterMenu(): void {
    this.openFilterColKey.set(null);
    this.filterSearchText.set('');
  }

  isColumnFiltered(col: ResolvedColumn): boolean {
    const key = col.filterKey ?? col.key;
    return (this.effectiveFilters()[key]?.length ?? 0) > 0;
  }

  isFilterOptionSelected(col: ResolvedColumn, value: string): boolean {
    const key = col.filterKey ?? col.key;
    return (this.effectiveFilters()[key] ?? []).includes(value);
  }

  getFilterOptionLabel(col: ResolvedColumn, value: string): string {
    return col.filterOptionLabels?.[value] ?? col.badgeMap?.[value]?.label ?? value;
  }

  toggleFilterValue(col: ResolvedColumn, value: string): void {
    const key = col.filterKey ?? col.key;
    const currentMap = { ...this.effectiveFilters() };
    const existing = currentMap[key] ?? [];
    const nextVals = col.filterSingle
      ? existing.includes(value)
        ? []
        : [value]
      : existing.includes(value)
        ? existing.filter((v) => v !== value)
        : [...existing, value];

    if (nextVals.length === 0) {
      delete currentMap[key];
    } else {
      currentMap[key] = nextVals;
    }

    if (this.clientFilter()) {
      this.localFilters.set(currentMap);
    }
    this.filterChange.emit(currentMap);
    if (col.filterSingle) {
      this.closeFilterMenu();
    }
  }

  clearColumnFilter(col: ResolvedColumn): void {
    const key = col.filterKey ?? col.key;
    const currentMap = { ...this.effectiveFilters() };
    if (!(key in currentMap)) return;
    delete currentMap[key];
    if (this.clientFilter()) {
      this.localFilters.set(currentMap);
    }
    this.filterChange.emit(currentMap);
  }

  clearAllFilters(): void {
    this.closeFilterMenu();
    if (Object.keys(this.effectiveFilters()).length === 0) return;
    if (this.clientFilter()) {
      this.localFilters.set({});
    }
    this.filterChange.emit({});
  }

  onFilterSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.filterSearchText.set(input.value);
  }

  sortIcon(col: ResolvedColumn): string {
    const s = this.activeSort();
    if (!s || s.key !== (col.sortKey ?? col.key)) return '⇅';
    return s.order === 'asc' ? '▲' : '▼';
  }

  ariaSort(col: ResolvedColumn): 'ascending' | 'descending' | null {
    const s = this.activeSort();
    if (!col.sortable || !s || s.key !== (col.sortKey ?? col.key)) return null;
    return s.order === 'asc' ? 'ascending' : 'descending';
  }

  private buildCell(row: GridRow, col: ResolvedColumn): ViewCell {
    return buildGridCell(row, col);
  }
}
