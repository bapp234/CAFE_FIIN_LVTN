import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BrandLogoComponent } from '../../components/brand_logo/brand_logo';
import { CustomerOrderService } from '../../services/customer_order_service';
import { API_V1_URL } from '../../core/api_config';

interface BranchFooterItem {
  branchId: number;
  branchName: string;
  address?: string;
}

interface MenuFooterItem {
  productId: number;
  productName: string;
}

@Component({
  selector: 'app-widget-landing-footer',
  imports: [BrandLogoComponent, RouterLink],
  templateUrl: './landingFooter.html',
  styleUrl: './landingFooter.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingFooter implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly orderService = inject(CustomerOrderService);

  readonly branches = signal<BranchFooterItem[]>([]);
  readonly featuredDrinks = signal<MenuFooterItem[]>([]);

  async ngOnInit(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: BranchFooterItem[] }>(`${API_V1_URL}/employees/branches`)
      );
      this.branches.set((res.data ?? []).slice(0, 4));
    } catch {
      this.branches.set([]);
    }

    try {
      const menu = await this.orderService.getMenu();
      const featured = menu.products.filter((p) => p.isFeatured);
      const source = (featured.length > 0 ? featured : menu.products).slice(0, 5);
      this.featuredDrinks.set(source.map((p) => ({ productId: p.productId, productName: p.productName })));
    } catch {
      this.featuredDrinks.set([]);
    }
  }
}
