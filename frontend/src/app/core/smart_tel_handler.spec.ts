import { DestroyRef } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initSmartTelHandler } from './smart_tel_handler';

function createMockDestroyRef(): { destroyRef: DestroyRef; destroy: () => void } {
  const callbacks: Array<() => void> = [];
  const destroyRef = {
    destroyed: false,
    onDestroy(cb: () => void) {
      callbacks.push(cb);
      return () => {};
    },
  } as unknown as DestroyRef;

  return {
    destroyRef,
    destroy: () => callbacks.forEach((cb) => cb()),
  };
}

describe('initSmartTelHandler', () => {
  let cleanup: () => void;
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    document.body.innerHTML = '';
    const mock = createMockDestroyRef();
    cleanup = mock.destroy;
    initSmartTelHandler(mock.destroyRef);
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('chặn điều hướng tel:, copy số và hiện toast trên Desktop', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      configurable: true,
    });
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const anchor = document.createElement('a');
    anchor.href = 'tel:19001755';
    anchor.textContent = '19001755';
    document.body.appendChild(anchor);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    anchor.dispatchEvent(event);
    await Promise.resolve();

    expect(event.defaultPrevented).toBe(true);
    expect(writeText).toHaveBeenCalledWith('19001755');
    expect(document.getElementById('fiin-tel-toast')?.textContent).toBe('Đã sao chép hotline: 19001755');
  });

  it('giữ nguyên hành vi gọi điện mặc định trên Mobile', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      configurable: true,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const anchor = document.createElement('a');
    anchor.href = 'tel:19001755';
    document.body.appendChild(anchor);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('bỏ qua liên kết nội bộ không phải tel:', () => {
    const anchor = document.createElement('a');
    anchor.href = '/home';
    document.body.appendChild(anchor);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(document.getElementById('fiin-tel-toast')).toBeNull();
  });
});
