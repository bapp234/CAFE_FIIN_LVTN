export interface FiinPosDesktopRuntime {
  isDesktop: boolean;
  apiOrigin?: string;
  version?: string;
  backendUrl?: string;
  repo?: string;
}

function resolveDesktopRuntime(): FiinPosDesktopRuntime | undefined {
  return (globalThis as { __FIIN_POS_DESKTOP__?: FiinPosDesktopRuntime }).__FIIN_POS_DESKTOP__;
}

const desktopRuntime = resolveDesktopRuntime();

/**
 * Cấu hình endpoint Backend tập trung cho toàn bộ Frontend (Admin Portal, Customer Storefront & POS).
 * - Khi chạy trong app POS Desktop (WPF WebView2), `apiOrigin` là chuỗi rỗng ('') để đi qua local proxy cùng origin
 *   (giữ nguyên HttpOnly Cookie & tránh lỗi CORS/Mixed-Content).
 * - Khi chạy Web Dev, mặc định trỏ tới http://localhost:5107.
 */
export const API_ORIGIN = desktopRuntime?.apiOrigin !== undefined ? desktopRuntime.apiOrigin : 'http://localhost:5107';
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
