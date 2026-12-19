import { NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, Type } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageHome } from '../../../../../pages/page_home/home';
import { PageLanding } from '../../../../../pages/page_landing/landing';
import { PageLandingV2 } from '../../../../../pages/page_landing_v2/landingV2';
import { PageMembership } from '../../../../../pages/page_membership/membership';
import { PageNews } from '../../../../../pages/page_news/news';
import { PagePolicy } from '../../../../../pages/page_policy/policy';
import { PageProducts } from '../../../../../pages/page_products/products';
import {
  CmsLiveEditorService,
  resolveCmsEditorPagePath,
} from '../../../../../core/cms_inline_editor';
import { WidgetCartDrawer } from '../../../../../widgets/widget_cart_drawer/cart_drawer';
import { WidgetOdooCmsOverlay } from '../../../../../widgets/widget_odoo_cms_overlay/odooCmsOverlay';

const STOREFRONT_PAGES: Record<string, Type<unknown>> = {
  '/': PageLandingV2,
  '/home': PageHome,
  '/san-pham': PageProducts,
  '/tin-tuc': PageNews,
  '/uu-dai': PageMembership,
  '/chinh-sach-doi-tra': PagePolicy,
  '/landing-cms': PageLanding,
};

@Component({
  selector: 'app-cms-live-editor',
  standalone: true,
  imports: [NgComponentOutlet, WidgetCartDrawer, WidgetOdooCmsOverlay],
  templateUrl: './cms_live_editor.html',
  styleUrl: './cms_live_editor.css',
})
export class CmsLiveEditor implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editor = inject(CmsLiveEditorService);
  private readonly pagePath = signal(
    resolveCmsEditorPagePath('/admin/cms/live-editor', this.router.url),
  );

  readonly storefrontPage = computed(() => STOREFRONT_PAGES[this.pagePath()] ?? PageLandingV2);

  ngOnInit(): void {
    this.editor.setEditMode(true);
    const subscription = this.route.queryParamMap.subscribe(() => {
      this.pagePath.set(resolveCmsEditorPagePath('/admin/cms/live-editor', this.router.url));
    });
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }
}
