export interface FiinPosDesktopRuntime {
  isDesktop: boolean;
  apiOrigin?: string;
  version?: string;
  backendUrl?: string;
  repo?: string;
  hardwareId?: string;
  machineName?: string;
}

export interface FiinAppRuntimeConfig {
  apiOrigin?: string;
  storefrontOrigin?: string;
  adminOrigin?: string;
}

export type FiinBuildTarget = 'combined' | 'admin-standalone';

type FiinBuildRuntime = typeof globalThis & {
  __FIIN_BUILD_TARGET__?: FiinBuildTarget;
};

export function setFiinBuildTarget(target: FiinBuildTarget): void {
  (globalThis as FiinBuildRuntime).__FIIN_BUILD_TARGET__ = target;
}

export function isAdminStandaloneBuild(): boolean {
  return (globalThis as FiinBuildRuntime).__FIIN_BUILD_TARGET__ === 'admin-standalone';
}

function resolveApiOrigin(): string {
  const g = globalThis as {
    __FIIN_POS_DESKTOP__?: FiinPosDesktopRuntime;
    __FIIN_APP_CONFIG__?: FiinAppRuntimeConfig;
  };
  if (g.__FIIN_POS_DESKTOP__?.apiOrigin !== undefined) {
    return g.__FIIN_POS_DESKTOP__.apiOrigin.replace(/\/+$/, '');
  }
  if (typeof g.__FIIN_APP_CONFIG__?.apiOrigin === 'string') {
    return g.__FIIN_APP_CONFIG__.apiOrigin.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:5107';
}

/**
 * Cấu hình endpoint Backend tập trung cho toàn bộ Frontend (Admin Portal, Customer Storefront & POS).
 * - POS Desktop (WPF WebView2): `apiOrigin` = '' (đi qua local proxy cùng origin).
 * - Cloudflare Pages (Admin / Storefront): đọc từ `app-config.js` do GitHub Actions tiêm lúc deploy.
 * - Local Dev: mặc định trỏ tới http://localhost:5107.
 */
export const API_ORIGIN = resolveApiOrigin();
export const API_V1_URL = `${API_ORIGIN}/api/v1`;

export function resolveBackendUrl(pathOrUrl: string | null | undefined): string {
  if (!pathOrUrl) return '';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  // Ảnh sản phẩm/CMS/bài viết (/assets/images/...) nằm trong wwwroot của Backend nên phải ghép API_ORIGIN.
  // Chỉ giữ đường dẫn tương đối cho tài nguyên tĩnh đóng gói riêng trong public/ của Frontend (/mon/, /img/, /icons/).
  if (
    normalized.startsWith('/mon/') ||
    normalized.startsWith('/img/') ||
    normalized.startsWith('/icons/')
  ) {
    return normalized;
  }
  return `${API_ORIGIN}${normalized}`;
}

export function resolveStorefrontOrigin(): string {
  const g = globalThis as { __FIIN_APP_CONFIG__?: FiinAppRuntimeConfig; location?: Location };
  const configured = g.__FIIN_APP_CONFIG__?.storefrontOrigin?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (g.location?.hostname === 'fiincoffee-admin.pages.dev') {
    return 'https://fiincoffee-storefront.pages.dev';
  }
  return '';
}

export function resolveAdminOrigin(): string {
  const g = globalThis as { __FIIN_APP_CONFIG__?: FiinAppRuntimeConfig; location?: Location };
  const configured = g.__FIIN_APP_CONFIG__?.adminOrigin?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (g.location?.hostname === 'fiincoffee-admin.pages.dev') {
    return g.location.origin;
  }
  if (g.location?.hostname === 'fiincoffee-storefront.pages.dev') {
    return 'https://fiincoffee-admin.pages.dev';
  }
  return '';
}

export function buildStorefrontUrl(path: string, query?: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const origin = resolveStorefrontOrigin();
  const suffix = query ? (normalized.includes('?') ? `&${query}` : `?${query}`) : '';
  return `${origin}${normalized}${suffix}`;
}

export function buildAdminUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${resolveAdminOrigin()}${normalized}`;
}
