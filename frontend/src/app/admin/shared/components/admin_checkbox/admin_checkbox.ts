import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideCheck } from '@lucide/angular';

@Component({
  selector: 'app-admin-checkbox',
  templateUrl: './admin_checkbox.html',
  styleUrl: './admin_checkbox.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideCheck],
})
export class AdminCheckboxComponent {
  readonly checked = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('');

  readonly checkedChange = output<boolean>();

  onToggle(event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    const inputEl = event.target as HTMLInputElement;
    this.checkedChange.emit(inputEl.checked);
  }
}
