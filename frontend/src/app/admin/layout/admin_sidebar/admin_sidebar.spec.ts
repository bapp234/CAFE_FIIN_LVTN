import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminSidebarComponent } from './admin_sidebar';

describe('AdminSidebarComponent website link', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function websiteUrlFor(hostname: string, origin: string): unknown {
    vi.stubGlobal('location', { hostname, origin });

    const injector = Injector.create({ providers: [] });
    const sidebar = runInInjectionContext(injector, () => new AdminSidebarComponent());
    return Reflect.get(sidebar, 'websiteUrl');
  }

  it('opens the customer Storefront from the production Admin portal', () => {
    expect(websiteUrlFor('fiincoffee-admin.pages.dev', 'https://fiincoffee-admin.pages.dev')).toBe(
      'https://fiincoffee-storefront.pages.dev/',
    );
  });

  it('keeps the combined localhost website path unchanged', () => {
    expect(websiteUrlFor('localhost', 'http://localhost:4200')).toBe('/');
  });
});
