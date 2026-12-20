import { DestroyRef } from '@angular/core';

const TOAST_ID = 'fiin-tel-toast';
const TOAST_DURATION_MS = 2500;

let hideTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Hiển thị thông báo ngắn khi sao chép số hotline trên Desktop.
 * Dùng đúng hệ token trong src/frontend/src/styles.css (không bóng đổ mềm, bo góc <= 3px).
 */
export function showTelToast(message: string): void {
  if (typeof document === 'undefined') return;

  let toast = document.getElementById(TOAST_ID);
  if (!toast) {
    toast = document.createElement('div');
    toast.id = TOAST_ID;
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    Object.assign(toast.style, {
      position: 'fixed',
      left: '50%',
      bottom: '24px',
      transform: 'translateX(-50%)',
      zIndex: '9999',
      padding: '10px 16px',
      backgroundColor: 'var(--color-nau-dam, #1C1512)',
      color: 'var(--color-trang, #FFFDF7)',
      border: '1px solid var(--color-vien-co, rgba(107, 97, 87, 0.35))',
      borderRadius: 'var(--radius-md, 3px)',
      fontFamily: 'var(--font-ui, "Be Vietnam Pro", sans-serif)',
      fontSize: '13px',
      lineHeight: '1.4',
      pointerEvents: 'none',
      transition: 'opacity 180ms ease',
    });
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.style.opacity = '1';

  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    const el = document.getElementById(TOAST_ID);
    if (el) el.style.opacity = '0';
  }, TOAST_DURATION_MS);
}

/**
 * Xử lý khi người dùng bấm vào bất kỳ liên kết `<a href="tel:...">` nào trên Storefront.
 * - Mobile: để trình duyệt mở thẳng ứng dụng gọi điện.
 * - Desktop: chặn popup "Open Pick an app?" của Windows/Chrome, copy số vào clipboard và hiện toast.
 */
function copyWithTextarea(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  Object.assign(textarea.style, {
    position: 'fixed',
    top: '-9999px',
    left: '-9999px',
    opacity: '0',
  });
  document.body.appendChild(textarea);
  try {
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

function handleTelClick(event: MouseEvent, rawHref: string): void {
  const phone = rawHref.replace(/^tel:/i, '').trim();
  if (!phone) return;

  const isMobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
  if (isMobile) return;

  event.preventDefault();

  const notifyFallback = (): void => {
    const copied = copyWithTextarea(phone);
    showTelToast(copied ? `Đã sao chép hotline: ${phone}` : `Hotline: ${phone}`);
  };

  if (navigator.clipboard?.writeText) {
    void navigator.clipboard
      .writeText(phone)
      .then(() => showTelToast(`Đã sao chép hotline: ${phone}`))
      .catch(notifyFallback);
  } else {
    notifyFallback();
  }
}

/**
 * Gắn event delegation 1 lần ở root app để xử lý toàn bộ thẻ `<a href="tel:...">` trên Storefront.
 */
export function initSmartTelHandler(destroyRef: DestroyRef): void {
  if (typeof document === 'undefined') return;

  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = event.target as HTMLElement | null;
    const anchor = target?.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return;

    const rawHref = anchor.getAttribute('href')?.trim() ?? '';
    if (!/^tel:/i.test(rawHref)) return;

    handleTelClick(event, rawHref);
  };

  document.addEventListener('click', onClick);

  destroyRef.onDestroy(() => {
    document.removeEventListener('click', onClick);
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    document.getElementById(TOAST_ID)?.remove();
  });
}
