import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  LucideExternalLink,
  LucideImageOff,
  LucideMonitor,
  LucideSmartphone,
} from '@lucide/angular';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';

@Component({
  selector: 'app-cms-article-editor-preview',
  templateUrl: './article_editor_preview.html',
  styleUrl: './article_editor_preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    AdminButtonComponent,
    LucideMonitor,
    LucideSmartphone,
    LucideExternalLink,
    LucideImageOff,
  ],
})
export class CmsArticleEditorPreviewComponent {
  readonly viewport = input<'desktop' | 'mobile'>('desktop');
  readonly canOpenPublic = input<boolean>(false);
  readonly categoryName = input<string>('Chuyên mục');
  readonly authorName = input<string>('');
  readonly hasInlineH1 = input<boolean>(false);
  readonly title = input<string>('');
  readonly summary = input<string>('');
  readonly thumbnailUrl = input<string>('');
  readonly imgError = input<boolean>(false);
  readonly caption = input<string>('');
  readonly pullQuote = input<string>('');
  readonly contentHtml = input<string>('');
  readonly relatedProducts = input<any[]>([]);

  readonly viewportChange = output<'desktop' | 'mobile'>();
  readonly openPublic = output<void>();
  readonly imgErrorChange = output<boolean>();
}
