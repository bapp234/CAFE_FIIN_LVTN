import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { buildStorefrontUrl } from '../../../../../core/api_config';
import {
  LucideExternalLink,
  LucideEye,
  LucideFileText,
  LucidePencil,
} from '@lucide/angular';
import {
  AdminGridTableComponent,
  GridColumn,
  GridRow,
} from '../../../../shared/components/admin_grid_table/admin_grid_table';
import {
  AdminStatusBadge,
  BadgeVariant,
} from '../../../../shared/components/admin_status_badge/admin_status_badge';
import { CmsArticleListItemDto } from '../../models/cms_models';

@Component({
  selector: 'app-cms-recent-articles-card',
  templateUrl: './cms_recent_articles_card.html',
  styleUrl: './cms_recent_articles_card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    AdminGridTableComponent,
    AdminStatusBadge,
    LucideFileText,
    LucideEye,
    LucideExternalLink,
    LucidePencil,
  ],
})
export class CmsRecentArticlesCardComponent {
  private readonly router = inject(Router);

  readonly articles = input.required<CmsArticleListItemDto[]>();
  readonly loading = input<boolean>(false);

  readonly columns: GridColumn[] = [
    { key: 'title', label: 'Tiêu đề & Đường dẫn', minWidth: '22rem' },
    { key: 'status', label: 'Trạng thái', width: '9.5rem', align: 'center' },
    { key: 'authorName', label: 'Người viết', width: '13rem' },
    { key: 'viewCount', label: 'Lượt xem', width: '7.5rem', align: 'right' },
    { key: 'updatedAt', label: 'Ngày tạo / sửa đổi', width: '10.5rem', align: 'center' },
  ];

  readonly rows = computed<GridRow[]>(() =>
    this.articles().map((a) => ({
      _id: String(a.articleId),
      _raw: a,
      ...a,
      effectiveStatus: a.effectiveStatus || a.status,
    })),
  );

  getRaw(row: GridRow): CmsArticleListItemDto {
    return (row['_raw'] ?? row) as CmsArticleListItemDto;
  }

  getStatusVariant(status: string): BadgeVariant {
    switch (status) {
      case 'Published':
        return 'success';
      case 'Scheduled':
      case 'PendingReview':
        return 'info';
      case 'InVault':
      case 'Draft':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  getStatusLabel(status: string): string {
    switch (status) {
      case 'Published':
        return 'Đã xuất bản';
      case 'Scheduled':
        return 'Hẹn giờ';
      case 'PendingReview':
        return 'Chờ duyệt';
      case 'InVault':
        return 'Trong Kho';
      case 'Draft':
        return 'Bản nháp';
      case 'Archived':
        return 'Lưu trữ';
      default:
        return status || 'Bản nháp';
    }
  }

  openPublicArticle(slug: string): void {
    window.open(buildStorefrontUrl(`/tin-tuc/${slug}`), '_blank', 'noopener,noreferrer');
  }

  navigateToEdit(art: CmsArticleListItemDto): void {
    void this.router.navigate(['/admin/cms/bai-viet/soan-thao', art.articleId]);
  }
}
