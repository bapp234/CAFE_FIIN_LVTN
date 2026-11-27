import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-phin-emblem',
  standalone: true,
  templateUrl: './phin_emblem.html',
  styleUrl: './phin_emblem.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhinEmblemComponent {
  readonly animated = input<boolean>(true);
}
