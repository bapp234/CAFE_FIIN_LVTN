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
  // Tài nguyên tĩnh trong thư mục public/ của Frontend (assets, mon, img) giữ nguyên đường dẫn tương đối
  if (
    normalized.startsWith('/assets/') ||
    normalized.startsWith('/mon/') ||
    normalized.startsWith('/img/')
  ) {
    return normalized;
  }
  return `${API_ORIGIN}${normalized}`;
}
