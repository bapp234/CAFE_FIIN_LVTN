import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-pos-category-art',
  standalone: true,
  templateUrl: './pos_category_art.html',
  styleUrl: './pos_category_art.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosCategoryArtComponent {
  readonly categoryId = input.required<number>();
}
