import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
} from '@angular/core';

/**
 * Khung ảnh dùng chung cho Website khách hàng (Storefront):
 * - Không sử dụng ảnh fallback tĩnh.
 * - Khi chưa có URL từ database, đang tải hoặc tải lỗi (mất kết nối backend),
 *   luôn giữ khung ở trạng thái đang tải (loading).
 */
@Component({
  selector: 'app-media-frame',
  standalone: true,
  templateUrl: './media_frame.html',
  styleUrl: './media_frame.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaFrameComponent {
  readonly src = input<string | null | undefined>('');
  readonly alt = input<string>('');
  readonly loading = input<'lazy' | 'eager'>('lazy');
  readonly fetchpriority = input<'high' | 'low' | 'auto'>('auto');
  readonly fit = input<'cover' | 'contain'>('cover');
  readonly draggable = input<boolean>(false);

  readonly normalizedSrc = computed(() => (this.src() ?? '').trim());
  readonly isLoaded = signal(false);

  constructor() {
    effect(() => {
      // Mỗi khi URL thay đổi, quay về trạng thái đang tải cho đến khi ảnh mới load xong
      this.normalizedSrc();
      this.isLoaded.set(false);
    });
  }

  onLoad(): void {
    if (this.normalizedSrc()) {
      this.isLoaded.set(true);
    }
  }

  onError(): void {
    this.isLoaded.set(false);
  }
}
