import { HttpInterceptorFn, provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanActivateFn, provideRouter, Router, Routes, withInMemoryScrolling } from '@angular/router';
import { API_ORIGIN } from './app/core/api_config';
import { PageAuth } from './app/pages/page_auth/auth';
import { PageHome } from './app/pages/page_home/home';
import { PageMembership } from './app/pages/page_membership/membership';
import { PageNews } from './app/pages/page_news/news';
import { PagePolicy } from './app/pages/page_policy/policy';
import { PageProductDetail } from './app/pages/page_product_detail/productDetail';
import { PageProducts } from './app/pages/page_products/products';
import { PageProfile } from './app/pages/page_profile/profile';
import { PageSearch } from './app/pages/page_search/search';
import { CustomerAuthService } from './app/services/customer_auth_service';
import { StorefrontStandaloneApp } from './app/storefront.app';

const storefrontCredentialsInterceptor: HttpInterceptorFn = (req, next) => {
  const isBackendRequest =
    req.url.startsWith('/api/') ||
    (API_ORIGIN !== '' && req.url.startsWith(`${API_ORIGIN}/`));

  if (!isBackendRequest || req.withCredentials) {
    return next(req);
  }
  return next(req.clone({ withCredentials: true }));
};

const customerAuthGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(CustomerAuthService);
  const router = inject(Router);
  const user = await auth.ensureLoaded();
  if (user) {
    return true;
  }
  return router.createUrlTree(['/auth'], { queryParams: { returnUrl: state.url } });
};

const STANDALONE_STOREFRONT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./app/pages/page_landing_v2/landingV2').then((m) => m.PageLandingV2),
    title: 'Cà Phê Fiin · Tri Ân 10 Năm (2016 – 2026)',
  },
  { path: 'landing-v2', redirectTo: '', pathMatch: 'full' },
  {
    path: 'landing-cms',
    loadComponent: () =>
      import('./app/pages/page_landing/landing').then((m) => m.PageLanding),
    title: 'Cà Phê Fiin · Bản CMS Preview',
  },
  { path: 'home', component: PageHome, title: 'Trang chủ - Cà Phê Sài Gòn' },
  { path: 'auth', component: PageAuth, title: 'Tài Khoản & Đăng Nhập - Cà Phê Fiin' },
  { path: 'login', redirectTo: 'auth', pathMatch: 'full' },
  { path: 'dang-nhap', redirectTo: 'auth', pathMatch: 'full' },
  { path: 'register', redirectTo: 'auth?mode=register', pathMatch: 'full' },
  { path: 'dang-ky', redirectTo: 'auth?mode=register', pathMatch: 'full' },
  { path: 'forgot-password', redirectTo: 'auth?mode=forgot-password', pathMatch: 'full' },
  { path: 'quen-mat-khau', redirectTo: 'auth?mode=forgot-password', pathMatch: 'full' },
  { path: 'san-pham', component: PageProducts, title: 'Thực Đơn Sản Phẩm - Cà Phê Fiin' },
  { path: 'san-pham/:id', component: PageProductDetail, title: 'Chi Tiết Sản Phẩm - Cà Phê Fiin' },
  { path: 'product/:id', redirectTo: 'san-pham/:id', pathMatch: 'full' },
  { path: 'menu', redirectTo: 'san-pham', pathMatch: 'full' },
  { path: 'products', redirectTo: 'san-pham', pathMatch: 'full' },
  { path: 'tim-kiem', component: PageSearch, title: 'Tìm Kiếm Món Ngon - Cà Phê Fiin' },
  { path: 'search', redirectTo: 'tim-kiem', pathMatch: 'full' },
  { path: 'tin-tuc', component: PageNews, title: 'Chuyện Phiếm Cùng Fiin - Bản Tin Ký Sự' },
  { path: 'news', redirectTo: 'tin-tuc', pathMatch: 'full' },
  { path: 'journal', redirectTo: 'tin-tuc', pathMatch: 'full' },
  { path: 'chinh-sach-doi-tra', component: PagePolicy, title: 'Chính sách Đặt hàng & Đổi trả - Cà Phê Fiin' },
  { path: 'chinh-sach', redirectTo: 'chinh-sach-doi-tra', pathMatch: 'full' },
  { path: 'uu-dai', component: PageMembership, title: 'Ưu Đãi Thành Viên - Cà Phê Fiin' },
  {
    path: 'tai-khoan',
    component: PageProfile,
    canActivate: [customerAuthGuard],
    title: 'Hồ Sơ Tài Khoản - Cà Phê Fiin',
  },
  { path: 'profile', redirectTo: 'tai-khoan', pathMatch: 'full' },
  { path: 'membership', redirectTo: 'uu-dai', pathMatch: 'full' },
  {
    path: 'supplier-quote/:token',
    loadComponent: () =>
      import('./app/pages/page_supplier_quote/supplier_quote').then((m) => m.PageSupplierQuote),
    title: 'Phiếu Báo Giá Nhà Cung Cấp · Cà Phê Fiin',
  },
  { path: '**', redirectTo: '' },
];

bootstrapApplication(StorefrontStandaloneApp, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      STANDALONE_STOREFRONT_ROUTES,
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
    ),
    provideHttpClient(withFetch(), withInterceptors([storefrontCredentialsInterceptor])),
  ],
}).catch((err) => console.error(err));
