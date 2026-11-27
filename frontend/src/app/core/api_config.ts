/**
 * Cấu hình endpoint Backend tập trung cho toàn bộ Frontend (Admin Portal & Customer Storefront).
 * Khi đổi port hoặc deploy domain thật, chỉ cần sửa duy nhất tại đây.
 */
export const API_ORIGIN = 'http://localhost:5107';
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
