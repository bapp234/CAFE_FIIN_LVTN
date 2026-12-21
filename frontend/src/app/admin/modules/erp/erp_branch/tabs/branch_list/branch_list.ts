import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideBuilding2, LucideCheck, LucideMapPin, LucidePlus, LucideRotateCcw, LucideTrash2, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../../../../core/api_config';
import { AdminButtonComponent } from '../../../../../shared/components/admin_button/admin_button';
import { AdminCheckboxComponent } from '../../../../../shared/components/admin_checkbox/admin_checkbox';
import { AdminGridTableComponent, GridColumn, GridRow } from '../../../../../shared/components/admin_grid_table/admin_grid_table';
import { AdminMobileCardListComponent } from '../../../../../shared/components/admin_mobile_card_list/admin_mobile_card_list';
import { AdminModal } from '../../../../../shared/components/admin_modal/admin_modal';
import { AdminSearchBoxComponent } from '../../../../../shared/components/admin_search_box/admin_search_box';
import { AdminSelectionBarComponent } from '../../../../../shared/components/admin_selection_bar/admin_selection_bar';
import { AdminSubHeaderComponent } from '../../../../../shared/components/admin_sub_header/admin_sub_header';
import { AdminBranchService } from '../../../../../shared/services/admin_branch_service';
import { AdminToastService } from '../../../../../shared/services/admin_toast_service';

export interface BranchItem {
  branchId: number;
  branchCode: string;
  branchName: string;
  address: string;
  phoneNumber: string;
  isActive: boolean;
  isMainBranch: boolean;
  latitude: number | null;
  longitude: number | null;
  allowedRadiusMeters: number;
  isDeliveryEnabled: boolean;
  stockedItemCount: number;
  employeeCount: number;
}

function generateBranchCodeFromName(name: string, existingCodes: Set<string>): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  const words = normalized.split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 4)
    .map((w) => (/^\d+$/.test(w) ? w.slice(0, 2) : w[0].toUpperCase()))
    .join('');
  const prefix = `CN${initials || 'MOI'}`;
  for (let i = 1; i <= 99; i++) {
    const candidate = `${prefix}${String(i).padStart(2, '0')}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  return `${prefix}${Date.now().toString().slice(-3)}`;
}

@Component({
  selector: 'app-branch-list',
  templateUrl: './branch_list.html',
  styleUrl: './branch_list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FormsModule,
    LucideBuilding2,
    LucideCheck,
    LucideMapPin,
    LucidePlus,
    LucideRotateCcw,
    LucideTrash2,
    LucideX,
    AdminSubHeaderComponent,
    AdminSearchBoxComponent,
    AdminButtonComponent,
    AdminCheckboxComponent,
    AdminSelectionBarComponent,
    AdminMobileCardListComponent,
    AdminGridTableComponent,
    AdminModal,
  ],
})
export class BranchListTab implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(AdminToastService);
  private readonly branchService = inject(AdminBranchService);
  private readonly apiUrl = `${API_V1_URL}/erp/branches`;

  readonly gridTable = viewChild(AdminGridTableComponent);
  readonly selectionBar = viewChild(AdminSelectionBarComponent);

  readonly searchQuery = signal('');
  readonly items = signal<BranchItem[]>([]);
  readonly selectedIds = signal<number[]>([]);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly deleteTarget = signal<BranchItem | null>(null);

  // ---- Modal Tạo mới / Sửa chi nhánh ----
  readonly isModalOpen = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly formCode = signal('');
  readonly formName = signal('');
  readonly formAddress = signal('');
  readonly formPhone = signal('');
  readonly formIsMain = signal(false);
  readonly formLatitude = signal<number | null>(null);
  readonly formLongitude = signal<number | null>(null);
  readonly formRadius = signal<number>(150);
  readonly formIsActive = signal(true);

  readonly columns: GridColumn[] = [
    { key: 'branchCode', label: 'MÃ CHI NHÁNH', type: 'code', width: '8.5rem', align: 'center', sortable: true, mono: true },
    { key: 'branchName', label: 'TÊN CHI NHÁNH', minWidth: '14rem', sortable: true, bold: true },
    { key: 'roleLabel', label: 'VAI TRÒ', width: '9.5rem', align: 'center', filterable: true },
    { key: 'address', label: 'ĐỊA CHỈ', minWidth: '16rem' },
    { key: 'phoneNumber', label: 'SỐ ĐIỆN THOẠI', width: '8.5rem', align: 'center', mono: true },
    { key: 'stockedItemCount', label: 'MẶT HÀNG TỒN', type: 'number', width: '7.5rem', align: 'right', sortable: true },
    { key: 'employeeCount', label: 'NHÂN SỰ', type: 'number', width: '6rem', align: 'right', sortable: true },
    {
      key: 'statusKey',
      label: 'TRẠNG THÁI',
      type: 'badge',
      width: '8rem',
      align: 'center',
      filterable: true,
      filterKey: 'statusLabel',
      badgeMap: {
        active: { label: 'Hoạt động', variant: 'success' },
        inactive: { label: 'Tạm đóng', variant: 'neutral' },
      },
    },
  ];

  readonly filteredItems = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.items();
    return this.items().filter(
      (b) =>
        b.branchCode.toLowerCase().includes(q) ||
        b.branchName.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q),
    );
  });

  readonly gridRows = computed<GridRow[]>(() =>
    this.filteredItems().map((b) => ({
      id: b.branchId,
      ...b,
      phoneNumber: b.phoneNumber || '—',
      roleLabel: b.isMainBranch ? 'Cửa hàng chính' : 'Chi nhánh',
      statusKey: b.isActive ? 'active' : 'inactive',
      statusLabel: b.isActive ? 'Hoạt động' : 'Tạm đóng',
      _raw: b,
    })),
  );

  isRowSelected(row: GridRow): boolean {
    return this.selectedIds().includes(Number(row['branchId']));
  }

  ngOnInit(): void {
    void this.loadData();
  }

  async loadData(): Promise<void> {
    this.isLoading.set(true);
    try {
      let params = new HttpParams();
      if (this.searchQuery().trim()) params = params.set('search', this.searchQuery().trim());
      const res = await firstValueFrom(
        this.http.get<{ data?: Record<string, unknown>[] }>(this.apiUrl, { params, withCredentials: true }),
      );
      this.items.set(
        (res.data ?? []).map((r) => ({
          branchId: Number(r['branchId']),
          branchCode: String(r['branchCode'] ?? ''),
          branchName: String(r['branchName'] ?? ''),
          address: String(r['address'] ?? ''),
          phoneNumber: String(r['phoneNumber'] ?? ''),
          isActive: Boolean(r['isActive'] ?? true),
          isMainBranch: Boolean(r['isMainBranch'] ?? false),
          latitude: r['latitude'] != null ? Number(r['latitude']) : null,
          longitude: r['longitude'] != null ? Number(r['longitude']) : null,
          allowedRadiusMeters: Number(r['allowedRadiusMeters'] ?? 150),
          isDeliveryEnabled: Boolean(r['isDeliveryEnabled'] ?? false),
          stockedItemCount: Number(r['stockedItemCount'] ?? 0),
          employeeCount: Number(r['employeeCount'] ?? 0),
        })),
      );
    } catch {
      this.toast.error('Không thể tải danh sách chi nhánh.');
    } finally {
      this.isLoading.set(false);
    }
  }

  refreshTab(): void {
    this.searchQuery.set('');
    this.selectedIds.set([]);
    this.selectionBar()?.close();
    this.gridTable()?.clearAllFilters();
    void this.loadData();
  }

  onRowClick(row: GridRow): void {
    const id = Number(row['branchId'] ?? row['id']);
    if (!id) return;
    this.selectedIds.update((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));
  }

  selectAll(): void {
    this.selectedIds.set(this.filteredItems().map((b) => b.branchId));
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.formCode.set('');
    this.formName.set('');
    this.formAddress.set('');
    this.formPhone.set('');
    this.formIsMain.set(false);
    this.formLatitude.set(null);
    this.formLongitude.set(null);
    this.formRadius.set(150);
    this.formIsActive.set(true);
    this.isModalOpen.set(true);
  }

  openEditSelected(): void {
    const ids = this.selectedIds();
    if (ids.length !== 1) return;
    const item = this.items().find((b) => b.branchId === ids[0]);
    if (!item) return;

    this.editingId.set(item.branchId);
    this.formCode.set(item.branchCode);
    this.formName.set(item.branchName);
    this.formAddress.set(item.address);
    this.formPhone.set(item.phoneNumber);
    this.formIsMain.set(item.isMainBranch);
    this.formLatitude.set(item.latitude);
    this.formLongitude.set(item.longitude);
    this.formRadius.set(item.allowedRadiusMeters);
    this.formIsActive.set(item.isActive);
    this.isModalOpen.set(true);
  }

  onNameInput(val: string): void {
    this.formName.set(val);
    if (!this.editingId()) {
      const existing = new Set(this.items().map((b) => b.branchCode.toUpperCase()));
      this.formCode.set(val.trim() ? generateBranchCodeFromName(val, existing) : '');
    }
  }

  readonly isLocatingGps = signal(false);

  onLatInput(val: string | number | null): void {
    const n = val === '' || val === null ? null : Number(val);
    this.formLatitude.set(n !== null && Number.isFinite(n) ? n : null);
  }

  onLngInput(val: string | number | null): void {
    const n = val === '' || val === null ? null : Number(val);
    this.formLongitude.set(n !== null && Number.isFinite(n) ? n : null);
  }

  locateCurrentGps(): void {
    if (this.isLocatingGps()) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.toast.error('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    this.isLocatingGps.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.formLatitude.set(Number(pos.coords.latitude.toFixed(6)));
        this.formLongitude.set(Number(pos.coords.longitude.toFixed(6)));
        this.isLocatingGps.set(false);
        this.toast.success(`Đã lấy tọa độ hiện tại (±${Math.round(pos.coords.accuracy)}m).`);
      },
      () => {
        this.isLocatingGps.set(false);
        this.toast.error('Không lấy được tọa độ GPS. Hãy cấp quyền vị trí cho trình duyệt.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  async saveBranch(): Promise<void> {
    const name = this.formName().trim();
    const code = this.formCode().trim().toUpperCase();
    const address = this.formAddress().trim();
    if (!name || !code || !address) {
      this.toast.error('Vui lòng nhập đầy đủ Tên chi nhánh và Địa chỉ.');
      return;
    }

    this.isSaving.set(true);
    try {
      await firstValueFrom(
        this.http.post(
          this.apiUrl,
          {
            branchId: this.editingId(),
            branchCode: code,
            branchName: name,
            address,
            phoneNumber: this.formPhone().trim() || null,
            isMainBranch: this.formIsMain(),
            latitude: this.formLatitude(),
            longitude: this.formLongitude(),
            allowedRadiusMeters: Number(this.formRadius()) || 150,
            isActive: this.formIsActive(),
          },
          { withCredentials: true },
        ),
      );
      this.toast.success(this.editingId() ? 'Đã cập nhật chi nhánh.' : 'Đã tạo chi nhánh mới.');
      this.isModalOpen.set(false);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await Promise.all([this.loadData(), this.branchService.loadFromApi(true)]);
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể lưu chi nhánh.';
      this.toast.error(msg);
    } finally {
      this.isSaving.set(false);
    }
  }

  requestDeleteSelected(): void {
    const ids = this.selectedIds();
    if (ids.length !== 1) return;
    const target = this.items().find((b) => b.branchId === ids[0]) ?? null;
    if (target) this.deleteTarget.set(target);
  }

  async executeDelete(): Promise<void> {
    const target = this.deleteTarget();
    if (!target) return;
    try {
      await firstValueFrom(this.http.delete(`${this.apiUrl}/${target.branchId}`, { withCredentials: true }));
      this.toast.success(`Đã xóa chi nhánh ${target.branchName}.`);
      this.deleteTarget.set(null);
      this.selectedIds.set([]);
      this.selectionBar()?.close();
      await Promise.all([this.loadData(), this.branchService.loadFromApi(true)]);
    } catch (err: unknown) {
      const msg = (err as { error?: { message?: string } })?.error?.message ?? 'Không thể xóa chi nhánh.';
      this.toast.error(msg);
      this.deleteTarget.set(null);
    }
  }
}
