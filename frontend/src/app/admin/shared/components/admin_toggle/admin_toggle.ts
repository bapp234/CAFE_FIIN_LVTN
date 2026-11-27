import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-admin-toggle',
  templateUrl: './admin_toggle.html',
  styleUrl: './admin_toggle.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class AdminToggleComponent {
  readonly checked = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly label = input<string>('');
  readonly activeLabel = input<string>('');
  readonly inactiveLabel = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly title = input<string>('');
  readonly size = input<'sm' | 'md'>('md');

  readonly checkedChange = output<boolean>();

  readonly displayLabel = computed<string>(() => {
    if (this.label()) return this.label();
    return this.checked() ? this.activeLabel() : this.inactiveLabel();
  });

  onToggle(event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    this.checkedChange.emit(!this.checked());
  }
}
