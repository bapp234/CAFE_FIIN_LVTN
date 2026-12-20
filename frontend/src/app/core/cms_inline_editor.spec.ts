import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminAuthGuard, adminModuleGuard, adminPermissionGuard } from '../admin/core/admin_guards';
import { ADMIN_ROUTES } from '../admin/admin.routes';
import { AdminToastService } from '../admin/shared/services/admin_toast_service';
import { CmsSectionManagerTab } from '../admin/modules/cms/cms_pages/tabs/section_manager/section_manager';
import {
  CmsAdminService,
  SaveCmsStaticPageRequest,
} from '../admin/modules/cms/services/cms_admin_service';
import {
  CmsLiveEditorService,
  applyOverridesToDom,
  findElementByKey,
  getElementKey,
  loadAndApplyPageOverrides,
  resolveCmsEditorNavigationPath,
  resolveCmsEditorPagePath,
  resolvePageGroupFromPath,
} from './cms_inline_editor';

describe('CMS live editor route path', () => {
  it('opens the Admin standalone editor from the Section Manager build target', () => {
    const runtime = globalThis as typeof globalThis & { __FIIN_BUILD_TARGET__?: string };
    const previousBuildTarget = runtime.__FIIN_BUILD_TARGET__;
    runtime.__FIIN_BUILD_TARGET__ = 'admin-standalone';
    vi.stubGlobal('location', { hostname: 'localhost', origin: 'http://localhost:4300' });

    const router = { navigate: vi.fn() };
    const injector = Injector.create({
      providers: [
        { provide: CmsAdminService, useValue: {} },
        { provide: AdminToastService, useValue: {} },
        { provide: Router, useValue: router },
      ],
    });

    try {
      const sectionManager = runInInjectionContext(
        injector,
        () => new CmsSectionManagerTab(),
      );
      sectionManager.openOdooLiveEdit('/home');

      expect(router.navigate).toHaveBeenCalledWith(['/admin/cms/live-editor'], {
        queryParams: { page: '/home' },
      });
    } finally {
      if (previousBuildTarget === undefined) {
        delete runtime.__FIIN_BUILD_TARGET__;
      } else {
        runtime.__FIIN_BUILD_TARGET__ = previousBuildTarget;
      }
      vi.unstubAllGlobals();
    }
  });

  it('keeps the combined build on the existing Storefront edit route', () => {
    const runtime = globalThis as typeof globalThis & { __FIIN_BUILD_TARGET__?: string };
    const previousBuildTarget = runtime.__FIIN_BUILD_TARGET__;
    runtime.__FIIN_BUILD_TARGET__ = 'combined';
    vi.stubGlobal('location', { hostname: 'localhost', origin: 'http://localhost:4200' });

    const router = { navigate: vi.fn() };
    const injector = Injector.create({
      providers: [
        { provide: CmsAdminService, useValue: {} },
        { provide: AdminToastService, useValue: {} },
        { provide: Router, useValue: router },
      ],
    });

    try {
      const sectionManager = runInInjectionContext(
        injector,
        () => new CmsSectionManagerTab(),
      );
      sectionManager.openOdooLiveEdit('/home');

      expect(router.navigate).toHaveBeenCalledWith(['/home'], {
        queryParams: { cmsEdit: '1' },
      });
    } finally {
      if (previousBuildTarget === undefined) {
        delete runtime.__FIIN_BUILD_TARGET__;
      } else {
        runtime.__FIIN_BUILD_TARGET__ = previousBuildTarget;
      }
      vi.unstubAllGlobals();
    }
  });

  it('registers the live editor outside the Admin dashboard shell with CMS access guards', () => {
    const liveEditorIndex = ADMIN_ROUTES.findIndex((route) => route.path === 'cms/live-editor');
    const dashboardIndex = ADMIN_ROUTES.findIndex((route) => route.path === '');
    const liveEditorRoute = ADMIN_ROUTES[liveEditorIndex];

    expect(liveEditorIndex).toBeGreaterThanOrEqual(0);
    expect(liveEditorIndex).toBeLessThan(dashboardIndex);
    expect(liveEditorRoute?.component).toBeUndefined();
    expect(liveEditorRoute?.canMatch).toContain(adminModuleGuard);
    expect(liveEditorRoute?.canActivate).toEqual(
      expect.arrayContaining([adminAuthGuard, adminPermissionGuard]),
    );
    expect(liveEditorRoute?.data).toEqual({ module: 'cms', permission: 'CMS_PAGES' });
  });

  it('uses the selected Storefront page for the Admin editor route', () => {
    const pagePath = resolveCmsEditorPagePath(
      '/admin/cms/live-editor',
      '/admin/cms/live-editor?page=%2Fhome',
    );

    expect(pagePath).toBe('/home');
    expect(resolvePageGroupFromPath(pagePath)).toBe('HOME');
  });

  it('falls back to the landing page for an unsupported Admin editor target', () => {
    const pagePath = resolveCmsEditorPagePath(
      '/admin/cms/live-editor',
      '/admin/cms/live-editor?page=%2F..%2Fadmin',
    );

    expect(pagePath).toBe('/');
    expect(resolvePageGroupFromPath(pagePath)).toBe('LANDING');
  });

  it.each([
    ['/', 'LANDING'],
    ['/home', 'HOME'],
    ['/san-pham', 'SAN_PHAM'],
    ['/tin-tuc', 'TIN_TUC'],
    ['/uu-dai', 'UU_DAI'],
    ['/chinh-sach-doi-tra', 'CHINH_SACH_DOI_TRA'],
    ['/landing-cms', 'LANDING_CMS'],
  ])('maps Storefront page %s to CMS group %s', (pagePath, pageGroup) => {
    const selectedPath = resolveCmsEditorPagePath(
      '/admin/cms/live-editor',
      `/admin/cms/live-editor?page=${encodeURIComponent(pagePath)}`,
    );

    expect(resolvePageGroupFromPath(selectedPath)).toBe(pageGroup);
  });

  it('keeps the existing Storefront route unchanged outside the Admin editor', () => {
    expect(resolveCmsEditorPagePath('/home', '/home?cmsEdit=1')).toBe('/home');
  });

  it('keeps supported internal preview navigation on the Admin editor route', () => {
    expect(resolveCmsEditorNavigationPath('/san-pham?category=coffee')).toBe('/san-pham');
    expect(resolveCmsEditorNavigationPath('/')).toBe('/');
    expect(resolveCmsEditorNavigationPath('/auth')).toBeNull();
    expect(resolveCmsEditorNavigationPath('//external.example/home')).toBeNull();
  });

  it('saves test overrides under the page group selected in the Admin editor URL', async () => {
    const savedRequests: SaveCmsStaticPageRequest[] = [];
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: {} },
        { provide: Router, useValue: {} },
        {
          provide: CmsAdminService,
          useValue: {
            saveStaticPage: (request: SaveCmsStaticPageRequest) => {
              savedRequests.push(request);
              return of({ success: true });
            },
          },
        },
        CmsLiveEditorService,
      ],
    });
    const editor = injector.get(CmsLiveEditorService);
    const selectedPath = resolveCmsEditorPagePath(
      '/admin/cms/live-editor',
      '/admin/cms/live-editor?page=%2Fhome',
    );
    editor.currentPageGroup.set(resolvePageGroupFromPath(selectedPath));
    editor.draftPageOverrides.set({ 'test::h1:0': { text: 'CMS test fixture' } });

    expect(await editor.publishChanges()).toBe(true);
    expect(savedRequests[0]?.pageCode).toBe('CMS_OVERRIDES_HOME');
    expect(JSON.parse(savedRequests[0]?.contentJson ?? '{}')).toEqual({
      'test::h1:0': { text: 'CMS test fixture' },
    });
  });
});

describe('CMS header override identity', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function renderHeaders(): void {
    document.body.innerHTML = `
      <app-widget-landing-header><header data-cms-region="LANDING_HEADER">
        <a href="#logo">Fiin</a>
        <a data-cms-key="nav.home" href="#section-1">Trang chủ</a>
        <a data-cms-key="nav.home" href="#section-1">Trang chủ</a>
      </header></app-widget-landing-header>
      <app-widget-header><header data-cms-region="STOREFRONT_HEADER">
        <a href="/home">Fiin</a>
        <a data-cms-key="contact.call" href="tel:19001755"><span data-cms-key="contact.phone">19001755</span></a>
        <a data-cms-key="contact.call" href="tel:19001755"><strong data-cms-key="contact.phone">19001755</strong></a>
      </header></app-widget-header>
      <section data-section-key="ABOUT"><p>Nội dung đã chỉnh sửa</p></section>`;
  }

  it('isolates Landing navigation from the Storefront hotline at the same anchor index', () => {
    renderHeaders();
    const home = document.querySelector<HTMLElement>('[data-cms-key="nav.home"]')!;
    const phone = document.querySelector<HTMLElement>('[data-cms-key="contact.call"]')!;
    expect(getElementKey(home)).toBe('LANDING_HEADER::KEY::nav.home');
    expect(getElementKey(phone)).toBe('STOREFRONT_HEADER::KEY::contact.call');
    expect(findElementByKey(getElementKey(home)!)).toBe(home);
    expect(findElementByKey(getElementKey(phone)!)).toBe(phone);
    applyOverridesToDom({ 'GLOBAL_HEADER::a:1': { text: 'Trang chủ đã sửa', href: '#welcome' } });
    expect(home.textContent).toBe('Trang chủ đã sửa');
    expect(phone.textContent).toBe('19001755');
    expect(phone.getAttribute('href')).toBe('tel:19001755');
  });

  it('restores source hotline on a Storefront-only page without deleting saved overrides', () => {
    renderHeaders();
    document.querySelector('app-widget-landing-header')!.remove();
    const overrides = {
      'GLOBAL_HEADER::a:1': { text: 'Trang chủ', href: '#section-1' },
      'ABOUT::p:0': 'Nội dung khách đã chỉnh',
      'unmounted-section::h1:0': 'Giữ nguyên dữ liệu',
    };
    const before = JSON.stringify(overrides);
    applyOverridesToDom(overrides);
    expect(document.querySelector('[data-cms-key="contact.call"]')!.textContent).toBe('19001755');
    expect(document.querySelector('[data-cms-key="contact.call"]')!.getAttribute('href')).toBe('tel:19001755');
    expect(document.querySelector('section p')!.textContent).toBe('Nội dung khách đã chỉnh');
    expect(JSON.stringify(overrides)).toBe(before);
  });

  it('synchronizes only explicitly named peers in the same header region', () => {
    renderHeaders();
    document.querySelector('app-widget-header header')!.insertAdjacentHTML('beforeend',
      '<a data-cms-key="nav.home" href="/home">Đặt món</a>');
    applyOverridesToDom({ 'LANDING_HEADER::KEY::nav.home': { text: 'Về đầu trang', href: '#welcome' } });
    const links = document.querySelectorAll('app-widget-landing-header [data-cms-key="nav.home"]');
    expect(Array.from(links).map((el) => [el.textContent, el.getAttribute('href')])).toEqual([
      ['Về đầu trang', '#welcome'], ['Về đầu trang', '#welcome'],
    ]);
    expect(document.querySelector('app-widget-header [data-cms-key="nav.home"]')!.textContent).toBe('Đặt món');
  });

  it('keeps semantic keys stable when another anchor is inserted', () => {
    renderHeaders();
    const home = document.querySelector<HTMLElement>('[data-cms-key="nav.home"]')!;
    const before = getElementKey(home);
    home.insertAdjacentHTML('beforebegin', '<a href="#new">Mục mới</a>');
    expect(getElementKey(home)).toBe(before);
    expect(findElementByKey(before!)).toBe(home);
  });

  it('does not create positional keys for unnamed header or dynamic account content', () => {
    renderHeaders();
    const brand = document.querySelector<HTMLElement>('app-widget-header a')!;
    expect(getElementKey(brand)).toBeNull();
    brand.setAttribute('data-cms-key', 'brand.link');
    expect(getElementKey(brand)).toBe('STOREFRONT_HEADER::KEY::brand.link');
    expect(findElementByKey(getElementKey(brand)!)).toBe(brand);
  });

  it('replays legacy Landing home on the named function after menu insertion and reorder', () => {
    renderHeaders();
    const root = document.querySelector('app-widget-landing-header header')!;
    root.insertAdjacentHTML('afterbegin', '<a href="#new">Mục mới</a>');
    const homeLinks = Array.from(root.querySelectorAll('[data-cms-key="nav.home"]'));
    root.prepend(homeLinks[1]);
    applyOverridesToDom({ 'GLOBAL_HEADER::a:1': { text: 'Trang chủ đã lưu', href: '#saved-home' } });
    expect(homeLinks.map((el) => [el.textContent, el.getAttribute('href')])).toEqual([
      ['Trang chủ đã lưu', '#saved-home'], ['Trang chủ đã lưu', '#saved-home'],
    ]);
    expect(root.querySelector('[href="#new"]')!.textContent).toBe('Mục mới');
    expect(document.querySelector('[data-cms-key="contact.call"]')!.textContent).toBe('19001755');
  });

  it('keeps the hotline number and link identities after text, href and sibling changes', () => {
    renderHeaders();
    const root = document.querySelector('app-widget-header header')!;
    const phone = root.querySelector<HTMLElement>('[data-cms-key="contact.phone"]')!;
    const call = root.querySelector<HTMLElement>('[data-cms-key="contact.call"]')!;
    const phoneKey = getElementKey(phone);
    const callKey = getElementKey(call);
    root.prepend(call);
    root.insertAdjacentHTML('afterbegin', '<a href="/new"><span>Mục mới</span></a>');
    phone.textContent = '19001234';
    call.setAttribute('href', 'tel:19001234');
    expect(getElementKey(phone)).toBe(phoneKey);
    expect(getElementKey(call)).toBe(callKey);
    expect(findElementByKey(phoneKey!)).toBe(phone);
    expect(findElementByKey(callKey!)).toBe(call);
  });

  it('retains unknown legacy entries without guessing a new target', () => {
    renderHeaders();
    const map = { 'GLOBAL_HEADER::a:99': 'Nội dung cũ cần giữ' };
    applyOverridesToDom(map);
    expect(findElementByKey('GLOBAL_HEADER::a:99')).toBeNull();
    expect(map).toEqual({ 'GLOBAL_HEADER::a:99': 'Nội dung cũ cần giữ' });
    expect(document.querySelector('[data-cms-key="contact.phone"]')!.textContent).toBe('19001755');
  });

  it('edits inline menu text, synchronizes its peer and resets both to the original text', async () => {
    renderHeaders();
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const cleanups: (() => void)[] = [];
    const injector = Injector.create({ providers: [
      { provide: HttpClient, useValue: { get: () => of({ success: true, data: { contentJson: '{}' } }) } },
      { provide: Router, useValue: { url: '/', events: new Subject() } },
      { provide: CmsAdminService, useValue: {} },
      CmsLiveEditorService,
    ] });
    const editor = injector.get(CmsLiveEditorService);
    try {
      editor.init({ onDestroy: (cleanup: () => void) => cleanups.push(cleanup) } as unknown as DestroyRef);
      await editor.loadOverridesForCurrentRoute('LANDING');
      editor.setEditMode(true);
      const home = document.querySelector<HTMLElement>('[data-cms-key="nav.home"]')!;
      home.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(home.getAttribute('contenteditable')).toBe('true');
      home.textContent = 'Trang chủ mới';
      home.dispatchEvent(new Event('input', { bubbles: true }));
      expect(editor.draftGlobalOverrides()['LANDING_HEADER::KEY::nav.home']).toBe('Trang chủ mới');
      expect(Array.from(document.querySelectorAll('[data-cms-key="nav.home"]')).map((el) => el.textContent))
        .toEqual(['Trang chủ mới', 'Trang chủ mới']);
      expect(document.querySelector('[data-cms-key="contact.phone"]')!.textContent).toBe('19001755');
      editor.resetSelectedToDefault();
      expect(Array.from(document.querySelectorAll('[data-cms-key="nav.home"]')).map((el) => el.textContent))
        .toEqual(['Trang chủ', 'Trang chủ']);
    } finally {
      for (const cleanup of cleanups) cleanup();
      vi.unstubAllGlobals();
    }
  });

  it('ignores stale route responses for both draft state and delayed DOM updates', async () => {
    renderHeaders();
    vi.useFakeTimers();
    const requests: Subject<unknown>[] = [];
    const injector = Injector.create({ providers: [
      { provide: HttpClient, useValue: { get: () => {
        const response = new Subject<unknown>();
        requests.push(response);
        return response;
      } } },
      { provide: Router, useValue: {} },
      { provide: CmsAdminService, useValue: {} },
      CmsLiveEditorService,
    ] });
    const editor = injector.get(CmsLiveEditorService);
    const oldRoute = editor.loadOverridesForCurrentRoute('LANDING');
    const newRoute = editor.loadOverridesForCurrentRoute('HOME');
    const reply = (index: number, map: Record<string, string>) => requests[index].next({
      success: true, data: { contentJson: JSON.stringify(map) },
    });
    reply(2, {});
    reply(3, { 'ABOUT::p:0': 'Trang mới' });
    await newRoute;
    reply(0, { 'STOREFRONT_HEADER::KEY::contact.phone': 'Trang chủ' });
    reply(1, { 'ABOUT::p:0': 'Trang cũ' });
    await oldRoute;
    await vi.advanceTimersByTimeAsync(500);
    expect(editor.draftGlobalOverrides()).toEqual({});
    expect(editor.draftPageOverrides()).toEqual({ 'ABOUT::p:0': 'Trang mới' });
    expect(editor.hasUnsavedChanges()).toBe(false);
    expect(document.querySelector('section p')!.textContent).toBe('Trang mới');
    expect(document.querySelector('[data-cms-key="contact.phone"]')!.textContent).toBe('19001755');
  });

  it('does not classify an ordinary article header as the global site header', () => {
    document.body.innerHTML = '<section data-section-key="NEWS"><header><h1>Tin tức</h1></header></section>';
    const title = document.querySelector<HTMLElement>('h1')!;
    expect(getElementKey(title)).toBe('NEWS::h1:0');
    expect(findElementByKey('GLOBAL_HEADER::h1:0')).toBeNull();
  });

  it('prefers scoped edits over legacy aliases regardless of saved JSON order', () => {
    renderHeaders();
    applyOverridesToDom({
      'LANDING_HEADER::KEY::nav.home': 'Nội dung mới',
      'GLOBAL_HEADER::a:1': 'Nội dung cũ',
    });
    expect(document.querySelector('[data-cms-key="nav.home"]')!.textContent).toBe('Nội dung mới');
  });

  it('synchronizes hotline number and call link without changing Landing navigation', () => {
    renderHeaders();
    applyOverridesToDom({
      'STOREFRONT_HEADER::KEY::contact.phone': '19001234',
      'STOREFRONT_HEADER::KEY::contact.call': { href: 'tel:19001234' },
    });
    expect(Array.from(document.querySelectorAll('[data-cms-key="contact.phone"]')).map((el) => el.textContent))
      .toEqual(['19001234', '19001234']);
    expect(Array.from(document.querySelectorAll('[data-cms-key="contact.call"]')).map((el) => el.getAttribute('href')))
      .toEqual(['tel:19001234', 'tel:19001234']);
    expect(document.querySelector('[data-cms-key="nav.home"]')!.textContent).toBe('Trang chủ');
  });

  it('does not replay a delayed page response after leaving its route', async () => {
    renderHeaders();
    vi.useFakeTimers();
    let isCurrentRoute = true;
    const http = { get: () => of({ success: true, data: { contentJson: JSON.stringify({
      'STOREFRONT_HEADER::KEY::contact.phone': 'Stale response',
    }) } }) } as unknown as HttpClient;
    await loadAndApplyPageOverrides(http, 'HOME', () => isCurrentRoute);
    isCurrentRoute = false;
    await vi.advanceTimersByTimeAsync(500);
    expect(document.querySelector('[data-cms-key="contact.phone"]')!.textContent).toBe('19001755');
  });

  it('publishes a header correction without dropping legacy or unrelated saved content', async () => {
    renderHeaders();
    const savedRequests: SaveCmsStaticPageRequest[] = [];
    const injector = Injector.create({ providers: [
      { provide: HttpClient, useValue: {} },
      { provide: Router, useValue: {} },
      { provide: CmsAdminService, useValue: { saveStaticPage: (request: SaveCmsStaticPageRequest) => {
        savedRequests.push(request);
        return of({ success: true });
      } } },
      CmsLiveEditorService,
    ] });
    const editor = injector.get(CmsLiveEditorService);
    const retained = { 'GLOBAL_HEADER::a:1': 'Trang chủ đã sửa', 'GLOBAL_FOOTER::p:0': 'Footer đã sửa' };
    editor.savedGlobalOverrides.set({ ...retained });
    editor.draftGlobalOverrides.set({ ...retained, 'LANDING_HEADER::KEY::nav.home': 'Trang chủ mới' });
    expect(await editor.publishChanges()).toBe(true);
    expect(JSON.parse(savedRequests[0].contentJson!)).toEqual({
      ...retained, 'LANDING_HEADER::KEY::nav.home': 'Trang chủ mới',
    });
  });

  it('resets a named header edit and its legacy alias without resetting the rest of CMS', () => {
    renderHeaders();
    const injector = Injector.create({ providers: [
      { provide: HttpClient, useValue: {} },
      { provide: Router, useValue: {} },
      { provide: CmsAdminService, useValue: {} },
      CmsLiveEditorService,
    ] });
    const editor = injector.get(CmsLiveEditorService);
    editor.draftGlobalOverrides.set({
      'GLOBAL_HEADER::a:1': 'Nội dung cũ',
      'LANDING_HEADER::KEY::nav.home': 'Nội dung mới',
      'GLOBAL_FOOTER::p:0': 'Footer cần giữ',
    });
    applyOverridesToDom(editor.draftGlobalOverrides());
    editor.resetOverride('GLOBAL', 'LANDING_HEADER::KEY::nav.home');
    expect(editor.draftGlobalOverrides()).toEqual({ 'GLOBAL_FOOTER::p:0': 'Footer cần giữ' });
    expect(Array.from(document.querySelectorAll('[data-cms-key="nav.home"]')).map((el) => el.textContent))
      .toEqual(['Trang chủ', 'Trang chủ']);
  });

  it('matches explicit keys as attribute values, including selector punctuation', () => {
    renderHeaders();
    const home = document.querySelector<HTMLElement>('[data-cms-key="nav.home"]')!;
    home.setAttribute('data-cms-key', 'nav."home"]:#');
    expect(findElementByKey(getElementKey(home)!)).toBe(home);
  });
});
