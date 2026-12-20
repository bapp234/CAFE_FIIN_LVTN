import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CmsAdminService } from '../admin/modules/cms/services/cms_admin_service';
import { API_V1_URL, resolveBackendUrl } from './api_config';

export interface CmsOverrideBridgeOptions {
  http: HttpClient;
  destroyRef: DestroyRef;
  pageGroup: string;
  onReloadSections: () => Promise<void> | void;
  onApplyDraftSections: (sections: any[]) => void;
}

export interface CmsOverrideEntry {
  text?: string;
  href?: string;
  src?: string;
}

export type CmsOverrideValue = string | CmsOverrideEntry;
export type CmsOverridesMap = Record<string, CmsOverrideValue>;
export type CmsOverrideScope = 'GLOBAL' | 'PAGE';

export interface CmsSelectedTarget {
  key: string;
  scope: CmsOverrideScope;
  kind: 'text' | 'img';
  tag: string;
  tagLabel: string;
  el: HTMLElement;
  linkEl: HTMLElement | null;
  linkKey: string | null;
  linkScope: CmsOverrideScope;
  text: string;
  originalText: string;
  href: string;
  originalHref: string;
  src: string;
  originalSrc: string;
  canEditHref: boolean;
}

export interface CmsOverrideListItem {
  key: string;
  scope: CmsOverrideScope;
  label: string;
  preview: string;
  hasText: boolean;
  hasHref: boolean;
  hasSrc: boolean;
}

const EDITOR_UI_SELECTOR =
  '[data-cms-editor-ui], app-odoo-cms-overlay, app-cms-media-picker-modal, app-admin-toast-container';

const GLOBAL_SCOPE_SELECTOR =
  'app-widget-landing-header, app-widget-header, app-widget-footer, [data-cms-region], [data-cms-scope="GLOBAL"]';

const HEADER_REGIONS = {
  LANDING_HEADER: '[data-cms-region="LANDING_HEADER"], app-widget-landing-header > header',
  STOREFRONT_HEADER: '[data-cms-region="STOREFRONT_HEADER"], app-widget-header > header',
} as const;

// Frozen aliases from the original Landing Header markup, not the current DOM
// order. Keep saved content readable when navigation is inserted or reordered.
const LEGACY_LANDING_HEADER_KEYS: Record<string, string> = {
  'GLOBAL_HEADER::a:0': 'brand.link',
  'GLOBAL_HEADER::a:1': 'nav.home',
  'GLOBAL_HEADER::a:2': 'nav.about',
  'GLOBAL_HEADER::a:3': 'nav.news',
  'GLOBAL_HEADER::a:4': 'nav.menu',
  'GLOBAL_HEADER::a:5': 'nav.offers',
  'GLOBAL_HEADER::a:6': 'nav.branches',
  'GLOBAL_HEADER::a:7': 'nav.order',
  'GLOBAL_HEADER::a:8': 'nav.home',
  'GLOBAL_HEADER::a:9': 'nav.about',
  'GLOBAL_HEADER::a:10': 'nav.news',
  'GLOBAL_HEADER::a:11': 'nav.menu',
  'GLOBAL_HEADER::a:12': 'nav.offers',
  'GLOBAL_HEADER::a:13': 'nav.branches',
  'GLOBAL_HEADER::a:14': 'nav.order',
  'GLOBAL_HEADER::span:0': 'brand.name',
  'GLOBAL_HEADER::span:1': 'nav.order.text',
  'GLOBAL_HEADER::span:2': 'nav.order.text',
  'GLOBAL_HEADER::span:3': 'nav.order.text',
  'GLOBAL_HEADER::span:4': 'nav.order.text',
  'GLOBAL_HEADER::img:0': 'brand.logo',
};

function getHeaderRegion(el: HTMLElement): { key: string; root: HTMLElement } | null {
  for (const [key, selector] of Object.entries(HEADER_REGIONS)) {
    const root = el.closest<HTMLElement>(selector);
    if (root) return { key, root };
  }
  return null;
}

const EDITABLE_TEXT_SELECTOR =
  'h1, h2, h3, h4, h5, h6, p, a, button, span, figcaption, b, strong, small, label, blockquote, li, dt, dd, em, div';

const TAG_LABELS: Record<string, string> = {
  a: 'Liên kết',
  button: 'Nút bấm',
  h1: 'Tiêu đề chính',
  h2: 'Tiêu đề mục',
  h3: 'Tiêu đề phụ',
  h4: 'Tiêu đề nhỏ',
  p: 'Đoạn văn',
  span: 'Nhãn chữ',
  strong: 'Chữ nhấn',
  b: 'Chữ đậm',
  em: 'Chữ nghiêng',
  small: 'Chữ phụ',
  label: 'Nhãn',
  li: 'Mục danh sách',
  dt: 'Tiêu đề dòng',
  dd: 'Giá trị dòng',
  figcaption: 'Chú thích ảnh',
  blockquote: 'Trích dẫn',
  div: 'Khối chữ',
  img: 'Hình ảnh',
};

const PREVIEW_SESSION_KEY = 'fiin_cms_preview_active';

const CMS_LIVE_EDITOR_PAGE_PATHS = new Set([
  '/',
  '/home',
  '/san-pham',
  '/tin-tuc',
  '/uu-dai',
  '/chinh-sach-doi-tra',
  '/landing-cms',
]);

export function resolveCmsEditorPagePath(pathname: string, routerUrl: string): string {
  const routePath = (pathname || '/').replace(/\/+$/, '') || '/';
  if (routePath !== '/admin/cms/live-editor') return pathname || '/';

  const selectedPage = new URL(routerUrl, 'http://cms-editor.local').searchParams.get('page');
  return selectedPage && CMS_LIVE_EDITOR_PAGE_PATHS.has(selectedPage) ? selectedPage : '/';
}

export function resolveCmsEditorNavigationPath(url: string): string | null {
  if (!url.startsWith('/') || url.startsWith('//')) return null;

  const path = new URL(url, 'http://cms-editor.local').pathname.replace(/\/+$/, '') || '/';
  return CMS_LIVE_EDITOR_PAGE_PATHS.has(path) ? path : null;
}

export function resolvePageGroupFromPath(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return 'LANDING';
  if (clean === '/home' || clean === '/trang-chu') return 'HOME';
  return clean
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .toUpperCase();
}

export function sanitizeCmsHref(rawHref: string): string {
  // TODO [Middle Drill]: Tự bổ sung kiểm tra bảo mật chặt hơn cho đường dẫn CMS:
  // - Chặn protocol nguy hiểm (javascript:, data:, vbscript:) sau khi decode/trim khoảng trắng ẩn.
  // - Cho phép nội bộ ('/', '#'), https://, http://, mailto:, tel: và tự thêm '/' nếu người dùng nhập 'san-pham'.
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return '';
  if (/^\s*(javascript|data|vbscript):/i.test(trimmed)) return '';
  return trimmed;
}

export function normalizeOverrideEntry(
  raw: CmsOverrideValue | undefined,
  isImg: boolean,
): CmsOverrideEntry {
  if (raw == null) return {};
  if (typeof raw === 'string') {
    return isImg ? { src: raw } : { text: raw };
  }
  return {
    ...(raw.text !== undefined ? { text: raw.text } : {}),
    ...(raw.href !== undefined ? { href: raw.href } : {}),
    ...(raw.src !== undefined ? { src: raw.src } : {}),
  };
}

function compactOverrideEntry(entry: CmsOverrideEntry): CmsOverrideValue | null {
  const clean: CmsOverrideEntry = {};
  if (entry.text !== undefined) clean.text = entry.text;
  if (entry.href !== undefined && entry.href.trim() !== '') clean.href = entry.href.trim();
  if (entry.src !== undefined && entry.src.trim() !== '') clean.src = entry.src.trim();

  const keys = Object.keys(clean);
  if (keys.length === 0) return null;
  if (keys.length === 1 && clean.text !== undefined) return clean.text;
  if (keys.length === 1 && clean.src !== undefined) return clean.src;
  return clean;
}

function parseOverridesJson(contentJson?: string | null): CmsOverridesMap {
  if (!contentJson) return {};
  try {
    const parsed = JSON.parse(contentJson);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as CmsOverridesMap;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

function isEditorUi(el: HTMLElement | null): boolean {
  return !el || !!el.closest(EDITOR_UI_SELECTOR);
}

function getOverrideScope(el: HTMLElement): CmsOverrideScope {
  if (el.closest(GLOBAL_SCOPE_SELECTOR)) {
    return 'GLOBAL';
  }
  return 'PAGE';
}

function hasDirectTextContent(el: HTMLElement): boolean {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isInteractiveContainer(el: HTMLElement): boolean {
  const tag = el.tagName.toLowerCase();
  return tag === 'a' || tag === 'button';
}

function getNonDecorativeElementChildren(el: HTMLElement): HTMLElement[] {
  return Array.from(el.children).filter((child) => {
    const t = child.tagName.toLowerCase();
    if (t === 'svg' || t === 'path' || t === 'br' || t === 'hr') return false;
    if (child.getAttribute('aria-hidden') === 'true' && !(child.textContent || '').trim()) {
      return false;
    }
    return true;
  }) as HTMLElement[];
}

function isSimpleButtonOrLink(el: HTMLElement): boolean {
  if (!isInteractiveContainer(el)) return false;
  if (el.querySelector('img, h1, h2, h3, h4, h5, h6, p, ul, ol, dl')) return false;
  const nonIconChildren = getNonDecorativeElementChildren(el);
  if (nonIconChildren.length === 0) return true;
  if (nonIconChildren.length === 1) {
    const only = nonIconChildren[0];
    const nested = getNonDecorativeElementChildren(only);
    return nested.length === 0;
  }
  return false;
}

/**
 * Tìm node con chứa chữ thực sự để sửa text mà KHÔNG làm mất icon <svg> bên trong <button>/<a>.
 */
function findTextEditHost(el: HTMLElement): HTMLElement {
  const nonIconChildren = getNonDecorativeElementChildren(el);
  if (
    isInteractiveContainer(el) &&
    !hasDirectTextContent(el) &&
    nonIconChildren.length === 1 &&
    !nonIconChildren[0].querySelector('svg, img')
  ) {
    return nonIconChildren[0];
  }
  return el;
}

function readSafeElementText(el: HTMLElement): string {
  const host = findTextEditHost(el);
  if (host.children.length === 0) {
    return (host.textContent || '').trim();
  }
  if (!host.querySelector('svg, img') && !hasDirectTextContent(host)) {
    return (host.textContent || '').trim();
  }
  const parts: string[] = [];
  for (const node of Array.from(host.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) parts.push(txt);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const childEl = node as HTMLElement;
      const t = childEl.tagName.toLowerCase();
      if (t === 'br') {
        parts.push('\n');
      } else if (t !== 'svg' && t !== 'img' && childEl.getAttribute('aria-hidden') !== 'true') {
        const txt = (childEl.textContent || '').trim();
        if (txt) parts.push(txt);
      }
    }
  }
  return parts
    .join(' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function writeSafeElementText(el: HTMLElement, value: string): void {
  const host = findTextEditHost(el);

  if (host.dataset['cmsOrigText'] === undefined) {
    host.dataset['cmsOrigText'] = readSafeElementText(el);
  }

  // Trường hợp đơn giản nhất: không có thẻ con nào -> gán thẳng
  if (host.children.length === 0) {
    host.textContent = value;
    return;
  }

  // Nếu có <br> và không có <svg>/<img> -> giữ xuống dòng bằng <br>
  const hasOnlyBr = Array.from(host.children).every((c) => c.tagName.toLowerCase() === 'br');
  if (hasOnlyBr) {
    host.innerHTML = '';
    const lines = value.split('\n');
    lines.forEach((line, index) => {
      if (index > 0) host.appendChild(document.createElement('br'));
      host.appendChild(document.createTextNode(line));
    });
    return;
  }

  // Nếu có <svg> hoặc thẻ con đặc biệt -> chỉ thay thế Text Node trực tiếp, giữ nguyên <svg>
  const textNodes = Array.from(host.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
  const nonEmptyTextNodes = textNodes.filter((n) => (n.textContent || '').trim().length > 0);
  if (nonEmptyTextNodes.length > 0) {
    nonEmptyTextNodes[0].textContent = value;
    for (let i = 1; i < nonEmptyTextNodes.length; i++) {
      nonEmptyTextNodes[i].textContent = '';
    }
    return;
  }

  // Nếu có 1 thẻ con non-icon (ví dụ <span> trong <button><span>Chữ</span><svg/></button>)
  const nonIconChildren = getNonDecorativeElementChildren(host);
  if (nonIconChildren.length === 1 && !nonIconChildren[0].querySelector('svg, img')) {
    nonIconChildren[0].textContent = value;
    return;
  }

  // Fallback cuối: chèn text node ở đầu mà không xóa <svg>
  if (host.querySelector('svg, img')) {
    const firstNonEmpty = Array.from(host.childNodes).find(
      (n) => n.nodeType === Node.TEXT_NODE,
    );
    if (firstNonEmpty) {
      firstNonEmpty.textContent = value;
    } else {
      host.insertBefore(document.createTextNode(value), host.firstChild);
    }
    return;
  }

  host.textContent = value;
}

export function getElementKey(el: HTMLElement): string | null {
  if (isEditorUi(el)) return null;

  const header = getHeaderRegion(el);
  const explicitKey = el.getAttribute('data-cms-key');
  if (explicitKey) {
    return header ? `${header.key}::KEY::${explicitKey}` : `KEY::${explicitKey}`;
  }
  // Header edits require a declared functional identity. Never create a new
  // ordinal key for dynamic account/search content or an unnamed menu item.
  if (header) return null;

  const sectionEl = el.closest('[data-section-key]') as HTMLElement | null;
  let secKey = sectionEl?.getAttribute('data-section-key') || '';
  let scopeRoot: HTMLElement | null = sectionEl;

  if (!secKey) {
    const footerEl = el.closest('app-widget-footer') as HTMLElement | null;
    if (footerEl) {
      secKey = 'GLOBAL_FOOTER';
      scopeRoot = footerEl;
    } else {
      secKey = 'PAGE';
      scopeRoot = document.body;
    }
  }

  if (!scopeRoot) return null;
  const tag = el.tagName.toLowerCase();
  const sameTagList = Array.from(scopeRoot.querySelectorAll(tag)).filter(
    (node) => !isEditorUi(node as HTMLElement),
  );
  const idx = sameTagList.indexOf(el);
  if (idx < 0) return null;
  return `${secKey}::${tag}:${idx}`;
}

export function findElementByKey(key: string): HTMLElement | null {
  return findElementsByKey(key)[0] ?? null;
}

export function findElementsByKey(key: string): HTMLElement[] {
  if (key.startsWith('GLOBAL_HEADER::')) {
    const alias = LEGACY_LANDING_HEADER_KEYS[key];
    return alias ? findElementsByKey(`LANDING_HEADER::KEY::${alias}`) : [];
  }
  // Only explicitly named elements within the same header region may synchronize.
  for (const [region, selector] of Object.entries(HEADER_REGIONS)) {
    const prefix = `${region}::KEY::`;
    if (!key.startsWith(prefix)) continue;
    const explicit = key.slice(prefix.length);
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).flatMap((root) =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-cms-key]'))
        .filter((el) => el.getAttribute('data-cms-key') === explicit),
    ).filter((el) => !isEditorUi(el));
  }
  const el = findPositionalOrExplicitElement(key);
  return el && !isEditorUi(el) ? [el] : [];
}

function findPositionalOrExplicitElement(key: string): HTMLElement | null {
  if (!key) return null;
  if (key.startsWith('KEY::')) {
    const explicit = key.slice(5);
    // Unqualified keys must never select a different header variant.
    return Array.from(document.querySelectorAll<HTMLElement>('[data-cms-key]'))
      .find((el) => el.getAttribute('data-cms-key') === explicit &&
        !getHeaderRegion(el) && !isEditorUi(el)) ?? null;
  }

  const [secKey, rest] = key.split('::');
  if (!rest) return null;
  const [tag, idxStr] = rest.split(':');
  const idx = Number(idxStr);
  if (!/^[a-z][a-z0-9-]*$/.test(tag) || !Number.isInteger(idx) || idx < 0) return null;

  let scope: HTMLElement | null = null;
  if (secKey === 'PAGE') {
    scope = document.body;
  } else if (secKey === 'LANDING_HEADER' || secKey === 'STOREFRONT_HEADER') {
    scope = document.querySelector(HEADER_REGIONS[secKey]);
  } else if (secKey === 'GLOBAL_FOOTER') {
    scope = document.querySelector('app-widget-footer') as HTMLElement | null;
  } else {
    scope = Array.from(document.querySelectorAll<HTMLElement>('[data-section-key]'))
      .find((el) => el.getAttribute('data-section-key') === secKey) ?? null;
  }

  if (!scope) return null;
  const sameTagList = Array.from(scope.querySelectorAll(tag)).filter(
    (node) => !isEditorUi(node as HTMLElement),
  );
  return (sameTagList[idx] as HTMLElement | undefined) ?? null;
}

function applySingleEntryToElement(el: HTMLElement, rawVal: CmsOverrideValue): void {
  const isImg = el.tagName.toLowerCase() === 'img';
  const entry = normalizeOverrideEntry(rawVal, isImg);

  if (isImg) {
    const img = el as HTMLImageElement;
    if (img.dataset['cmsOrigSrc'] === undefined) {
      img.dataset['cmsOrigSrc'] = img.getAttribute('src') || '';
    }
    if (entry.src) {
      img.src = resolveBackendUrl(entry.src);
      img.style.display = '';
      img.style.visibility = '';
      img.style.opacity = '';
    }
    return;
  }

  if (entry.text !== undefined) {
    writeSafeElementText(el, entry.text);
  }

  if (entry.href !== undefined) {
    const safeHref = sanitizeCmsHref(entry.href);
    if (el.dataset['cmsOrigHref'] === undefined) {
      el.dataset['cmsOrigHref'] = el.getAttribute('href') || '';
    }
    if (safeHref) {
      el.dataset['cmsHref'] = safeHref;
      if (el.tagName.toLowerCase() === 'a') {
        el.setAttribute('href', safeHref);
      }
    } else {
      delete el.dataset['cmsHref'];
      if (el.tagName.toLowerCase() === 'a' && el.dataset['cmsOrigHref'] !== undefined) {
        el.setAttribute('href', el.dataset['cmsOrigHref']);
      }
    }
  }
}

function restoreElementOriginal(el: HTMLElement): void {
  if (el.tagName.toLowerCase() === 'img') {
    const img = el as HTMLImageElement;
    if (img.dataset['cmsOrigSrc'] !== undefined) {
      img.setAttribute('src', img.dataset['cmsOrigSrc']);
    }
    return;
  }

  const host = findTextEditHost(el);
  if (host.dataset['cmsOrigText'] !== undefined) {
    writeSafeElementText(el, host.dataset['cmsOrigText']);
  }

  if (el.dataset['cmsOrigHref'] !== undefined) {
    delete el.dataset['cmsHref'];
    if (el.tagName.toLowerCase() === 'a') {
      el.setAttribute('href', el.dataset['cmsOrigHref']);
    }
  }
}

export function applyOverridesToDom(overrides: CmsOverridesMap): void {
  // Explicit, region-qualified edits take precedence over retained legacy entries,
  // regardless of JSON property order. Never delete saved CMS content here.
  const entries = Object.entries(overrides).sort(([a], [b]) =>
    Number(!a.startsWith('GLOBAL_HEADER::')) - Number(!b.startsWith('GLOBAL_HEADER::')),
  );
  for (const [key, val] of entries) {
    if (val == null) continue;
    for (const el of findElementsByKey(key)) applySingleEntryToElement(el, val);
  }
}

export async function loadAndApplyPageOverrides(
  http: HttpClient,
  pageGroup: string,
  canApply?: () => boolean,
): Promise<CmsOverridesMap> {
  const routeUrl = window.location.href;
  const isCurrentRoute = canApply ?? (() => window.location.href === routeUrl);
  try {
    const pageCode = `CMS_OVERRIDES_${pageGroup.toUpperCase()}`;
    const res = await firstValueFrom(
      http.get<{ success: boolean; data?: { contentJson?: string } | null }>(
        `${API_V1_URL}/cms/public/pages/${pageCode}`,
      ),
    );
    const parsed = parseOverridesJson(res?.success ? res.data?.contentJson : null);
    if (Object.keys(parsed).length > 0) {
      const apply = () => { if (isCurrentRoute()) applyOverridesToDom(parsed); };
      setTimeout(apply, 150);
      setTimeout(apply, 500);
    }
    return parsed;
  } catch {
    return {};
  }
}

function isPreviewContext(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname || '';
  if (path.startsWith('/admin') || path.startsWith('/staff')) return false;
  if (window.location.search.includes('cmsPreview=1')) {
    try {
      sessionStorage.setItem(PREVIEW_SESSION_KEY, '1');
    } catch {
      // ignore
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

/**
 * Engine CMS trực tiếp kiểu Odoo Website Builder (No-Iframe):
 * - Áp dụng CMS_OVERRIDES_GLOBAL (Header/Footer) + CMS_OVERRIDES_<PAGE> cho mọi trang khách hàng.
 * - Khi Admin bật Chỉnh sửa: cho phép sửa MỌI chữ, nút bấm (<button>), liên kết (<a> + href) và hình ảnh (<img>)
 *   ngay trên trang thật mà không phá vỡ icon <svg> hay cần iframe.
 */
@Injectable({ providedIn: 'root' })
export class CmsLiveEditorService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly cmsAdmin = inject(CmsAdminService);

  readonly currentPath = signal<string>('/');
  readonly currentPageGroup = signal<string>('LANDING');
  readonly isEditMode = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly statusMessage = signal<string>('');

  readonly savedGlobalOverrides = signal<CmsOverridesMap>({});
  readonly draftGlobalOverrides = signal<CmsOverridesMap>({});
  readonly savedPageOverrides = signal<CmsOverridesMap>({});
  readonly draftPageOverrides = signal<CmsOverridesMap>({});

  readonly selectedTarget = signal<CmsSelectedTarget | null>(null);
  readonly mediaPickerOpen = signal<boolean>(false);
  readonly mediaPickerUrl = signal<string>('');

  readonly isGlobalDirty = computed(
    () => JSON.stringify(this.draftGlobalOverrides()) !== JSON.stringify(this.savedGlobalOverrides()),
  );

  readonly isPageDirty = computed(
    () => JSON.stringify(this.draftPageOverrides()) !== JSON.stringify(this.savedPageOverrides()),
  );

  readonly hasUnsavedChanges = computed(() => this.isGlobalDirty() || this.isPageDirty());

  readonly dirtyCount = computed(() => {
    const countDiff = (a: CmsOverridesMap, b: CmsOverridesMap): number => {
      const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
      let diff = 0;
      for (const k of allKeys) {
        if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) diff++;
      }
      return diff;
    };
    return (
      countDiff(this.draftGlobalOverrides(), this.savedGlobalOverrides()) +
      countDiff(this.draftPageOverrides(), this.savedPageOverrides())
    );
  });

  readonly activeOverrideList = computed<CmsOverrideListItem[]>(() => {
    const buildItems = (map: CmsOverridesMap, scope: CmsOverrideScope): CmsOverrideListItem[] =>
      Object.entries(map).map(([key, raw]) => {
        const isImg = key.includes('::img:');
        const entry = normalizeOverrideEntry(raw, isImg);
        const tagMatch = key.match(/::([a-z0-9]+):/i);
        const tag = (tagMatch?.[1] || '').toLowerCase();
        const label = TAG_LABELS[tag] || 'Phần tử';
        const preview = entry.text || entry.href || entry.src || key;
        return {
          key,
          scope,
          label,
          preview,
          hasText: entry.text !== undefined,
          hasHref: entry.href !== undefined,
          hasSrc: entry.src !== undefined,
        };
      });

    return [
      ...buildItems(this.draftGlobalOverrides(), 'GLOBAL'),
      ...buildItems(this.draftPageOverrides(), 'PAGE'),
    ];
  });

  private initialized = false;
  private overrideLoadVersion = 0;
  private hoveredEl: HTMLElement | null = null;
  private inlineEditingEl: HTMLElement | null = null;
  private inlineEditingHost: HTMLElement | null = null;
  private hoverBadgeEl: HTMLDivElement | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | null = null;

  init(destroyRef: DestroyRef): void {
    if (typeof window === 'undefined' || this.initialized) return;
    this.initialized = true;

    const handleRouteChange = () => {
      const browserPath = window.location.pathname || '/';
      const path = resolveCmsEditorPagePath(browserPath, this.router.url);
      this.currentPath.set(path);

      const isAdminEditorRoute = browserPath.replace(/\/+$/, '') === '/admin/cms/live-editor';
      if (
        (browserPath.startsWith('/admin') && !isAdminEditorRoute) ||
        browserPath.startsWith('/staff') ||
        browserPath.startsWith('/pos')
      ) {
        this.overrideLoadVersion++;
        if (this.isEditMode()) {
          this.setEditMode(false);
        }
        return;
      }

      const pageGroup = resolvePageGroupFromPath(path);
      this.currentPageGroup.set(pageGroup);
      this.clearSelection();
      void this.loadOverridesForCurrentRoute(pageGroup);
    };

    const navSub = this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        const isAdminEditorRoute =
          window.location.pathname.replace(/\/+$/, '') === '/admin/cms/live-editor';
        const previewPath = resolveCmsEditorNavigationPath(event.url);
        if (isAdminEditorRoute && previewPath !== null) {
          const targetUrl = this.router.parseUrl(event.url);
          void this.router.navigate(['/admin/cms/live-editor'], {
            queryParams: { ...targetUrl.queryParams, page: previewPath },
          });
        }
      } else if (event instanceof NavigationEnd) {
        handleRouteChange();
      }
    });

    // Capture listeners cho cả Live Mode (xử lý data-cms-href) và Edit Mode (chặn click + chọn phần tử)
    const onMouseMove = (event: MouseEvent) => this.handleMouseMove(event);
    const onPointerDown = (event: Event) => this.handlePointerDown(event);
    const onClick = (event: MouseEvent) => this.handleClick(event);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.isEditMode()) {
        if (this.inlineEditingHost) {
          this.inlineEditingHost.blur();
        } else {
          this.clearSelection();
        }
      }
    };

    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);

    handleRouteChange();

    destroyRef.onDestroy(() => {
      this.overrideLoadVersion++;
      navSub.unsubscribe();
      this.setEditMode(false);
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      this.removeHoverBadge();
    });
  }

  async loadOverridesForCurrentRoute(pageGroup: string): Promise<void> {
    const version = ++this.overrideLoadVersion;
    const isCurrentRoute = () => version === this.overrideLoadVersion;
    const [globalData, pageData] = await Promise.all([
      loadAndApplyPageOverrides(this.http, 'GLOBAL', isCurrentRoute),
      loadAndApplyPageOverrides(this.http, pageGroup, isCurrentRoute),
    ]);

    if (!isCurrentRoute()) return;
    this.savedGlobalOverrides.set({ ...globalData });
    this.draftGlobalOverrides.set({ ...globalData });
    this.savedPageOverrides.set({ ...pageData });
    this.draftPageOverrides.set({ ...pageData });
  }

  setEditMode(enabled: boolean): void {
    if (this.isEditMode() === enabled) return;
    this.isEditMode.set(enabled);
    this.ensureEditModeStyles(enabled);
    if (!enabled) {
      this.stopInlineEditing();
      this.clearHover();
      this.clearSelection();
      this.mediaPickerOpen.set(false);
    }
  }

  toggleEditMode(): void {
    this.setEditMode(!this.isEditMode());
  }

  clearSelection(): void {
    this.stopInlineEditing();
    const prev = this.selectedTarget();
    if (prev?.el) {
      prev.el.classList.remove('cms-odoo-selected');
    }
    this.selectedTarget.set(null);
  }

  openMediaPickerForSelected(): void {
    const sel = this.selectedTarget();
    if (!sel || sel.kind !== 'img') return;
    this.mediaPickerUrl.set(sel.src);
    this.mediaPickerOpen.set(true);
  }

  closeMediaPicker(): void {
    this.mediaPickerOpen.set(false);
  }

  updateSelectedText(newText: string): void {
    const sel = this.selectedTarget();
    if (!sel || sel.kind !== 'text') return;

    for (const el of findElementsByKey(sel.key)) writeSafeElementText(el, newText);
    this.patchOverride(sel.scope, sel.key, false, (entry) => ({
      ...entry,
      text: newText,
    }));
    this.selectedTarget.set({ ...sel, text: newText });
  }

  updateSelectedHref(rawHref: string): void {
    const sel = this.selectedTarget();
    if (!sel || !sel.canEditHref) return;

    const targetEl = sel.linkEl || sel.el;
    const targetKey = sel.linkKey || sel.key;
    const targetScope = sel.linkScope;
    const safeHref = sanitizeCmsHref(rawHref);

    if (targetEl.dataset['cmsOrigHref'] === undefined) {
      targetEl.dataset['cmsOrigHref'] = targetEl.getAttribute('href') || '';
    }

    if (safeHref) {
      targetEl.dataset['cmsHref'] = safeHref;
      if (targetEl.tagName.toLowerCase() === 'a') {
        targetEl.setAttribute('href', safeHref);
      }
    } else {
      delete targetEl.dataset['cmsHref'];
      if (targetEl.tagName.toLowerCase() === 'a') {
        targetEl.setAttribute('href', targetEl.dataset['cmsOrigHref'] || '');
      }
    }

    this.patchOverride(targetScope, targetKey, false, (entry) => ({
      ...entry,
      href: safeHref || undefined,
    }));
    for (const el of findElementsByKey(targetKey)) {
      if (el !== targetEl) applySingleEntryToElement(el, { href: safeHref });
    }
    this.selectedTarget.set({ ...sel, href: rawHref });
  }

  updateSelectedImage(newSrc: string): void {
    const sel = this.selectedTarget();
    if (!sel || sel.kind !== 'img') return;

    const cleanSrc = (newSrc || '').trim();
    const img = sel.el as HTMLImageElement;
    if (img.dataset['cmsOrigSrc'] === undefined) {
      img.dataset['cmsOrigSrc'] = img.getAttribute('src') || '';
    }
    if (cleanSrc) {
      img.src = resolveBackendUrl(cleanSrc);
    }

    this.patchOverride(sel.scope, sel.key, true, (entry) => ({
      ...entry,
      src: cleanSrc || undefined,
    }));
    this.selectedTarget.set({ ...sel, src: cleanSrc });
    this.mediaPickerOpen.set(false);
  }

  resetSelectedToDefault(): void {
    const sel = this.selectedTarget();
    if (!sel) return;
    this.resetOverride(sel.scope, sel.key);
    if (sel.linkKey && sel.linkKey !== sel.key) {
      this.resetOverride(sel.linkScope, sel.linkKey);
    }
    this.selectElement(sel.el, sel.kind, false);
    this.flashStatus('Đã khôi phục về nội dung gốc (bấm Lưu để xuất bản).');
  }

  resetOverride(scope: CmsOverrideScope, key: string): void {
    const elements = findElementsByKey(key);
    for (const el of elements) restoreElementOriginal(el);
    const targetSig = scope === 'GLOBAL' ? this.draftGlobalOverrides : this.draftPageOverrides;
    targetSig.update((prev) => {
      const next = { ...prev };
      delete next[key];
      // A retained positional alias must not resurrect the same edit after reset.
      for (const alias of Object.keys(next)) {
        if (alias.startsWith('GLOBAL_HEADER::') &&
            findElementsByKey(alias).some((el) => elements.includes(el))) delete next[alias];
      }
      return next;
    });
  }

  resetAllForCurrentPage(): void {
    for (const key of Object.keys(this.draftPageOverrides())) {
      for (const el of findElementsByKey(key)) restoreElementOriginal(el);
    }
    this.draftPageOverrides.set({});
    this.clearSelection();
    this.flashStatus('Đã đặt lại toàn bộ tùy chỉnh trên trang này. Bấm Lưu để áp dụng.');
  }

  discardDrafts(): void {
    this.stopInlineEditing();
    const restoreMap = (draft: CmsOverridesMap, saved: CmsOverridesMap) => {
      const allKeys = new Set([...Object.keys(draft), ...Object.keys(saved)]);
      for (const k of allKeys) {
        for (const el of findElementsByKey(k)) restoreElementOriginal(el);
      }
      applyOverridesToDom(saved);
    };

    restoreMap(this.draftGlobalOverrides(), this.savedGlobalOverrides());
    restoreMap(this.draftPageOverrides(), this.savedPageOverrides());
    this.draftGlobalOverrides.set({ ...this.savedGlobalOverrides() });
    this.draftPageOverrides.set({ ...this.savedPageOverrides() });
    this.clearSelection();
    this.flashStatus('Đã hoàn tác về bản đang xuất bản.');
  }

  async publishChanges(): Promise<boolean> {
    if (this.isSaving() || !this.hasUnsavedChanges()) return false;
    this.stopInlineEditing();
    this.isSaving.set(true);
    try {
      if (this.isGlobalDirty()) {
        await firstValueFrom(
          this.cmsAdmin.saveStaticPage({
            pageCode: 'CMS_OVERRIDES_GLOBAL',
            title: 'Nội dung dùng chung (Header / Footer)',
            summary: 'Chỉnh sửa trực tiếp bằng trình Odoo CMS.',
            contentJson: JSON.stringify(this.draftGlobalOverrides(), null, 2),
            isActive: true,
          }),
        );
        this.savedGlobalOverrides.set({ ...this.draftGlobalOverrides() });
      }

      if (this.isPageDirty()) {
        const grp = this.currentPageGroup().toUpperCase();
        await firstValueFrom(
          this.cmsAdmin.saveStaticPage({
            pageCode: `CMS_OVERRIDES_${grp}`,
            title: `Nội dung tùy chỉnh trang ${grp}`,
            summary: 'Chỉnh sửa trực tiếp bằng trình Odoo CMS.',
            contentJson: JSON.stringify(this.draftPageOverrides(), null, 2),
            isActive: true,
          }),
        );
        this.savedPageOverrides.set({ ...this.draftPageOverrides() });
      }

      this.flashStatus('Đã lưu & xuất bản trực tiếp lên Website!');
      return true;
    } catch (err: any) {
      const msg = err?.error?.message || 'Không thể lưu thay đổi CMS (kiểm tra quyền đăng nhập).';
      this.flashStatus(msg);
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  focusOverrideKey(key: string): void {
    const el = findElementByKey(key);
    if (!el) {
      this.flashStatus('Phần tử này đang nằm ở slide/trạng thái khác của trang.');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const kind: 'img' | 'text' = el.tagName.toLowerCase() === 'img' ? 'img' : 'text';
    this.selectElement(el, kind, false);
  }

  // ----------------- Private DOM Interaction Handlers -----------------

  private patchOverride(
    scope: CmsOverrideScope,
    key: string,
    isImg: boolean,
    updater: (entry: CmsOverrideEntry) => CmsOverrideEntry,
  ): void {
    const sig = scope === 'GLOBAL' ? this.draftGlobalOverrides : this.draftPageOverrides;
    sig.update((prev) => {
      const current = normalizeOverrideEntry(prev[key], isImg);
      const updated = updater(current);
      const compacted = compactOverrideEntry(updated);
      const next = { ...prev };
      if (compacted === null) {
        delete next[key];
      } else {
        next[key] = compacted;
      }
      return next;
    });
  }

  private flashStatus(msg: string): void {
    this.statusMessage.set(msg);
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => this.statusMessage.set(''), 4000);
  }

  private isVisibleInStack(el: HTMLElement): boolean {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  private isEditableTextEl(el: HTMLElement | null): el is HTMLElement {
    if (!el || isEditorUi(el)) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'img' || tag === 'svg' || tag === 'path' || tag === 'video') return false;
    if (tag === 'div') {
      if (!hasDirectTextContent(el)) return false;
    } else if (el.querySelector('img') && !isSimpleButtonOrLink(el)) {
      return false;
    }
    if (readSafeElementText(el).length === 0) return false;
    return !!getElementKey(el);
  }

  private resolveTarget(
    raw: HTMLElement | null,
    clientX: number,
    clientY: number,
  ): { kind: 'img' | 'text'; el: HTMLElement } | null {
    if (!raw || isEditorUi(raw)) return null;

    // 1. Click trực tiếp vào <img>
    const directImg = raw.closest('img') as HTMLElement | null;
    if (directImg && !isEditorUi(directImg) && getElementKey(directImg)) {
      return { kind: 'img', el: directImg };
    }

    // 2. Click vào nút / liên kết đơn giản (kể cả bấm trúng <svg> hay <span> bên trong nút) -> chọn nguyên <a>/<button>
    const closestInteractive = raw.closest('a, button') as HTMLElement | null;
    if (
      closestInteractive &&
      !isEditorUi(closestInteractive) &&
      isSimpleButtonOrLink(closestInteractive) &&
      this.isEditableTextEl(closestInteractive)
    ) {
      return { kind: 'text', el: closestInteractive };
    }

    // 3. Click vào phần tử chữ lá
    const textEl = raw.closest(EDITABLE_TEXT_SELECTOR) as HTMLElement | null;
    if (this.isEditableTextEl(textEl)) {
      return { kind: 'text', el: textEl };
    }

    // 4. Quét xuyên lớp tại tọa độ chuột (phòng trường hợp overlay phủ lên ảnh/chữ)
    const stack = document.elementsFromPoint(clientX, clientY) as HTMLElement[];
    for (const node of stack) {
      if (isEditorUi(node) || !this.isVisibleInStack(node)) continue;
      if (node.tagName.toLowerCase() === 'img' && getElementKey(node)) {
        return { kind: 'img', el: node };
      }
      const interactive = node.closest('a, button') as HTMLElement | null;
      if (
        interactive &&
        !isEditorUi(interactive) &&
        isSimpleButtonOrLink(interactive) &&
        this.isEditableTextEl(interactive) &&
        this.isVisibleInStack(interactive)
      ) {
        return { kind: 'text', el: interactive };
      }
      const nestedText = node.closest(EDITABLE_TEXT_SELECTOR) as HTMLElement | null;
      if (this.isEditableTextEl(nestedText) && this.isVisibleInStack(nestedText)) {
        return { kind: 'text', el: nestedText };
      }
    }

    return null;
  }

  private handleMouseMove(event: MouseEvent): void {
    if (!this.isEditMode()) return;
    const raw = event.target as HTMLElement | null;
    if (isEditorUi(raw)) {
      this.clearHover();
      return;
    }

    const resolved = this.resolveTarget(raw, event.clientX, event.clientY);
    if (!resolved || resolved.el === this.inlineEditingEl) {
      this.clearHover();
      return;
    }

    if (this.hoveredEl !== resolved.el) {
      this.clearHover();
      this.hoveredEl = resolved.el;
      const scope = getOverrideScope(resolved.el);
      this.hoveredEl.classList.add('cms-odoo-hover');
      if (scope === 'GLOBAL') {
        this.hoveredEl.classList.add('cms-odoo-hover-global');
      }
      this.showHoverBadge(resolved.el, scope);
    }
  }

  private handlePointerDown(event: Event): void {
    if (!this.isEditMode()) return;
    const raw = event.target as HTMLElement | null;
    if (isEditorUi(raw)) return;
    if (
      this.inlineEditingHost &&
      raw &&
      (raw === this.inlineEditingHost || this.inlineEditingHost.contains(raw))
    ) {
      return;
    }
    if (raw?.closest('a, button')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  private handleClick(event: MouseEvent): void {
    const raw = event.target as HTMLElement | null;

    // 1. LIVE MODE (không bật Edit Mode): xử lý link/button đã được đổi đường dẫn bằng CMS (data-cms-href)
    if (!this.isEditMode()) {
      const isAdminEditorRoute =
        window.location.pathname.replace(/\/+$/, '') === '/admin/cms/live-editor';
      const internalLink = raw?.closest('a[href]') as HTMLAnchorElement | null;
      const previewPath =
        isAdminEditorRoute && internalLink
          ? resolveCmsEditorNavigationPath(internalLink.getAttribute('href') || '')
          : null;
      if (internalLink && previewPath !== null && !isEditorUi(internalLink)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        void this.router.navigate(['/admin/cms/live-editor'], {
          queryParams: { page: previewPath },
        });
        return;
      }

      const overrideLink = raw?.closest('[data-cms-href]') as HTMLElement | null;
      if (overrideLink && !isEditorUi(overrideLink)) {
        const href = sanitizeCmsHref(overrideLink.dataset['cmsHref'] || '');
        if (href) {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          this.navigateLiveHref(href);
        }
      }
      return;
    }

    // 2. EDIT MODE: bỏ qua click bên trong thanh công cụ Odoo / Drawer / Modal Media
    if (isEditorUi(raw)) return;

    // Đang gõ trực tiếp bên trong phần tử đã bật contenteditable -> giữ nguyên con trỏ gõ
    if (
      this.inlineEditingHost &&
      raw &&
      (raw === this.inlineEditingHost || this.inlineEditingHost.contains(raw))
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // CHẶN MỌI hành vi điều hướng / bấm nút thật khi đang sửa trang
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const resolved = this.resolveTarget(raw, event.clientX, event.clientY);
    if (!resolved) return;

    this.selectElement(resolved.el, resolved.kind, resolved.kind === 'text');
    if (resolved.kind === 'img') {
      this.openMediaPickerForSelected();
    }
  }

  private selectElement(el: HTMLElement, kind: 'text' | 'img', startInline: boolean): void {
    const key = getElementKey(el);
    if (!key) return;

    this.stopInlineEditing();
    const prev = this.selectedTarget();
    if (prev?.el && prev.el !== el) {
      prev.el.classList.remove('cms-odoo-selected');
    }

    this.clearHover();
    el.classList.add('cms-odoo-selected');

    const scope = getOverrideScope(el);
    const tag = el.tagName.toLowerCase();
    const tagLabel = TAG_LABELS[tag] || tag.toUpperCase();

    const linkEl = isInteractiveContainer(el)
      ? el
      : (el.closest('a, button') as HTMLElement | null);
    const linkKey = linkEl ? getElementKey(linkEl) : null;
    const linkScope = linkEl ? getOverrideScope(linkEl) : scope;
    const canEditHref = kind === 'text' && !!linkEl && !!linkKey;

    const host = findTextEditHost(el);
    const currentText = kind === 'text' ? readSafeElementText(el) : '';
    const originalText = host.dataset['cmsOrigText'] ?? currentText;

    const currentHref = linkEl
      ? linkEl.dataset['cmsHref'] ?? linkEl.getAttribute('href') ?? ''
      : '';
    const originalHref = linkEl ? linkEl.dataset['cmsOrigHref'] ?? linkEl.getAttribute('href') ?? '' : '';

    const currentSrc = kind === 'img' ? el.getAttribute('src') || '' : '';
    const originalSrc = kind === 'img' ? el.dataset['cmsOrigSrc'] ?? currentSrc : '';

    this.selectedTarget.set({
      key,
      scope,
      kind,
      tag,
      tagLabel,
      el,
      linkEl,
      linkKey,
      linkScope,
      text: currentText,
      originalText,
      href: currentHref,
      originalHref,
      src: currentSrc,
      originalSrc,
      canEditHref,
    });

    if (startInline && kind === 'text') {
      this.startInlineEditing(el);
    }
  }

  private startInlineEditing(el: HTMLElement): void {
    const host = findTextEditHost(el);
    // Nếu thẻ chứa <svg> phức tạp không tách span riêng -> ưu tiên sửa qua ô nhập Inspector (tránh xóa nhầm <svg> bằng Backspace)
    if (host.querySelector('svg, img')) return;

    if (host.dataset['cmsOrigText'] === undefined) {
      host.dataset['cmsOrigText'] = readSafeElementText(el);
    }

    this.inlineEditingEl = el;
    this.inlineEditingHost = host;
    host.setAttribute('contenteditable', 'true');
    host.classList.add('cms-odoo-inline-editing');

    const onInput = () => {
      const sel = this.selectedTarget();
      if (!sel || sel.el !== el) return;
      const liveText = (host.innerText || host.textContent || '').replace(/\r/g, '').trim();
      this.patchOverride(sel.scope, sel.key, false, (entry) => ({
        ...entry,
        text: liveText,
      }));
      for (const peer of findElementsByKey(sel.key)) {
        if (peer !== el) writeSafeElementText(peer, liveText);
      }
      this.selectedTarget.set({ ...sel, text: liveText });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
        e.preventDefault();
        host.blur();
      }
    };

    const onBlur = () => {
      host.removeEventListener('input', onInput);
      host.removeEventListener('keydown', onKeyDown);
      host.removeEventListener('blur', onBlur);
      this.stopInlineEditing();
    };

    host.addEventListener('input', onInput);
    host.addEventListener('keydown', onKeyDown);
    host.addEventListener('blur', onBlur);
    requestAnimationFrame(() => host.focus());
  }

  private stopInlineEditing(): void {
    if (this.inlineEditingHost) {
      this.inlineEditingHost.removeAttribute('contenteditable');
      this.inlineEditingHost.classList.remove('cms-odoo-inline-editing');
    }
    this.inlineEditingEl = null;
    this.inlineEditingHost = null;
  }

  private navigateLiveHref(href: string): void {
    if (href.startsWith('#')) {
      const target = document.querySelector(href);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.location.hash = href;
      }
      return;
    }
    if (href.startsWith('/')) {
      void this.router.navigateByUrl(href);
      return;
    }
    if (/^(mailto|tel):/i.test(href)) {
      window.location.href = href;
      return;
    }
    window.open(href, '_blank', 'noopener,noreferrer');
  }

  private clearHover(): void {
    if (this.hoveredEl) {
      this.hoveredEl.classList.remove('cms-odoo-hover', 'cms-odoo-hover-global');
      this.hoveredEl = null;
    }
    if (this.hoverBadgeEl) {
      this.hoverBadgeEl.style.display = 'none';
    }
  }

  private showHoverBadge(el: HTMLElement, scope: CmsOverrideScope): void {
    if (!this.hoverBadgeEl) {
      this.hoverBadgeEl = document.createElement('div');
      this.hoverBadgeEl.id = 'cms-odoo-hover-badge';
      this.hoverBadgeEl.setAttribute('data-cms-editor-ui', 'badge');
      document.body.appendChild(this.hoverBadgeEl);
    }
    const tag = el.tagName.toLowerCase();
    const label = TAG_LABELS[tag] || tag.toUpperCase();
    const scopePrefix = scope === 'GLOBAL' ? 'TOÀN WEB · ' : '';
    this.hoverBadgeEl.textContent = `${scopePrefix}${label}`;
    this.hoverBadgeEl.dataset['scope'] = scope;

    const rect = el.getBoundingClientRect();
    const top = Math.max(48, rect.top - 24);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 180));
    this.hoverBadgeEl.style.top = `${top}px`;
    this.hoverBadgeEl.style.left = `${left}px`;
    this.hoverBadgeEl.style.display = 'block';
  }

  private removeHoverBadge(): void {
    if (this.hoverBadgeEl) {
      this.hoverBadgeEl.remove();
      this.hoverBadgeEl = null;
    }
  }

  private ensureEditModeStyles(enabled: boolean): void {
    const id = 'cms-odoo-edit-style';
    let styleEl = document.getElementById(id) as HTMLStyleElement | null;
    if (enabled) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = id;
        styleEl.textContent = `
          html.cms-odoo-editing {
            --cms-odoo-bar-h: 46px;
            cursor: default;
            scroll-padding-top: 54px;
          }
          html.cms-odoo-editing body {
            padding-top: var(--cms-odoo-bar-h) !important;
          }
          html.cms-odoo-editing app-widget-header,
          html.cms-odoo-editing app-widget-landing-header {
            top: var(--cms-odoo-bar-h) !important;
          }
          html.cms-odoo-editing .v2-cinema-pin-wrapper {
            top: var(--cms-odoo-bar-h) !important;
          }
          @media (min-width: 1024px) {
            html.cms-odoo-editing .v2-cinema-stage {
              height: calc(100svh - var(--cms-odoo-bar-h)) !important;
              min-height: 574px;
            }
          }
          html.cms-odoo-editing .cms-odoo-hover {
            outline: 2px dashed #9e2a2b !important;
            outline-offset: 2px !important;
            cursor: text !important;
          }
          html.cms-odoo-editing .cms-odoo-hover-global {
            outline-color: #1e5f5b !important;
          }
          html.cms-odoo-editing .cms-odoo-selected {
            outline: 2px solid #9e2a2b !important;
            outline-offset: 2px !important;
          }
          html.cms-odoo-editing .cms-odoo-inline-editing {
            outline: 2px solid #9e2a2b !important;
            outline-offset: 2px !important;
            background-color: rgba(255, 253, 249, 0.96) !important;
            color: #2b211a !important;
            user-select: text !important;
            -webkit-user-select: text !important;
            cursor: text !important;
          }
          #cms-odoo-hover-badge {
            position: fixed;
            z-index: 9985;
            pointer-events: none;
            display: none;
            padding: 2px 7px;
            border-radius: 3px;
            background: #9e2a2b;
            color: #fffdf9;
            font-family: var(--font-ui, sans-serif);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.03em;
            white-space: nowrap;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          }
          #cms-odoo-hover-badge[data-scope="GLOBAL"] {
            background: #1e5f5b;
          }
        `;
        document.head.appendChild(styleEl);
      }
      document.documentElement.classList.add('cms-odoo-editing');
    } else {
      document.documentElement.classList.remove('cms-odoo-editing');
    }
  }
}

/**
 * Giữ tương thích ngược cho AppComponent (gọi 1 lần tại root).
 */
export function initGlobalCmsInspector(
  _http: HttpClient,
  _router: Router,
  destroyRef: DestroyRef,
): void {
  const service = inject(CmsLiveEditorService);
  service.init(destroyRef);
}

/**
 * Bridge cấp từng trang (PageLanding, PageHome) cho bản CMS cũ /landing-cms.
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
