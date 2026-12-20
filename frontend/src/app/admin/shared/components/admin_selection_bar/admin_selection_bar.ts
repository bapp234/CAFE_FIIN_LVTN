import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { LucideCheck, LucidePencil } from '@lucide/angular';
import { AdminButtonComponent } from '../admin_button/admin_button';
import { AdminCheckboxComponent } from '../admin_checkbox/admin_checkbox';

@Component({
  selector: 'app-admin-selection-bar',
  templateUrl: './admin_selection_bar.html',
  styleUrl: './admin_selection_bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideCheck, LucidePencil, AdminButtonComponent, AdminCheckboxComponent],
})
export class AdminSelectionBarComponent {
  readonly visible = input<boolean>(false);
  readonly selectedCount = input<number>(0);
  readonly totalCount = input<number>(0);
  readonly itemLabel = input<string>('mục');
  readonly statusText = input<string>('');
  readonly hintText = input<string>('');
  readonly ariaLabel = input<string>('Thanh thao tác đã chọn');

  // ---- 4 thành phần cố định (bật/tắt tùy theo màn hình) ----
  // 1. Checkbox Chọn tất cả
  readonly showSelectAll = input<boolean>(true);
  // 2. Nút Hủy (duy nhất nút này đóng thanh chọn dưới)
  readonly showCancel = input<boolean>(true);
  readonly showClear = input<boolean>(true);
  readonly cancelLabel = input<string>('Hủy');
  readonly clearLabel = input<string>('');
  readonly clearDisabled = input<boolean>(false);
  // 3. Nút Sửa
  readonly showEdit = input<boolean>(false);
  readonly editLabel = input<string>('Sửa');
  readonly editDisabled = input<boolean>(false);
  // 4. Nút Áp dụng
  readonly showApply = input<boolean>(false);
  readonly applyLabel = input<string>('Áp dụng');
  readonly applyDisabled = input<boolean>(false);
  readonly applyBgColor = input<string>('var(--color-xanh-dam)');
  readonly applyTextColor = input<string>('var(--color-trang)');

  readonly selectAll = output<void>();
  readonly deselectAll = output<void>();
  readonly clear = output<void>();
  readonly cancel = output<void>();
  readonly edit = output<void>();
  readonly apply = output<void>();

  readonly isRendered = computed<boolean>(() => this.visible());

  readonly isAllSelected = computed<boolean>(
    () => this.totalCount() > 0 && this.selectedCount() >= this.totalCount(),
  );

  readonly effectiveShowCancel = computed<boolean>(() => this.showCancel() && this.showClear());
  readonly effectiveCancelLabel = computed<string>(() => this.clearLabel() || this.cancelLabel());

  readonly effectiveEditDisabled = computed<boolean>(
    () => this.editDisabled() || this.selectedCount() !== 1,
  );

  readonly effectiveApplyDisabled = computed<boolean>(
    () => this.applyDisabled() || this.selectedCount() === 0,
  );

  onToggleSelectAll(checked: boolean): void {
    if (checked) {
      this.selectAll.emit();
    } else {
      this.deselectAll.emit();
      this.clear.emit();
    }
  }

  onCancel(): void {
    if (this.clearDisabled()) return;
    this.cancel.emit();
    this.clear.emit();
  }

  /** Giữ tương thích nếu trang cha có gọi close(). */
  close(): void {
    this.cancel.emit();
    this.clear.emit();
  }
}
