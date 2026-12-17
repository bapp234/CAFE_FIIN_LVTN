import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { CustomerAuthService } from './services/customer_auth_service';
import { PageHome } from './pages/page_home/home';
import { PagePolicy } from './pages/page_policy/policy';
import { PageMembership } from './pages/page_membership/membership';
import { PageProducts } from './pages/page_products/products';
import { PageProductDetail } from './pages/page_product_detail/productDetail';
import { PageSearch } from './pages/page_search/search';
import { PageNews } from './pages/page_news/news';
import { PageAuth } from './pages/page_auth/auth';
import { PageProfile } from './pages/page_profile/profile';

const customerAuthGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(CustomerAuthService);
  const router = inject(Router);
  const user = await auth.ensureLoaded();
  if (user) {
    return true;
  }
  return router.createUrlTree(['/auth'], { queryParams: { returnUrl: state.url } });
};

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/page_landing_v2/landingV2').then((m) => m.PageLandingV2),
    title: 'Cà Phê Fiin · Tri Ân 10 Năm (2016 – 2026)'
  },
  {
    path: 'landing-v2',
    redirectTo: '',
    pathMatch: 'full'
  },
  {
    path: 'landing-cms',
    loadComponent: () =>
      import('./pages/page_landing/landing').then((m) => m.PageLanding),
    title: 'Cà Phê Fiin · Bản CMS Preview'
  },
  {
    path: 'home',
    component: PageHome,
    title: 'Trang chủ - Cà Phê Sài Gòn'
  },
  {
    path: 'auth',
    component: PageAuth,
    title: 'Tài Khoản & Đăng Nhập - Cà Phê Fiin'
  },
  {
    path: 'login',
    redirectTo: 'auth',
    pathMatch: 'full'
  },
  {
    path: 'dang-nhap',
    redirectTo: 'auth',
    pathMatch: 'full'
  },
  {
    path: 'register',
    redirectTo: 'auth?mode=register',
    pathMatch: 'full'
  },
  {
    path: 'dang-ky',
    redirectTo: 'auth?mode=register',
    pathMatch: 'full'
  },
  {
    path: 'forgot-password',
    redirectTo: 'auth?mode=forgot-password',
    pathMatch: 'full'
  },
  {
    path: 'quen-mat-khau',
    redirectTo: 'auth?mode=forgot-password',
    pathMatch: 'full'
  },
  {
    path: 'san-pham',
    component: PageProducts,
    title: 'Thực Đơn Sản Phẩm - Cà Phê Fiin'
  },
  {
    path: 'san-pham/:id',
    component: PageProductDetail,
    title: 'Chi Tiết Sản Phẩm - Cà Phê Fiin'
  },
  {
    path: 'product/:id',
    redirectTo: 'san-pham/:id',
    pathMatch: 'full'
  },
  {
    path: 'menu',
    redirectTo: 'san-pham',
    pathMatch: 'full'
  },
  {
    path: 'products',
    redirectTo: 'san-pham',
    pathMatch: 'full'
  },
  {
    path: 'tim-kiem',
    component: PageSearch,
    title: 'Tìm Kiếm Món Ngon - Cà Phê Fiin'
  },
  {
    path: 'search',
    redirectTo: 'tim-kiem',
    pathMatch: 'full'
  },
  {
    path: 'tin-tuc',
    component: PageNews,
    title: 'Chuyện Phiếm Cùng Fiin - Bản Tin Ký Sự'
  },
  {
    path: 'news',
    redirectTo: 'tin-tuc',
    pathMatch: 'full'
  },
  {
    path: 'journal',
    redirectTo: 'tin-tuc',
    pathMatch: 'full'
  },
  {
    path: 'chinh-sach-doi-tra',
    component: PagePolicy,
    title: 'Chính sách Đặt hàng & Đổi trả - Cà Phê Fiin'
  },
  {
    path: 'chinh-sach',
    redirectTo: 'chinh-sach-doi-tra',
    pathMatch: 'full'
  },
  {
    path: 'uu-dai',
    component: PageMembership,
    title: 'Ưu Đãi Thành Viên - Cà Phê Fiin'
  },
  {
    path: 'tai-khoan',
    component: PageProfile,
    canActivate: [customerAuthGuard],
    title: 'Hồ Sơ Tài Khoản - Cà Phê Fiin'
  },
  {
    path: 'profile',
    redirectTo: 'tai-khoan',
    pathMatch: 'full'
  },
  {
    path: 'membership',
    redirectTo: 'uu-dai',
    pathMatch: 'full'
  },
  {
    path: 'admin',
    loadChildren: () => import('./admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: 'staff',
    loadChildren: () => import('./admin/staff.routes').then((m) => m.STAFF_ROUTES),
  },
  {
    path: 'pos',
    loadChildren: () => import('./pos/pos.routes').then((m) => m.POS_ROUTES),
  },
  {
    path: 'kds',
    redirectTo: 'pos/kds',
    pathMatch: 'full',
  },
  {
    path: 'supplier-quote/:token',
    loadComponent: () =>
      import('./pages/page_supplier_quote/supplier_quote').then((m) => m.PageSupplierQuote),
    title: 'Phiếu Báo Giá Nhà Cung Cấp · Cà Phê Fiin',
  },
  {
    path: '**',
    redirectTo: ''
  }
];
