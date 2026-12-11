import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { resolveBackendUrl } from '../../core/api_config';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import { CustomerOrderService } from '../../services/customer_order_service';

gsap.registerPlugin(ScrollTrigger);

export interface SignatureDrink {
  id: string;
  productId: number;
  code: string;
  name: string;
  price: string;
  description: string;
  imageUrl: string;
  badge?: string;
  isHot?: boolean;
}

@Component({
  selector: 'app-widget-landing-signature',
  standalone: true,
  imports: [RouterLink, MediaFrameComponent],
  templateUrl: './widget_landingSignature.html',
  styleUrl: './widget_landingSignature.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingSignature implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly orderService = inject(CustomerOrderService);

  readonly counterSection = viewChild<ElementRef<HTMLElement>>('counterSection');
  readonly activeIndex = signal<number>(0);
  readonly drinks = signal<SignatureDrink[]>([]);

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const sectionEl = this.counterSection()?.nativeElement;
      if (!sectionEl) return;

      const animCtx = gsap.context(() => {
        const tl = gsap.timeline({
          defaults: { ease: 'power3.out' },
          scrollTrigger: { trigger: sectionEl, start: 'top 76%', once: true },
        });

        tl.from('[data-sig-header]', {
          y: -20,
          autoAlpha: 0,
          duration: 0.55,
          clearProps: 'transform,opacity,visibility',
        }).from(
          '[data-sig-counter]',
          {
            scaleX: 0.5,
            autoAlpha: 0,
            duration: 0.6,
            clearProps: 'transform,opacity,visibility',
          },
          '-=0.3'
        );
      }, sectionEl);

      this.destroyRef.onDestroy(() => animCtx.revert());
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const menu = await this.orderService.getMenu();
      const featured = menu.products.filter((p) => p.isFeatured);
      const source = (featured.length > 0 ? featured : menu.products).slice(0, 4);

      const mapped: SignatureDrink[] = source.map((p, idx) => {
        const variants = menu.variants.filter((v) => v.productId === p.productId);
        const defVar = variants.find((v) => v.isDefault) ?? variants[0];
        const priceVal = defVar && defVar.price > 0 ? defVar.price : p.basePrice;
        const lower = p.productName.toLowerCase();

        return {
          id: String(p.productId),
          productId: p.productId,
          code: String(idx + 1).padStart(2, '0'),
          name: p.productName,
          price: `${priceVal.toLocaleString('vi-VN')}đ`,
          description: p.description || '',
          imageUrl: p.imageUrl ? resolveBackendUrl(p.imageUrl) : '',
          badge: p.isFeatured ? 'ĐƯỢC YÊU THÍCH' : undefined,
          isHot: lower.includes('nóng') || lower.includes('trứng'),
        };
      });

      this.drinks.set(mapped);
      if (mapped.length > 1) this.activeIndex.set(1);
    } catch {
      this.drinks.set([]);
    }
  }

  selectDrink(index: number): void {
    if (index === this.activeIndex()) return;
    this.activeIndex.set(index);
    if (!isPlatformBrowser(this.platformId)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const target = this.counterSection()?.nativeElement.querySelectorAll<HTMLElement>('[data-sig-cup]')[index];
    if (target) {
      gsap.fromTo(
        target,
        { y: 6, scale: 0.96 },
        { y: 0, scale: 1, duration: 0.35, ease: 'back.out(1.7)', clearProps: 'transform' }
      );
    }
  }
}
