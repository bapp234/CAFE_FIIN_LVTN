import type { AdminModuleKey } from './admin_modules';

export type AdminPortal = 'admin' | 'staff';

export interface AdminUser {
  id: string;
  userId: number;
  username: string;
  name: string;
  email: string;
  phoneNumber?: string;
  role: string;
  position: string;
  employeeId?: number;
  employeeCode?: string;
  branchId?: number;
  branchCode?: string;
  branchName?: string;
  hierarchyLevel: number;
  approvalLevel: number;
  portal: AdminPortal;
  sessionToken: string;
  roles: string[];
  permissions: string[];
  modules: AdminModuleKey[];
  mustChangePassword: boolean;
}
