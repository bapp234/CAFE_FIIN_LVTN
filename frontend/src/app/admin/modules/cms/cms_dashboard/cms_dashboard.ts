import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideClock,
  LucideLayers,
  LucidePieChart,
  LucideRotateCcw,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../shared/components/admin_button/admin_button';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../shared/components/admin_combo_box/admin_combo_box';
import {
  AdminDonutChartComponent,
  DonutChartItem,
} from '../../../shared/components/admin_donut_chart/admin_donut_chart';
import { AdminStatCard } from '../../../shared/components/admin_stat_card/admin_stat_card';
import { AdminSubHeaderComponent } from '../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../shared/services/admin_toast_service';
import { CmsRecentArticlesCardComponent } from '../components/cms_recent_articles_card/cms_recent_articles_card';
import {
  CmsAdminDashboardDto,
  CmsCategoryStatDto,
  CmsDashboardKpiDto,
} from '../models/cms_models';
import { CmsAdminService } from '../services/cms_admin_service';

export interface DonutSegment {
  name: string;
  published: number;
  total: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

const DONUT_COLORS = ['#2F5D58', '#9B2D20', '#B86B43', '#2E5A88', '#6B6157'];

@Component({
  selector: 'app-cms-dashboard',
  imports: [
    CommonModule,
    RouterLink,
    LucideClock,
    LucideRotateCcw,
    LucideLayers,
    LucidePieChart,
    AdminButtonComponent,
    AdminComboBoxComponent,
    AdminDonutChartComponent,
    AdminStatCard,
    AdminSubHeaderComponent,
    CmsRecentArticlesCardComponent,
  ],
  templateUrl: './cms_dashboard.html',
  styleUrl: './cms_dashboard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class CmsDashboard implements OnInit {
  private readonly cmsService = inject(CmsAdminService);
  private readonly toastService = inject(AdminToastService);

  readonly isLoading = signal<boolean>(false);

  private readonly now = new Date();
  readonly selectedMonth = signal(this.now.getMonth() + 1);
  readonly selectedYear = signal(String(this.now.getFullYear()));

  readonly monthOptions: ComboOption[] = Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: `Tháng ${i + 1}`,
  }));

  readonly yearOptions: ComboOption[] = [
    { value: String(this.now.getFullYear() - 1), label: `Năm ${this.now.getFullYear() - 1}` },
    { value: String(this.now.getFullYear()), label: `Năm ${this.now.getFullYear()}` },
    { value: String(this.now.getFullYear() + 1), label: `Năm ${this.now.getFullYear() + 1}` },
  ];

  readonly selectedMonthString = computed(() => String(this.selectedMonth()));

  readonly kpi = signal<CmsDashboardKpiDto>({
    totalPublishedArticles: 0,
    totalDraftArticles: 0,
    totalScheduledArticles: 0,
    totalArticles: 0,
    totalArticleViews: 0,
    totalActiveBanners: 0,
    totalActiveSubscribers: 0,
    totalCategories: 0,
    totalStaticPages: 0,
  });

  readonly recentArticles = signal<CmsAdminDashboardDto['recentArticles']>([]);
  readonly recentSubscribers = signal<CmsAdminDashboardDto['recentSubscribers']>([]);
  readonly categoryStats = signal<CmsCategoryStatDto[]>([]);

  readonly statusDonutItems = computed<DonutChartItem[]>(() => {
    const k = this.kpi();
    return [
      { id: 'published', label: 'Đã xuất bản (Công khai)', value: k.totalPublishedArticles, color: '#2F5D58' },
      { id: 'scheduled', label: 'Đã lên lịch (Hẹn giờ)', value: k.totalScheduledArticles, color: '#2E5A88' },
      { id: 'draft', label: 'Bản nháp (Đang biên tập)', value: k.totalDraftArticles, color: '#B86B43' },
    ];
  });

  readonly categoryDonutItems = computed<DonutChartItem[]>(() =>
    this.categoryStats().map((c, idx) => ({
      id: c.categoryId,
      label: c.categoryName,
      value: c.totalArticles,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      displayValue: `${c.publishedArticles}/${c.totalArticles}`,
    })),
  );

  ngOnInit(): void {
    this.loadDashboard();
  }

  async loadDashboard(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(
        this.cmsService.getDashboard(this.selectedMonth(), Number(this.selectedYear())),
      );
      if (res.success && res.data) {
        this.kpi.set(res.data.kpi);
        this.recentArticles.set(res.data.recentArticles || []);
        this.recentSubscribers.set(res.data.recentSubscribers || []);
        this.categoryStats.set(res.data.categoryStats || []);
      } else {
        this.toastService.error(res.message || 'Không thể tải dữ liệu bảng điều khiển CMS.');
      }
    } catch (err: any) {
      this.toastService.error(err?.error?.message || 'Lỗi kết nối khi tải dữ liệu CMS.');
    } finally {
      this.isLoading.set(false);
    }
  }

  onMonthChange(val: string): void {
    this.selectedMonth.set(Number(val) || 1);
    void this.loadDashboard();
  }

  onYearChange(val: string): void {
    this.selectedYear.set(val);
    void this.loadDashboard();
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'Published':
        return 'status-published';
      case 'Scheduled':
        return 'status-scheduled';
      case 'Draft':
        return 'status-draft';
      case 'Archived':
        return 'status-archived';
      default:
        return 'status-draft';
    }
  }

  getStatusLabel(status: string): string {
    switch (status) {
      case 'Published':
        return 'Đã xuất bản';
      case 'Scheduled':
        return 'Hẹn giờ';
      case 'Draft':
        return 'Bản nháp';
      case 'Archived':
        return 'Lưu trữ';
      default:
        return status || 'Bản nháp';
    }
  }
}
