import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PosProduct } from '../../models/pos.models';
import { PosCategoryArtComponent } from '../pos_category_art/pos_category_art';

@Component({
  selector: 'app-pos-product-card',
  standalone: true,
  imports: [PosCategoryArtComponent],
  templateUrl: './pos_product_card.html',
  styleUrl: './pos_product_card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosProductCardComponent {
  readonly product = input.required<PosProduct>();
  readonly priceText = input.required<string>();

  readonly cardClick = output<PosProduct>();
}
