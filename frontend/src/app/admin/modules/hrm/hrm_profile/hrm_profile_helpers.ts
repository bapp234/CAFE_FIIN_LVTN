import { BadgeVariant } from "../../../shared/components/admin_status_badge/admin_status_badge";
import { getPositionLevel } from "../services/hrm_api_models";

export interface StatusBadge {
    label: string;
    variant: BadgeVariant;
}
export interface HierarchyBadge {
    title: string;
    level: number;
    variant: BadgeVariant;
    desc: string;
}
export function getStatusBadge(status?: string): StatusBadge {
    switch (status) {
        case 'active':
        case 'working':
            return { label: 'Đang làm việc', variant: 'success' };
        case 'probation':
            return { label: 'Đang thử việc', variant: 'warning' };
        case 'resigned':
            return { label: 'Đã thôi việc', variant: 'danger' };
        default:
            return { label: status || 'Hoạt động', variant: 'neutral' };
    }
}
export function getHierarchyBadge(pos?: string): HierarchyBadge {
    const level = getPositionLevel(pos || '');
    switch (level) {
        case 5:
            return {
                title: 'Cấp 5 · Giám đốc / Ban Điều hành',
                level: 5,
                variant: 'danger',
                desc: 'Toàn quyền kiểm soát hệ thống, phê duyệt ngân sách và duyệt chi cấp chuỗi.',
            };
        case 4:
            return {
                title: 'Cấp 4 · Trưởng phòng Nhân sự (HRM)',
                level: 4,
                variant: 'warning',
                desc: 'Quản trị nhân sự toàn hệ thống, đối soát bảng lương và định biên nhân sự.',
            };
        case 3:
            return {
                title: 'Cấp 3 · Quản lý Cửa hàng (Store Manager)',
                level: 3,
                variant: 'info',
                desc: 'Quản lý vận hành chi nhánh, thẩm định tuyển dụng và duyệt đơn chi nhánh.',
            };
        case 2:
            return {
                title: 'Cấp 2 · Trưởng ca Vận hành (Shift Leader)',
                level: 2,
                variant: 'success',
                desc: 'Điều phối ca trực, chốt chấm công hàng ngày, duyệt đơn đổi ca/nghỉ phép ngắn.',
            };
        default:
            return {
                title: 'Cấp 1 · Nhân viên Quầy / Pha chế / Thu ngân',
                level: 1,
                variant: 'neutral',
                desc: 'Nhân viên thực hiện nghiệp vụ quầy pha chế, thu ngân và phục vụ.',
            };
    }
}