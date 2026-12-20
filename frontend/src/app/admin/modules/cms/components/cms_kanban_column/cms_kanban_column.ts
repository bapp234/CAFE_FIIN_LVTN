import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import {
  LucideArchive,
  LucideCalendar,
  LucideCheckCircle2,
  LucideClock,
  LucideInbox,
} from '@lucide/angular';
import { CmsArticleListItemDto } from '../../models/cms_models';
import { CmsKanbanCardComponent, KanbanStatus } from '../cms_kanban_card/cms_kanban_card';

@Component({
  selector: 'app-cms-kanban-column',
  templateUrl: './cms_kanban_column.html',
  styleUrl: './cms_kanban_column.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    CmsKanbanCardComponent,
    LucideClock,
    LucideCalendar,
    LucideCheckCircle2,
    LucideArchive,
    LucideInbox,
  ],
})
export class CmsKanbanColumnComponent {
  readonly statusKey = input.required<KanbanStatus>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly accentColor = input<string>('#6B6157');
  readonly articles = input.required<CmsArticleListItemDto[]>();
  readonly isDropDisabled = input<boolean>(false);

  readonly articleDropped = output<{
    articleId: number;
    targetStatus: KanbanStatus;
    fromStatus: KanbanStatus;
  }>();
  readonly editArticle = output<CmsArticleListItemDto>();
  readonly previewArticle = output<CmsArticleListItemDto>();
  readonly rescheduleArticle = output<CmsArticleListItemDto>();
  readonly returnToVault = output<CmsArticleListItemDto>();
  readonly requestCollaboration = output<CmsArticleListItemDto>();
  readonly manageCollaborators = output<CmsArticleListItemDto>();
  readonly dragStarted = output<KanbanStatus>();
  readonly dragEnded = output<void>();

  readonly isDragOver = signal<boolean>(false);

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.isDropDisabled()) {
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'none';
      }
      this.isDragOver.set(false);
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    const target = event.currentTarget as HTMLElement;
    const related = event.relatedTarget as Node | null;
    if (!target.contains(related)) {
      this.isDragOver.set(false);
    }
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
    const dataStr = event.dataTransfer?.getData('text/plain');
    if (!dataStr) return;

    try {
      const data = JSON.parse(dataStr) as { articleId?: number; fromStatus?: KanbanStatus };
      if (data?.articleId && data.fromStatus && data.fromStatus !== this.statusKey()) {
        this.articleDropped.emit({
          articleId: data.articleId,
          targetStatus: this.statusKey(),
          fromStatus: data.fromStatus,
        });
      }
    } catch {
      // ignore invalid drag data
    }
  }
}
