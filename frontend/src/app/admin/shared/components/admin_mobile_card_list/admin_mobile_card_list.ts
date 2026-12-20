import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, contentChild, input, TemplateRef } from '@angular/core';

@Component({
  selector: 'app-admin-mobile-card-list',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './admin_mobile_card_list.html',
  styleUrl: './admin_mobile_card_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminMobileCardListComponent<T extends Record<string, any> = Record<string, any>> {
  readonly items = input<readonly T[]>([]);
  readonly trackKey = input<string>('id');
  readonly loading = input<boolean>(false);
  readonly loadingText = input<string>('Đang tải dữ liệu...');
  readonly emptyTitle = input<string>('Không có dữ liệu');
  readonly emptyDescription = input<string>('');
  readonly ariaLabel = input<string>('Danh sách dạng thẻ');

  readonly cardTemplate = contentChild<TemplateRef<{ $implicit: T; index: number }>>('card');

  getTrackId(item: T, index: number): unknown {
    const key = this.trackKey();
    return key && item && item[key] !== undefined ? item[key] : index;
  }
}
