import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PosProduct } from '../../../shared/models/pos.models';
import { PosStateService } from '../../../shared/services/pos_state.service';
import { PosProductCardComponent } from '../../../shared/components/pos_product_card/pos_product_card';
import { AdminSearchBoxComponent } from '../../../../admin/shared/components/admin_search_box/admin_search_box';

@Component({
  selector: 'app-pos-counter',
  standalone: true,
  imports: [CommonModule, PosProductCardComponent, AdminSearchBoxComponent],
  templateUrl: './pos_counter.html',
  styleUrl: './pos_counter.css',
})
export class PosCounterComponent {
  readonly pos = inject(PosStateService);

  readonly selectedCategoryId = signal(0);
  readonly searchQuery = signal('');
  readonly showAllCategories = signal(false);

  readonly selectedCategoryName = computed(() => {
    const id = this.selectedCategoryId();
    return this.pos.categories().find((c) => c.categoryId === id)?.categoryName ?? 'Danh mục';
  });

  readonly filteredProducts = computed(() => {
    const cat = this.selectedCategoryId();
    const q = this.searchQuery().trim().toLowerCase();
    return this.pos.products().filter((p) => {
      if (cat !== 0 && p.categoryId !== cat) return false;
      if (q && !p.productName.toLowerCase().includes(q) && !p.productCode.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  selectCategory(categoryId: number) {
    this.selectedCategoryId.set(categoryId);
    this.showAllCategories.set(false);
  }

  categoryCount(categoryId: number): number {
    const list = this.pos.products();
    return categoryId === 0 ? list.length : list.filter((p) => p.categoryId === categoryId).length;
  }

  defaultVariant(product: PosProduct) {
    return product.variants.find((v) => v.sizeName === 'M') ?? product.variants[0];
  }

  onProductClick(product: PosProduct) {
    if (product.isSoldOut) {
      this.pos.notify(`"${product.productName}" đang tạm hết.`);
      return;
    }
    const variant = this.defaultVariant(product);
    this.pos.quickAddDefaultItem(product, variant?.variantId);
  }

  // TODO [Middle Drill]: Bổ sung phím tắt thu ngân qua @HostListener('window:keydown')
  // - Nhấn '/' khi không focus input -> tự động focus vào ô tìm kiếm món
  // - Nhấn 'Escape' -> đóng bảng danh mục (showAllCategories.set(false)) hoặc xóa tìm kiếm
}
