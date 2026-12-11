import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PosOrderItem, PosProduct, PosSelectedTopping } from '../../models/pos.models';
import { PosStateService } from '../../services/pos_state.service';
import { AdminCheckboxComponent } from '../../../../admin/shared/components/admin_checkbox/admin_checkbox';

@Component({
  selector: 'app-pos-modifier-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminCheckboxComponent],
  templateUrl: './pos_modifier_modal.html',
  styleUrl: './pos_modifier_modal.css',
})
export class PosModifierModalComponent implements OnChanges {
  readonly pos = inject(PosStateService);

  @Input() product: PosProduct | null = null;
  @Input() editingItem: PosOrderItem | null = null;
  @Output() closed = new EventEmitter<void>();

  variantId = 0;
  sugar = 100;
  ice = 100;
  notes = '';
  selectedToppings = new Set<number>();

  readonly iceOptions = [
    { value: 0, label: 'Không đá' },
    { value: 50, label: 'Ít đá' },
    { value: 100, label: 'Bình thường' },
    { value: -1, label: 'Đá riêng' },
  ];

  ngOnChanges() {
    if (!this.product) return;
    if (this.editingItem) {
      this.variantId = this.editingItem.variantId;
      this.sugar = this.editingItem.sugarPercent;
      this.ice = this.editingItem.icePercent;
      this.notes = this.editingItem.notes;
      this.selectedToppings = new Set(this.editingItem.toppings.map((t) => t.toppingId));
    } else {
      this.variantId = this.defaultVariantId;
      this.sugar = 100;
      this.ice = 100;
      this.notes = '';
      this.selectedToppings.clear();
    }
  }

  get isDrinkProduct(): boolean {
    if (!this.product) return false;
    return this.product.categoryId === 1 || this.product.categoryId === 2;
  }

  get defaultVariantId(): number {
    if (!this.product) return 0;
    return (
      this.product.variants.find((v) => v.sizeName === 'M')?.variantId ??
      this.product.variants[0]?.variantId ??
      0
    );
  }

  get liveUnitPrice(): number {
    if (!this.product) return 0;
    const variant =
      this.product.variants.find((v) => v.variantId === this.variantId) ?? this.product.variants[0];
    const base = variant?.basePrice ?? 0;
    const toppingsSum = this.pos
      .toppings()
      .filter((t) => this.selectedToppings.has(t.toppingId))
      .reduce((sum, t) => sum + t.price, 0);
    return base + toppingsSum;
  }

  get isAtDefault(): boolean {
    return (
      this.variantId === this.defaultVariantId &&
      this.sugar === 100 &&
      this.ice === 100 &&
      this.selectedToppings.size === 0 &&
      !this.notes.trim()
    );
  }

  resetToDefault() {
    if (!this.product) return;
    this.variantId = this.defaultVariantId;
    this.sugar = 100;
    this.ice = 100;
    this.selectedToppings.clear();
    this.notes = '';
  }

  setIceOption(value: number, checked: boolean) {
    this.ice = checked ? value : 100;
  }

  setTopping(toppingId: number, checked: boolean) {
    if (checked) {
      this.selectedToppings.add(toppingId);
    } else {
      this.selectedToppings.delete(toppingId);
    }
  }

  toggleTopping(toppingId: number) {
    this.setTopping(toppingId, !this.selectedToppings.has(toppingId));
  }

  confirm() {
    if (!this.product) return;
    const chosen: PosSelectedTopping[] = this.pos
      .toppings()
      .filter((t) => this.selectedToppings.has(t.toppingId))
      .map((t) => ({
        toppingId: t.toppingId,
        toppingName: t.toppingName,
        unitPrice: t.price,
        quantity: 1,
      }));

    if (this.editingItem) {
      // Nếu có thay đổi trên dòng SL > 1, tự tách 1 ly sang dòng mới; nếu không đổi gì thì giữ nguyên
      this.pos.updateDraftOrderItem(
        this.editingItem.clientItemId,
        this.product,
        this.variantId,
        1,
        this.ice,
        this.sugar,
        chosen,
        this.notes
      );
    } else {
      this.pos.addItemToActiveOrder(
        this.product,
        this.variantId,
        1,
        this.ice,
        this.sugar,
        chosen,
        this.notes
      );
    }
    this.closed.emit();
  }
}
