import { HttpClient } from '@angular/common/http';
import { DestroyRef } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { API_V1_URL, resolveBackendUrl } from './api_config';

export interface CmsOverrideBridgeOptions {
  http: HttpClient;
  destroyRef: DestroyRef;
  pageGroup: string;
  onReloadSections: () => Promise<void> | void;
  onApplyDraftSections: (sections: any[]) => void;
}

const LOCKED_ANCESTOR_SELECTOR =
  'header, nav, app-widget-landing-header, app-widget-header, app-widget-home-sidebar, app-widget-home-shelf, app-widget-landing-signature, .product-card, .shelf-grid';

const EDITABLE_TEXT_SELECTOR =
  'h1, h2, h3, h4, h5, h6, p, a, button, span, figcaption, b, strong, small, label, blockquote';

const PREVIEW_SESSION_KEY = 'fiin_cms_preview_active';

export function resolvePageGroupFromPath(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return 'LANDING';
  if (clean === '/home' || clean === '/trang-chu') return 'HOME';
  return clean
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .toUpperCase();
}

function isPreviewContext(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname || '';
  if (path.startsWith('/admin') || path.startsWith('/staff')) return false;
  if (window.location.search.includes('cmsPreview=1')) {
    try {
      sessionStorage.setItem(PREVIEW_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
    return true;
  }
  try {
    if (window.self !== window.top && sessionStorage.getItem(PREVIEW_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    return false;
  }
  return window.self !== window.top;
}

function getElementKey(el: HTMLElement): string | null {
  if (el.closest(LOCKED_ANCESTOR_SELECTOR)) return null;
  const sectionEl = el.closest('[data-section-key]') as HTMLElement | null;
  const secKey = sectionEl?.getAttribute('data-section-key') || 'PAGE';
  const tag = el.tagName.toLowerCase();
  const scope = sectionEl || document.body;
  const sameTagList = Array.from(scope.querySelectorAll(tag)).filter(
    (node) => !(node as HTMLElement).closest(LOCKED_ANCESTOR_SELECTOR),
  );
  const idx = sameTagList.indexOf(el);
  if (idx < 0) return null;
  return `${secKey}::${tag}:${idx}`;
}

function findElementByKey(key: string): HTMLElement | null {
  const [secKey, rest] = key.split('::');
  if (!rest) return null;
  const [tag, idxStr] = rest.split(':');
  const idx = Number(idxStr);
  if (!tag || Number.isNaN(idx)) return null;

  const scope =
    secKey === 'PAGE'
      ? document.body
      : (document.querySelector(`[data-section-key="${CSS.escape(secKey)}"]`) as HTMLElement | null);
  if (!scope) return null;

  const sameTagList = Array.from(scope.querySelectorAll(tag)).filter(
    (node) => !(node as HTMLElement).closest(LOCKED_ANCESTOR_SELECTOR),
  );
  return (sameTagList[idx] as HTMLElement | undefined) ?? null;
}

export function applyOverridesToDom(overrides: Record<string, string>): void {
  for (const [key, val] of Object.entries(overrides)) {
    const el = findElementByKey(key);
    if (!el || val == null) continue;
    if (el.tagName.toLowerCase() === 'img') {
      const img = el as HTMLImageElement;
      img.src = resolveBackendUrl(val);
      img.style.display = '';
      img.style.visibility = '';
      img.style.opacity = '';
    } else {
      el.textContent = val;
    }
  }
}

export async function loadAndApplyPageOverrides(
  http: HttpClient,
  pageGroup: string,
): Promise<Record<string, string>> {
  try {
    const pageCode = `CMS_OVERRIDES_${pageGroup.toUpperCase()}`;
    const res = await firstValueFrom(
      http.get<{ success: boolean; data?: { contentJson?: string } | null }>(
        `${API_V1_URL}/cms/public/pages/${pageCode}`,
      ),
    );
    if (res?.success && res.data?.contentJson) {
      const parsed = JSON.parse(res.data.contentJson) as Record<string, string>;
      setTimeout(() => applyOverridesToDom(parsed), 180);
      return parsed;
    }
  } catch {
    // Chưa có override nào cho trang này — bỏ qua
  }
  return {};
}

/**
 * Gắn 1 lần duy nhất ở Root (AppComponent):
 * - Tự áp dụng CMS_OVERRIDES_<PAGEGROUP> cho MỌI trang khách hàng khi chuyển route.
 * - Khi mở trong iframe Admin Preview, bật Cây bút sửa text/ảnh xuyên suốt mọi trang
 *   và chặn toàn bộ click chuyển trang / hiệu ứng hover gây vô hiệu hóa cây bút.
 */
export function initGlobalCmsInspector(
  http: HttpClient,
  router: Router,
  destroyRef: DestroyRef,
): void {
  if (typeof window === 'undefined') return;

  const applyForCurrentRoute = () => {
    const path = window.location.pathname || '/';
    if (path.startsWith('/admin') || path.startsWith('/staff')) return;
    const pageGroup = resolvePageGroupFromPath(path);
    void loadAndApplyPageOverrides(http, pageGroup);

    if (isPreviewContext() && window.parent !== window) {
      window.parent.postMessage(
        { type: 'CMS_PREVIEW_ROUTE_CHANGED', pageGroup, path },
        window.location.origin,
      );
    }
  };

  const navSub = router.events
    .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
    .subscribe(() => applyForCurrentRoute());

  applyForCurrentRoute();

  if (!isPreviewContext()) {
    destroyRef.onDestroy(() => navSub.unsubscribe());
    return;
  }

  let inspectEnabled = false;
  let hoveredEl: HTMLElement | null = null;
  let editingEl: HTMLElement | null = null;

  const ensureInspectStyle = (enabled: boolean) => {
    const id = 'cms-inspect-global-style';
    let styleEl = document.getElementById(id) as HTMLStyleElement | null;
    if (enabled) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = id;
        styleEl.textContent = `
          html.cms-inspect-active, html.cms-inspect-active body { cursor: crosshair !important; }
          html.cms-inspect-active .main-hover-cta,
          html.cms-inspect-active .side-hover-cta { pointer-events: none !important; }
        `;
        document.head.appendChild(styleEl);
      }
      document.documentElement.classList.add('cms-inspect-active');
    } else {
      document.documentElement.classList.remove('cms-inspect-active');
    }
  };

  const isLocked = (el: HTMLElement | null): boolean => !el || !!el.closest(LOCKED_ANCESTOR_SELECTOR);

  const isEditableTextEl = (el: HTMLElement | null): el is HTMLElement => {
    if (!el || isLocked(el)) return false;
    if (el.querySelector('img')) return false;
    if ((el.textContent || '').trim().length === 0) return false;
    return !!getElementKey(el);
  };

  const isVisibleInStack = (el: HTMLElement): boolean => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  };

  const resolveTarget = (
    raw: HTMLElement | null,
    clientX: number,
    clientY: number,
  ): { kind: 'img' | 'text'; el: HTMLElement } | null => {
    if (!raw || isLocked(raw)) return null;

    const directImg = raw.closest('img') as HTMLElement | null;
    if (directImg && !isLocked(directImg) && getElementKey(directImg)) {
      return { kind: 'img', el: directImg };
    }

    const textEl = raw.closest(EDITABLE_TEXT_SELECTOR) as HTMLElement | null;
    if (isEditableTextEl(textEl)) {
      return { kind: 'text', el: textEl };
    }

    const photoWrap = raw.closest('.photo, .photo-inner, .hero-stage, .studio-visual-col') as HTMLElement | null;
    const wrappedImg = photoWrap?.querySelector('img') as HTMLElement | null;
    if (wrappedImg && !isLocked(wrappedImg) && getElementKey(wrappedImg)) {
      return { kind: 'img', el: wrappedImg };
    }

    const stack = document.elementsFromPoint(clientX, clientY) as HTMLElement[];
    for (const node of stack) {
      if (isLocked(node) || !isVisibleInStack(node)) continue;
      if (node.tagName.toLowerCase() === 'img' && getElementKey(node)) {
        return { kind: 'img', el: node };
      }
      const nestedText = node.closest(EDITABLE_TEXT_SELECTOR) as HTMLElement | null;
      if (isEditableTextEl(nestedText) && isVisibleInStack(nestedText)) {
        return { kind: 'text', el: nestedText };
      }
    }
    return null;
  };

  const clearHover = () => {
    if (hoveredEl && hoveredEl !== editingEl) {
      hoveredEl.style.outline = '';
      hoveredEl.style.outlineOffset = '';
    }
    hoveredEl = null;
  };

  const finishInlineEdit = (el: HTMLElement) => {
    el.removeAttribute('contenteditable');
    el.style.outline = '';
    el.style.outlineOffset = '';
    el.style.backgroundColor = '';
    el.style.userSelect = '';
    el.style.webkitUserSelect = '';
    if (editingEl === el) editingEl = null;
    const key = getElementKey(el);
    if (key && window.parent !== window) {
      window.parent.postMessage(
        { type: 'CMS_INLINE_OVERRIDE', key, value: (el.textContent || '').trim() },
        window.location.origin,
      );
    }
  };

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (data?.type === 'CMS_SET_INSPECT_MODE') {
      inspectEnabled = !!data.enabled;
      ensureInspectStyle(inspectEnabled);
      if (!inspectEnabled) {
        clearHover();
        if (editingEl) editingEl.blur();
      }
    } else if (data?.type === 'CMS_APPLY_DRAFT_OVERRIDES' && data?.overrides) {
      applyOverridesToDom(data.overrides as Record<string, string>);
    } else if (data?.type === 'CMS_RELOAD_SECTIONS') {
      const pageGroup = resolvePageGroupFromPath(window.location.pathname || '/');
      void loadAndApplyPageOverrides(http, pageGroup);
    }
  };

  const onMouseMove = (event: MouseEvent) => {
    if (!inspectEnabled) return;
    const raw = event.target as HTMLElement | null;
    const resolved = resolveTarget(raw, event.clientX, event.clientY);

    if (!resolved || resolved.el === editingEl) {
      clearHover();
      return;
    }
    if (hoveredEl !== resolved.el) {
      clearHover();
      hoveredEl = resolved.el;
      hoveredEl.style.outline = '2px dashed #9e2a2b';
      hoveredEl.style.outlineOffset = '2px';
    }
  };

  const onPointerDown = (event: Event) => {
    if (!inspectEnabled) return;
    const raw = event.target as HTMLElement | null;
    if (editingEl && raw && (raw === editingEl || editingEl.contains(raw))) {
      return;
    }
    if (raw?.closest('a, button')) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onClick = (event: MouseEvent) => {
    if (!inspectEnabled) return;
    const raw = event.target as HTMLElement | null;

    if (editingEl && raw && (raw === editingEl || editingEl.contains(raw))) {
      return;
    }

    // Khi đang bật Cây bút: CHẶN MỌI click điều hướng / chuyển trang trên toàn trang (kể cả Header/Card)
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (!raw || isLocked(raw)) return;

    const resolved = resolveTarget(raw, event.clientX, event.clientY);
    if (!resolved) return;

    if (resolved.kind === 'img') {
      const imgEl = resolved.el as HTMLImageElement;
      const key = getElementKey(imgEl);
      if (key && window.parent !== window) {
        window.parent.postMessage(
          { type: 'CMS_PICK_IMAGE', key, currentSrc: imgEl.getAttribute('src') || '' },
          window.location.origin,
        );
      }
      return;
    }

    const textEl = resolved.el;
    if (editingEl && editingEl !== textEl) {
      editingEl.blur();
    }
    clearHover();
    editingEl = textEl;
    textEl.setAttribute('contenteditable', 'true');
    textEl.style.outline = '2px solid #9e2a2b';
    textEl.style.outlineOffset = '2px';
    textEl.style.backgroundColor = 'rgba(255, 253, 249, 0.94)';
    textEl.style.userSelect = 'text';
    textEl.style.webkitUserSelect = 'text';
    requestAnimationFrame(() => textEl.focus());

    const onBlur = () => {
      textEl.removeEventListener('blur', onBlur);
      textEl.removeEventListener('keydown', onKeyDown);
      finishInlineEdit(textEl);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
        e.preventDefault();
        textEl.blur();
      }
    };
    textEl.addEventListener('blur', onBlur);
    textEl.addEventListener('keydown', onKeyDown);
  };

  window.addEventListener('message', onMessage);
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('mousedown', onPointerDown, true);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('click', onClick, true);

  if (window.parent !== window) {
    window.parent.postMessage({ type: 'CMS_PREVIEW_READY' }, window.location.origin);
  }

  destroyRef.onDestroy(() => {
    navSub.unsubscribe();
    ensureInspectStyle(false);
    clearHover();
    window.removeEventListener('message', onMessage);
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mousedown', onPointerDown, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('click', onClick, true);
  });
}

/**
 * Bridge cấp từng trang (PageLanding, PageHome) để nhận reload/draft sections và focus section.
 */
export function initCmsPreviewBridge(opts: CmsOverrideBridgeOptions): void {
  if (!isPreviewContext()) return;

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (data?.type === 'CMS_RELOAD_SECTIONS') {
      void opts.onReloadSections();
    } else if (data?.type === 'CMS_APPLY_DRAFT_SECTIONS' && Array.isArray(data?.sections)) {
      opts.onApplyDraftSections(data.sections);
    } else if (data?.type === 'CMS_FOCUS_SECTION' && data?.placementCode) {
      const target = document.querySelector(
        `[data-section-key="${CSS.escape(String(data.placementCode))}"]`,
      ) as HTMLElement | null;
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.style.outline = '3px solid #9e2a2b';
        target.style.outlineOffset = '-3px';
        setTimeout(() => {
          target.style.outline = '';
          target.style.outlineOffset = '';
        }, 2000);
      }
    }
  };

  window.addEventListener('message', onMessage);
  opts.destroyRef.onDestroy(() => window.removeEventListener('message', onMessage));
}
