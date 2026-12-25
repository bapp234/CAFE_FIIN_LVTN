import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LucideAlertCircle, LucideCheckCircle } from '@lucide/angular';
import { BrandLogoComponent } from '../../../components/brand_logo/brand_logo';
import { InputFloatingComponent } from '../../../components/input_floating/input_floating';
import { AdminButtonComponent } from '../../shared/components/admin_button/admin_button';
import { AdminAuthService, AuthLoginError } from '../../core/admin_auth_service';
import { AdminSession } from '../../core/admin_session';

type LoginViewMode = 'login' | 'forgot' | 'reset';

@Component({
  selector: 'app-admin-login',
  templateUrl: './admin_login.html',
  styleUrl: './admin_login.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    BrandLogoComponent,
    InputFloatingComponent,
    AdminButtonComponent,
    LucideAlertCircle,
    LucideCheckCircle,
  ],
})
export class AdminLogin {
  private readonly session = inject(AdminSession);
  private readonly authService = inject(AdminAuthService);
  private readonly route = inject(ActivatedRoute);

  readonly storefrontUrl =
    typeof window !== 'undefined' && window.location.hostname.includes('fiincoffee-admin')
      ? 'https://fiincoffee-storefront.pages.dev/'
      : '/';

  readonly viewMode = signal<LoginViewMode>('login');

  readonly identifier = signal('');
  readonly password = signal('');
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  // Quên mật khẩu: 1 form duy nhất gửi Admin duyệt & gửi email
  readonly forgotIdentifier = signal('');
  readonly forgotCitizenLast6 = signal('');
  readonly forgotReason = signal('');

  // Đặt lại mật khẩu khi bấm link từ Email do Admin duyệt gửi
  readonly resetToken = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');

  constructor() {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('reason') === 'replaced') {
      this.errorMessage.set('Phiên đăng nhập đã chuyển sang cửa sổ khác.');
    }

    const recoveryToken = q.get('recoveryToken');
    if (recoveryToken) {
      this.resetToken.set(recoveryToken);
      this.viewMode.set('reset');
    }
  }

  switchMode(mode: LoginViewMode): void {
    this.viewMode.set(mode);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    if (mode === 'forgot' && !this.forgotIdentifier() && this.identifier()) {
      this.forgotIdentifier.set(this.identifier());
    }
  }

  onSubmit(): void {
    const id = this.identifier().trim();
    const pass = this.password();

    if (!id || !pass) {
      this.errorMessage.set('Vui lòng nhập tài khoản và mật khẩu.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.session.login(id, pass, 'admin').subscribe({
      next: () => {
        this.isLoading.set(false);
      },
      error: (err: AuthLoginError | Error) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.message || 'Đăng nhập không thành công.');
      },
    });
  }

  onSubmitForgot(): void {
    const id = this.forgotIdentifier().trim();
    if (!id) {
      this.errorMessage.set('Vui lòng nhập Email hoặc mã nhân viên.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.authService
      .requestInternalRecovery({
        identifier: id,
        citizenIdLast6: this.forgotCitizenLast6().trim() || undefined,
        reason: this.forgotReason().trim() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.isLoading.set(false);
          this.forgotCitizenLast6.set('');
          this.forgotReason.set('');
          this.successMessage.set(res.message);
        },
        error: (err) => {
          this.isLoading.set(false);
          this.errorMessage.set(err?.error?.message || 'Không thể gửi yêu cầu.');
        },
      });
  }

  onSubmitReset(): void {
    const token = this.resetToken().trim();
    const pwd = this.newPassword();
    const confirm = this.confirmPassword();

    if (!token) {
      this.errorMessage.set('Liên kết đặt lại mật khẩu không hợp lệ.');
      return;
    }
    if (pwd.length < 6) {
      this.errorMessage.set('Mật khẩu mới tối thiểu 6 ký tự.');
      return;
    }
    if (pwd !== confirm) {
      this.errorMessage.set('Mật khẩu nhập lại không khớp.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.authService.completeInternalRecovery(token, pwd).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.resetToken.set('');
        this.newPassword.set('');
        this.confirmPassword.set('');
        this.password.set('');
        this.viewMode.set('login');
        this.successMessage.set(res.message || 'Đặt lại mật khẩu thành công.');
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err?.error?.message || 'Liên kết không hợp lệ hoặc đã hết hạn.');
      },
    });
  }
}
