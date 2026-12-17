import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideArrowRight,
  LucideCoffee,
  LucideFileText,
  LucideSearch,
  LucideTicket,
  LucideX,
} from '@lucide/angular';
import { MediaFrameComponent } from '../media_frame/media_frame';
import { SiteSearchService } from '../../services/site_search_service';

@Component({
  selector: 'app-search-box',
  imports: [
    MediaFrameComponent,
    LucideSearch,
    LucideX,
    LucideCoffee,
    LucideFileText,
    LucideTicket,
    LucideArrowRight,
  ],
  templateUrl: './search_box.html',
  styleUrl: './search_box.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
})
export class SearchBoxComponent {
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  readonly siteSearch = inject(SiteSearchService);

  readonly placeholder = input<string>('Xin chào, bạn cần gì hôm nay?');
  readonly ariaLabel = input<string>('Tìm kiếm món ăn, thức uống');

  readonly searched = output<string>();

  readonly query = signal<string>('');
  readonly isOpen = signal<boolean>(false);

  readonly trimmedQuery = computed(() => this.query().trim());

  readonly results = computed(() => {
    const q = this.trimmedQuery();
    if (!q) {
      return { products: [], articles: [], vouchers: [], total: 0 };
    }
    return this.siteSearch.search(q);
  });

  readonly previewProducts = computed(() => this.results().products.slice(0, 4));
  readonly previewArticles = computed(() => this.results().articles.slice(0, 2));
  readonly previewVouchers = computed(() => this.results().vouchers.slice(0, 2));

  readonly showDropdown = computed(
    () => this.isOpen() && this.trimmedQuery().length > 0
  );

  onFocus(): void {
    void this.siteSearch.ensureLoaded();
    if (this.trimmedQuery().length > 0) {
      this.isOpen.set(true);
    }
  }

  onInput(value: string): void {
    this.query.set(value || '');
    if (this.trimmedQuery().length > 0) {
      this.isOpen.set(true);
      void this.siteSearch.ensureLoaded();
    } else {
      this.isOpen.set(false);
    }
  }

  clearInput(): void {
    this.query.set('');
    this.isOpen.set(false);
  }

  closeDropdown(): void {
    this.isOpen.set(false);
  }

  onSearch(value: string): void {
    const q = (value || '').trim();
    this.query.set(q);
    this.isOpen.set(false);
    this.searched.emit(q);
  }

  selectProduct(productId: string): void {
    this.isOpen.set(false);
    void this.router.navigate(['/san-pham', productId]);
  }

  selectArticle(slug: string): void {
    this.isOpen.set(false);
    void this.router.navigate(['/tin-tuc'], { queryParams: { slug } });
  }

  selectVoucher(): void {
    this.isOpen.set(false);
    void this.router.navigate(['/uu-dai']);
  }

  onDocumentPointerDown(event: Event): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.isOpen.set(false);
    }
  }
}
