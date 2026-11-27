import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-admin-selection-bar',
  templateUrl: './admin_selection_bar.html',
  styleUrl: './admin_selection_bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class AdminSelectionBarComponent {
  readonly visible = input<boolean>(false);
  readonly selectedCount = input<number>(0);
  readonly totalCount = input<number>(0);
  readonly itemLabel = input<string>('mục');
  readonly statusText = input<string>('');
  readonly hintText = input<string>('');
  readonly showSelectAll = input<boolean>(true);
  readonly showClear = input<boolean>(true);
  readonly clearLabel = input<string>('Bỏ chọn');
  readonly clearDisabled = input<boolean>(false);
  readonly ariaLabel = input<string>('Thanh thao tác đã chọn');

  readonly selectAll = output<void>();
  readonly clear = output<void>();

  readonly canSelectAll = computed<boolean>(
    () =>
      this.showSelectAll() &&
      this.totalCount() > 0 &&
      this.selectedCount() < this.totalCount(),
  );
}
