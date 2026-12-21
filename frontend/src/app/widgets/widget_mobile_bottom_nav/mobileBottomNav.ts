import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { LucideCoffee, LucideHome, LucideSearch, LucideTicket, LucideUser } from '@lucide/angular';
import { filter } from 'rxjs';
import { CustomerAuthService } from '../../services/customer_auth_service';

@Component({
  selector: 'app-widget-mobile-bottom-nav',
  standalone: true,
  imports: [RouterLink, LucideHome, LucideCoffee, LucideSearch, LucideTicket, LucideUser],
  templateUrl: './mobileBottomNav.html',
  styleUrl: './mobileBottomNav.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetMobileBottomNav {
  private readonly router = inject(Router);
  private readonly auth = inject(CustomerAuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentPath = signal<string>(this.normalizePath(this.router.url));

  /** Ẩn thanh điều hướng app ở các trang Landing Page và báo giá NCC */
  protected readonly isVisible = computed(() => {
    const p = this.currentPath();
    if (p === '/' || p === '' || p === '/landing-v2' || p === '/landing-cms') return false;
    if (p.startsWith('/supplier-quote')) return false;
    return true;
  });

  protected readonly accountPath = computed(() => (this.auth.isAuthenticated() ? '/tai-khoan' : '/auth'));

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.currentPath.set(this.normalizePath(e.urlAfterRedirects || e.url));
      });
  }

  protected isTabActive(prefix: string): boolean {
    const p = this.currentPath();
    if (prefix === '/tai-khoan') {
      return p.startsWith('/tai-khoan') || p.startsWith('/auth') || p.startsWith('/login');
    }
    return p === prefix || p.startsWith(`${prefix}/`);
  }

  private normalizePath(url: string): string {
    const clean = (url || '/').split('?')[0].split('#')[0].toLowerCase();
    return clean || '/';
  }
}
