import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AdminComboBoxComponent,
  ComboOption,
} from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToggleComponent } from '../../../../../shared/components/admin_toggle/admin_toggle';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { CmsArticleStatus } from '../../../models/cms_models';

export interface ArticleSaveModalPayload {
  status: CmsArticleStatus;
  title: string;
  author: string;
  categoryId: number;
  summary: string;
  pullQuote: string;
  isFeatured: boolean;
}

@Component({
  selector: 'app-cms-article-editor-modals',
  templateUrl: './article_editor_modals.html',
  styleUrl: './article_editor_modals.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, AdminModal, AdminComboBoxComponent, AdminToggleComponent],
})
export class CmsArticleEditorModalsComponent {
  private readonly toast = inject(AdminToastService);
  readonly isSaving = input<boolean>(false);
  readonly extractedTitle = input<string>('');
  readonly categoryOptions = input<ComboOption[]>([]);

  readonly isInsertLinkOpen = signal<boolean>(false);
  readonly insertLinkUrl = signal<string>('');
  readonly insertLinkText = signal<string>('');

  readonly isSaveModalOpen = signal<boolean>(false);
  readonly pendingSaveStatus = signal<CmsArticleStatus>('Draft');
  readonly modalTitleInput = signal<string>('');
  readonly modalAuthorInput = signal<string>('');
  readonly modalCategoryId = signal<string>('0');
  readonly modalSummaryInput = signal<string>('');
  readonly modalPullQuoteInput = signal<string>('');
  readonly modalIsFeatured = signal<boolean>(false);

  readonly saveModalTitle = computed(() => {
    switch (this.pendingSaveStatus()) {
      case 'Draft':
        return 'Lưu vào Kho lưu nháp';
      case 'Published':
        return 'Xuất bản bài viết lên Website';
      case 'InVault':
        return 'Lưu bài viết vào Kho';
      default:
        return 'Cập nhật thông tin bài viết';
    }
  });

  readonly saveModalConfirmText = computed(() => {
    switch (this.pendingSaveStatus()) {
      case 'Draft':
        return 'Xác nhận lưu nháp';
      case 'Published':
        return 'Xuất bản ngay';
      case 'InVault':
        return 'Xác nhận lưu vào Kho';
      default:
        return 'Cập nhật bài viết';
    }
  });

  readonly insertLinkConfirmed = output<{ url: string; text: string }>();
  readonly saveConfirmed = output<ArticleSaveModalPayload>();

  openLinkModal(selectedText: string): void {
    this.insertLinkUrl.set('https://');
    this.insertLinkText.set(selectedText);
    this.isInsertLinkOpen.set(true);
  }

  closeLinkModal(): void {
    this.isInsertLinkOpen.set(false);
  }

  onConfirmLinkClick(): void {
    this.submitLinkModal(this.toast);
  }

  onConfirmSaveClick(): void {
    this.submitSaveModal(this.toast);
  }

  submitLinkModal(toast: AdminToastService): void {
    const url = this.insertLinkUrl().trim();
    if (!url || url === 'https://') {
      toast.error('Vui lòng nhập đường dẫn URL hợp lệ.');
      return;
    }
    this.isInsertLinkOpen.set(false);
    this.insertLinkConfirmed.emit({ url, text: this.insertLinkText().trim() || url });
  }

  openSaveModal(
    status: CmsArticleStatus,
    defaults: {
      title: string;
      author: string;
      categoryId: string;
      summary: string;
      pullQuote: string;
      isFeatured: boolean;
    },
  ): void {
    this.pendingSaveStatus.set(status);
    this.modalTitleInput.set(defaults.title);
    this.modalAuthorInput.set(defaults.author);
    this.modalCategoryId.set(defaults.categoryId);
    this.modalSummaryInput.set(defaults.summary);
    this.modalPullQuoteInput.set(defaults.pullQuote);
    this.modalIsFeatured.set(defaults.isFeatured);
    this.isSaveModalOpen.set(true);
  }

  closeSaveModal(): void {
    if (this.isSaving()) return;
    this.isSaveModalOpen.set(false);
  }

  submitSaveModal(toast: AdminToastService): void {
    const title = this.modalTitleInput().trim();
    const author = this.modalAuthorInput().trim();
    const categoryId = Number(this.modalCategoryId());
    if (!title) {
      toast.error('Vui lòng nhập tiêu đề bài viết.');
      return;
    }
    if (!author) {
      toast.error('Vui lòng nhập tên tác giả.');
      return;
    }
    if (!categoryId || categoryId <= 0) {
      toast.error('Vui lòng chọn chuyên mục bài viết.');
      return;
    }
    this.saveConfirmed.emit({
      status: this.pendingSaveStatus(),
      title,
      author,
      categoryId,
      summary: this.modalSummaryInput().trim(),
      pullQuote: this.modalPullQuoteInput().trim(),
      isFeatured: this.modalIsFeatured(),
    });
  }
}
