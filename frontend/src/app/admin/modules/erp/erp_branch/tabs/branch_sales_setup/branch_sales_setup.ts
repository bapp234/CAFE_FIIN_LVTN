import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { BranchDeliveryPanel } from './branch_delivery_panel';
import { BranchPosPanel } from './branch_pos_panel';

type SalesSetupGroup = 'pos' | 'delivery';

@Component({
  selector: 'app-branch-sales-setup',
  templateUrl: './branch_sales_setup.html',
  styleUrl: './branch_sales_setup.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [BranchPosPanel, BranchDeliveryPanel],
})
export class BranchSalesSetupTab {
  readonly activeGroup = signal<SalesSetupGroup>('pos');
}
