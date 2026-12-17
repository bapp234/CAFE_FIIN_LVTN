import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_V1_URL } from '../../../core/api_config';
import { AdminUser } from '../../core/admin_session';
import { Branch, MOCK_BRANCHES } from '../models/branch';

interface BranchApiRow {
  branchId?: number;
  branchCode?: string;
  branchName?: string;
  address?: string;
  phoneNumber?: string;
  isActive?: boolean;
  isMainBranch?: boolean;
}

const ALL_BRANCH_OPTION: Branch = MOCK_BRANCHES[0];

@Injectable({ providedIn: 'root' })
export class AdminBranchService {
  private readonly http = inject(HttpClient);

  readonly branches = signal<readonly Branch[]>([ALL_BRANCH_OPTION]);
  readonly selectedBranchId = signal<string>('all');
  readonly isBranchLocked = signal<boolean>(false);
  readonly isLoadedFromDb = signal<boolean>(false);

  /** Chỉ gồm các chi nhánh thật trong dbo.Branches (loại bỏ mục 'all'). */
  readonly realBranches = computed<readonly Branch[]>(() =>
    this.branches().filter((b) => b.id !== 'all'),
  );

  readonly selectedBranch = computed<Branch>(() => {
    const list = this.branches();
    const id = this.selectedBranchId();
    return list.find((b) => b.id === id) ?? list[0];
  });

  async loadFromApi(force = false): Promise<readonly Branch[]> {
    if (this.isLoadedFromDb() && !force && this.realBranches().length > 0) {
      return this.realBranches();
    }
    try {
      const res = await firstValueFrom(
        this.http.get<{ data?: BranchApiRow[] }>(`${API_V1_URL}/erp/branches`, {
          withCredentials: true,
        }),
      );
      const mapped: Branch[] = (res.data ?? []).map((b) => ({
        id: String(b.branchId ?? ''),
        code: String(b.branchCode ?? ''),
        name: String(b.branchName ?? ''),
        address: String(b.address ?? ''),
        phone: String(b.phoneNumber ?? ''),
        isActive: Boolean(b.isActive ?? true),
      }));
      this.branches.set([ALL_BRANCH_OPTION, ...mapped]);
      this.isLoadedFromDb.set(true);

      // Nếu đang chọn key không còn tồn tại thì đưa về 'all' (hoặc chi nhánh đầu tiên nếu đang khóa)
      const curr = this.selectedBranchId();
      if (curr !== 'all' && !mapped.some((b) => b.id === curr)) {
        this.selectedBranchId.set(this.isBranchLocked() && mapped[0] ? mapped[0].id : 'all');
      }
      return mapped;
    } catch {
      return this.realBranches();
    }
  }

  selectBranch(branchId: string): void {
    if (this.isBranchLocked()) return;
    const exists = this.branches().some((b) => b.id === branchId);
    if (exists) {
      this.selectedBranchId.set(branchId);
    }
  }

  syncWithUser(user: AdminUser | null): void {
    if (!user || user.hierarchyLevel >= 4 || !user.branchId) {
      this.isBranchLocked.set(false);
      return;
    }
    const idStr = String(user.branchId);
    this.selectedBranchId.set(idStr);
    this.isBranchLocked.set(true);
  }

  /** Quy đổi key chi nhánh đang chọn về BranchId số nguyên thật trong dbo.Branches. */
  resolveNumericBranchId(branchKey?: string | null): number {
    const key = (branchKey ?? this.selectedBranchId() ?? '').trim();
    const asNum = Number(key);
    if (Number.isInteger(asNum) && asNum > 0) return asNum;
    const firstReal = this.realBranches()[0];
    if (firstReal) {
      const firstNum = Number(firstReal.id);
      if (Number.isInteger(firstNum) && firstNum > 0) return firstNum;
    }
    return 1;
  }
}
