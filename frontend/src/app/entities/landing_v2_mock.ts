/**
 * DỮ LIỆU MOCK CHO /landing-v2 — CHỦ ĐỀ "TRI ÂN 10 NĂM CÀ PHÊ FIIN (2016 – 2026)"
 * Nhãn rõ: MOCK DATA — tách biệt theo tầng FSD entities để dễ dàng thay bằng Storefront API.
 */

export interface LandingV2Milestone {
  readonly pageNo: string;
  readonly year: string;
  readonly title: string;
  readonly detail: string;
  readonly highlight: string;
  readonly stickerImage: string;
  readonly handwrittenNote: string;
  readonly stampText: string;
}

export interface LandingV2RoastMetric {
  readonly code: string;
  readonly label: string;
  readonly value: string;
  readonly caption: string;
}

export interface LandingV2SignatureItem {
  readonly id: string;
  readonly code: string;
  readonly launchYear: string;
  readonly name: string;
  readonly subtitle: string;
  readonly tastingNotes: readonly string[];
  readonly price: number;
  readonly image: string;
  readonly tag: 'PHIN' | 'DAC_SAN' | 'SANG_TAO';
  readonly badge: string;
}

export interface LandingV2ComboOption {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly price: number;
  readonly image: string;
  readonly shortNote: string;
}

export interface LandingV2JournalHighlight {
  readonly issueNo: string;
  readonly title: string;
  readonly readTime: string;
}

export interface LandingV2Branch {
  readonly code: string;
  readonly name: string;
  readonly address: string;
  readonly hours: string;
  readonly phone: string;
}

export const LANDING_V2_HERO_MEDIA_MOCK = {
  /** Đặt đường dẫn file .mp4 / .webm nếu muốn thay ảnh nền xưởng rang ở Slide 3 bằng video */
  roasteryVideoUrl: '' as string,
  coverIllustration: '/assets/images/hero/fiin-10nam-sticker.png',
  roasteryBackdrop: '/img/admin-login-bg.jpg',
  establishedYear: '2016',
  anniversaryYear: '2026',
  anniversaryYearsCount: '10',
  openHour: 6,
  openMinute: 30,
  closeHour: 22,
  closeMinute: 0,
} as const;

export const LANDING_V2_MILESTONES_MOCK: readonly LandingV2Milestone[] = [
  {
    pageNo: 'Trang 01',
    year: '2016',
    title: 'Bắt đầu từ mười hai chiếc phin',
    detail:
      'Quầy nhỏ đầu tiên ở góc phố Quận 1 chỉ có chiếc bàn gỗ dài và mẻ rang đầu tay. Không biển hiệu cầu kỳ, chỉ giữ một lời hứa: cà phê mộc, không hương liệu, chờ đủ sáu phút để giọt cốt rơi hết.',
    highlight: 'Góc phố Quận 1 · 12 chiếc phin nhôm',
    stickerImage: '/mon/01 Phin Đen Đá.png',
    handwrittenNote: 'Mẻ rang đầu tiên buổi sớm tháng 10/2016',
    stampText: 'KHỞI ĐẦU',
  },
  {
    pageNo: 'Trang 02',
    year: '2018',
    title: 'Thêm một góc phố quen',
    detail:
      'Mở chi nhánh thứ hai trên đường Võ Văn Tần. Dù thêm quầy pha mới và đông khách hơn, hạt vẫn rang cùng một công thức để người khách quen ghé góc phố nào cũng nhận ra đúng vị Fiin.',
    highlight: 'Chi nhánh thứ 2 · Đường Võ Văn Tần, Quận 3',
    stickerImage: '/mon/02 Phin Sữa Đá Sả Sài Gòn.png',
    handwrittenNote: 'Buổi sáng khai trương góc phố Quận 3',
    stampText: 'MỞ RỘNG',
  },
  {
    pageNo: 'Trang 03',
    year: '2022',
    title: 'Giữ lửa qua những ngày phố vắng',
    detail:
      'Những tháng ngày Sài Gòn im ắng sau dịch bệnh cũng là lúc tình cảm khách quen rõ nhất. Quán xoay sang đóng chai cốt phin và rang gói gửi tận cửa để giữ trọn đội ngũ và không tắt lửa xưởng rang.',
    highlight: 'Vượt qua dịch bệnh · Giữ trọn đội ngũ',
    stickerImage: '/mon/03 Bạc Xỉu Sài Gòn Xưa.png',
    handwrittenNote: 'Từng chai cốt phin gửi qua khe cửa mùa vắng',
    stampText: 'VỮNG VÀNG',
  },
  {
    pageNo: 'Trang 04',
    year: '2024',
    title: 'Tìm lại vị đậm nguyên bản',
    detail:
      'Khi nhịp phố nhộn nhịp trở lại, Fiin quay về vùng hạt Buôn Ma Thuột và Cầu Đất, chuẩn hóa mẻ rang mộc 208°C để phục hồi trọn vẹn độ dày và hậu ngọt sâu của ly phin truyền thống.',
    highlight: 'Phục hồi hương vị · Chuẩn rang mộc 208°C',
    stickerImage: '/mon/08 Cà Phê Muối trong Siêu Đất.png',
    handwrittenNote: 'Mẻ rang 208°C và món siêu đất ra đời',
    stampText: 'PHỤC HỒI',
  },
  {
    pageNo: 'Trang 05',
    year: '2026',
    title: 'Mười năm vẫn chậm một nhịp phin',
    detail:
      'Hôm nay Fiin có ba chi nhánh cùng hệ thống đặt món trực tuyến giao nóng trong 20 phút — chỉ có sáu phút nhỏ giọt qua đáy phin nhôm là vẫn giữ nguyên vẹn như buổi sáng đầu tiên năm 2016.',
    highlight: 'Tròn 10 năm · 2016 đến 2026',
    stickerImage: '/mon/10 Cà Phê Trứng Đánh Bông.png',
    handwrittenNote: 'Cảm ơn bạn đã ngồi cùng Fiin suốt 10 năm',
    stampText: 'HIỆN TẠI',
  },
];

export const LANDING_V2_ROAST_METRICS_MOCK: readonly LandingV2RoastMetric[] = [
  {
    code: '01',
    label: 'NHIỆT ĐỘ RANG MỘC',
    value: '208°C',
    caption: 'Dừng đúng ngưỡng nâu đậm để mở hương socola đen và hạt dẻ, không đắng khét.',
  },
  {
    code: '02',
    label: 'TỈ LỆ PHIN NHÔM',
    value: '25g : 75ml',
    caption: 'Ủ nở bột cà phê ở 94°C trong 45 giây đầu trước khi rót nước chiết xuất.',
  },
  {
    code: '03',
    label: 'THỜI GIAN NHỎ GIỌT',
    value: '06:00',
    caption: 'Sáu phút rơi đều từng giọt cốt sánh đặc — kỷ luật không đổi suốt một thập kỷ.',
  },
];

export const LANDING_V2_SIGNATURES_MOCK: readonly LandingV2SignatureItem[] = [
  {
    id: 'phin-den-da',
    code: 'FN-01',
    launchYear: '2016',
    name: 'Phin Đen Đá Sài Gòn',
    subtitle: 'Ly phin đầu tiên của năm 2016 — đậm vị rang mộc, hậu ngọt sâu',
    tastingNotes: ['Socola đen', 'Hạt rang', 'Đậm đà'],
    price: 29000,
    image: '/assets/images/products/cf-den.png',
    tag: 'PHIN',
    badge: 'NGUYÊN BẢN 2016',
  },
  {
    id: 'phin-sua-da',
    code: 'FN-02',
    launchYear: '2016',
    name: 'Phin Sữa Đá Sài Gòn',
    subtitle: 'Cốt phin sánh hòa cùng sữa đặc thơm béo, gắn bó suốt 10 mùa nắng',
    tastingNotes: ['Caramel', 'Béo ngậy', 'Thơm phin'],
    price: 35000,
    image: '/assets/images/products/cf-sua.png',
    tag: 'PHIN',
    badge: 'ĐƯỢC YÊU NHẤT',
  },
  {
    id: 'bac-xiu-xua',
    code: 'FN-03',
    launchYear: '2018',
    name: 'Bạc Xỉu Sài Gòn Xưa',
    subtitle: 'Ba tầng sữa tươi và sữa đặc thoảng nhẹ hương cà phê phin sáng',
    tastingNotes: ['Sữa tươi', 'Ngọt thanh', 'Êm dịu'],
    price: 35000,
    image: '/assets/images/products/cf-bacxiu.png',
    tag: 'PHIN',
    badge: 'CỔ ĐIỂN',
  },
  {
    id: 'ca-phe-muoi-sieu-dat',
    code: 'FN-04',
    launchYear: '2021',
    name: 'Cà Phê Kem Muối',
    subtitle: 'Lớp kem muối mặn ngọt sánh mịn cân bằng trên nền cốt phin đậm vị',
    tastingNotes: ['Kem muối', 'Mặn nhẹ', 'Sánh mịn'],
    price: 45000,
    image: '/assets/images/products/cf-kemuoi.png',
    tag: 'DAC_SAN',
    badge: 'ĐẶC SẢN',
  },
  {
    id: 'ca-phe-trung',
    code: 'FN-05',
    launchYear: '2023',
    name: 'Cà Phê Trứng Đánh Bông',
    subtitle: 'Kem trứng đánh tay mịn mượt phủ trên lớp cốt phin nóng hổi',
    tastingNotes: ['Béo mịn', 'Mật ong', 'Nóng hổi'],
    price: 49000,
    image: '/assets/images/products/cf-trung.png',
    tag: 'DAC_SAN',
    badge: 'THỦ CÔNG',
  },
  {
    id: 'ca-phe-cot-dua',
    code: 'FN-06',
    launchYear: '2025',
    name: 'Cà Phê Cốt Dừa',
    subtitle: 'Cốt dừa Bến Tre xay tuyết mát lạnh kết hợp cốt phin rang mộc',
    tastingNotes: ['Dừa thơm', 'Mát lạnh', 'Cân bằng'],
    price: 45000,
    image: '/assets/images/products/cf-cotdua.png',
    tag: 'SANG_TAO',
    badge: 'MÙA HÈ',
  },
];

export const LANDING_V2_COMBO_DRINKS_MOCK: readonly LandingV2ComboOption[] = [
  {
    id: 'combo-phin-sua',
    sku: 'CF-02',
    name: 'Phin Sữa Đá Sài Gòn',
    price: 35000,
    image: '/mon/02 Phin Sữa Đá Sả Sài Gòn.png',
    shortNote: 'Cỡ vừa · Ít đá',
  },
  {
    id: 'combo-phin-den',
    sku: 'CF-01',
    name: 'Phin Đen Đá Rang Mộc',
    price: 29000,
    image: '/mon/01 Phin Đen Đá.png',
    shortNote: 'Cỡ vừa · Đậm vị',
  },
  {
    id: 'combo-muoi',
    sku: 'CF-08',
    name: 'Cà Phê Muối Siêu Đất',
    price: 45000,
    image: '/mon/08 Cà Phê Muối trong Siêu Đất.png',
    shortNote: 'Đặc sản · Kem muối',
  },
];

export const LANDING_V2_COMBO_PASTRIES_MOCK: readonly LandingV2ComboOption[] = [
  {
    id: 'pastry-flan',
    sku: 'BK-36',
    name: 'Bánh Flan Cà Phê',
    price: 25000,
    image: '/mon/36 Bánh Flan Cà Phê.png',
    shortNote: 'Mềm mịn · Sốt phin',
  },
  {
    id: 'pastry-banh-bo',
    sku: 'BK-37',
    name: 'Bánh Bò Thốt Nốt Nướng',
    price: 28000,
    image: '/mon/37 Bánh Bò Thốt Nốt Nướng.png',
    shortNote: 'Nướng nóng mỗi sáng',
  },
  {
    id: 'pastry-bong-lan',
    sku: 'BK-39',
    name: 'Bánh Bông Lan Trứng Muối',
    price: 32000,
    image: '/mon/39 Bánh Bông Lan Trứng Muối.png',
    shortNote: 'Chà bông · Sốt dầu trứng',
  },
];

export const LANDING_V2_JOURNAL_HIGHLIGHTS_MOCK: readonly LandingV2JournalHighlight[] = [
  {
    issueNo: 'KÝ SỰ 10 NĂM · SỐ 01',
    title: 'Vì sao ly phin 6 giờ sáng vẫn là thói quen khó bỏ của người Sài Gòn?',
    readTime: '4 phút đọc',
  },
  {
    issueNo: 'KÝ SỰ 10 NĂM · SỐ 02',
    title: 'Bên trong mẻ rang mộc 208°C không đổi từ năm 2016 tại xưởng Fiin',
    readTime: '3 phút đọc',
  },
];

export const LANDING_V2_BRANCHES_MOCK: readonly LandingV2Branch[] = [
  {
    code: 'CN-01 · 2016',
    name: 'Fiin Sài Gòn · Đồng Khởi',
    address: '84 Lý Tự Trọng, P. Bến Thành, Quận 1, TP. HCM',
    hours: '06:30 – 22:00',
    phone: '028 3822 2016',
  },
  {
    code: 'CN-02 · 2020',
    name: 'Fiin Sài Gòn · Võ Văn Tần',
    address: '216 Võ Văn Tần, P. 5, Quận 3, TP. HCM',
    hours: '06:30 – 22:00',
    phone: '028 3930 2016',
  },
  {
    code: 'CN-03 · 2022',
    name: 'Fiin Xưởng Rang · Phan Xích Long',
    address: '118 Phan Xích Long, P. 2, Phú Nhuận, TP. HCM',
    hours: '07:00 – 21:30',
    phone: '028 3517 2016',
  },
];
