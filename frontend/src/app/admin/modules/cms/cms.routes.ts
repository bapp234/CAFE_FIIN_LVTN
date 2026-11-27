import { Routes } from '@angular/router';

export const CMS_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tong-quan' },
  {
    path: 'tong-quan',
    title: 'Tổng quan · CMS',
    data: { module: 'cms', menuPath: 'tong-quan' },
    loadComponent: () => import('./cms_dashboard/cms_dashboard').then((m) => m.CmsDashboard),
  },
  {
    path: 'bai-viet/soan-thao',
    title: 'Soạn bài viết mới · CMS',
    data: { module: 'cms', menuPath: 'bai-viet' },
    loadComponent: () =>
      import('./cms_articles/pages/article_editor/article_editor').then(
        (m) => m.CmsArticleEditorPage,
      ),
  },
  {
    path: 'bai-viet/soan-thao/:id',
    title: 'Chỉnh sửa bài viết · CMS',
    data: { module: 'cms', menuPath: 'bai-viet' },
    loadComponent: () =>
      import('./cms_articles/pages/article_editor/article_editor').then(
        (m) => m.CmsArticleEditorPage,
      ),
  },
  {
    path: 'bai-viet',
    title: 'Bài viết & Quy trình · CMS',
    data: { module: 'cms', menuPath: 'bai-viet' },
    loadComponent: () => import('./cms_articles/cms_articles').then((m) => m.CmsArticles),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'quy-trinh-xuat-ban' },
      { path: 'danh-sach-bai-viet', pathMatch: 'full', redirectTo: 'quy-trinh-xuat-ban' },
      {
        path: 'quy-trinh-xuat-ban',
        title: 'Quy trình & Lên lịch (Kanban) · CMS',
        loadComponent: () =>
          import('./cms_articles/tabs/article_kanban/article_kanban').then((m) => m.CmsArticleKanbanTab),
      },
      {
        path: 'chuyen-muc-bai-viet',
        title: 'Chuyên mục bài viết · CMS',
        loadComponent: () =>
          import('./cms_articles/tabs/category_list/category_list').then((m) => m.CmsCategoryListTab),
      },
    ],
  },
  {
    path: 'trang-va-section',
    title: 'Trình sửa Web trực tiếp · CMS',
    data: { module: 'cms', menuPath: 'trang-va-section' },
    loadComponent: () =>
      import('./cms_pages/tabs/section_manager/section_manager').then((m) => m.CmsSectionManagerTab),
  },
  {
    path: 'san-pham',
    title: 'Sản phẩm hiển thị · CMS',
    data: { module: 'cms', menuPath: 'san-pham' },
    loadComponent: () => import('./cms_products/cms_products').then((m) => m.CmsProducts),
  },
  {
    path: 'kho',
    title: 'Kho nội dung & Media · CMS',
    data: { module: 'cms', menuPath: 'kho' },
    loadComponent: () => import('./cms_vault/cms_vault').then((m) => m.CmsVault),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'media' },
      {
        path: 'media',
        title: 'Kho Media · CMS',
        loadComponent: () => import('./cms_media/cms_media').then((m) => m.CmsMedia),
      },
      {
        path: 'bai-viet',
        title: 'Kho bài viết · CMS',
        loadComponent: () =>
          import('./cms_vault/tabs/vault_articles/vault_articles').then((m) => m.CmsVaultArticlesTab),
      },
      {
        path: 'luu-nhap',
        title: 'Kho lưu nháp cá nhân · CMS',
        loadComponent: () =>
          import('./cms_vault/tabs/vault_drafts/vault_drafts').then((m) => m.CmsVaultDraftsTab),
      },
    ],
  },
  { path: 'kho-media', redirectTo: 'kho/media', pathMatch: 'full' },
  { path: 'phan-tich', redirectTo: 'tong-quan', pathMatch: 'prefix' },
  // Giữ đường dẫn cũ tương thích ngược
  { path: 'banner-hero', redirectTo: 'trang-va-section', pathMatch: 'prefix' },
];
