import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  input,
  output,
} from '@angular/core';
import { LucideAlertTriangle, LucideCheckCircle, LucideHelpCircle, LucideX } from '@lucide/angular';

@Component({
  selector: 'app-admin-modal',
  templateUrl: './admin_modal.html',
  styleUrl: './admin_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideAlertTriangle, LucideHelpCircle, LucideCheckCircle, LucideX],
})
export class AdminModal {
  readonly isOpen = input.required<boolean>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly message = input<string>('');
  readonly confirmText = input<string>('Xác nhận');
  readonly cancelText = input<string>('Hủy bỏ');
  readonly variant = input<'danger' | 'warning' | 'primary'>('danger');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('sm');
  /** 'confirm': hộp thoại xác nhận có icon; 'form': hộp thoại biểu mẫu có header + nút đóng X */
  readonly mode = input<'confirm' | 'form'>('confirm');
  readonly isLoading = input<boolean>(false);
  readonly hideFooter = input<boolean>(false);
  readonly mobileBottomSheet = input<boolean>(false);
  readonly closeOnBackdrop = input<boolean>(true);

  readonly confirm = output<void>();
  readonly cancel = output<void>();

  onBackdropClick(): void {
    if (this.closeOnBackdrop() && !this.isLoading()) {
      this.cancel.emit();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen() && !this.isLoading()) {
      this.cancel.emit();
    }
  }
}
