export interface Photo {
  src: string;
  alt: string;
  caption: string;
  x: number;
  y: number;
  w: number;
  r: number;
  ratio: string;
  depth: number;
  z: number;
  arch: boolean;
  c1: string;
  c2: string;
}

export interface Note {
  main: string;
  sub: string;
  x: number;
  y: number;
  w: number;
  r: number;
  depth: number;
}

export interface Fact {
  k: string;
  v: string;
}

export interface Chapter {
  year: string;
  phase: string;
  tagName: string;
  titleWords: string[];
  textWords: string[];
  facts: Fact[];
  photos: Photo[];
  note: Note;
}

export interface Leaf {
  index: number;
  text?: Chapter;
  photos?: Chapter;
}

export interface Bean {
  x: number;
  y: number;
  s: number;
  r: number;
  o: number;
  b: number;
  depth: number;
}

export const BEANS: Bean[] = [
  { x: 6, y: 14, s: 22, r: -30, o: 0.55, b: 0, depth: 0.8 },
  { x: 92, y: 20, s: 30, r: 40, o: 0.4, b: 2, depth: 1.4 },
  { x: 14, y: 78, s: 36, r: 20, o: 0.35, b: 3, depth: 1.6 },
  { x: 88, y: 74, s: 20, r: -50, o: 0.6, b: 0, depth: 0.6 },
  { x: 48, y: 6, s: 16, r: 70, o: 0.35, b: 1, depth: 1 },
  { x: 70, y: 90, s: 26, r: -20, o: 0.45, b: 1.5, depth: 1.2 },
  { x: 30, y: 92, s: 14, r: 10, o: 0.5, b: 0, depth: 0.5 },
  { x: 3, y: 46, s: 18, r: 55, o: 0.4, b: 1, depth: 0.9 },
];

export const DEFAULT_ALBUM_CHAPTERS: Chapter[] = [
  {
    year: '2016',
    phase: 'CHƯƠNG I • KHỞI NGUỒN',
    tagName: 'Góc phố nhỏ',
    titleWords: ['Mẻ', 'phin', 'đầu', 'tiên', 'giữa', 'lòng', 'Sài', 'Gòn'],
    textWords: [
      'Từ', 'một', 'quầy', 'gỗ', 'nhỏ', 'bên', 'hiên', 'nhà', 'cũ,', 'từng', 'giọt', 'cà', 'phê',
      'phin', 'chậm', 'rãi', 'rơi', 'xuống', 'ly', 'thủy', 'tinh', 'dày.',
    ],
    facts: [
      { k: 'Phút ủ phin', v: '07' },
      { k: 'Độ rang mộc', v: '92°C' },
    ],
    photos: [
      {
        src: '/assets/images/hero/slide-01-desktop.webp',
        alt: 'Không gian quán Cà Phê Fiin ngày đầu',
        caption: 'Sáng sớm góc phố cũ 2016',
        x: 24,
        y: 28,
        w: 44,
        r: -4,
        ratio: '4 / 3',
        depth: 0.9,
        z: 2,
        arch: false,
        c1: '#8b5e3c',
        c2: '#3b2416',
      },
      {
        src: '/assets/images/newsletter/fiin-newsletter.png',
        alt: 'Tách cà phê phin truyền thống',
        caption: 'Giọt phin sánh đậm đầu ngày',
        x: 68,
        y: 54,
        w: 38,
        r: 5,
        ratio: '3 / 4',
        depth: 1.2,
        z: 3,
        arch: true,
        c1: '#a06d46',
        c2: '#462b1a',
      },
    ],
    note: {
      main: '“Chậm một nhịp phin, giữ trọn hương xưa.”',
      sub: 'Nhật ký rang xay • 2016',
      x: 30,
      y: 74,
      w: 42,
      r: -2,
      depth: 0.7,
    },
  },
  {
    year: '2020',
    phase: 'CHƯƠNG II • BẢN SẮC',
    tagName: 'Rang mộc thủ công',
    titleWords: ['Giữ', 'nguyên', 'vị', 'đắng', 'thanh', 'và', 'hậu', 'ngọt'],
    textWords: [
      'Hạt', 'Robusta', 'Cầu', 'Đất', 'và', 'Arabica', 'cao', 'nguyên', 'được', 'phối', 'trộn',
      'theo', 'tỷ', 'lệ', 'riêng', 'cho', 'từng', 'mẻ', 'rang.',
    ],
    facts: [
      { k: 'Vùng nguyên liệu', v: '02' },
      { k: 'Thủ công', v: '100%' },
    ],
    photos: [
      {
        src: '/assets/images/hero/slide-02-desktop.webp',
        alt: 'Hạt cà phê rang mộc',
        caption: 'Mẻ rang thủ công mỗi sáng',
        x: 32,
        y: 30,
        w: 44,
        r: 3,
        ratio: '4 / 3',
        depth: 1.0,
        z: 2,
        arch: false,
        c1: '#7a4f30',
        c2: '#2d1a0f',
      },
      {
        src: '/assets/images/hero/slide-03-desktop.webp',
        alt: 'Góc pha chế phin xưa',
        caption: 'Quầy pha chế đậm chất hoài niệm',
        x: 68,
        y: 58,
        w: 40,
        r: -5,
        ratio: '4 / 3',
        depth: 1.3,
        z: 3,
        arch: false,
        c1: '#956440',
        c2: '#3f2617',
      },
    ],
    note: {
      main: '“Mỗi hạt cà phê là một câu chuyện đất đỏ.”',
      sub: 'Xưởng rang Fiin • 2020',
      x: 28,
      y: 74,
      w: 42,
      r: 2,
      depth: 0.8,
    },
  },
  {
    year: '2026',
    phase: 'CHƯƠNG III • TIẾP NỐI',
    tagName: 'Một thập kỷ',
    titleWords: ['Mười', 'năm', 'một', 'chất', 'phin', 'Sài', 'Gòn'],
    textWords: [
      'Không', 'gian', 'mới', 'nhưng', 'nếp', 'pha', 'cũ', 'vẫn', 'còn', 'nguyên', 'vẹn', 'trong',
      'từng', 'ly', 'cà', 'phê', 'trao', 'tay.',
    ],
    facts: [
      { k: 'Năm gìn giữ', v: '10' },
      { k: 'Món đặc trưng', v: '20+' },
    ],
    photos: [
      {
        src: '/assets/images/hero/slide-03-desktop.webp',
        alt: 'Không gian Cà Phê Fiin hôm nay',
        caption: 'Điểm hẹn quen thuộc giữa phố thị',
        x: 28,
        y: 32,
        w: 45,
        r: -3,
        ratio: '4 / 3',
        depth: 0.9,
        z: 2,
        arch: false,
        c1: '#8b5e3c',
        c2: '#3b2416',
      },
      {
        src: '/assets/images/hero/slide-01-desktop.webp',
        alt: 'Ly phin đậm vị thập kỷ',
        caption: 'Hương vị kết nối nhiều thế hệ',
        x: 68,
        y: 54,
        w: 38,
        r: 4,
        ratio: '3 / 4',
        depth: 1.2,
        z: 3,
        arch: true,
        c1: '#a06d46',
        c2: '#462b1a',
      },
    ],
    note: {
      main: '“Cảm ơn bạn đã đồng hành suốt một thập kỷ.”',
      sub: 'Cà Phê Fiin • 2016 – 2026',
      x: 32,
      y: 74,
      w: 42,
      r: -2,
      depth: 0.7,
    },
  },
];

export function buildAlbumLeaves(chapters: Chapter[]): Leaf[] {
  if (!chapters.length) return [{ index: 0 }];
  const leaves: Leaf[] = [{ index: 0, photos: chapters[0] }];
  for (let i = 1; i < chapters.length; i++) {
    leaves.push({ index: i, text: chapters[i - 1], photos: chapters[i] });
  }
  leaves.push({ index: chapters.length, text: chapters[chapters.length - 1] });
  return leaves;
}
