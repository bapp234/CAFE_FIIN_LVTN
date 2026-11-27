import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import gsap from 'gsap';
import { resolveBackendUrl } from '../../core/api_config';
import { PublicCmsSectionDto } from '../../services/cms_public_service';

@Component({
  selector: 'app-widget-landing-hero',
  imports: [],
  templateUrl: './landingHero.html',
  styleUrl: './landingHero.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingHero {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly section = input<PublicCmsSectionDto | null>(null);

  readonly heroImg = viewChild<ElementRef<HTMLElement>>('heroImg');
  readonly heroMarquee = viewChild<ElementRef<HTMLElement>>('heroMarquee');

  readonly heroImage = computed<string>(() => {
    const sec = this.section();
    const url = sec?.imageUrl || sec?.banners?.[0]?.imageUrl || '/assets/images/hero/slide-01-desktop.webp';
    return resolveBackendUrl(url);
  });

  readonly heroAlt = computed<string>(
    () => this.section()?.title || 'Không gian và cà phê phin truyền thống Cà Phê Fiin',
  );

  readonly marqueeItems = computed<string[]>(() => {
    const sub = this.section()?.subtitle?.trim();
    if (sub) {
      return sub.split('•').map((s) => s.trim()).filter(Boolean);
    }
    return ['CÀ PHÊ PHIN TRUYỀN THỐNG', 'HƯƠNG VỊ SÀI GÒN XƯA', 'RANG XAY MỖI NGÀY', 'ĐẬM ĐÀ BẢN SẮC'];
  });

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;

      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) return;

      const imgEl = this.heroImg()?.nativeElement;
      const marqueeEl = this.heroMarquee()?.nativeElement;
      if (!imgEl) return;

      const animCtx = gsap.context(() => {
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

        tl.from(imgEl, {
          scale: 0.88,
          autoAlpha: 0,
          duration: 0.95,
          clearProps: 'transform,opacity,visibility',
        });

        if (marqueeEl) {
          tl.from(
            marqueeEl,
            {
              y: 16,
              autoAlpha: 0,
              duration: 0.55,
              clearProps: 'transform,opacity,visibility',
            },
            '-=0.45'
          );
        }
      });

      this.destroyRef.onDestroy(() => {
        animCtx.revert();
      });
    });
  }
}
