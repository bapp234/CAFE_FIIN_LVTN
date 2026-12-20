import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { buildStorefrontUrl } from '../../../../../core/api_config';
import {
  LucideCalendar,
  LucideClock,
  LucideExternalLink,
  LucideEye,
  LucidePencil,
  LucideUser,
  LucideUserPlus,
  LucideUsers,
} from '@lucide/angular';
import { CmsArticleListItemDto } from '../../models/cms_models';

export type KanbanStatus = 'PendingReview' | 'Scheduled' | 'Published' | 'Archived';

@Component({
  selector: 'app-cms-kanban-card',
  templateUrl: './cms_kanban_card.html',
  styleUrl: './cms_kanban_card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideClock,
    LucideCalendar,
    LucideEye,
    LucidePencil,
    LucideExternalLink,
    LucideUser,
    LucideUserPlus,
    LucideUsers,
  ],
})
export class CmsKanbanCardComponent {
  readonly article = input.required<CmsArticleListItemDto>();
  readonly currentStatus = input.required<KanbanStatus>();

  readonly editArticle = output<CmsArticleListItemDto>();
  readonly previewArticle = output<CmsArticleListItemDto>();
  readonly rescheduleArticle = output<CmsArticleListItemDto>();
  readonly returnToVault = output<CmsArticleListItemDto>();
  readonly requestCollaboration = output<CmsArticleListItemDto>();
  readonly manageCollaborators = output<CmsArticleListItemDto>();
  readonly dragStarted = output<KanbanStatus>();
  readonly dragEnded = output<void>();

  readonly isDragging = signal<boolean>(false);
  readonly canEditArticle = computed<boolean>(() => {
    const article = this.article();
    const status = article.effectiveStatus || article.status;
    return article.canEdit !== false ||
      (article.myCollaborationStatus === 'Approved' && ['Draft', 'PendingReview'].includes(status));
  });

  readonly isOverdueSchedule = computed<boolean>(() => {
    if (this.currentStatus() !== 'Scheduled') return false;
    const pub = this.article().publishedAt;
    if (!pub) return false;
    return new Date(pub).getTime() <= Date.now();
  });

  readonly scheduleRelativeHint = computed<string>(() => {
    if (this.currentStatus() !== 'Scheduled') return '';
    const pub = this.article().publishedAt;
    if (!pub) return 'Chưa ấn định giờ';

    const target = new Date(pub);
    const now = new Date();
    const diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) return 'Đã đến giờ đăng';

    const diffMins = Math.round(diffMs / 60000);
    if (diffMins < 60) return `Còn ${diffMins} phút`;
    const diffHours = Math.round(diffMins / 60);
    if (diffHours < 24) return `Còn ${diffHours} giờ`;
    const diffDays = Math.round(diffHours / 24);
    return `Còn ${diffDays} ngày`;
  });

  collaboratorInitials(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('vi');
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('vi');
  }

  onEdit(event: MouseEvent): void {
    event.stopPropagation();
    this.editArticle.emit(this.article());
  }

  onPreview(event: MouseEvent): void {
    event.stopPropagation();
    this.previewArticle.emit(this.article());
  }

  onReschedule(event: MouseEvent): void {
    event.stopPropagation();
    this.rescheduleArticle.emit(this.article());
  }

  onReturnToVault(event: MouseEvent): void {
    event.stopPropagation();
    this.returnToVault.emit(this.article());
  }

  onRequestCollaboration(event: MouseEvent): void {
    event.stopPropagation();
    this.requestCollaboration.emit(this.article());
  }

  onManageCollaborators(event: MouseEvent): void {
    event.stopPropagation();
    this.manageCollaborators.emit(this.article());
  }

  onOpenPublic(event: MouseEvent): void {
    event.stopPropagation();
    window.open(buildStorefrontUrl(`/tin-tuc/${this.article().slug}`), '_blank', 'noopener,noreferrer');
  }

  onDragStart(event: DragEvent): void {
    this.isDragging.set(true);
    this.dragStarted.emit(this.currentStatus());
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(
        'text/plain',
        JSON.stringify({
          articleId: this.article().articleId,
          fromStatus: this.currentStatus(),
        }),
      );
    }
  }

  onDragEnd(): void {
    this.isDragging.set(false);
    this.dragEnded.emit();
  }
}
