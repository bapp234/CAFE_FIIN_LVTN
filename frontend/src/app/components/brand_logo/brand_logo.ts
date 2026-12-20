import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-brand-logo',
  templateUrl: './brand_logo.html',
  styleUrl: './brand_logo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class BrandLogoComponent {
  readonly cmsKey = input<string | null>(null);
}

