import { resolveBackendUrl } from './api_config';
import { PublicCmsSectionDto } from '../services/cms_public_service';

export type CmsThemePresetId = 'saigon-classic' | 'phin-dem' | 'cho-lon-jade';

export type CmsSectionLayout =
  | 'hero-fullbleed'
  | 'cols-1'
  | 'cols-2-50-50'
  | 'cols-2-60-40'
  | 'cols-2-40-60'
  | 'cols-3';

export type CmsSurfaceToken = 'be' | 'be-card' | 'trang' | 'nau-dam' | 'xanh-dam';
export type CmsMotionPreset = 'none' | 'fade-up' | 'stagger-cards' | 'parallax-depth' | 'vintage-stamp-pop';
export type CmsAlign = 'left' | 'center' | 'right';
export type CmsPaddingSize = 'none' | 'sm' | 'md' | 'lg';

export type CmsComponentType =
  | 'HEADING'
  | 'PARAGRAPH'
  | 'BUTTON_GROUP'
  | 'IMAGE_FRAME'
  | 'TRUST_BAR'
  | 'MARQUEE'
  | 'PRODUCT_MENU'
  | 'VOUCHER_LIST'
  | 'PAIRING_COMBO'
  | 'ARTICLE_FEED'
  | 'NEWSLETTER_BOX'
  | 'DIVIDER';

export interface CmsComponentProps {
  // HEADING
  eyebrow?: string;
  text?: string;
  italicLine?: string;
  level?: 'h1' | 'h2' | 'h3';
  align?: CmsAlign;
  textColor?: 'auto' | 'light' | 'dark' | 'accent';

  // PARAGRAPH
  body?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'full';

  // BUTTON_GROUP
  primaryLabel?: string;
  primaryLink?: string;
  primaryTone?: 'do' | 'xanh-dam' | 'trang';
  secondaryLabel?: string;
  secondaryLink?: string;

  // IMAGE_FRAME
  imageUrl?: string;
  alt?: string;
  aspectRatio?: '16/9' | '4/3' | '1/1' | '3/4';
  objectFit?: 'cover' | 'contain';
  caption?: string;

  // TRUST_BAR & MARQUEE
  items?: string[];

  // PRODUCT_MENU
  title?: string;
  subtitle?: string;
  showCategoryTabs?: boolean;
  categoryFilter?: string;
  columns?: 2 | 3 | 4;
  limit?: number;
  featuredOnly?: boolean;

  // PAIRING_COMBO
  heroImage?: string;

  // DIVIDER
  style?: 'solid' | 'dashed' | 'space';
}

export interface CmsComponentNode {
  id: string;
  type: CmsComponentType;
  label: string;
  isVisible: boolean;
  props: CmsComponentProps;
}

export interface CmsColumnNode {
  id: string;
  components: CmsComponentNode[];
}

export interface CmsSectionSettings {
  surface: CmsSurfaceToken;
  backgroundImage?: string;
  overlayOpacity?: number; // 0 -> 85 (%)
  padding: CmsPaddingSize;
  fullWidth?: boolean;
  minHeight?: 'auto' | 'hero-md' | 'hero-lg';
  motion: CmsMotionPreset;
}

export interface CmsSectionNode {
  id: string;
  name: string;
  layout: CmsSectionLayout;
  isVisible: boolean;
  settings: CmsSectionSettings;
  columns: CmsColumnNode[];
}

export interface CmsPageBlueprint {
  version: 2;
  pageGroup: string;
  theme: CmsThemePresetId;
  sections: CmsSectionNode[];
}

export interface CmsLayoutPresetMeta {
  layout: CmsSectionLayout;
  label: string;
  columnCount: number;
}

export interface CmsComponentCatalogItem {
  type: CmsComponentType;
  label: string;
  group: 'Cơ bản' | 'Thương mại (Live DB)';
  defaultProps: CmsComponentProps;
}

export const CMS_SECTION_LAYOUTS: readonly CmsLayoutPresetMeta[] = [
  { layout: 'hero-fullbleed', label: 'Hero Ảnh Tràn', columnCount: 1 },
  { layout: 'cols-1', label: '1 Cột', columnCount: 1 },
  { layout: 'cols-2-50-50', label: '2 Cột (50 / 50)', columnCount: 2 },
  { layout: 'cols-2-60-40', label: '2 Cột (60 / 40)', columnCount: 2 },
  { layout: 'cols-2-40-60', label: '2 Cột (40 / 60)', columnCount: 2 },
  { layout: 'cols-3', label: '3 Cột đều', columnCount: 3 },
];

export const CMS_COMPONENT_CATALOG: readonly CmsComponentCatalogItem[] = [
  {
    type: 'HEADING',
    label: 'Tiêu đề',
    group: 'Cơ bản',
    defaultProps: {
      eyebrow: 'CÀ PHÊ FIIN · SÀI GÒN',
      text: 'Tiêu đề mục mới',
      italicLine: '',
      level: 'h2',
      align: 'left',
      textColor: 'auto',
    },
  },
  {
    type: 'PARAGRAPH',
    label: 'Đoạn văn',
    group: 'Cơ bản',
    defaultProps: {
      body: 'Nhập nội dung mô tả hoặc câu chuyện thương hiệu của quán tại đây.',
      align: 'left',
      maxWidth: 'md',
      textColor: 'auto',
    },
  },
  {
    type: 'BUTTON_GROUP',
    label: 'Nút hành động',
    group: 'Cơ bản',
    defaultProps: {
      primaryLabel: 'Đặt Món Ngay',
      primaryLink: '/san-pham',
      primaryTone: 'do',
      secondaryLabel: '',
      secondaryLink: '/home',
      align: 'left',
    },
  },
  {
    type: 'IMAGE_FRAME',
    label: 'Hình ảnh',
    group: 'Cơ bản',
    defaultProps: {
      imageUrl: '/img/admin-login-bg.jpg',
      alt: 'Không gian Cà Phê Fiin',
      aspectRatio: '16/9',
      objectFit: 'cover',
      caption: '',
    },
  },
  {
    type: 'TRUST_BAR',
    label: 'Dải cam kết',
    group: 'Cơ bản',
    defaultProps: {
      items: ['100% Hạt Rang Mộc', 'Giao Nhanh 15 Phút', '4 Chi Nhánh TP.HCM'],
      align: 'center',
    },
  },
  {
    type: 'MARQUEE',
    label: 'Chữ chạy ngang',
    group: 'Cơ bản',
    defaultProps: {
      items: ['CÀ PHÊ PHIN RANG MỘC', 'BẠC XỈU SÀI GÒN', 'TRÀ Ô LONG Ủ LẠNH', 'BÁNH NÓNG GIÒN'],
    },
  },
  {
    type: 'DIVIDER',
    label: 'Đường kẻ / Khoảng cách',
    group: 'Cơ bản',
    defaultProps: {
      style: 'dashed',
    },
  },
  {
    type: 'PRODUCT_MENU',
    label: 'Thực đơn bán hàng',
    group: 'Thương mại (Live DB)',
    defaultProps: {
      eyebrow: 'ĐẶT HÀNG TRỰC TUYẾN',
      title: 'Thực Đơn Bán Chạy',
      subtitle: '',
      showCategoryTabs: true,
      categoryFilter: '',
      columns: 4,
      limit: 8,
      featuredOnly: false,
    },
  },
  {
    type: 'VOUCHER_LIST',
    label: 'Dải Voucher CRM',
    group: 'Thương mại (Live DB)',
    defaultProps: {
      eyebrow: 'ƯU ĐÃI THÀNH VIÊN',
      title: 'Tem Phiếu Giảm Giá',
      subtitle: 'Sao chép mã ưu đãi và áp dụng ngay ở bước thanh toán.',
    },
  },
  {
    type: 'PAIRING_COMBO',
    label: 'Combo Điểm Tâm',
    group: 'Thương mại (Live DB)',
    defaultProps: {
      heroImage: '',
    },
  },
  {
    type: 'ARTICLE_FEED',
    label: 'Bản tin Ký sự CMS',
    group: 'Thương mại (Live DB)',
    defaultProps: {},
  },
  {
    type: 'NEWSLETTER_BOX',
    label: 'Đăng ký nhận tin',
    group: 'Thương mại (Live DB)',
    defaultProps: {},
  },
];

export function createUniqueId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createComponentNode(type: CmsComponentType): CmsComponentNode {
  const catalog = CMS_COMPONENT_CATALOG.find((c) => c.type === type) ?? CMS_COMPONENT_CATALOG[0];
  return {
    id: createUniqueId('cmp'),
    type: catalog.type,
    label: catalog.label,
    isVisible: true,
    props: structuredClone(catalog.defaultProps),
  };
}

export function createEmptySection(layout: CmsSectionLayout, name?: string): CmsSectionNode {
  const meta = CMS_SECTION_LAYOUTS.find((l) => l.layout === layout) ?? CMS_SECTION_LAYOUTS[1];
  const isHero = layout === 'hero-fullbleed';

  const columns: CmsColumnNode[] = Array.from({ length: meta.columnCount }, () => ({
    id: createUniqueId('col'),
    components: [],
  }));

  return {
    id: createUniqueId('sec'),
    name: name || (isHero ? 'Hero Ảnh Tràn' : `Section ${meta.label}`),
    layout,
    isVisible: true,
    settings: {
      surface: isHero ? 'nau-dam' : 'be',
      backgroundImage: isHero ? '/img/admin-login-bg.jpg' : '',
      overlayOpacity: isHero ? 50 : 0,
      padding: isHero ? 'lg' : 'md',
      fullWidth: isHero,
      minHeight: isHero ? 'hero-lg' : 'auto',
      motion: isHero ? 'none' : 'fade-up',
    },
    columns,
  };
}

export function resizeSectionColumns(section: CmsSectionNode, nextLayout: CmsSectionLayout): CmsSectionNode {
  const meta = CMS_SECTION_LAYOUTS.find((l) => l.layout === nextLayout) ?? CMS_SECTION_LAYOUTS[1];
  const targetCount = meta.columnCount;
  const existing = section.columns.map((c) => ({ ...c, components: [...c.components] }));

  if (existing.length < targetCount) {
    while (existing.length < targetCount) {
      existing.push({ id: createUniqueId('col'), components: [] });
    }
  } else if (existing.length > targetCount) {
    // Gộp component ở các cột dư vào cột cuối để không mất nội dung của người dùng
    const kept = existing.slice(0, targetCount);
    const overflow = existing.slice(targetCount).flatMap((c) => c.components);
    kept[targetCount - 1].components = [...kept[targetCount - 1].components, ...overflow];
    return { ...section, layout: nextLayout, columns: kept };
  }

  return { ...section, layout: nextLayout, columns: existing };
}

/**
 * Mẫu khởi đầu chuẩn Mockup Full-Bleed Sài Gòn + Thực Đơn 4 cột (50/50 Thương hiệu & Bán hàng).
 * Người dùng có thể tự do chỉnh sửa, xóa, kéo đổi thứ tự hoặc thêm Section/Component mới trong Admin CMS Builder.
 */
export function createStarterSaigonBlueprint(pageGroup: string = 'LANDING'): CmsPageBlueprint {
  return {
    version: 2,
    pageGroup: pageGroup.toUpperCase(),
    theme: 'saigon-classic',
    sections: [
      {
        id: 'sec_hero_saigon',
        name: 'Hero Không Gian Quán',
        layout: 'hero-fullbleed',
        isVisible: true,
        settings: {
          surface: 'nau-dam',
          backgroundImage: '/img/admin-login-bg.jpg',
          overlayOpacity: 52,
          padding: 'lg',
          fullWidth: true,
          minHeight: 'hero-lg',
          motion: 'none',
        },
        columns: [
          {
            id: 'col_hero_main',
            components: [
              {
                id: 'cmp_hero_heading',
                type: 'HEADING',
                label: 'Tiêu đề chính',
                isVisible: true,
                props: {
                  eyebrow: 'CÀ PHÊ FIIN · SÀI GÒN 1999',
                  text: 'Hương Phin Sài Gòn',
                  italicLine: 'chậm nhịp giữa lòng phố.',
                  level: 'h1',
                  align: 'center',
                  textColor: 'light',
                },
              },
              {
                id: 'cmp_hero_desc',
                type: 'PARAGRAPH',
                label: 'Mô tả ngắn',
                isVisible: true,
                props: {
                  body: 'Rang mộc từng mẻ nhỏ từ 1999 — pha mới tại quầy, giao nóng tận tay.',
                  align: 'center',
                  maxWidth: 'md',
                  textColor: 'light',
                },
              },
              {
                id: 'cmp_hero_cta',
                type: 'BUTTON_GROUP',
                label: 'Nút đặt món',
                isVisible: true,
                props: {
                  primaryLabel: 'Đặt Món Ngay',
                  primaryLink: '/san-pham',
                  primaryTone: 'do',
                  secondaryLabel: 'Xem Thực Đơn',
                  secondaryLink: '/home',
                  align: 'center',
                },
              },
              {
                id: 'cmp_hero_trust',
                type: 'TRUST_BAR',
                label: 'Cam kết thương hiệu',
                isVisible: true,
                props: {
                  items: ['100% Hạt Rang Mộc', 'Giao Nhanh 15 Phút', '4 Chi Nhánh TP.HCM'],
                  align: 'center',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'sec_menu_featured',
        name: 'Thực Đơn Bán Chạy',
        layout: 'cols-1',
        isVisible: true,
        settings: {
          surface: 'be-card',
          backgroundImage: '',
          overlayOpacity: 0,
          padding: 'lg',
          fullWidth: false,
          minHeight: 'auto',
          motion: 'stagger-cards',
        },
        columns: [
          {
            id: 'col_menu_main',
            components: [
              {
                id: 'cmp_menu_live',
                type: 'PRODUCT_MENU',
                label: 'Thực đơn bán hàng',
                isVisible: true,
                props: {
                  eyebrow: 'ĐẶT HÀNG TRỰC TUYẾN',
                  title: 'Thực Đơn Bán Chạy',
                  subtitle: '',
                  showCategoryTabs: true,
                  categoryFilter: '',
                  columns: 4,
                  limit: 8,
                  featuredOnly: false,
                },
              },
            ],
          },
        ],
      },
      {
        id: 'sec_story_3cols',
        name: 'Câu Chuyện Pha Phin (3 Cột)',
        layout: 'cols-3',
        isVisible: true,
        settings: {
          surface: 'be',
          backgroundImage: '',
          overlayOpacity: 0,
          padding: 'md',
          fullWidth: false,
          minHeight: 'auto',
          motion: 'fade-up',
        },
        columns: [
          {
            id: 'col_story_1',
            components: [
              {
                id: 'cmp_s1_head',
                type: 'HEADING',
                label: 'Tiêu đề 01',
                isVisible: true,
                props: {
                  eyebrow: '01 · NGUỒN HẠT',
                  text: 'Rang mộc từng mẻ nhỏ',
                  level: 'h3',
                  align: 'left',
                  textColor: 'dark',
                },
              },
              {
                id: 'cmp_s1_p',
                type: 'PARAGRAPH',
                label: 'Nội dung 01',
                isVisible: true,
                props: {
                  body: 'Tuyển chọn hạt Robusta Đắk Lắk và Arabica Cầu Đất chín đỏ, rang mộc không tẩm bơ hay hương liệu.',
                  align: 'left',
                  maxWidth: 'full',
                  textColor: 'dark',
                },
              },
            ],
          },
          {
            id: 'col_story_2',
            components: [
              {
                id: 'cmp_s2_head',
                type: 'HEADING',
                label: 'Tiêu đề 02',
                isVisible: true,
                props: {
                  eyebrow: '02 · PHIN NHÔM',
                  text: 'Nhỏ giọt chậm chuẩn vị',
                  level: 'h3',
                  align: 'left',
                  textColor: 'dark',
                },
              },
              {
                id: 'cmp_s2_p',
                type: 'PARAGRAPH',
                label: 'Nội dung 02',
                isVisible: true,
                props: {
                  body: 'Ủ nở 30 giây bằng nước 94°C giúp chiết xuất trọn vẹn hậu vị đậm đà đặc trưng của cà phê Sài Gòn.',
                  align: 'left',
                  maxWidth: 'full',
                  textColor: 'dark',
                },
              },
            ],
          },
          {
            id: 'col_story_3',
            components: [
              {
                id: 'cmp_s3_head',
                type: 'HEADING',
                label: 'Tiêu đề 03',
                isVisible: true,
                props: {
                  eyebrow: '03 · ĐỒNG BỘ POS',
                  text: 'Pha mới · Giao tận tay',
                  level: 'h3',
                  align: 'left',
                  textColor: 'dark',
                },
              },
              {
                id: 'cmp_s3_p',
                type: 'PARAGRAPH',
                label: 'Nội dung 03',
                isVisible: true,
                props: {
                  body: 'Đơn đặt trên web chuyển thẳng xuống quầy pha chế POS chi nhánh gần nhất, tùy chỉnh đường đá và topping chính xác.',
                  align: 'left',
                  maxWidth: 'full',
                  textColor: 'dark',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'sec_vouchers_crm',
        name: 'Ưu Đãi Thành Viên',
        layout: 'cols-1',
        isVisible: true,
        settings: {
          surface: 'be-card',
          backgroundImage: '',
          overlayOpacity: 0,
          padding: 'md',
          fullWidth: false,
          minHeight: 'auto',
          motion: 'fade-up',
        },
        columns: [
          {
            id: 'col_vouchers_main',
            components: [
              {
                id: 'cmp_vouchers',
                type: 'VOUCHER_LIST',
                label: 'Dải Voucher CRM',
                isVisible: true,
                props: {
                  eyebrow: 'ƯU ĐÃI CRM FIIN',
                  title: 'Tem Phiếu Giảm Giá',
                  subtitle: 'Sao chép mã ưu đãi và áp dụng ngay ở bước thanh toán.',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'sec_news_feed',
        name: 'Bản Tin Ký Sự',
        layout: 'cols-1',
        isVisible: true,
        settings: {
          surface: 'be',
          backgroundImage: '',
          overlayOpacity: 0,
          padding: 'md',
          fullWidth: false,
          minHeight: 'auto',
          motion: 'fade-up',
        },
        columns: [
          {
            id: 'col_news_main',
            components: [
              {
                id: 'cmp_news',
                type: 'ARTICLE_FEED',
                label: 'Bản tin Ký sự CMS',
                isVisible: true,
                props: {},
              },
            ],
          },
        ],
      },
      {
        id: 'sec_newsletter',
        name: 'Đăng Ký Nhận Tin',
        layout: 'cols-1',
        isVisible: true,
        settings: {
          surface: 'nau-dam',
          backgroundImage: '',
          overlayOpacity: 0,
          padding: 'none',
          fullWidth: true,
          minHeight: 'auto',
          motion: 'fade-up',
        },
        columns: [
          {
            id: 'col_newsletter_main',
            components: [
              {
                id: 'cmp_newsletter',
                type: 'NEWSLETTER_BOX',
                label: 'Đăng ký nhận tin',
                isVisible: true,
                props: {},
              },
            ],
          },
        ],
      },
    ],
  };
}

export function parseCmsBlueprintJson(
  contentJson?: string | null,
  fallbackGroup: string = 'LANDING',
): CmsPageBlueprint | null {
  if (!contentJson?.trim()) return null;
  try {
    const parsed = JSON.parse(contentJson) as Partial<CmsPageBlueprint>;
    if (parsed && parsed.version === 2 && Array.isArray(parsed.sections)) {
      return {
        version: 2,
        pageGroup: (parsed.pageGroup || fallbackGroup).toUpperCase(),
        theme: parsed.theme || 'saigon-classic',
        sections: parsed.sections,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveCmsMediaUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/img/') || trimmed.startsWith('/mon/') || trimmed.startsWith('/assets/images/hero/') || trimmed.startsWith('/assets/images/newsletter/')) {
    return trimmed;
  }
  return resolveBackendUrl(trimmed);
}

/**
 * Fallback hỗ trợ tương thích ngược nếu chưa lưu Blueprint v2 trong StaticPages.
 */
export function buildBlueprintFromLegacySections(
  _legacySections: PublicCmsSectionDto[],
  pageGroup: string = 'LANDING',
): CmsPageBlueprint {
  return createStarterSaigonBlueprint(pageGroup);
}
