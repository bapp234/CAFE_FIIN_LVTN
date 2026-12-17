import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideClock,
  LucideCopy,
  LucideCpu,
  LucideKeyRound,
  LucideLaptop,
  LucideLink2,
  LucideMonitor,
  LucidePlus,
  LucidePrinter,
  LucideQrCode,
  LucideRotateCcw,
  LucideSettings2,
  LucideShieldCheck,
  LucideTrash2,
  LucideUnplug,
  LucideX,
} from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminComboBoxComponent, ComboOption } from '../../../../../shared/components/admin_combo_box/admin_combo_box';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';
import { VietnamBankService } from '../../../../../shared/services/vietnam_bank_service';
import {
  ErpActivationCodeResult,
  ErpPosDevicesApiService,
  ErpPosPairingRequestDto,
  ErpPosStaffPinItem,
  ErpPosStoreConfigRow,
  ErpPosTerminalDto,
} from '../../../erp_pos_devices/erp_pos_devices_api.service';

@Component({
  selector: 'app-branch-pos-panel',
  templateUrl: './branch_pos_panel.html',
  styleUrl: './branch_pos_panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    LucideCheck,
    LucideClock,
    LucideCopy,
    LucideCpu,
    LucideKeyRound,
    LucideLaptop,
    LucideLink2,
    LucideMonitor,
    LucidePlus,
    LucidePrinter,
    LucideQrCode,
    LucideRotateCcw,
    LucideSettings2,
    LucideShieldCheck,
    LucideTrash2,
    LucideUnplug,
    LucideX,
    AdminSubHeaderComponent,
    AdminComboBoxComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminModal,
  ],
})
export class BranchPosPanel implements OnInit {
  private readonly api = inject(ErpPosDevicesApiService);
  private readonly toast = inject(AdminToastService);
  readonly bankService = inject(VietnamBankService);

  readonly terminals = signal<ErpPosTerminalDto[]>([]);
  readonly storeConfigs = signal<ErpPosStoreConfigRow[]>([]);
  readonly pendingPairings = signal<ErpPosPairingRequestDto[]>([]);
  readonly staffPins = signal<ErpPosStaffPinItem[]>([]);

  readonly selectedBranchId = signal<string>('0');
  readonly isLoading = signal(false);

  // ---- Modal Kết nối POS (gắn trực tiếp theo từng thẻ máy) ----
  readonly connectTargetTerminal = signal<ErpPosTerminalDto | null>(null);
  readonly isRefreshingPairing = signal(false);
  readonly isGeneratingCode = signal(false);
  readonly generatedCodeResult = signal<ErpActivationCodeResult | null>(null);
  readonly pairingTargetTerminalMap = signal<Record<number, string>>({});
  readonly processingPairingId = signal<number | null>(null);

  // ---- Xác nhận xóa máy POS ----
  readonly deleteTarget = signal<ErpPosTerminalDto | null>(null);

  // ---- Modal Thêm / Cấu hình máy POS ----
  readonly isFormOpen = signal(false);
  readonly isSavingForm = signal(false);
  readonly editingTerminal = signal<ErpPosTerminalDto | null>(null);
  readonly formBranchId = signal<string>('');
  readonly formCode = signal('');
  readonly formName = signal('');
  readonly formType = signal<'Counter' | 'KDS' | 'SelfOrder'>('Counter');
  readonly formIsActive = signal(true);

  // Cụm 2: Thanh toán VietQR (chọn ngân hàng từ VietnamBankService)
  readonly formBankBin = signal('');
  readonly formVietQrAccountNo = signal('');
  readonly formVietQrAccountName = signal('');

  // Cụm 3: Máy in & Hóa đơn
  readonly formPrinterMode = signal<'WebView2EscPos' | 'NetworkRaw' | 'Browser'>('WebView2EscPos');
  readonly formPrinterAddress = signal('');
  readonly formPaperSize = signal<'K80' | 'K58'>('K80');
  readonly formAutoPrintReceipt = signal(true);
  readonly formAutoPrintSticker = signal(false);
  readonly formWifiName = signal('');
  readonly formWifiPassword = signal('');
  readonly formFooterNote = signal('');

  // Cụm 4: Chế độ vận hành quầy chi nhánh
  readonly formEnableFloorMap = signal(true);
  readonly formAllowMultiOrder = signal(true);
  readonly formEnableKds = signal(true);
  readonly formEnableAutoKdsSimulation = signal(false);

  // ---- Modal Quyền & Mã PIN POS ----
  readonly isPinModalOpen = signal(false);
  readonly isLoadingPins = signal(false);
  readonly pinSearchQuery = signal('');
  readonly pinEditTarget = signal<ErpPosStaffPinItem | null>(null);
  readonly pinInputValue = signal('');
  readonly isSavingPin = signal(false);

  readonly typeOptions: ComboOption[] = [
    { value: 'Counter', label: 'Quầy thu ngân (POS)' },
    { value: 'KDS', label: 'Màn hình pha chế (KDS)' },
    { value: 'SelfOrder', label: 'Kiosk tự gọi món' },
  ];

  readonly printerModeOptions: ComboOption[] = [
    { value: 'WebView2EscPos', label: 'App WPF · In nhiệt ESC/POS (USB)' },
    { value: 'NetworkRaw', label: 'Máy in mạng LAN (Raw 9100)' },
    { value: 'Browser', label: 'In qua trình duyệt (K80 Print)' },
  ];

  readonly paperSizeOptions: ComboOption[] = [
    { value: 'K80', label: 'Khổ K80 (80mm — chuẩn)' },
    { value: 'K58', label: 'Khổ K58 (58mm — nhỏ gọn)' },
  ];

  readonly bankOptions = computed<ComboOption[]>(() =>
    this.bankService.directory().map((b) => ({
      value: b.bin,
      label: b.code && b.code.toLowerCase() !== b.shortName.toLowerCase()
        ? `${b.shortName} (${b.code})`
        : b.shortName,
    })),
  );

  readonly previewQrUrl = computed(() =>
    this.bankService.buildVietQrUrl(
      this.formBankBin(),
      this.formVietQrAccountNo(),
      0,
      'Thanh toan Ca Phe Fiin',
      this.formVietQrAccountName(),
    ),
  );

  readonly filterBranchOptions = computed<ComboOption[]>(() => [
    { value: '0', label: `Tất cả chi nhánh (${this.storeConfigs().length})` },
    ...this.storeConfigs().map((b) => ({
      value: String(b.branchId),
      label: b.branchName,
    })),
  ]);

  readonly formBranchOptions = computed<ComboOption[]>(() =>
    this.storeConfigs().map((b) => ({
      value: String(b.branchId),
      label: `${b.branchCode} · ${b.branchName}`,
    })),
  );

  readonly terminalBindingOptions = computed<ComboOption[]>(() =>
    this.terminals()
      .filter((t) => t.isActive)
      .map((t) => ({
        value: String(t.terminalId),
        label: `${t.terminalCode} · ${t.terminalName} (${t.branchCode})`,
      })),
  );

  readonly filteredTerminals = computed(() => {
    const bid = Number(this.selectedBranchId());
    if (bid <= 0) return this.terminals();
    return this.terminals().filter((t) => t.branchId === bid);
  });

  readonly filteredStaffPins = computed(() => {
    const q = this.pinSearchQuery().trim().toLowerCase();
    const bid = Number(this.selectedBranchId());
    return this.staffPins().filter((s) => {
      if (bid > 0 && s.branchId && s.branchId !== bid) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        (s.employeeCode ?? '').toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q)
      );
    });
  });

  ngOnInit(): void {
    void this.bankService.ensureLoaded();
    void this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.isLoading.set(true);
    try {
      const [termRes, cfgRes, pairRes] = await Promise.all([
        firstValueFrom(this.api.getTerminals()),
        firstValueFrom(this.api.getStoreConfigs()),
        firstValueFrom(this.api.getPendingPairingRequests()).catch(() => ({ data: [] as ErpPosPairingRequestDto[] })),
      ]);
      const terms = termRes.data ?? [];
      this.terminals.set(terms);
      this.storeConfigs.set(cfgRes.data ?? []);
      const pending = pairRes.data ?? [];
      this.pendingPairings.set(pending);

      // Gợi ý sẵn quầy chưa ghép nối đầu tiên cho mỗi yêu cầu chờ duyệt
      const firstUnbound = terms.find((t) => t.isActive && !t.isActivated) ?? terms[0];
      if (firstUnbound && pending.length > 0) {
        const nextMap: Record<number, string> = { ...this.pairingTargetTerminalMap() };
        for (const req of pending) {
          if (!nextMap[req.pairingRequestId]) {
            nextMap[req.pairingRequestId] = String(firstUnbound.terminalId);
          }
        }
        this.pairingTargetTerminalMap.set(nextMap);
      }
    } catch {
      this.toast.error('Không thể tải dữ liệu thiết bị POS.');
    } finally {
      this.isLoading.set(false);
    }
  }

  getTypeLabel(type: string): string {
    if (type === 'KDS') return 'Pha chế KDS';
    if (type === 'SelfOrder') return 'Tự gọi món';
    return 'Quầy thu ngân';
  }

  getPrinterSummary(t: ErpPosTerminalDto): string {
    const mode =
      t.printerMode === 'WebView2EscPos'
        ? 'ESC/POS USB'
        : t.printerMode === 'NetworkRaw'
          ? 'LAN 9100'
          : 'Trình duyệt';
    const parts = [mode, t.paperSize || 'K80'];
    if (t.autoPrintReceipt) parts.push('Tự in bill');
    if (t.autoPrintSticker) parts.push('In tem ly');
    return parts.join(' · ');
  }

  getVietQrSummary(t: ErpPosTerminalDto): string {
    if (!t.vietQrAccountNo) return 'Chưa thiết lập';
    const bank = this.bankService.directory().find((b) => b.bin === t.vietQrBankBin);
    return bank ? `${bank.shortName} · ${t.vietQrAccountNo}` : t.vietQrAccountNo;
  }

  getBranchConfigSummary(branchId: number): string {
    const cfg = this.storeConfigs().find((c) => c.branchId === branchId);
    if (!cfg) return 'Bán nhanh tại quầy';
    const tags: string[] = [];
    if (cfg.enableFloorMap) tags.push('Sơ đồ bàn');
    if (cfg.allowMultiOrderPerTable) tags.push('Nhiều đơn/bàn');
    if (cfg.enableKds) {
      tags.push(cfg.enableAutoKdsSimulation ? 'KDS (Tự pha)' : 'KDS');
    }
    return tags.length > 0 ? tags.join(' · ') : 'Bán nhanh tại quầy';
  }

  shortHwId(hw: string | null): string {
    if (!hw) return '';
    const clean = hw.trim();
    if (clean.length <= 12) return clean;
    return `${clean.slice(0, 6)}…${clean.slice(-4)}`;
  }

  // ---- Modal Kết nối POS (mở trực tiếp từ từng thẻ máy) ----
  async openConnectModal(terminal: ErpPosTerminalDto): Promise<void> {
    this.generatedCodeResult.set(null);
    this.connectTargetTerminal.set(terminal);
    await this.refreshPendingPairings();
  }

  closeConnectModal(): void {
    this.connectTargetTerminal.set(null);
    this.generatedCodeResult.set(null);
  }

  async refreshPendingPairings(): Promise<void> {
    this.isRefreshingPairing.set(true);
    try {
      const res = await firstValueFrom(this.api.getPendingPairingRequests());
      const pending = res.data ?? [];
      this.pendingPairings.set(pending);
      const fallbackId = String(
        this.connectTargetTerminal()?.terminalId ??
          this.terminals().find((t) => t.isActive && !t.isActivated)?.terminalId ??
          this.terminals()[0]?.terminalId ??
          '',
      );
      if (fallbackId && pending.length > 0) {
        const nextMap: Record<number, string> = { ...this.pairingTargetTerminalMap() };
        for (const req of pending) {
          if (!nextMap[req.pairingRequestId]) nextMap[req.pairingRequestId] = fallbackId;
        }
        this.pairingTargetTerminalMap.set(nextMap);
      }
    } catch {
      this.toast.error('Không thể kiểm tra danh sách thiết bị đang chờ kết nối.');
    } finally {
      this.isRefreshingPairing.set(false);
    }
  }

  async generateQuickConnectCode(): Promise<void> {
    const terminal = this.connectTargetTerminal();
    if (!terminal) return;
    this.isGeneratingCode.set(true);
    try {
      const res = await firstValueFrom(this.api.generateActivationCode(terminal.terminalId, true));
      if (res.data) this.generatedCodeResult.set(res.data);
      this.toast.success('Đã tạo mã kết nối 15 phút.');
      await this.loadAll();
    } catch {
      this.toast.error('Không thể tạo mã kết nối cho máy POS.');
    } finally {
      this.isGeneratingCode.set(false);
    }
  }

  async copyQuickCode(): Promise<void> {
    const code = this.generatedCodeResult()?.activationCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.toast.success('Đã sao chép mã kết nối.');
    } catch {
      this.toast.error('Không thể sao chép tự động.');
    }
  }

  // ---- Xóa máy POS ----
  async executeDeleteTerminal(): Promise<void> {
    const target = this.deleteTarget();
    if (!target) return;
    try {
      await firstValueFrom(this.api.deleteTerminal(target.terminalId));
      this.toast.success(`Đã xóa máy POS ${target.terminalCode}.`);
      this.deleteTarget.set(null);
      await this.loadAll();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể xóa máy POS.';
      this.toast.error(msg);
      this.deleteTarget.set(null);
    }
  }

  // ---- Phê duyệt / Từ chối ghép nối WPF 2 chiều ----
  setPairingTarget(pairingRequestId: number, terminalIdStr: string): void {
    this.pairingTargetTerminalMap.update((curr) => ({ ...curr, [pairingRequestId]: terminalIdStr }));
  }

  async approvePairing(req: ErpPosPairingRequestDto, explicitTerminalId?: number): Promise<void> {
    const targetTerminalId = explicitTerminalId ?? Number(this.pairingTargetTerminalMap()[req.pairingRequestId]);
    if (!targetTerminalId) {
      this.toast.error('Vui lòng chọn máy POS cần gắn thiết bị.');
      return;
    }

    this.processingPairingId.set(req.pairingRequestId);
    try {
      await firstValueFrom(this.api.approvePairingRequest(req.pairingRequestId, targetTerminalId));
      this.toast.success(`Đã phê duyệt ghép nối máy ${req.machineName}.`);
      this.connectTargetTerminal.set(null);
      await this.loadAll();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể phê duyệt ghép nối.';
      this.toast.error(msg);
    } finally {
      this.processingPairingId.set(null);
    }
  }

  async rejectPairing(req: ErpPosPairingRequestDto): Promise<void> {
    this.processingPairingId.set(req.pairingRequestId);
    try {
      await firstValueFrom(this.api.rejectPairingRequest(req.pairingRequestId));
      this.toast.success(`Đã từ chối yêu cầu từ ${req.machineName}.`);
      await this.loadAll();
    } catch {
      this.toast.error('Không thể từ chối yêu cầu ghép nối.');
    } finally {
      this.processingPairingId.set(null);
    }
  }

  // ---- Modal Thêm / Cấu hình máy POS ----
  private syncFormStoreConfig(branchId: number): void {
    const cfg = this.storeConfigs().find((c) => c.branchId === branchId);
    this.formEnableFloorMap.set(cfg?.enableFloorMap ?? true);
    this.formAllowMultiOrder.set(cfg?.allowMultiOrderPerTable ?? true);
    const kdsOn = cfg?.enableKds ?? true;
    this.formEnableKds.set(kdsOn);
    this.formEnableAutoKdsSimulation.set(kdsOn ? Boolean(cfg?.enableAutoKdsSimulation ?? false) : false);
  }

  onToggleEnableKds(enabled: boolean): void {
    this.formEnableKds.set(enabled);
    if (!enabled) {
      this.formEnableAutoKdsSimulation.set(false);
    }
  }

  onFormBranchChange(branchIdStr: string): void {
    this.formBranchId.set(branchIdStr);
    const bid = Number(branchIdStr);
    if (bid > 0) this.syncFormStoreConfig(bid);
  }

  openCreateModal(): void {
    const configs = this.storeConfigs();
    const selected = Number(this.selectedBranchId());
    const defaultBranch = selected > 0 ? selected : configs[0]?.branchId ?? 0;

    this.editingTerminal.set(null);
    this.formBranchId.set(defaultBranch ? String(defaultBranch) : '');
    this.formCode.set('');
    this.formName.set('');
    this.formType.set('Counter');
    this.formIsActive.set(true);

    this.formBankBin.set('');
    this.formVietQrAccountNo.set('');
    this.formVietQrAccountName.set('');

    this.formPrinterMode.set('WebView2EscPos');
    this.formPrinterAddress.set('');
    this.formPaperSize.set('K80');
    this.formAutoPrintReceipt.set(true);
    this.formAutoPrintSticker.set(false);
    this.formWifiName.set('');
    this.formWifiPassword.set('');
    this.formFooterNote.set('Cảm ơn quý khách đã ghé Cà Phê Fiin!');

    this.syncFormStoreConfig(defaultBranch);
    this.isFormOpen.set(true);
  }

  openEditModal(t: ErpPosTerminalDto): void {
    this.editingTerminal.set(t);
    this.formBranchId.set(String(t.branchId));
    this.formCode.set(t.terminalCode);
    this.formName.set(t.terminalName);
    this.formType.set(
      t.terminalType === 'KDS' || t.terminalType === 'SelfOrder' ? t.terminalType : 'Counter',
    );
    this.formIsActive.set(t.isActive);

    this.formBankBin.set(t.vietQrBankBin ?? '');
    this.formVietQrAccountNo.set(t.vietQrAccountNo ?? '');
    this.formVietQrAccountName.set(t.vietQrAccountName ?? '');

    this.formPrinterMode.set(
      t.printerMode === 'WebView2EscPos' || t.printerMode === 'NetworkRaw'
        ? t.printerMode
        : 'Browser',
    );
    this.formPrinterAddress.set(t.printerAddress ?? '');
    this.formPaperSize.set(t.paperSize === 'K58' ? 'K58' : 'K80');
    this.formAutoPrintReceipt.set(Boolean(t.autoPrintReceipt ?? true));
    this.formAutoPrintSticker.set(Boolean(t.autoPrintSticker ?? false));
    this.formWifiName.set(t.receiptWifiName ?? '');
    this.formWifiPassword.set(t.receiptWifiPassword ?? '');
    this.formFooterNote.set(t.receiptFooterNote ?? '');

    this.syncFormStoreConfig(t.branchId);
    this.isFormOpen.set(true);
  }

  closeFormModal(): void {
    if (this.isSavingForm()) return;
    this.isFormOpen.set(false);
  }

  async saveTerminal(): Promise<void> {
    const branchId = Number(this.formBranchId());
    const code = this.formCode().trim().toUpperCase();
    const name = this.formName().trim();
    if (!branchId || !code || !name) {
      this.toast.error('Vui lòng chọn chi nhánh, nhập mã máy và tên quầy.');
      return;
    }

    this.isSavingForm.set(true);
    try {
      await Promise.all([
        firstValueFrom(
          this.api.upsertTerminal({
            terminalId: this.editingTerminal()?.terminalId ?? null,
            branchId,
            terminalCode: code,
            terminalName: name,
            terminalType: this.formType(),
            printerMode: this.formPrinterMode(),
            printerAddress: this.formPrinterAddress().trim() || null,
            paperSize: this.formPaperSize(),
            autoPrintReceipt: this.formAutoPrintReceipt(),
            autoPrintSticker: this.formAutoPrintSticker(),
            receiptWifiName: this.formWifiName().trim() || null,
            receiptWifiPassword: this.formWifiPassword().trim() || null,
            receiptFooterNote: this.formFooterNote().trim() || null,
            vietQrBankBin: this.formBankBin().trim() || null,
            vietQrAccountNo: this.formVietQrAccountNo().trim() || null,
            vietQrAccountName: this.formVietQrAccountName().trim() || null,
            isActive: this.formIsActive(),
          }),
        ),
        firstValueFrom(
          this.api.updateBranchStoreConfig(branchId, {
            enableFloorMap: this.formEnableFloorMap(),
            allowMultiOrderPerTable: this.formAllowMultiOrder(),
            enableKds: this.formEnableKds(),
            enableAutoKdsSimulation: this.formEnableKds() && this.formEnableAutoKdsSimulation(),
          }),
        ),
      ]);
      this.toast.success(this.editingTerminal() ? 'Đã lưu cấu hình máy POS.' : 'Đã thêm máy POS mới.');
      this.isFormOpen.set(false);
      await this.loadAll();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể lưu cấu hình máy POS.';
      this.toast.error(msg);
    } finally {
      this.isSavingForm.set(false);
    }
  }

  async revokeDevice(t: ErpPosTerminalDto): Promise<void> {
    try {
      await firstValueFrom(this.api.revokeTerminalDevice(t.terminalId));
      this.toast.success(`Đã ngắt kết nối thiết bị trên ${t.terminalCode}.`);
      await this.loadAll();
    } catch {
      this.toast.error('Không thể ngắt kết nối thiết bị.');
    }
  }

  // ---- Quyền & Mã PIN POS ----
  async openPinModal(): Promise<void> {
    this.isPinModalOpen.set(true);
    this.pinEditTarget.set(null);
    this.pinInputValue.set('');
    await this.loadStaffPins();
  }

  async loadStaffPins(): Promise<void> {
    this.isLoadingPins.set(true);
    try {
      const res = await firstValueFrom(this.api.getStaffPinList());
      this.staffPins.set(res.data ?? []);
    } catch {
      this.toast.error('Không thể tải danh sách quyền & mã PIN POS.');
    } finally {
      this.isLoadingPins.set(false);
    }
  }

  startEditPin(staff: ErpPosStaffPinItem): void {
    this.pinEditTarget.set(staff);
    this.pinInputValue.set('');
  }

  async saveStaffPin(): Promise<void> {
    const target = this.pinEditTarget();
    if (!target) return;
    const pin = this.pinInputValue().trim();
    if (!/^\d{4,6}$/.test(pin)) {
      this.toast.error('Mã PIN POS phải gồm 4 đến 6 chữ số.');
      return;
    }

    this.isSavingPin.set(true);
    try {
      await firstValueFrom(this.api.setStaffPin(target.userId, pin));
      this.toast.success(`Đã cấp mã PIN POS cho ${target.fullName}.`);
      this.pinEditTarget.set(null);
      this.pinInputValue.set('');
      await this.loadStaffPins();
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể lưu mã PIN.';
      this.toast.error(msg);
    } finally {
      this.isSavingPin.set(false);
    }
  }

  async revokeStaffPin(staff: ErpPosStaffPinItem): Promise<void> {
    try {
      await firstValueFrom(this.api.setStaffPin(staff.userId, ''));
      this.toast.success(`Đã thu hồi mã PIN của ${staff.fullName}.`);
      await this.loadStaffPins();
    } catch {
      this.toast.error('Không thể thu hồi mã PIN.');
    }
  }

  formatDateTime(iso: string | null): string {
    if (!iso) return 'Chưa đồng bộ';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
}
