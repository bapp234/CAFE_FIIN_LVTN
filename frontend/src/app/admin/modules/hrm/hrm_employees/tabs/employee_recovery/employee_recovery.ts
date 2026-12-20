import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { LucideRotateCcw } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import {
  AdminAuthService,
  ApproveRecoveryResult,
  PendingRecoveryItem,
} from '../../../../../core/admin_auth_service';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

@Component({
  selector: 'app-employee-recovery-tab',
  templateUrl: './employee_recovery.html',
  styleUrl: './employee_recovery.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, AdminButtonComponent, AdminModal, AdminMobileCardListComponent, AdminSearchBoxComponent, LucideRotateCcw],
})
export class EmployeeRecoveryTab implements OnInit {
  private readonly authService = inject(AdminAuthService);
  private readonly toast = inject(AdminToastService);

  readonly items = signal<PendingRecoveryItem[]>([]);
  readonly searchQuery = signal('');
  readonly filteredItems = computed(() => {
    const query = this.searchQuery().trim().toLocaleLowerCase('vi');
    return this.items().filter(item =>
      [item.fullName, item.username, item.employeeCode, item.email, item.branchName, item.reason]
        .some(value => (value ?? '').toLocaleLowerCase('vi').includes(query)),
    );
  });
  readonly isLoading = signal(false);
  readonly devLinkModal = signal<(ApproveRecoveryResult & { staffName: string }) | null>(null);

  ngOnInit(): void {
    void this.loadList();
  }

  async loadList(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(this.authService.getPendingRecoveries());
      this.items.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải yêu cầu khôi phục mật khẩu.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async approve(item: PendingRecoveryItem): Promise<void> {
    try {
      const res = await firstValueFrom(this.authService.approveRecovery(item.recoveryId));
      this.toast.success(res.message || 'Đã duyệt và gửi email đặt lại mật khẩu.');
      if (res.data?.devResetLink) {
        this.devLinkModal.set({ ...res.data, staffName: item.fullName });
      }
      await this.loadList();
    } catch {
      this.toast.error('Không thể duyệt yêu cầu.');
    }
  }

  async reject(item: PendingRecoveryItem): Promise<void> {
    try {
      await firstValueFrom(this.authService.rejectRecovery(item.recoveryId));
      this.toast.success(`Đã từ chối yêu cầu của ${item.fullName}.`);
      await this.loadList();
    } catch {
      this.toast.error('Không thể từ chối yêu cầu.');
    }
  }

  copyLink(link: string): void {
    navigator.clipboard?.writeText(link);
    this.toast.success('Đã sao chép liên kết đặt lại mật khẩu.');
  }
}
