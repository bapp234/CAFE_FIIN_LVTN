import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AppLoaderService } from '../../services/app_loader_service';

const TICKET_BARCODE_WIDTHS = [
  2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 2, 3, 1, 2, 1, 3, 1, 2, 2, 1, 2, 1, 3, 1, 2, 2, 1,
] as const;

const ADMIN_MODULES_META = [
  { key: 'CMS', tone: 'cms', threshold: 22 },
  { key: 'CRM', tone: 'crm', threshold: 44 },
  { key: 'HRM', tone: 'hrm', threshold: 66 },
  { key: 'ERP', tone: 'erp', threshold: 86 },
] as const;

@Component({
  selector: 'app-widget-global-loader',
  templateUrl: './globalLoader.html',
  styleUrl: './globalLoader.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetGlobalLoader {
  readonly loader = inject(AppLoaderService);

  readonly adminModules = ADMIN_MODULES_META;
  readonly barcodeWidths = TICKET_BARCODE_WIDTHS;

  readonly roundedProgress = computed(() => Math.min(100, Math.round(this.loader.progress())));

  /** Chiều cao mực cà phê dâng trong ly SVG Mẫu 1 (0 -> 35 đơn vị SVG) */
  readonly phinFillHeight = computed(() => Math.round((this.roundedProgress() / 100) * 35));
  readonly phinFillY = computed(() => 109 - this.phinFillHeight());

  /** Độ trượt tờ phiếu từ khe máy in cho Mẫu 6 (-55% -> 0%) */
  readonly ticketSlidePercent = computed(() => -52 + (this.roundedProgress() / 100) * 52);

  /** Số vạch mã vạch đã sáng theo % ở Mẫu 6 */
  readonly litBarcodeCount = computed(() =>
    Math.round((this.roundedProgress() / 100) * this.barcodeWidths.length),
  );
}
