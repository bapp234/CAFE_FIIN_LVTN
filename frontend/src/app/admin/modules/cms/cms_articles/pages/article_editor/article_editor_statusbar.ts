import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideFileText, LucideMaximize2, LucideMinus, LucidePlus } from '@lucide/angular';

@Component({
  selector: 'app-cms-article-editor-statusbar',
  templateUrl: './article_editor_statusbar.html',
  styleUrl: './article_editor_statusbar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideFileText, LucideMaximize2, LucideMinus, LucidePlus],
})
export class CmsArticleEditorStatusBarComponent {
  readonly wordCount = input<number>(0);
  readonly charCount = input<number>(0);
  readonly seoScoreLevel = input<'good' | 'medium' | 'low'>('low');
  readonly seoTooltip = input<string>('');
  readonly seoScorePercent = input<number>(0);
  readonly liveSeoNextTip = input<string>('');
  readonly pageLayout = input<'full' | 'page'>('page');
  readonly zoomPercent = input<number>(100);

  readonly pageLayoutChange = output<'full' | 'page'>();
  readonly zoomOut = output<void>();
  readonly zoomIn = output<void>();
  readonly resetZoom = output<void>();
}
