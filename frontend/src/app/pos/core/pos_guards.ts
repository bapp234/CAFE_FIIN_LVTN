import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PosStateService } from '../shared/services/pos_state.service';

/**
 * Guard bắt buộc nhân viên đã mở khóa bằng mã PIN hợp lệ trước khi truy cập mọi màn hình POS.
 */
export const posStaffAuthGuard: CanActivateFn = () => {
  const pos = inject(PosStateService);
  const router = inject(Router);
  if (pos.activeStaff().staffId > 0) {
    return true;
  }
  return router.createUrlTree(['/pos/start']);
};

/**
 * Guard đảm bảo thu ngân đã mở ca trước khi vào màn hình bán hàng / sơ đồ bàn.
 * Nếu ca đang đóng, chuyển thẳng về /pos/shift để mở ca mới.
 */
export const posShiftOpenGuard: CanActivateFn = () => {
  const pos = inject(PosStateService);
  const router = inject(Router);
  if (pos.activeStaff().staffId <= 0) {
    return router.createUrlTree(['/pos/start']);
  }
  if (pos.shift().isOpen) {
    return true;
  }
  pos.notify('Ca thu ngân đang đóng — vui lòng mở ca mới trước khi bán hàng.');
  return router.createUrlTree(['/pos/shift']);
};
