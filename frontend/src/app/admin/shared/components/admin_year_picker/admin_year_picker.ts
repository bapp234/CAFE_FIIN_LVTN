import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { LucideCalendarDays, LucideChevronLeft, LucideChevronRight } from '@lucide/angular';

type ZoomMode = 'decade' | 'century' | 'millennium';

interface PickerCell {
  label: string;
  value: number;
  isOut: boolean;
  isSelected: boolean;
  isCurrent: boolean;
}

@Component({
  selector: 'app-admin-year-picker',
  standalone: true,
  imports: [LucideCalendarDays, LucideChevronLeft, LucideChevronRight],
  templateUrl: './admin_year_picker.html',
  styleUrl: './admin_year_picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminYearPickerComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  /** Giá trị năm đang chọn (1..9999) hoặc null nếu chọn "Tất cả năm". */
  readonly value = input<number | null>(new Date().getFullYear());
  /** Cho phép chọn "Tất cả năm" (null). */
  readonly allowAll = input<boolean>(true);
  readonly prefix = input<string>('Năm');
  readonly placeholder = input<string>('Tất cả');
  readonly ariaLabel = input<string>('Chọn năm');

  readonly valueChange = output<number | null>();

  readonly currentYear = new Date().getFullYear();
  readonly isOpen = signal(false);
  readonly zoomMode = signal<ZoomMode>('decade');
  readonly baseYear = signal<number>(Math.floor(this.currentYear / 10) * 10);
  readonly inputText = signal<string>(String(this.currentYear));

  constructor() {
    effect(() => {
      const v = this.value();
      this.inputText.set(v == null ? '' : String(v));
      const anchor = v ?? this.currentYear;
      this.isOpen.set(false);
      this.zoomMode.set('decade');
      this.baseYear.set(Math.floor(anchor / 10) * 10);
    });
  }

  readonly popupTitle = computed(() => {
    const mode = this.zoomMode();
    const base = this.baseYear();
    if (mode === 'decade') {
      return `${Math.max(1, base)} – ${Math.min(9999, base + 9)}`;
    }
    if (mode === 'century') {
      return `${Math.max(1, base)} – ${Math.min(9999, base + 99)}`;
    }
    return '0001 – 9999';
  });

  readonly cells = computed<PickerCell[]>(() => {
    const mode = this.zoomMode();
    const base = this.baseYear();
    const selected = this.value();
    const list: PickerCell[] = [];

    if (mode === 'decade') {
      for (let y = base - 1; y <= base + 10; y++) {
        if (y < 1 || y > 9999) continue;
        list.push({
          label: String(y),
          value: y,
          isOut: y < base || y > base + 9,
          isSelected: selected === y,
          isCurrent: y === this.currentYear,
        });
      }
      return list;
    }

    if (mode === 'century') {
      for (let i = 0; i < 10; i++) {
        const d = base + i * 10;
        if (d > 9990) continue;
        const start = Math.max(1, d);
        const end = Math.min(9999, d + 9);
        list.push({
          label: `${start}–${end}`,
          value: d,
          isOut: false,
          isSelected: selected != null && selected >= start && selected <= end,
          isCurrent: this.currentYear >= start && this.currentYear <= end,
        });
      }
      return list;
    }

    for (let m = 0; m < 10; m++) {
      const start = Math.max(1, m * 1000);
      const end = m * 1000 + 999;
      list.push({
        label: `${start}–${end}`,
        value: m * 1000,
        isOut: false,
        isSelected: selected != null && selected >= start && selected <= end,
        isCurrent: this.currentYear >= start && this.currentYear <= end,
      });
    }
    return list;
  });

  togglePopup(): void {
    const next = !this.isOpen();
    this.isOpen.set(next);
    if (next) {
      this.zoomMode.set('decade');
      const anchor = this.value() ?? this.currentYear;
      this.baseYear.set(Math.floor(anchor / 10) * 10);
    }
  }

  zoomOut(): void {
    const mode = this.zoomMode();
    if (mode === 'decade') {
      this.zoomMode.set('century');
      this.baseYear.set(Math.floor(this.baseYear() / 100) * 100);
    } else if (mode === 'century') {
      this.zoomMode.set('millennium');
      this.baseYear.set(0);
    }
  }

  stepRange(dir: -1 | 1): void {
    const mode = this.zoomMode();
    if (mode === 'decade') {
      this.baseYear.update((b) => Math.max(0, Math.min(9990, b + dir * 10)));
    } else if (mode === 'century') {
      this.baseYear.update((b) => Math.max(0, Math.min(9900, b + dir * 100)));
    }
  }

  onCellClick(cell: PickerCell): void {
    const mode = this.zoomMode();
    if (mode === 'decade') {
      this.selectYear(cell.value);
    } else if (mode === 'century') {
      this.baseYear.set(cell.value);
      this.zoomMode.set('decade');
    } else {
      this.baseYear.set(cell.value);
      this.zoomMode.set('century');
    }
  }

  selectYear(year: number | null): void {
    if (year === null && !this.allowAll()) return;
    this.inputText.set(year == null ? '' : String(year));
    this.isOpen.set(false);
    this.valueChange.emit(year);
  }

  onInput(raw: string): void {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    this.inputText.set(digits);
  }

  commitInput(): void {
    const clean = this.inputText().trim();
    if (!clean) {
      if (this.allowAll()) {
        if (this.value() !== null) this.valueChange.emit(null);
      } else {
        this.inputText.set(String(this.value() ?? this.currentYear));
      }
      return;
    }
    const parsed = Number(clean);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 9999) {
      if (this.value() !== parsed) this.valueChange.emit(parsed);
    } else {
      this.inputText.set(this.value() == null ? '' : String(this.value()));
    }
  }

  onInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.commitInput();
      this.isOpen.set(false);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.min(9999, (this.value() ?? this.currentYear) + 1);
      this.selectYear(next);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      const prev = Math.max(1, (this.value() ?? this.currentYear) - 1);
      this.selectYear(prev);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    if (!this.hostEl.nativeElement.contains(event.target as Node)) {
      this.isOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) this.isOpen.set(false);
  }
}
