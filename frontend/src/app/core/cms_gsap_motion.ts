import { DestroyRef } from '@angular/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CmsMotionPreset } from './cms_builder_schema';

let scrollTriggerRegistered = false;

export function ensureGsapScrollTrigger(): void {
  if (!scrollTriggerRegistered && typeof window !== 'undefined') {
    gsap.registerPlugin(ScrollTrigger);
    scrollTriggerRegistered = true;
  }
}

/**
 * Gắn hiệu ứng GSAP ScrollTrigger theo preset từ CMS cho một vùng DOM.
 * - Luôn tôn trọng prefers-reduced-motion qua gsap.matchMedia().
 * - Chỉ animate transform (x, y, scale) & autoAlpha để giữ 60fps trên máy 8 GB RAM / GPU onboard.
 * - Tự động dọn dẹp qua DestroyRef để tránh rò rỉ bộ nhớ khi chuyển route.
 */
export function attachCmsScrollMotion(
  containerEl: HTMLElement,
  destroyRef: DestroyRef,
): void {
  if (typeof window === 'undefined') return;
  ensureGsapScrollTrigger();

  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const blocks = Array.from(
      containerEl.querySelectorAll<HTMLElement>('[data-cms-motion]'),
    );

    for (const block of blocks) {
      const preset = (block.dataset['cmsMotion'] || 'fade-up') as CmsMotionPreset;
      if (preset === 'none') continue;

      if (preset === 'stagger-cards') {
        const cards = block.querySelectorAll<HTMLElement>('[data-cms-stagger-item]');
        if (cards.length > 0) {
          gsap.from(cards, {
            y: 26,
            autoAlpha: 0,
            duration: 0.55,
            stagger: 0.08,
            ease: 'power2.out',
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: {
              trigger: block,
              start: 'top 84%',
              once: true,
            },
          });
          continue;
        }
      }

      if (preset === 'parallax-depth') {
        const items = block.querySelectorAll<HTMLElement>('[data-cms-chapter]');
        if (items.length > 0) {
          gsap.from(items, {
            y: 30,
            autoAlpha: 0,
            duration: 0.65,
            stagger: 0.14,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: {
              trigger: block,
              start: 'top 82%',
              once: true,
            },
          });
          continue;
        }
      }

      if (preset === 'vintage-stamp-pop') {
        // TODO [Middle Drill]: Tự viết hiệu ứng đóng dấu tem phiếu Sài Gòn ('vintage-stamp-pop') bằng GSAP!
        // Yêu cầu:
        // 1. Dùng gsap.from(block, { scale: 1.06, rotation: -1.5, autoAlpha: 0, duration: 0.48, ease: 'back.out(1.6)', clearProps: 'transform,opacity,visibility', scrollTrigger: { trigger: block, start: 'top 85%', once: true } }).
        // 2. Edge case: Chỉ chạy khi không bị prefers-reduced-motion (đã được bọc trong mm.add ở ngoài) và nhớ clearProps để không làm mờ text sắc nét sau khi kết thúc.
      }

      // Mặc định: fade-up sắc nét, không giật layout
      gsap.from(block, {
        y: 22,
        autoAlpha: 0,
        duration: 0.55,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
        scrollTrigger: {
          trigger: block,
          start: 'top 86%',
          once: true,
        },
      });
    }
  });

  destroyRef.onDestroy(() => {
    mm.revert();
  });
}

export function refreshGsapScrollTriggers(): void {
  if (typeof window === 'undefined') return;
  ensureGsapScrollTrigger();
  requestAnimationFrame(() => {
    ScrollTrigger.refresh();
  });
}
