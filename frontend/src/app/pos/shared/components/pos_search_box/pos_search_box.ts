import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-pos-search-box',
  standalone: true,
  imports: [],
  templateUrl: './pos_search_box.html',
  styleUrl: './pos_search_box.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosSearchBoxComponent {
  readonly placeholder = input<string>('Tìm món hoặc mã (CF-SUA)...');
  readonly ariaLabel = input<string>('Tìm kiếm món ăn, thức uống tại quầy');

  readonly searched = output<string>();
  readonly currentValue = signal('');

  private debounceTimer?: ReturnType<typeof setTimeout>;

  onInput(value: string): void {
    this.currentValue.set(value);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.searched.emit((value || '').trim());
    }, 150);
  }

  onSearch(value: string): void {
    clearTimeout(this.debounceTimer);
    this.searched.emit((value || '').trim());
  }

  clear(inputEl: HTMLInputElement): void {
    clearTimeout(this.debounceTimer);
    inputEl.value = '';
    this.currentValue.set('');
    this.searched.emit('');
    inputEl.focus();
  }
}
