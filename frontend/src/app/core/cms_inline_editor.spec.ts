import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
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
