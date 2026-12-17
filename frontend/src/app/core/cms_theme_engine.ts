import { CmsThemePresetId } from './cms_builder_schema';

export interface CmsThemePresetDefinition {
  id: CmsThemePresetId;
  name: string;
  description: string;
  cssVars: Record<string, string>;
}

/**
 * Bộ Theme Preset cho CMS Page Builder.
 * Toàn bộ giá trị đều ánh xạ nghiêm ngặt sang bảng token màu đã duyệt trong src/frontend/src/styles.css
 * (không tự bịa màu ngoài brand, không gradient, radius tối đa 3px).
 */
export const CMS_THEME_PRESETS: readonly CmsThemePresetDefinition[] = [
  {
    id: 'saigon-classic',
    name: 'Sài Gòn Cổ Điển',
    description: 'Giấy báo be ấm, nhấn đỏ gạch & xanh vịt truyền thống',
    cssVars: {
      '--cms-page-bg': 'var(--color-be)',
      '--cms-surface-primary': 'var(--color-be)',
      '--cms-surface-secondary': 'var(--color-be-card)',
      '--cms-surface-hero': 'var(--color-nau-dam)',
      '--cms-ink-primary': 'var(--color-den)',
      '--cms-ink-muted': 'var(--color-nau-xam)',
      '--cms-ink-on-dark': 'var(--color-be)',
      '--cms-accent': 'var(--color-do)',
      '--cms-accent-hover': 'var(--color-do-hover)',
      '--cms-accent-alt': 'var(--color-xanh-dam)',
      '--cms-highlight': 'var(--color-vang-chanh)',
      '--cms-border': 'var(--color-vien-co)',
    },
  },
  {
    id: 'phin-dem',
    name: 'Phin Đêm Rang Mộc',
    description: 'Tông nâu rang đậm sâu lắng, điểm nhấn vàng chanh & nâu đất',
    cssVars: {
      '--cms-page-bg': 'var(--color-nau-dam)',
      '--cms-surface-primary': 'var(--color-be-card)',
      '--cms-surface-secondary': 'var(--color-be)',
      '--cms-surface-hero': 'var(--color-den)',
      '--cms-ink-primary': 'var(--color-den)',
      '--cms-ink-muted': 'var(--color-nau-xam)',
      '--cms-ink-on-dark': 'var(--color-trang)',
      '--cms-accent': 'var(--color-nau-dat)',
      '--cms-accent-hover': 'var(--color-do)',
      '--cms-accent-alt': 'var(--color-xanh-dam)',
      '--cms-highlight': 'var(--color-vang-chanh)',
      '--cms-border': 'var(--color-vien-co)',
    },
  },
  {
    id: 'cho-lon-jade',
    name: 'Xanh Chợ Lớn',
    description: 'Tông xanh vịt đậm & xanh ngọc nhạt cổ điển, điểm nhấn đỏ gạch',
    cssVars: {
      '--cms-page-bg': 'var(--color-be)',
      '--cms-surface-primary': 'var(--color-trang)',
      '--cms-surface-secondary': 'var(--color-be)',
      '--cms-surface-hero': 'var(--color-xanh-dam)',
      '--cms-ink-primary': 'var(--color-den)',
      '--cms-ink-muted': 'var(--color-nau-xam)',
      '--cms-ink-on-dark': 'var(--color-trang)',
      '--cms-accent': 'var(--color-xanh-dam)',
      '--cms-accent-hover': 'var(--color-do)',
      '--cms-accent-alt': 'var(--color-xanh-duong)',
      '--cms-highlight': 'var(--color-vang-chanh)',
      '--cms-border': 'var(--color-vien-co)',
    },
  },
];

export function applyCmsThemePreset(host: HTMLElement | null, presetId: CmsThemePresetId): void {
  if (!host) return;
  const preset = CMS_THEME_PRESETS.find((p) => p.id === presetId) ?? CMS_THEME_PRESETS[0];
  for (const [key, value] of Object.entries(preset.cssVars)) {
    host.style.setProperty(key, value);
  }
}
