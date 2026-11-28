import { ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';

export const ARTICLE_HEADING_OPTIONS: { label: string; value: string }[] = [
  { label: 'Đoạn thường', value: 'P' },
  { label: 'Tiêu đề 1 (H1)', value: 'H1' },
  { label: 'Tiêu đề 2 (H2)', value: 'H2' },
  { label: 'Tiêu đề 3 (H3)', value: 'H3' },
  { label: 'Tiêu đề 4 (H4)', value: 'H4' },
  { label: 'Tiêu đề 5 (H5)', value: 'H5' },
  { label: 'Tiêu đề 6 (H6)', value: 'H6' },
];

export const ARTICLE_FONT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Lora (Mặc định)', value: 'Lora, serif' },
  { label: 'Be Vietnam Pro', value: 'Be Vietnam Pro, sans-serif' },
  { label: 'Roboto Slab', value: 'Roboto Slab, serif' },
  { label: 'Rokkitt', value: 'Rokkitt, serif' },
  { label: 'Times New Roman', value: 'Times New Roman, serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Monospace', value: 'monospace' },
];

export const ARTICLE_FONT_SIZE_OPTIONS: { label: string; value: string }[] = [
  { label: '10px', value: '10px' },
  { label: '11px', value: '11px' },
  { label: '12px', value: '12px' },
  { label: '13px', value: '13px' },
  { label: '14px', value: '14px' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
  { label: '20px', value: '20px' },
  { label: '24px', value: '24px' },
  { label: '28px', value: '28px' },
  { label: '32px', value: '32px' },
  { label: '36px', value: '36px' },
  { label: '48px', value: '48px' },
  { label: '64px', value: '64px' },
];

export const ARTICLE_IMAGE_SOURCE_OPTIONS: ComboOption[] = [
  { value: 'local', label: 'Nhập từ máy' },
  { value: 'vault', label: 'Nhập từ kho' },
];

export const ARTICLE_STATUS_OPTIONS: ComboOption[] = [
  { value: 'Draft', label: 'Bản nháp' },
  { value: 'Scheduled', label: 'Hẹn giờ xuất bản' },
  { value: 'Published', label: 'Xuất bản công khai' },
  { value: 'Archived', label: 'Lưu trữ' },
];
