import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideCalendar, LucideClock } from '@lucide/angular';
import { AdminModal } from '../../../../shared/components/admin_modal/admin_modal';
import { CmsArticleListItemDto } from '../../models/cms_models';

@Component({
  selector: 'app-cms-schedule-modal',
  templateUrl: './cms_schedule_modal.html',
  styleUrl: './cms_schedule_modal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule, AdminModal, LucideCalendar, LucideClock],
})
export class CmsScheduleModalComponent {
  readonly isOpen = input.required<boolean>();
  readonly article = input<CmsArticleListItemDto | null>(null);
  readonly isLoading = input<boolean>(false);

  readonly confirmSchedule = output<string>();
  readonly cancel = output<void>();

  readonly dateTimeValue = signal<string>('');
  readonly errorText = signal<string>('');

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.errorText.set('');
        const existing = this.article()?.publishedAt;
        if (existing && new Date(existing).getTime() > Date.now()) {
          this.dateTimeValue.set(this.toLocalDatetimeInput(new Date(existing)));
        } else {
          this.applyPreset('tomorrow_morning');
        }
      }
    });
  }

  applyPreset(preset: 'tomorrow_morning' | 'tomorrow_afternoon' | 'weekend'): void {
    const d = new Date();
    if (preset === 'tomorrow_morning') {
      d.setDate(d.getDate() + 1);
      d.setHours(8, 0, 0, 0);
    } else if (preset === 'tomorrow_afternoon') {
      d.setDate(d.getDate() + 1);
      d.setHours(14, 0, 0, 0);
    } else {
      const daysUntilSat = (6 - d.getDay() + 7) % 7 || 7;
      d.setDate(d.getDate() + daysUntilSat);
      d.setHours(9, 0, 0, 0);
    }
    this.dateTimeValue.set(this.toLocalDatetimeInput(d));
    this.errorText.set('');
  }

  onConfirm(): void {
    const raw = this.dateTimeValue();
    if (!raw) {
      this.errorText.set('Vui lòng chọn ngày giờ phát hành.');
      return;
    }
    const parsed = new Date(raw);
    if (isNaN(parsed.getTime())) {
      this.errorText.set('Định dạng thời gian không hợp lệ.');
      return;
    }
    this.confirmSchedule.emit(parsed.toISOString());
  }

  private toLocalDatetimeInput(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}
