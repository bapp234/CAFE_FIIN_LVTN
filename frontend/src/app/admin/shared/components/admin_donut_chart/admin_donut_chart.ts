import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

export interface DonutChartItem {
  id?: string | number;
  label: string;
  value: number;
  /** Màu tự chọn; nếu bỏ trống sẽ tự động phân bổ theo bảng màu Cafe Saigon Vintage */
  color?: string;
  /** Chuỗi hiển thị tùy biến ở cột số lượng (VD: "2/2 bài"); nếu bỏ trống sẽ hiện "{value} {unitLabel}" */
  displayValue?: string;
}

export interface ComputedDonutSegment {
  id: string;
  label: string;
  value: number;
  displayValue: string;
  percentage: number;
  color: string;
  dashArray: string;
  dashOffset: number;
  raw: DonutChartItem;
}

const DEFAULT_DONUT_PALETTE: readonly string[] = [
  '#2F5D58', // Xanh rêu đậm
  '#9B2D20', // Đỏ gạch Sài Gòn
  '#B86B43', // Nâu đất
  '#2E5A88', // Xanh dương cổ điển
  '#D97706', // Vàng hổ phách
  '#6B6157', // Nâu xám
  '#15803D', // Xanh lá đậm
  '#7C3AED', // Tím trầm
];

@Component({
  selector: 'app-admin-donut-chart',
  templateUrl: './admin_donut_chart.html',
  styleUrl: './admin_donut_chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule],
})
export class AdminDonutChartComponent {
  /** Danh sách dữ liệu đầu vào (chỉ cần label + value, tự động tính tỷ lệ & chia cung tròn) */
  readonly items = input.required<DonutChartItem[]>();
  /** Giá trị hiển thị ở tâm vòng tròn; bỏ trống sẽ tự cộng tổng các items */
  readonly centerValue = input<string | number | null>(null);
  /** Nhãn phụ bên dưới số trung tâm (VD: "Nhân sự", "Lượt ca", "Bài viết") */
  readonly centerLabel = input<string>('');
  /** Đơn vị đếm ở cột chú giải nếu item không có displayValue (VD: "người", "lượt", "bài") */
  readonly unitLabel = input<string>('');
  /** Kích thước vòng tròn SVG tính bằng px (mặc định 180px) */
  readonly size = input<number>(180);
  /** Độ dày vòng tròn (mặc định 20) */
  readonly strokeWidth = input<number>(20);
  /** Hiển thị thanh tiến độ mini dưới mỗi dòng chú giải */
  readonly showProgressBar = input<boolean>(true);
  /** Thông báo khi mảng dữ liệu trống */
  readonly emptyText = input<string>('Chưa có dữ liệu biểu đồ.');

  readonly segmentHover = output<DonutChartItem | null>();

  readonly hoveredId = signal<string | null>(null);

  readonly computedTotal = computed(() =>
    this.items().reduce((acc, it) => acc + Math.max(0, Number(it.value) || 0), 0),
  );

  readonly resolvedCenterValue = computed<string | number>(() => {
    const custom = this.centerValue();
    return custom !== null && custom !== undefined ? custom : this.computedTotal();
  });

  readonly segments = computed<ComputedDonutSegment[]>(() => {
    const list = this.items();
    const total = this.computedTotal();
    const safeTotal = total || 1;
    const radius = 72;
    const circumference = 2 * Math.PI * radius; // ~ 452.389
    let accumulated = 0;
    const unit = this.unitLabel().trim();

    return list.map((it, idx) => {
      const val = Math.max(0, Number(it.value) || 0);
      const ratio = total > 0 ? val / safeTotal : 0;
      const percentage = Math.round(ratio * 100);
      const dashLen = ratio * circumference;
      const dashArray = `${dashLen.toFixed(1)} ${circumference.toFixed(1)}`;
      const dashOffset = -accumulated;
      accumulated += dashLen;

      const color = it.color || DEFAULT_DONUT_PALETTE[idx % DEFAULT_DONUT_PALETTE.length];
      const displayValue = it.displayValue ?? (unit ? `${val} ${unit}` : String(val));

      return {
        id: String(it.id ?? `${idx}_${it.label}`),
        label: it.label,
        value: val,
        displayValue,
        percentage,
        color,
        dashArray,
        dashOffset: Number(dashOffset.toFixed(1)),
        raw: it,
      };
    });
  });

  onHover(seg: ComputedDonutSegment | null): void {
    this.hoveredId.set(seg?.id ?? null);
    this.segmentHover.emit(seg?.raw ?? null);
  }
}
