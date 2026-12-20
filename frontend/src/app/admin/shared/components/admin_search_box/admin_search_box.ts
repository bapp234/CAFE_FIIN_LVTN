import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideSlidersHorizontal } from '@lucide/angular';

@Component({
    selector: 'app-admin-search-box',
    imports: [LucideSlidersHorizontal],
    templateUrl: './admin_search_box.html',
    styleUrl: './admin_search_box.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSearchBoxComponent {
    readonly placeholder = input<string>('Xin chào, bạn cần gì hôm nay?');
    readonly ariaLabel = input<string>('Tìm kiếm món ăn, thức uống');
    readonly showFilter = input<boolean>(false);
    readonly filterActiveCount = input<number>(0);
    readonly filterAriaLabel = input<string>('Mở bộ lọc');

    readonly searched = output<string>();
    readonly filterClick = output<void>();

    private debounceTimer?: ReturnType<typeof setTimeout>;
    onInput(value: string): void {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
            this.searched.emit((value || '').trim());
        }, 300);
    }
    onSearch(value: string): void {
        clearTimeout(this.debounceTimer);
        this.searched.emit((value || '').trim());
    }
}