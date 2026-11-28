import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAlignCenter,
  LucideAlignLeft,
  LucideAlignRight,
  LucideBold,
  LucideCode,
  LucideColumns2,
  LucideItalic,
  LucideLink,
  LucideList,
  LucideListOrdered,
  LucideMinus,
  LucideQuote,
  LucideRedo2,
  LucideRemoveFormatting,
  LucideTrash2,
  LucideUnderline,
  LucideUndo2,
} from '@lucide/angular';
import { AdminComboBoxComponent } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import {
  ARTICLE_FONT_OPTIONS,
  ARTICLE_FONT_SIZE_OPTIONS,
  ARTICLE_HEADING_OPTIONS,
  ARTICLE_IMAGE_SOURCE_OPTIONS,
} from './article_editor.constants';
import { ActiveFormatState } from './article_editor_helpers';

@Component({
  selector: 'app-cms-article-editor-ribbon',
  templateUrl: './article_editor_ribbon.html',
  styleUrl: './article_editor_ribbon.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    LucideUndo2,
    LucideRedo2,
    LucideBold,
    LucideItalic,
    LucideUnderline,
    LucideAlignLeft,
    LucideAlignCenter,
    LucideAlignRight,
    LucideList,
    LucideListOrdered,
    LucideQuote,
    LucideColumns2,
    LucideMinus,
    LucideLink,
    LucideCode,
    LucideRemoveFormatting,
    LucideTrash2,
    AdminComboBoxComponent,
  ],
})
export class CmsArticleEditorRibbonComponent {
  readonly imageFileInput = viewChild<ElementRef<HTMLInputElement>>('imageFileInput');

  readonly isHtmlMode = input<boolean>(false);
  readonly isUploadingImage = input<boolean>(false);
  readonly selectedFont = input<string>('Lora, serif');
  readonly selectedFontSize = input<string>('16px');
  readonly selectedTextColor = input<string>('#231F1C');
  readonly selectedHeading = input<string>('P');
  readonly selectedImageSource = input<string>('');
  readonly activeFormats = input.required<ActiveFormatState>();
  readonly hasSelectedImage = input<boolean>(false);
  readonly imgWidthInput = input<string>('');
  readonly imgHeightInput = input<string>('');
  readonly imgTitleInput = input<string>('');
  readonly imgDescInput = input<string>('');

  readonly fontOptions = ARTICLE_FONT_OPTIONS;
  readonly fontSizeOptions = ARTICLE_FONT_SIZE_OPTIONS;
  readonly headingOptions = ARTICLE_HEADING_OPTIONS;
  readonly imageSourceOptions = ARTICLE_IMAGE_SOURCE_OPTIONS;

  readonly captureSelection = output<void>();
  readonly execCmd = output<string>();
  readonly fontFamilyChange = output<string>();
  readonly fontSizeChange = output<string>();
  readonly textColorChange = output<string>();
  readonly headingChange = output<string>();
  readonly toggleBlockquote = output<void>();
  readonly insertTwoCols = output<void>();
  readonly insertHr = output<void>();
  readonly openVaultPicker = output<void>();
  readonly directImageFileSelected = output<Event>();
  readonly openInsertLink = output<void>();
  readonly toggleHtmlMode = output<void>();
  readonly imgWidthChange = output<string>();
  readonly imgHeightChange = output<string>();
  readonly resetImgSize = output<void>();
  readonly alignImage = output<'left' | 'center' | 'right'>();
  readonly imgTitleChange = output<string>();
  readonly imgDescChange = output<string>();
  readonly removeImage = output<void>();

  onImageSourcePicked(source: string): void {
    if (source === 'local') {
      if (this.isUploadingImage()) return;
      this.captureSelection.emit();
      this.imageFileInput()?.nativeElement.click();
    } else if (source === 'vault') {
      this.captureSelection.emit();
      this.openVaultPicker.emit();
    }
  }
}
