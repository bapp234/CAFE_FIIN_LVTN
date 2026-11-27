import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  LucideAlertCircle,
  LucideAlertTriangle,
  LucideCheckCircle,
  LucideDownload,
  LucideFileText,
  LucideRotateCcw,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { ContractImportPreviewResult } from '../../../services/hrm_contract_api';

@Component({
  selector: 'app-contract-import-preview-modal',
  templateUrl: './contract_import_preview_modal.html',
  styleUrl: './contract_import_preview_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LucideAlertCircle,
    LucideAlertTriangle,
    LucideCheckCircle,
    LucideDownload,
    LucideFileText,
    LucideRotateCcw,
    LucideUpload,
    LucideX,
  ],
})
export class ContractImportPreviewModalComponent {
  readonly isUploading = input<boolean>(false);
  readonly uploadProgress = input<number>(0);
  readonly selectedFileName = input<string>('');
  readonly isOpen = input<boolean>(false);
  readonly isImporting = input<boolean>(false);
  readonly importPreview = input<ContractImportPreviewResult | null>(null);

  readonly previewTab = signal<'all' | 'valid' | 'error'>('all');

  readonly filteredPreviewItems = computed(() => {
    const pv = this.importPreview();
    if (!pv) return [];
    const tab = this.previewTab();
    if (tab === 'valid') return pv.items.filter((i) => i.isValid);
    if (tab === 'error') return pv.items.filter((i) => !i.isValid);
    return pv.items;
  });

  readonly downloadTemplate = output<void>();
  readonly confirmImport = output<void>();
  readonly closed = output<void>();
}
