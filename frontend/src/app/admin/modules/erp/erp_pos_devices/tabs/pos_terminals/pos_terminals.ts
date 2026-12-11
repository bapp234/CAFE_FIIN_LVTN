import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import {
  ErpActivationCodeResult,
  ErpPosDevicesApiService,
  ErpPosStoreConfigRow,
  ErpPosTerminalDto,
} from '../../erp_pos_devices_api.service';

@Component({
  selector: 'app-pos-terminals-tab',
  templateUrl: './pos_terminals.html',
  styleUrl: './pos_terminals.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule, AdminButtonComponent, AdminModal],
})
export class PosTerminalsTab implements OnInit {
  private readonly api = inject(ErpPosDevicesApiService);
  private readonly toast = inject(AdminToastService);

  readonly terminals = signal<ErpPosTerminalDto[]>([]);
  readonly branches = signal<ErpPosStoreConfigRow[]>([]);
  readonly selectedBranchId = signal<number>(0);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);

  readonly showFormModal = signal(false);
  readonly editingTerminalId = signal<number | null>(null);
  readonly formBranchId = signal<number>(0);
  readonly formTerminalCode = signal('');
  readonly formTerminalName = signal('');
  readonly formTerminalType = signal<'Counter' | 'KDS' | 'SelfOrder'>('Counter');
  readonly formPrinterMode = signal<'Browser' | 'WebView2EscPos' | 'NetworkRaw'>('Browser');
  readonly formPrinterAddress = signal('');
  readonly formVietQrBankBin = signal('');
  readonly formVietQrAccountNo = signal('');
  readonly formVietQrAccountName = signal('');
  readonly formIsActive = signal(true);

  readonly activationModal = signal<ErpActivationCodeResult | null>(null);

  readonly filteredTerminals = computed(() => {
    const bid = this.selectedBranchId();
    const list = this.terminals();
    return bid > 0 ? list.filter((t) => t.branchId === bid) : list;
  });

  readonly activatedCount = computed(
    () => this.filteredTerminals().filter((t) => t.isActivated).length,
  );

  ngOnInit(): void {
    void this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [termRes, branchRes] = await Promise.all([
        firstValueFrom(this.api.getTerminals()),
        firstValueFrom(this.api.getStoreConfigs()),
      ]);
      this.terminals.set(termRes.data ?? []);
      this.branches.set(branchRes.data ?? []);
    } catch {
      this.toast.error('Không thể tải danh sách máy POS & chi nhánh.');
    } finally {
      this.isLoading.set(false);
    }
  }

  openCreateModal(): void {
    const firstBranchId = this.selectedBranchId() || this.branches()[0]?.branchId || 0;
    this.editingTerminalId.set(null);
    this.formBranchId.set(firstBranchId);
    this.formTerminalCode.set('');
    this.formTerminalName.set('');
    this.formTerminalType.set('Counter');
    this.formPrinterMode.set('Browser');
    this.formPrinterAddress.set('');
    this.formVietQrBankBin.set('');
    this.formVietQrAccountNo.set('');
    this.formVietQrAccountName.set('');
    this.formIsActive.set(true);
    this.showFormModal.set(true);
  }

  openEditModal(t: ErpPosTerminalDto): void {
    this.editingTerminalId.set(t.terminalId);
    this.formBranchId.set(t.branchId);
    this.formTerminalCode.set(t.terminalCode);
    this.formTerminalName.set(t.terminalName);
    this.formTerminalType.set((t.terminalType as 'Counter' | 'KDS' | 'SelfOrder') || 'Counter');
    this.formPrinterMode.set(
      (t.printerMode as 'Browser' | 'WebView2EscPos' | 'NetworkRaw') || 'Browser',
    );
    this.formPrinterAddress.set(t.printerAddress ?? '');
    this.formVietQrBankBin.set(t.vietQrBankBin ?? '');
    this.formVietQrAccountNo.set(t.vietQrAccountNo ?? '');
    this.formVietQrAccountName.set(t.vietQrAccountName ?? '');
    this.formIsActive.set(t.isActive);
    this.showFormModal.set(true);
  }

  async saveTerminal(): Promise<void> {
    const branchId = Number(this.formBranchId());
    const code = this.formTerminalCode().trim().toUpperCase();
    const name = this.formTerminalName().trim();
    if (!branchId || !code || !name) {
      this.toast.error('Vui lòng chọn chi nhánh, nhập mã máy và tên máy POS.');
      return;
    }

    this.isSaving.set(true);
    try {
      const res = await firstValueFrom(
        this.api.upsertTerminal({
          terminalId: this.editingTerminalId(),
          branchId,
          terminalCode: code,
          terminalName: name,
          terminalType: this.formTerminalType(),
          printerMode: this.formPrinterMode(),
          printerAddress: this.formPrinterAddress().trim() || null,
          vietQrBankBin: this.formVietQrBankBin().trim() || null,
          vietQrAccountNo: this.formVietQrAccountNo().trim() || null,
          vietQrAccountName: this.formVietQrAccountName().trim() || null,
          isActive: this.formIsActive(),
        }),
      );
      this.terminals.set(res.data ?? []);
      this.showFormModal.set(false);
      this.toast.success(res.message || 'Đã lưu máy POS.');
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message;
      this.toast.error(msg || 'Không thể lưu cấu hình máy POS.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async generateCode(t: ErpPosTerminalDto): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.generateActivationCode(t.terminalId, true));
      if (res.data) {
        this.activationModal.set(res.data);
      }
      await this.loadAll();
      this.toast.success('Đã tạo mã kích hoạt thiết bị (hiệu lực 24 giờ).');
    } catch {
      this.toast.error('Không thể sinh mã kích hoạt cho máy POS.');
    }
  }

  async revokeDevice(t: ErpPosTerminalDto): Promise<void> {
    try {
      await firstValueFrom(this.api.revokeTerminalDevice(t.terminalId));
      this.toast.success(`Đã thu hồi thiết bị gắn với máy ${t.terminalCode}.`);
      await this.loadAll();
    } catch {
      this.toast.error('Không thể thu hồi kết nối thiết bị.');
    }
  }

  copyCode(code: string): void {
    navigator.clipboard?.writeText(code);
    this.toast.success(`Đã sao chép mã kích hoạt ${code}.`);
  }

  printerLabel(mode: string): string {
    if (mode === 'WebView2EscPos') return 'WPF / WebView2 ESC-POS';
    if (mode === 'NetworkRaw') return 'In mạng LAN (TCP 9100)';
    return 'Trình duyệt (K80 Print)';
  }
}
