import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { API_V1_URL, resolveBackendUrl } from '../../core/api_config';
import { PhinEmblemComponent } from '../../components/phin_emblem/phin_emblem';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';
import {
  BEANS,
  Chapter,
  Leaf,
  buildAlbumLeaves,
} from './landingAbout.data';

export type { Chapter, Fact, Leaf, Note, Photo } from './landingAbout.data';

gsap.registerPlugin(ScrollTrigger);

const FLIP = 1.2;
const STEP = 2;
const SCROLL_VH_PER_CHAPTER = 2.2;
const CLOSE_GAP = 0.6;
const END_HOLD = 1.0;
const SCRUB = 1.6;
const TEXT_AT = 0.7;
const TEXT_SPREAD = 0.25;

const headerOffset = (): number => {
  const el =
    document.querySelector<HTMLElement>('app-widget-landing-header') ??
    document.querySelector<HTMLElement>('header');
  if (!el) return 0;
  const pos = getComputedStyle(el).position;
  return pos === 'fixed' || pos === 'sticky' ? el.offsetHeight : 0;
};

@Component({
  selector: 'app-widget-landing-about',
  imports: [PhinEmblemComponent, MediaFrameComponent],
  templateUrl: './landingAbout.html',
  styleUrls: ['./landingAbout.css', './landingAbout.cover.css', './landingAbout.spreads.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingAbout {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly ritualSection = viewChild.required<ElementRef<HTMLElement>>('ritualSection');

  readonly chapters = signal<Chapter[]>([]);
  readonly leaves = signal<Leaf[]>([]);
  readonly isLoaded = signal<boolean>(false);
  readonly beans = BEANS;
  readonly coverLine1 = ['Mười', 'năm', 'cho', 'một'];
  readonly coverLine2 = ['mẻ', 'phin', 'tròn', 'vị'];
  readonly activeIndex = signal(-1);

  private mm?: gsap.MatchMedia;
  private pin?: ScrollTrigger;
  private tlTotal = 1;

  constructor() {
    afterNextRender(() => {
      void this.loadChaptersFromCms();
    });
    this.destroyRef.onDestroy(() => this.mm?.revert());
  }

  private async loadChaptersFromCms(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ success: boolean; data?: { contentJson?: string } }>(
          `${API_V1_URL}/cms/public/pages/CMS_ALBUM_CHAPTERS`,
        ),
      );
      if (res?.success && res.data?.contentJson) {
        const parsed = JSON.parse(res.data.contentJson) as Chapter[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map((ch) => ({
            ...ch,
            photos: (ch.photos || []).map((p) => ({
              ...p,
              src: p.src ? resolveBackendUrl(p.src) : '',
            })),
          }));
          this.chapters.set(normalized);
          this.leaves.set(buildAlbumLeaves(normalized));
          this.mm?.revert();
          requestAnimationFrame(() => this.init());
          return;
        }
      }
      this.chapters.set([]);
      this.leaves.set([]);
    } catch {
      this.chapters.set([]);
      this.leaves.set([]);
    } finally {
      this.isLoaded.set(true);
    }
  }

  goTo(i: number): void {
    const section = this.ritualSection().nativeElement;
    if (this.pin) {
      const t = i * STEP + FLIP + 0.4;
      const y = this.pin.start + (this.pin.end - this.pin.start) * (t / this.tlTotal);
      window.scrollTo({ top: y, behavior: 'smooth' });
    } else {
      const book = section.querySelector<HTMLElement>('.book');
      const face = book?.querySelectorAll<HTMLElement>('.face')[i * 2 + 1];
      if (book && face) {
        book.scrollTo({ left: face.offsetLeft - (book.clientWidth - face.offsetWidth) / 2, behavior: 'smooth' });
      }
    }
  }

  private init(): void {
    const section = this.ritualSection().nativeElement;
    const mm = gsap.matchMedia();
    this.mm = mm;

    mm.add(
      {
        book: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
        stacked: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
      },
      (ctx) => {
        const { book } = (ctx.conditions ?? {}) as Record<string, boolean>;
        return book ? this.buildBook(section) : this.buildStacked(section);
      }
    );

    document.fonts?.ready.then(() => ScrollTrigger.refresh());
  }

  private buildBook(section: HTMLElement): () => void {
    const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = section): T[] =>
      Array.from(root.querySelectorAll<T>(sel));
    const one = (sel: string) => section.querySelector<HTMLElement>(sel);

    section.classList.add('is-book');

    const shift = one('.book-shift');
    const tilt = one('.book-tilt');
    const board = one('.book-board');
    const shadow = one('.book-shadow');
    const fill = one('.tl-fill');
    const watermark = one('.watermark');
    const leaves = $('.leaf');
    if (!shift || !tilt || !board || !shadow || !watermark || !leaves.length) {
      return () => section.classList.remove('is-book');
    }

    const flips = this.chapters().length;
    gsap.set(leaves, { transformOrigin: '0% 50%', rotationY: 0, zIndex: (i: number) => leaves.length - i });
    gsap.set(shift, { xPercent: -25 });
    gsap.set(board, { clipPath: 'inset(0% 0% 0% 50%)' });
    gsap.set(shadow, { xPercent: -25, scaleX: 0.5 });
    gsap.set(tilt, { transformPerspective: 1800 });

    this.coverIntro(section);
    this.bookEntrance(section, true);
    this.floatLoops(section);

    if (flips === 0) {
      const detach = this.bindPointerTilt(section, tilt, $);
      return () => {
        detach();
        section.classList.remove('is-book');
      };
    }

    const CLOSE_AT = flips * STEP + CLOSE_GAP;
    const TOTAL = CLOSE_AT + FLIP + END_HOLD;
    const front = (i: number) => leaves[i]?.querySelector<HTMLElement>('.face-front') ?? null;
    const back = (i: number) => leaves[i]?.querySelector<HTMLElement>('.face-back') ?? null;

    gsap.set($('.bc-item'), { autoAlpha: 0, y: 14 });
    gsap.set($('.text-page .wi'), { yPercent: 115 });
    gsap.set($('.polaroid .card'), { autoAlpha: 0, y: 46, scale: 0.92 });
    gsap.set($('.photo-inner'), { clipPath: 'inset(0% 0% 100% 0%)' });
    gsap.set($('.photo-inner img'), { scale: 1.3 });
    gsap.set($('.fact, .cta'), { autoAlpha: 0, y: 14 });

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: section,
        start: () => 'top top+=' + headerOffset(),
        end: () => '+=' + Math.round(window.innerHeight * (flips * SCROLL_VH_PER_CHAPTER + 0.2)),
        pin: true,
        onRefreshInit: () => section.style.setProperty('--hdr', headerOffset() + 'px'),
        scrub: SCRUB,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
      onUpdate: () => this.setActiveFromTime(tl.time(), flips),
    });

    tl.to(shift, { xPercent: 0, duration: FLIP, ease: 'power2.inOut' }, 0)
      .to(board, { clipPath: 'inset(0% 0% 0% 0%)', duration: FLIP, ease: 'power2.inOut' }, 0)
      .to(shadow, { scaleX: 1, xPercent: -50, duration: FLIP, ease: 'power2.inOut' }, 0)
      .fromTo(watermark, { xPercent: 8 }, { xPercent: -14, duration: TOTAL }, 0)
      .to(
        $('.bean'),
        { y: (_i: number, el: Element) => -Number((el as HTMLElement).dataset['depth'] ?? 1) * 260, duration: TOTAL },
        0
      );

    if (fill && flips > 1) {
      tl.fromTo(fill, { scaleY: 0 }, { scaleY: 1, duration: (flips - 1) * STEP }, 0.6);
    }

    leaves.forEach((leaf, i) => {
      const closing = i === flips;
      const s = closing ? CLOSE_AT : i * STEP;
      const thisFront = front(i);
      const thisBack = back(i);
      const nextFront = front(i + 1);
      if (!thisFront || !thisBack) return;

      tl.set(leaf, { zIndex: 100 + i }, s)
        .to(leaf, { rotationY: -180, duration: FLIP, ease: 'power2.inOut' }, s)
        .to(leaf, { z: 36, duration: FLIP / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, s);

      const shadeF = thisFront.querySelector('.shade');
      const shadeB = thisBack.querySelector('.shade');
      const cast = nextFront?.querySelector('.cast');
      if (shadeF) tl.fromTo(shadeF, { opacity: 0 }, { opacity: 0.7, duration: FLIP / 2, ease: 'power1.in' }, s);
      if (shadeB) tl.fromTo(shadeB, { opacity: 0.7 }, { opacity: 0, duration: FLIP / 2, ease: 'power1.out' }, s + FLIP / 2);
      if (cast) tl.fromTo(cast, { opacity: 0.5 }, { opacity: 0, duration: FLIP, ease: 'power1.out' }, s);

      const cards = $('.polaroid .card', thisBack);
      const inners = $('.photo-inner', thisBack);
      const imgs = $('.photo-inner img', thisBack);
      const polas = $('.polaroid', thisBack);
      if (cards.length) {
        tl.to(cards, { autoAlpha: 1, y: 0, scale: 1, duration: 0.8, stagger: 0.14, ease: 'power2.out' }, s + 0.55)
          .to(inners, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1, stagger: 0.14, ease: 'power2.inOut' }, s + 0.65)
          .to(imgs, { scale: 1, duration: 1.4, stagger: 0.14, ease: 'power2.out' }, s + 0.65)
          .to(
            polas,
            { y: (_i: number, el: Element) => -Number((el as HTMLElement).dataset['depth'] ?? 1) * 26, duration: 2.6 },
            s + 0.6
          );
      }

      if (nextFront) {
        tl.to($('.wi', nextFront), { yPercent: 0, duration: 0.5, stagger: { amount: TEXT_SPREAD }, ease: 'power3.out' }, s + TEXT_AT)
          .to(
            $('.fact, .cta', nextFront),
            { autoAlpha: 1, y: 0, duration: 0.45, stagger: { amount: 0.12 }, ease: 'power2.out' },
            s + TEXT_AT + 0.1
          );
      }

      if (closing) {
        tl.to(shift, { xPercent: 25, duration: FLIP, ease: 'power2.inOut' }, s)
          .to(board, { clipPath: 'inset(0% 50% 0% 0%)', duration: FLIP, ease: 'power2.inOut' }, s)
          .to(shadow, { scaleX: 0.5, xPercent: -75, duration: FLIP, ease: 'power2.inOut' }, s)
          .to($('.bc-item'), { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.12, ease: 'power2.out' }, s + FLIP * 0.7);
      }
    });

    tl.set({}, {}, TOTAL);
    this.pin = tl.scrollTrigger ?? undefined;
    this.tlTotal = tl.duration();

    const detach = this.bindPointerTilt(section, tilt, $);
    return () => {
      detach();
      this.pin = undefined;
      section.classList.remove('is-book');
    };
  }

  private bindPointerTilt(
    section: HTMLElement,
    tilt: HTMLElement,
    $: <T extends HTMLElement = HTMLElement>(sel: string) => T[]
  ): () => void {
    if (!window.matchMedia('(hover: hover)').matches) return () => {};
    const tiltX = gsap.quickTo(tilt, 'rotationX', { duration: 1.2, ease: 'power3' });
    const tiltY = gsap.quickTo(tilt, 'rotationY', { duration: 1.2, ease: 'power3' });
    const drifts = $('.polaroid .drift');
    const dx = drifts.map((el) => gsap.quickTo(el, 'x', { duration: 1.4, ease: 'power3' }));
    const dy = drifts.map((el) => gsap.quickTo(el, 'y', { duration: 1.4, ease: 'power3' }));
    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      tiltY(nx * 6);
      tiltX(-ny * 4);
      drifts.forEach((el, i) => {
        const d = Number(el.parentElement?.dataset['depth'] ?? 1);
        dx[i]?.(-nx * d * 18);
        dy[i]?.(-ny * d * 14);
      });
    };
    section.addEventListener('pointermove', onMove);
    return () => section.removeEventListener('pointermove', onMove);
  }

  private buildStacked(section: HTMLElement): () => void {
    this.coverIntro(section);
    this.bookEntrance(section, false);
    return () => {};
  }

  private bookEntrance(section: HTMLElement, book: boolean): void {
    const stage = section.querySelector<HTMLElement>('.album-stage');
    const nav = section.querySelector<HTMLElement>('.timeline');
    if (!stage) return;
    gsap.set(
      stage,
      book
        ? { autoAlpha: 0, y: 110, scale: 0.88, rotationX: 16, transformPerspective: 1400, transformOrigin: '50% 100%' }
        : { autoAlpha: 0, y: 48 }
    );
    const tl = gsap.timeline({
      scrollTrigger: { trigger: section, start: 'top 85%', once: true },
      defaults: { ease: 'power3.out' },
    });
    tl.to(stage, { autoAlpha: 1, y: 0, scale: 1, rotationX: 0, duration: 1.4, clearProps: 'transform,opacity,visibility' }, 0);
    if (nav) tl.from(nav, { autoAlpha: 0, duration: 1, clearProps: 'opacity,visibility' }, 0.7);
  }

  private coverIntro(section: HTMLElement): void {
    const coverWords = Array.from(section.querySelectorAll<HTMLElement>('.cover .wi'));
    const fades = Array.from(
      section.querySelectorAll<HTMLElement>('.cover app-phin-emblem, .cover .kicker, .cover .label, .cover .years, .cover .hint, .cover .stain')
    );
    const seal = section.querySelector<HTMLElement>('.cover .seal');
    gsap.set(coverWords, { yPercent: 115 });
    gsap.set(fades, { autoAlpha: 0, y: 16 });
    if (seal) gsap.set(seal, { autoAlpha: 0, scale: 1.9 });
    const tl = gsap
      .timeline({ scrollTrigger: { trigger: section, start: 'top 85%', once: true }, defaults: { ease: 'power3.out' } })
      .to(fades, { autoAlpha: 1, y: 0, duration: 1, stagger: 0.12 }, 0.5)
      .to(coverWords, { yPercent: 0, duration: 1.1, stagger: 0.08 }, 0.8);
    if (seal) tl.to(seal, { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'back.out(2.2)' }, 1.7);
  }

  private floatLoops(section: HTMLElement): void {
    section.querySelectorAll<HTMLElement>('.polaroid .float').forEach((el) => {
      gsap.to(el, {
        y: gsap.utils.random(-18, -10),
        rotation: gsap.utils.random(-1.6, 1.6),
        duration: gsap.utils.random(2.8, 4.4),
        ease: 'sine.inOut',
        yoyo: true,
        repeat: -1,
        delay: gsap.utils.random(0, 2),
      });
    });
  }

  private setActiveFromTime(t: number, flips: number): void {
    const idx = t < 0.6 ? -1 : Math.min(flips - 1, Math.floor((t - 0.6) / STEP));
    this.activeIndex.set(idx);
  }
}
