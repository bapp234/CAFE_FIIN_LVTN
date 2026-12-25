export type DiaryPageLayout =
  | 'classic-split'
  | 'photo-right'
  | 'full-bleed-photo'
  | 'editorial-quote';

export interface DiaryLayoutOption {
  readonly value: DiaryPageLayout;
  readonly label: string;
  readonly shortHint: string;
}

export const DIARY_LAYOUT_OPTIONS: readonly DiaryLayoutOption[] = [
  {
    value: 'classic-split',
    label: 'Cổ điển (Ảnh trái · Chữ phải)',
    shortHint: 'Trang trái dán ảnh lưu bút, trang phải mốc năm & câu chuyện',
  },
  {
    value: 'photo-right',
    label: 'Đảo ngược (Chữ trái · Ảnh phải)',
    shortHint: 'Trang trái kể chuyện & mốc năm, trang phải đóng khung ảnh',
  },
  {
    value: 'full-bleed-photo',
    label: 'Ảnh tràn trang + Chú thích',
    shortHint: 'Khung ảnh lớn nổi bật kèm lời bình, trang đối diện trình bày chi tiết',
  },
  {
    value: 'editorial-quote',
    label: 'Trích dẫn tạp chí',
    shortHint: 'Trích dẫn cỡ lớn kèm dấu ngoặc kép và khung ảnh polaroid',
  },
];

export interface DiaryBookPage {
  id: string;
  pageNo: string;
  year: string;
  stampText: string;
  title: string;
  detail: string;
  highlight: string;
  imageUrl: string;
  handwrittenNote: string;
  layout: DiaryPageLayout;
}

export interface DiaryBookConfig {
  heading: string;
  cueText: string;
  coverColor: string;
  paperColor: string;
  ribbonColor: string;
  colophonLeft: string;
  pages: DiaryBookPage[];
}

export const CMS_DIARY_BOOK_PAGE_CODE = 'CMS_DIARY_BOOK';
export const DIARY_BOOK_MIN_PAGES = 2;
export const DIARY_BOOK_MAX_PAGES = 20;

export const DEFAULT_DIARY_BOOK_CONFIG: DiaryBookConfig = {
  heading: 'Hành trình mười năm · 2016 – 2026',
  cueText: '',
  coverColor: '#2F5D58',
  paperColor: '#FAF4E4',
  ribbonColor: '#9B2D20',
  colophonLeft: 'Cà Phê Fiin · Sài Gòn',
  pages: [
    {
      id: 'diary-2016',
      pageNo: 'Trang 01',
      year: '2016',
      stampText: 'KHỞI ĐẦU',
      title: 'Bắt đầu từ mười hai chiếc phin',
      detail:
        'Quầy nhỏ đầu tiên ở góc phố Quận 1 chỉ có chiếc bàn gỗ dài và mẻ rang đầu tay. Không biển hiệu cầu kỳ, chỉ giữ một lời hứa: cà phê mộc, không hương liệu, chờ đủ sáu phút để giọt cốt rơi hết.',
      highlight: 'Góc phố Quận 1 · 12 chiếc phin nhôm',
      imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204138/fiin/products/cf-den.png',
      handwrittenNote: 'Mẻ rang đầu tiên buổi sớm tháng 10/2016',
      layout: 'classic-split',
    },
    {
      id: 'diary-2018',
      pageNo: 'Trang 02',
      year: '2018',
      stampText: 'MỞ RỘNG',
      title: 'Thêm một góc phố quen',
      detail:
        'Mở chi nhánh thứ hai trên đường Võ Văn Tần. Dù thêm quầy pha mới và đông khách hơn, hạt vẫn rang cùng một công thức để người khách quen ghé góc phố nào cũng nhận ra đúng vị Fiin.',
      highlight: 'Chi nhánh thứ 2 · Đường Võ Văn Tần, Quận 3',
      imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204145/fiin/products/cf-sua.png',
      handwrittenNote: 'Buổi sáng khai trương góc phố Quận 3',
      layout: 'photo-right',
    },
    {
      id: 'diary-2022',
      pageNo: 'Trang 03',
      year: '2022',
      stampText: 'VỮNG VÀNG',
      title: 'Giữ lửa qua những ngày phố vắng',
      detail:
        'Những tháng ngày Sài Gòn im ắng sau dịch bệnh cũng là lúc tình cảm khách quen rõ nhất. Quán xoay sang đóng chai cốt phin và rang gói gửi tận cửa để giữ trọn đội ngũ và không tắt lửa xưởng rang.',
      highlight: 'Vượt qua dịch bệnh · Giữ trọn đội ngũ',
      imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204131/fiin/products/cf-bacxiu.png',
      handwrittenNote: 'Từng chai cốt phin gửi qua khe cửa mùa vắng',
      layout: 'classic-split',
    },
    {
      id: 'diary-2024',
      pageNo: 'Trang 04',
      year: '2024',
      stampText: 'PHỤC HỒI',
      title: 'Tìm lại vị đậm nguyên bản',
      detail:
        'Khi nhịp phố nhộn nhịp trở lại, Fiin quay về vùng hạt Buôn Ma Thuột và Cầu Đất, chuẩn hóa mẻ rang mộc 208°C để phục hồi trọn vẹn độ dày và hậu ngọt sâu của ly phin truyền thống.',
      highlight: 'Phục hồi hương vị · Chuẩn rang mộc 208°C',
      imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204141/fiin/products/cf-kemuoi.png',
      handwrittenNote: 'Mẻ rang 208°C và dòng kem muối ra đời',
      layout: 'full-bleed-photo',
    },
    {
      id: 'diary-2026',
      pageNo: 'Trang 05',
      year: '2026',
      stampText: 'HIỆN TẠI',
      title: 'Mười năm vẫn chậm một nhịp phin',
      detail:
        'Hôm nay Fiin có hệ thống chi nhánh khắp Sài Gòn cùng đặt món trực tuyến giao nóng trong 20 phút — chỉ có sáu phút nhỏ giọt qua đáy phin nhôm là vẫn giữ nguyên vẹn như buổi sáng đầu tiên năm 2016.',
      highlight: 'Tròn 10 năm · 2016 đến 2026',
      imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204148/fiin/products/cf-trung.png',
      handwrittenNote: 'Cảm ơn bạn đã ngồi cùng Fiin suốt 10 năm',
      layout: 'classic-split',
    },
  ],
};

const VALID_LAYOUTS: ReadonlySet<string> = new Set<DiaryPageLayout>([
  'classic-split',
  'photo-right',
  'full-bleed-photo',
  'editorial-quote',
]);

function safeString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function safeLayout(value: unknown): DiaryPageLayout {
  return typeof value === 'string' && VALID_LAYOUTS.has(value)
    ? (value as DiaryPageLayout)
    : 'classic-split';
}

export function normalizeDiaryPageNumbers(pages: readonly DiaryBookPage[]): DiaryBookPage[] {
  return pages.map((page, index) => ({
    ...page,
    pageNo: `Trang ${String(index + 1).padStart(2, '0')}`,
  }));
}

export function createEmptyDiaryPage(nextIndex: number): DiaryBookPage {
  const num = String(nextIndex + 1).padStart(2, '0');
  const year = String(new Date().getFullYear());
  return {
    id: `diary-${Date.now()}-${nextIndex}`,
    pageNo: `Trang ${num}`,
    year,
    stampText: 'DẤU ẤN MỚI',
    title: 'Tiêu đề trang nhật ký mới',
    detail: 'Nhập nội dung câu chuyện cho cột mốc mới tại đây...',
    highlight: 'Cà Phê Fiin · Sài Gòn',
    imageUrl: 'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204138/fiin/products/cf-den.png',
    handwrittenNote: 'Ghi chú tay dưới khung ảnh',
    layout: 'classic-split',
  };
}

export function parseDiaryBookJson(raw?: string | null): DiaryBookConfig {
  if (!raw || !raw.trim()) {
    return cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG);
  }

  try {
    const parsed = JSON.parse(raw) as Partial<DiaryBookConfig>;
    const rawPages = Array.isArray(parsed.pages) ? parsed.pages : [];
    const pages: DiaryBookPage[] = rawPages
      .slice(0, DIARY_BOOK_MAX_PAGES)
      .map((item, idx) => {
        const fallback = DEFAULT_DIARY_BOOK_CONFIG.pages[idx % DEFAULT_DIARY_BOOK_CONFIG.pages.length];
        const rec = (item ?? {}) as Partial<DiaryBookPage>;
        return {
          id: safeString(rec.id, `diary-page-${idx + 1}`),
          pageNo: safeString(rec.pageNo, `Trang ${String(idx + 1).padStart(2, '0')}`),
          year: safeString(rec.year, fallback.year),
          stampText: safeString(rec.stampText, fallback.stampText),
          title: safeString(rec.title, fallback.title),
          detail: safeString(rec.detail, fallback.detail),
          highlight: safeString(rec.highlight, fallback.highlight),
          imageUrl: typeof rec.imageUrl === 'string' ? rec.imageUrl.trim() : fallback.imageUrl,
          handwrittenNote: typeof rec.handwrittenNote === 'string' ? rec.handwrittenNote.trim() : '',
          layout: safeLayout(rec.layout),
        };
      });

    if (pages.length < DIARY_BOOK_MIN_PAGES) {
      return cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG);
    }

    return {
      heading: safeString(parsed.heading, DEFAULT_DIARY_BOOK_CONFIG.heading),
      cueText: safeString(parsed.cueText, DEFAULT_DIARY_BOOK_CONFIG.cueText),
      coverColor: safeString(parsed.coverColor, DEFAULT_DIARY_BOOK_CONFIG.coverColor),
      paperColor: safeString(parsed.paperColor, DEFAULT_DIARY_BOOK_CONFIG.paperColor),
      ribbonColor: safeString(parsed.ribbonColor, DEFAULT_DIARY_BOOK_CONFIG.ribbonColor),
      colophonLeft: safeString(parsed.colophonLeft, DEFAULT_DIARY_BOOK_CONFIG.colophonLeft),
      pages,
    };
  } catch {
    return cloneDiaryBookConfig(DEFAULT_DIARY_BOOK_CONFIG);
  }
}

export function cloneDiaryBookConfig(cfg: DiaryBookConfig): DiaryBookConfig {
  return {
    ...cfg,
    pages: cfg.pages.map((p) => ({ ...p })),
  };
}
