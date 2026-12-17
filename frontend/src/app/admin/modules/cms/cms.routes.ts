import { Routes } from '@angular/router';
import { adminPermissionGuard, firstAllowedTabGuard } from '../../core/admin_guards';

export const CMS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [
      firstAllowedTabGuard([
        { path: 'tong-quan', permission: 'CMS_DASHBOARD' },
        { path: 'bai-viet', permission: 'CMS_ARTICLES_KANBAN' },
        { path: 'trang-va-section', permission: 'CMS_PAGES' },
        { path: 'san-pham', permission: 'CMS_PRODUCTS' },
        { path: 'kho', permission: 'CMS_VAULT_MEDIA' },
      ]),
    ],
    children: [],
  },
  {
    path: 'tong-quan',
    title: 'Tổng quan · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'tong-quan', permission: 'CMS_DASHBOARD' },
    loadComponent: () => import('./cms_dashboard/cms_dashboard').then((m) => m.CmsDashboard),
  },
  {
    path: 'bai-viet/soan-thao',
    title: 'Soạn bài viết mới · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'bai-viet', permission: 'CMS_ARTICLES_KANBAN' },
    loadComponent: () =>
      import('./cms_articles/pages/article_editor/article_editor').then(
        (m) => m.CmsArticleEditorPage,
      ),
  },
  {
    path: 'bai-viet/soan-thao/:id',
    title: 'Chỉnh sửa bài viết · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'bai-viet', permission: 'CMS_ARTICLES_KANBAN' },
    loadComponent: () =>
      import('./cms_articles/pages/article_editor/article_editor').then(
        (m) => m.CmsArticleEditorPage,
      ),
  },
  {
    path: 'bai-viet',
    title: 'Bài viết & Quy trình · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'bai-viet', anyPermissions: ['CMS_ARTICLES_KANBAN', 'CMS_ARTICLES_CATEGORY'] },
    loadComponent: () => import('./cms_articles/cms_articles').then((m) => m.CmsArticles),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'quy-trinh-xuat-ban', permission: 'CMS_ARTICLES_KANBAN' },
            { path: 'chuyen-muc-bai-viet', permission: 'CMS_ARTICLES_CATEGORY' },
          ]),
        ],
        children: [],
      },
      { path: 'danh-sach-bai-viet', pathMatch: 'full', redirectTo: 'quy-trinh-xuat-ban' },
      {
        path: 'quy-trinh-xuat-ban',
        title: 'Quy trình & Lên lịch (Kanban) · CMS',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CMS_ARTICLES_KANBAN' },
        loadComponent: () =>
          import('./cms_articles/tabs/article_kanban/article_kanban').then((m) => m.CmsArticleKanbanTab),
      },
      {
        path: 'chuyen-muc-bai-viet',
        title: 'Chuyên mục bài viết · CMS',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CMS_ARTICLES_CATEGORY' },
        loadComponent: () =>
          import('./cms_articles/tabs/category_list/category_list').then((m) => m.CmsCategoryListTab),
      },
    ],
  },
  {
    path: 'trang-va-section',
    title: 'Trình sửa Web trực tiếp · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'trang-va-section', permission: 'CMS_PAGES' },
    loadComponent: () =>
      import('./cms_pages/tabs/section_manager/section_manager').then((m) => m.CmsSectionManagerTab),
  },
  {
    path: 'so-nhat-ky',
    title: 'Sổ Nhật Ký 3D · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'so-nhat-ky', permission: 'CMS_PAGES' },
    loadComponent: () =>
      import('./cms_diary_book/cms_diary_book').then((m) => m.CmsDiaryBook),
  },
  {
    path: 'san-pham',
    title: 'Sản phẩm hiển thị · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'san-pham', permission: 'CMS_PRODUCTS' },
    loadComponent: () => import('./cms_products/cms_products').then((m) => m.CmsProducts),
  },
  {
    path: 'kho',
    title: 'Kho nội dung & Media · CMS',
    canActivate: [adminPermissionGuard],
    data: { module: 'cms', menuPath: 'kho', anyPermissions: ['CMS_VAULT_MEDIA', 'CMS_VAULT_ARTICLES', 'CMS_VAULT_DRAFTS'] },
    loadComponent: () => import('./cms_vault/cms_vault').then((m) => m.CmsVault),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [
          firstAllowedTabGuard([
            { path: 'media', permission: 'CMS_VAULT_MEDIA' },
            { path: 'bai-viet', permission: 'CMS_VAULT_ARTICLES' },
            { path: 'luu-nhap', permission: 'CMS_VAULT_DRAFTS' },
          ]),
        ],
        children: [],
      },
      {
        path: 'media',
        title: 'Kho Media · CMS',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CMS_VAULT_MEDIA' },
        loadComponent: () => import('./cms_media/cms_media').then((m) => m.CmsMedia),
      },
      {
        path: 'bai-viet',
        title: 'Kho bài viết · CMS',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CMS_VAULT_ARTICLES' },
        loadComponent: () =>
          import('./cms_vault/tabs/vault_articles/vault_articles').then((m) => m.CmsVaultArticlesTab),
      },
      {
        path: 'luu-nhap',
        title: 'Kho lưu nháp cá nhân · CMS',
        canActivate: [adminPermissionGuard],
        data: { permission: 'CMS_VAULT_DRAFTS' },
        loadComponent: () =>
          import('./cms_vault/tabs/vault_drafts/vault_drafts').then((m) => m.CmsVaultDraftsTab),
      },
    ],
  },
  { path: 'kho-media', redirectTo: 'kho/media', pathMatch: 'full' },
  { path: 'phan-tich', redirectTo: 'tong-quan', pathMatch: 'prefix' },
  { path: 'banner-hero', redirectTo: 'trang-va-section', pathMatch: 'prefix' },
];
