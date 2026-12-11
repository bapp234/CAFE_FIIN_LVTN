import { Injectable, computed, signal } from '@angular/core';
import { Observable, throwError } from 'rxjs';

export interface User {
  id: number;
  username: string;
  fullName: string;
  phoneNumber?: string;
  email?: string;
  role: 'Customer' | 'Staff' | 'Manager' | 'Admin';
  createdAt?: string;
}

export interface LoginRequest {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterRequest {
  fullName: string;
  phoneNumber: string;
  email?: string;
  username: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
}

export interface ForgotPasswordRequest {
  identifier: string;
}

export interface ResetPasswordRequest {
  identifier: string;
  otpCode: string;
  newPassword: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  expiresIn: number;
}

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly _currentUser = signal<User | null>(null);

  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this._currentUser());

  login(_request: LoginRequest): Observable<AuthResponse> {
    return throwError(() => new Error('Không thể kết nối máy chủ xác thực.'));
  }

  register(_request: RegisterRequest): Observable<AuthResponse> {
    return throwError(() => new Error('Không thể kết nối máy chủ đăng ký.'));
  }

  requestOtp(_identifier: string): Observable<boolean> {
    return throwError(() => new Error('Không thể kết nối máy chủ khôi phục mật khẩu.'));
  }

  resetPassword(_request: ResetPasswordRequest): Observable<boolean> {
    return throwError(() => new Error('Không thể kết nối máy chủ đặt lại mật khẩu.'));
  }

  logout(): void {
    this._currentUser.set(null);
  }
}
