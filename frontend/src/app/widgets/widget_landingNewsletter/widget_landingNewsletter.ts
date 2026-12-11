import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL, resolveBackendUrl } from '../../core/api_config';
import { MediaFrameComponent } from '../../components/media_frame/media_frame';

interface NewsletterResponse {
  success: boolean;
  message?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-widget-landing-newsletter',
  standalone: true,
  imports: [MediaFrameComponent],
  templateUrl: './widget_landingNewsletter.html',
  styleUrl: './widget_landingNewsletter.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetLandingNewsletter {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sectionRef = viewChild.required<ElementRef<HTMLElement>>('newsletterSection');

  readonly imageUrl = input<string | null | undefined>('');
  readonly resolvedPhoto = computed(() => {
    const raw = (this.imageUrl() ?? '').trim();
    return raw ? resolveBackendUrl(raw) : '';
  });

  readonly emailValue = signal('');
  readonly isSubmitting = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly isError = signal(false);
  readonly isRevealed = signal(false);
  readonly isShaking = signal(false);

  private shakeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => this.observeReveal());
    this.destroyRef.onDestroy(() => clearTimeout(this.shakeTimer));
  }

  private observeReveal(): void {
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.isRevealed.set(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          this.isRevealed.set(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(this.sectionRef().nativeElement);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  private triggerShake(): void {
    clearTimeout(this.shakeTimer);
    this.isShaking.set(false);
    requestAnimationFrame(() => {
      this.isShaking.set(true);
      this.shakeTimer = setTimeout(() => this.isShaking.set(false), 260);
    });
  }

  onInputChange(event: Event): void {
    this.emailValue.set((event.target as HTMLInputElement).value);
    if (this.statusMessage()) {
      this.statusMessage.set(null);
    }
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.isSubmitting()) return;

    const email = this.emailValue().trim();
    if (!EMAIL_PATTERN.test(email)) {
      this.isError.set(true);
      this.statusMessage.set('Vui lòng nhập địa chỉ email hợp lệ.');
      this.triggerShake();
      return;
    }

    this.isSubmitting.set(true);
    this.isError.set(false);
    this.statusMessage.set(null);

    try {
      const res = await firstValueFrom(
        this.http.post<NewsletterResponse>(`${API_V1_URL}/cms/public/newsletter`, {
          email,
          sourcePage: 'LANDING',
        }),
      );
      this.isError.set(!res.success);
      this.statusMessage.set(res.message || `Đã ghi nhận email ${email}. Cảm ơn bạn!`);
      if (res.success) {
        this.emailValue.set('');
      } else {
        this.triggerShake();
      }
    } catch (err) {
      this.isError.set(true);
      this.statusMessage.set(this.extractErrorMessage(err));
      this.triggerShake();
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private extractErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string; errors?: { Email?: string[] } } | null;
      if (body?.message) return body.message;
      if (body?.errors?.Email?.[0]) return body.errors.Email[0];
    }
    return 'Không thể kết nối máy chủ. Vui lòng thử lại sau.';
  }
}
