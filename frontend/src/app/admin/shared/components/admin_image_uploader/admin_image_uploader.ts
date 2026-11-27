import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { LucideImage, LucideUpload } from '@lucide/angular';
import { AdminToastService } from '../../services/admin_toast_service';
import { API_V1_URL } from '../../../../core/api_config';

interface UploadResponse {
  success: boolean;
  message?: string;
  data?: { url: string };
}

@Component({
  selector: 'app-admin-image-uploader',
  templateUrl: './admin_image_uploader.html',
  styleUrl: './admin_image_uploader.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LucideUpload, LucideImage],
})
export class AdminImageUploader {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly uploadEndpoint = `${API_V1_URL}/cms/admin/media/upload`;

  readonly url = model<string>('');
  readonly folder = input<string>('cms');
  readonly placeholder = input<string>('/assets/images/...');
  readonly uploading = signal(false);

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file, file.name);
    const params = new HttpParams().set('folder', this.folder());

    this.uploading.set(true);
    this.http.post<UploadResponse>(this.uploadEndpoint, formData, { params }).subscribe({
      next: (res) => {
        this.url.set(res.data?.url || '');
        this.uploading.set(false);
        this.toast.success('Đã tải ảnh lên thành công.');
        input.value = '';
      },
      error: (err) => {
        this.uploading.set(false);
        this.toast.error(err?.error?.message || 'Không thể tải ảnh lên.');
        input.value = '';
      },
    });
  }
}
