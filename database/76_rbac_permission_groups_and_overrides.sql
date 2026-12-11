-- ============================================================================
-- MIGRATION 76: RBAC NHÓM QUYỀN + PHÂN QUYỀN MENU/TAB/POS + QUYỀN RIÊNG OVERRIDE
-- Database: [CoffeeShopDB] (SQL Server, 3NF, Single Source of Truth)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Mở rộng nhẹ bảng dbo.Roles (DisplayName, IsSystem, DefaultHierarchyLevel)
IF COL_LENGTH('dbo.Roles', 'DisplayName') IS NULL
    ALTER TABLE dbo.Roles ADD DisplayName NVARCHAR(120) NULL;
GO
IF COL_LENGTH('dbo.Roles', 'IsSystem') IS NULL
    ALTER TABLE dbo.Roles ADD IsSystem BIT NOT NULL CONSTRAINT DF_Roles_IsSystem DEFAULT (0);
GO
IF COL_LENGTH('dbo.Roles', 'DefaultHierarchyLevel') IS NULL
    ALTER TABLE dbo.Roles ADD DefaultHierarchyLevel TINYINT NOT NULL CONSTRAINT DF_Roles_DefaultHierarchyLevel DEFAULT (1);
GO

-- 2. Mở rộng nhẹ bảng dbo.Permissions thêm cột MenuGroup để nhóm checkbox theo Menu trong từng Phân hệ
IF COL_LENGTH('dbo.Permissions', 'MenuGroup') IS NULL
    ALTER TABLE dbo.Permissions ADD MenuGroup NVARCHAR(100) NULL;
GO

-- 3. Tạo bảng dbo.UserPermissionOverrides (3NF: Quyền cấp thêm / thu hồi riêng theo User)
IF OBJECT_ID('dbo.UserPermissionOverrides', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserPermissionOverrides
    (
        UserId       INT NOT NULL,
        PermissionId INT NOT NULL,
        IsGranted    BIT NOT NULL, -- 1 = Cấp thêm riêng, 0 = Thu hồi riêng
        UpdatedAt    DATETIME2(0) NOT NULL CONSTRAINT DF_UserPermOverrides_UpdatedAt DEFAULT (SYSDATETIME()),
        UpdatedBy    NVARCHAR(100) NULL,
        CONSTRAINT PK_UserPermissionOverrides PRIMARY KEY (UserId, PermissionId),
        CONSTRAINT FK_UserPermOverrides_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId) ON DELETE CASCADE,
        CONSTRAINT FK_UserPermOverrides_Permissions FOREIGN KEY (PermissionId) REFERENCES dbo.Permissions(PermissionId) ON DELETE CASCADE
    );
END;
GO

-- 4. Đồng bộ 4 Nhóm quyền mặc định (giữ lại RoleId = 1 Admin và RoleName = 'Customer')
BEGIN TRANSACTION;

-- Dọn sạch ánh xạ cũ trước khi tái cấu trúc 4 nhóm chuẩn & 65 quyền Menu/Tab/POS
DELETE FROM dbo.UserPermissionOverrides;
DELETE FROM dbo.RolePermissions;

-- Bảo đảm tài khoản admin (UserId = 1) chỉ giữ duy nhất 1 Nhóm quyền chính: Quản trị (RoleId = 1)
DELETE FROM dbo.UserRoles
WHERE RoleId IN (SELECT RoleId FROM dbo.Roles WHERE RoleName <> N'Customer' AND RoleId <> 1);

-- Xóa các vai trò nội bộ cũ không còn sử dụng (nếu không còn user nào gắn ngoài Customer & 4 nhóm chuẩn)
UPDATE dbo.Roles SET ParentRoleId = NULL WHERE RoleName <> N'Customer';

-- Cập nhật RoleId 1..4 thành 4 Nhóm quyền chuẩn
UPDATE dbo.Roles
SET RoleName = N'Admin',
    DisplayName = N'Nhóm Quản trị',
    Description = N'Toàn quyền quản trị hệ thống Admin và máy bán hàng POS',
    IsSystem = 1,
    DefaultHierarchyLevel = 5,
    ParentRoleId = NULL
WHERE RoleId = 1;

IF EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = 2)
    UPDATE dbo.Roles
    SET RoleName = N'Office',
        DisplayName = N'Nhóm Văn phòng',
        Description = N'Quản trị nội dung CMS, khách hàng CRM, nhân sự HRM và kho tổng ERP',
        IsSystem = 1,
        DefaultHierarchyLevel = 4,
        ParentRoleId = 1
    WHERE RoleId = 2;
ELSE
    INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
    VALUES (N'Office', N'Nhóm Văn phòng', N'Quản trị nội dung CMS, khách hàng CRM, nhân sự HRM và kho tổng ERP', 1, 4, 1);

IF EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = 3)
    UPDATE dbo.Roles
    SET RoleName = N'Branch',
        DisplayName = N'Nhóm Chi nhánh',
        Description = N'Quản lý vận hành cửa hàng, xếp ca, chấm công, tồn kho chi nhánh và quản lý quầy POS',
        IsSystem = 1,
        DefaultHierarchyLevel = 3,
        ParentRoleId = 1
    WHERE RoleId = 3;
ELSE
    INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
    VALUES (N'Branch', N'Nhóm Chi nhánh', N'Quản lý vận hành cửa hàng, xếp ca, chấm công, tồn kho chi nhánh và quản lý quầy POS', 1, 3, 1);

IF EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = 4)
    UPDATE dbo.Roles
    SET RoleName = N'Staff',
        DisplayName = N'Nhóm Nhân viên',
        Description = N'Hồ sơ cá nhân, lịch ca, chấm công, đơn từ và bán hàng tại máy POS',
        IsSystem = 1,
        DefaultHierarchyLevel = 1,
        ParentRoleId = 3
    WHERE RoleId = 4;
ELSE
    INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
    VALUES (N'Staff', N'Nhóm Nhân viên', N'Hồ sơ cá nhân, lịch ca, chấm công, đơn từ và bán hàng tại máy POS', 1, 1, 3);

-- Đánh dấu Customer là system role để không thể xóa nhầm
UPDATE dbo.Roles
SET DisplayName = N'Khách hàng',
    IsSystem = 1,
    DefaultHierarchyLevel = 0
WHERE RoleName = N'Customer';

-- Dọn các role cũ dư thừa (RoleId 5..9 không phải Customer và không có user nào gắn)
DELETE r
FROM dbo.Roles r
WHERE r.RoleName NOT IN (N'Admin', N'Office', N'Branch', N'Staff', N'Customer')
  AND NOT EXISTS (SELECT 1 FROM dbo.UserRoles ur WHERE ur.RoleId = r.RoleId);

-- 5. Tái tạo danh mục dbo.Permissions ánh xạ 1-1 với Menu / Tab con Admin & Màn hình POS
DELETE FROM dbo.Permissions;

INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, MenuGroup, PermissionName, Description, SortOrder)
VALUES
    -- ==================== CMS (8 quyền) ====================
    ('CMS_DASHBOARD',         'CMS', N'CMS · Nội dung Web', N'Tổng quan',           N'Tổng quan CMS',               N'Xem thống kê nội dung và hoạt động CMS', 101),
    ('CMS_ARTICLES_KANBAN',   'CMS', N'CMS · Nội dung Web', N'Bài viết',            N'Quy trình & Lên lịch',        N'Quản lý bài viết, soạn thảo và lên lịch xuất bản', 102),
    ('CMS_ARTICLES_CATEGORY', 'CMS', N'CMS · Nội dung Web', N'Bài viết',            N'Chuyên mục bài viết',         N'Tạo và quản lý chuyên mục bài viết', 103),
    ('CMS_PAGES',             'CMS', N'CMS · Nội dung Web', N'Trang & Section',     N'Trình sửa Web trực tiếp',     N'Chỉnh sửa banner, khối nội dung trang chủ', 104),
    ('CMS_PRODUCTS',          'CMS', N'CMS · Nội dung Web', N'Sản phẩm hiển thị',   N'Sản phẩm hiển thị Web',       N'Bật/tắt và sắp xếp sản phẩm hiển thị trên website', 105),
    ('CMS_VAULT_MEDIA',       'CMS', N'CMS · Nội dung Web', N'Kho',                 N'Kho Media',                   N'Quản lý thư viện hình ảnh và tệp media', 106),
    ('CMS_VAULT_ARTICLES',    'CMS', N'CMS · Nội dung Web', N'Kho',                 N'Kho bài viết',                N'Tra cứu và quản lý kho bài viết lưu trữ', 107),
    ('CMS_VAULT_DRAFTS',      'CMS', N'CMS · Nội dung Web', N'Kho',                 N'Kho lưu nháp cá nhân',        N'Quản lý bản nháp bài viết cá nhân', 108),

    -- ==================== CRM (10 quyền) ====================
    ('CRM_DASHBOARD',         'CRM', N'CRM · Khách hàng',   N'Tổng quan',           N'Tổng quan CRM',               N'Xem chỉ số khách hàng, đơn hàng và điểm thưởng', 201),
    ('CRM_CUSTOMERS_LIST',    'CRM', N'CRM · Khách hàng',   N'Khách hàng',          N'Danh sách khách hàng',        N'Xem và cập nhật hồ sơ khách hàng thành viên', 202),
    ('CRM_CUSTOMERS_POINTS',  'CRM', N'CRM · Khách hàng',   N'Khách hàng',          N'Lịch sử Điểm Fiin',           N'Tra cứu và điều chỉnh lịch sử điểm tích lũy', 203),
    ('CRM_CUSTOMERS_VOUCHERS','CRM', N'CRM · Khách hàng',   N'Khách hàng',          N'Lịch sử Voucher',             N'Tra cứu lịch sử sử dụng mã ưu đãi', 204),
    ('CRM_CUSTOMERS_AUDIT',   'CRM', N'CRM · Khách hàng',   N'Khách hàng',          N'Lịch sử chỉnh sửa',           N'Theo dõi nhật ký thay đổi hồ sơ khách hàng', 205),
    ('CRM_ORDERS_LIST',       'CRM', N'CRM · Khách hàng',   N'Đơn hàng',            N'Danh sách đơn hàng',          N'Theo dõi và xử lý đơn hàng kênh online', 206),
    ('CRM_ORDERS_CARTS',      'CRM', N'CRM · Khách hàng',   N'Đơn hàng',            N'Giỏ hàng đang chọn',          N'Xem danh sách giỏ hàng chưa thanh toán', 207),
    ('CRM_VOUCHER_LOYALTY',   'CRM', N'CRM · Khách hàng',   N'Voucher',             N'Quy tắc Điểm Fiin',           N'Cấu hình tỷ lệ tích điểm và hạng thành viên', 208),
    ('CRM_VOUCHER_LIST',      'CRM', N'CRM · Khách hàng',   N'Voucher',             N'Danh sách Voucher',           N'Tạo và quản lý mã giảm giá, chiến dịch ưu đãi', 209),
    ('CRM_REVIEWS',           'CRM', N'CRM · Khách hàng',   N'Đánh giá',            N'Đánh giá khách hàng',         N'Kiểm duyệt và phản hồi đánh giá từ khách hàng', 210),

    -- ==================== HRM (24 quyền) ====================
    ('HRM_DASHBOARD',         'HRM', N'HRM · Nhân sự',      N'Tổng quan',           N'Tổng quan HRM',               N'Xem tổng quan nhân sự, biến động và chấm công', 301),
    ('HRM_EMP_LIST',          'HRM', N'HRM · Nhân sự',      N'Danh sách nhân viên', N'Danh sách nhân sự',           N'Xem, thêm mới và cập nhật danh sách nhân sự', 302),
    ('HRM_EMP_UNPROVISIONED', 'HRM', N'HRM · Nhân sự',      N'Danh sách nhân viên', N'Tài khoản chưa thiết lập',    N'Cấp tài khoản đăng nhập cho nhân sự mới', 303),
    ('HRM_RBAC_GROUPS',       'HRM', N'HRM · Nhân sự',      N'Phân quyền',          N'Nhóm quyền',                  N'Tạo, chỉnh sửa và xóa các nhóm quyền mẫu', 304),
    ('HRM_RBAC_ASSIGN',       'HRM', N'HRM · Nhân sự',      N'Phân quyền',          N'Phân quyền nhân sự',          N'Gắn nhóm quyền, quyền riêng và cấp duyệt cho nhân sự', 305),
    ('HRM_RBAC_RECOVERY',     'HRM', N'HRM · Nhân sự',      N'Phân quyền',          N'Khôi phục mật khẩu',          N'Duyệt yêu cầu cấp lại mật khẩu nội bộ', 306),
    ('HRM_PROFILE',           'HRM', N'HRM · Nhân sự',      N'Hồ sơ nhân viên',     N'Hồ sơ nhân viên',             N'Xem và cập nhật thông tin hồ sơ nhân sự', 307),
    ('HRM_CONTRACT_CURRENT',  'HRM', N'HRM · Nhân sự',      N'Hợp đồng',            N'Hợp đồng hiện tại',           N'Xem danh sách hợp đồng đang hiệu lực', 308),
    ('HRM_CONTRACT_EXPIRING', 'HRM', N'HRM · Nhân sự',      N'Hợp đồng',            N'Đến hạn ký hợp đồng',         N'Theo dõi hợp đồng sắp hết hạn cần tái ký', 309),
    ('HRM_CONTRACT_HISTORY',  'HRM', N'HRM · Nhân sự',      N'Hợp đồng',            N'Lịch sử ký hợp đồng',         N'Tra cứu lịch sử phụ lục và thanh lý hợp đồng', 310),
    ('HRM_CONTRACT_SETTINGS', 'HRM', N'HRM · Nhân sự',      N'Hợp đồng',            N'Thiết lập hợp đồng',          N'Cấu hình loại hợp đồng và quy trình ký', 311),
    ('HRM_SHIFT_SCHEDULE',    'HRM', N'HRM · Nhân sự',      N'Ca làm',              N'Lịch phân ca tuần',           N'Xem, đăng ký hoặc xếp lịch ca làm việc tuần', 312),
    ('HRM_SHIFT_TEMPLATES',   'HRM', N'HRM · Nhân sự',      N'Ca làm',              N'Danh mục mẫu ca',             N'Cấu hình khung giờ các mẫu ca làm việc', 313),
    ('HRM_ATT_MONTHLY',       'HRM', N'HRM · Nhân sự',      N'Chấm công',           N'Công tổng hợp tháng',         N'Theo dõi, điều chỉnh và khóa bảng công tháng', 314),
    ('HRM_ATT_PERSONAL',      'HRM', N'HRM · Nhân sự',      N'Chấm công',           N'Công tháng cá nhân',          N'Xem chi tiết bảng chấm công của bản thân', 315),
    ('HRM_ATT_LEAVE',         'HRM', N'HRM · Nhân sự',      N'Chấm công',           N'Phép năm nhân viên',          N'Theo dõi quỹ ngày phép năm của nhân sự', 316),
    ('HRM_ATT_SETTINGS',      'HRM', N'HRM · Nhân sự',      N'Chấm công',           N'Thiết lập tăng ca - nghỉ phép', N'Cấu hình loại tăng ca, loại phép và ngày lễ', 317),
    ('HRM_REQ_OVERTIME',      'HRM', N'HRM · Nhân sự',      N'Đơn từ',              N'Đơn xin tăng ca',             N'Tạo hoặc duyệt đơn xin làm thêm giờ', 318),
    ('HRM_REQ_CORRECTION',    'HRM', N'HRM · Nhân sự',      N'Đơn từ',              N'Đơn bù công',                 N'Tạo hoặc duyệt đơn giải trình/bù công', 319),
    ('HRM_REQ_LEAVE',         'HRM', N'HRM · Nhân sự',      N'Đơn từ',              N'Đơn xin nghỉ phép',           N'Tạo hoặc duyệt đơn xin nghỉ phép', 320),
    ('HRM_PAYROLL_PAYOUT',    'HRM', N'HRM · Nhân sự',      N'Lương',               N'Danh sách trả lương',         N'Chốt kỳ lương và theo dõi chi trả lương', 321),
    ('HRM_PAYROLL_SALARY',    'HRM', N'HRM · Nhân sự',      N'Lương',               N'Danh sách lương nhân viên',   N'Xem và điều chỉnh bậc lương, phụ cấp', 322),
    ('HRM_PAYROLL_ADVANCE',   'HRM', N'HRM · Nhân sự',      N'Lương',               N'Danh sách tạm ứng lương',     N'Quản lý và duyệt yêu cầu tạm ứng lương', 323),
    ('HRM_PAYROLL_SETTINGS',  'HRM', N'HRM · Nhân sự',      N'Lương',               N'Thiết lập lương & Bảo hiểm',  N'Cấu hình tham số bảo hiểm, thuế và công thức lương', 324),

    -- ==================== ERP (19 quyền) ====================
    ('ERP_DASHBOARD',         'ERP', N'ERP · Vận hành & Kho', N'Tổng quan',              N'Tổng quan ERP',                N'Xem thống kê vận hành, kho và doanh thu', 401),
    ('ERP_PRODUCTS_LIST',     'ERP', N'ERP · Vận hành & Kho', N'Thực đơn & Món',         N'Thực đơn đồ uống Fiin',        N'Quản lý món, giá bán và tùy chọn kích cỡ', 402),
    ('ERP_PRODUCTS_CATEGORY', 'ERP', N'ERP · Vận hành & Kho', N'Thực đơn & Món',         N'Danh sách loại món',           N'Quản lý nhóm danh mục thực đơn', 403),
    ('ERP_INV_STOCK',         'ERP', N'ERP · Vận hành & Kho', N'Kho tổng',               N'Tồn kho tổng & Vật tư',        N'Theo dõi tồn kho nguyên liệu kho trung tâm', 404),
    ('ERP_INV_APPROVALS',     'ERP', N'ERP · Vận hành & Kho', N'Kho tổng',               N'Duyệt cấp hàng & Định kỳ',     N'Duyệt phiếu điều chuyển cấp hàng chi nhánh', 405),
    ('ERP_INV_LEDGER',        'ERP', N'ERP · Vận hành & Kho', N'Kho tổng',               N'Sổ cái nhập – xuất tổng',      N'Tra cứu lịch sử biến động nhập xuất kho tổng', 406),
    ('ERP_BRANCH_STOCK',      'ERP', N'ERP · Vận hành & Kho', N'Chi nhánh',              N'Tồn kho chi nhánh',            N'Xem và kiểm kê tồn kho tại chi nhánh', 407),
    ('ERP_BRANCH_REQUESTS',   'ERP', N'ERP · Vận hành & Kho', N'Chi nhánh',              N'Đơn xin nhập kho',             N'Tạo và theo dõi phiếu yêu cầu cấp hàng', 408),
    ('ERP_BRANCH_RECIPES',    'ERP', N'ERP · Vận hành & Kho', N'Chi nhánh',              N'Công thức món (BOM)',          N'Thiết lập định lượng nguyên liệu theo món', 409),
    ('ERP_BRANCH_DELIVERY',   'ERP', N'ERP · Vận hành & Kho', N'Chi nhánh',              N'Giao hàng & Phí ship',         N'Cấu hình bán kính và biểu phí giao hàng', 410),
    ('ERP_PURCHASE_PO',       'ERP', N'ERP · Vận hành & Kho', N'Nhập hàng & NCC',        N'Phiếu nhập hàng (PO)',         N'Tạo và xác nhận đơn nhập nguyên liệu từ NCC', 411),
    ('ERP_PURCHASE_SUPPLIERS','ERP', N'ERP · Vận hành & Kho', N'Nhập hàng & NCC',        N'Nhà cung cấp',                 N'Quản lý danh bạ và công nợ nhà cung cấp', 412),
    ('ERP_LIVE_ORDERS',       'ERP', N'ERP · Vận hành & Kho', N'Giám sát đơn & Trả món', N'Phiên đơn hàng (Real-time)',   N'Theo dõi trạng thái đơn đang phục vụ theo thời gian thực', 413),
    ('ERP_LIVE_DISPOSAL',     'ERP', N'ERP · Vận hành & Kho', N'Giám sát đơn & Trả món', N'Duyệt trả món & Hao hụt',      N'Duyệt phiếu hủy món, trả món và ghi nhận hao hụt', 414),
    ('ERP_LIVE_HISTORY',      'ERP', N'ERP · Vận hành & Kho', N'Giám sát đơn & Trả món', N'Lịch sử đơn hàng',             N'Tra cứu hóa đơn lịch sử theo chi nhánh', 415),
    ('ERP_POS_TERMINALS',     'ERP', N'ERP · Vận hành & Kho', N'Thiết bị & Kết nối POS', N'Máy bán hàng (POS Terminals)', N'Cấp mã ghép cặp và quản lý thiết bị POS', 416),
    ('ERP_POS_CONFIG',        'ERP', N'ERP · Vận hành & Kho', N'Thiết bị & Kết nối POS', N'Cấu hình vận hành quầy',       N'Bật/tắt sơ đồ bàn, KDS và thiết lập quầy', 417),
    ('ERP_POS_PINS',          'ERP', N'ERP · Vận hành & Kho', N'Thiết bị & Kết nối POS', N'Quyền & Mã PIN POS',           N'Cấp và đặt lại mã PIN đăng nhập máy POS', 418),
    ('ERP_REPORTS',           'ERP', N'ERP · Vận hành & Kho', N'Báo cáo doanh thu',      N'Báo cáo Doanh thu & Lợi nhuận',N'Xem báo cáo tài chính, doanh thu và lợi nhuận', 419),

    -- ==================== POS (4 quyền — giữ đúng mã POS đang chạy thực tế) ====================
    ('POS_SELL',              'POS', N'POS · Máy bán hàng',   N'Bán hàng & Quầy',        N'Bán hàng tại quầy, Bàn, Đơn & Online', N'Tạo đơn tại quầy, quản lý bàn, xử lý đơn và đơn Online', 501),
    ('POS_KDS',               'POS', N'POS · Máy bán hàng',   N'Pha chế',                N'Màn hình pha chế (KDS)',       N'Nhận và xác nhận hoàn thành món trên màn hình Barista KDS', 502),
    ('POS_CA_SHIFT',          'POS', N'POS · Máy bán hàng',   N'Ca & Két tiền',          N'Mở/Đóng ca & Két tiền',        N'Mở ca bán hàng, kiểm kê tiền mặt và chốt ca két', 503),
    ('POS_OVERRIDE',          'POS', N'POS · Máy bán hàng',   N'Quản lý quầy',           N'Duyệt hủy/hoàn đơn & Mở khóa', N'Duyệt hủy món, hoàn tiền và quyền quản lý tại quầy POS', 504);

-- 6. Gán bộ quyền mặc định cho 4 Nhóm quyền chuẩn
DECLARE @AdminRoleId  INT = (SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = N'Admin');
DECLARE @OfficeRoleId INT = (SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = N'Office');
DECLARE @BranchRoleId INT = (SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = N'Branch');
DECLARE @StaffRoleId  INT = (SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = N'Staff');

-- 6.1 Nhóm Quản trị: Toàn bộ 65 quyền
INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT @AdminRoleId, PermissionId FROM dbo.Permissions;

-- 6.2 Nhóm Văn phòng: Toàn bộ CMS + CRM + ERP + HRM (trừ Phân quyền hệ thống) — không bật bán hàng POS mặc định
INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT @OfficeRoleId, PermissionId
FROM dbo.Permissions
WHERE ModuleCode IN ('CMS', 'CRM', 'ERP', 'HRM')
  AND PermissionCode NOT IN ('HRM_RBAC_GROUPS', 'HRM_RBAC_ASSIGN');

-- 6.3 Nhóm Chi nhánh: Vận hành HRM chi nhánh + ERP chi nhánh/đơn/POS + Full POS
INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT @BranchRoleId, PermissionId
FROM dbo.Permissions
WHERE PermissionCode IN (
    'HRM_DASHBOARD', 'HRM_PROFILE',
    'HRM_SHIFT_SCHEDULE', 'HRM_SHIFT_TEMPLATES',
    'HRM_ATT_MONTHLY', 'HRM_ATT_PERSONAL', 'HRM_ATT_LEAVE',
    'HRM_REQ_OVERTIME', 'HRM_REQ_CORRECTION', 'HRM_REQ_LEAVE',
    'ERP_DASHBOARD', 'ERP_BRANCH_STOCK', 'ERP_BRANCH_REQUESTS', 'ERP_BRANCH_RECIPES',
    'ERP_LIVE_ORDERS', 'ERP_LIVE_DISPOSAL', 'ERP_LIVE_HISTORY',
    'ERP_POS_TERMINALS', 'ERP_POS_CONFIG', 'ERP_POS_PINS',
    'POS_SELL', 'POS_KDS', 'POS_CA_SHIFT', 'POS_OVERRIDE'
);

-- 6.4 Nhóm Nhân viên: Tự phục vụ HRM cá nhân + Bán hàng/KDS/Ca két POS
INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
SELECT @StaffRoleId, PermissionId
FROM dbo.Permissions
WHERE PermissionCode IN (
    'HRM_PROFILE',
    'HRM_SHIFT_SCHEDULE',
    'HRM_ATT_PERSONAL',
    'HRM_REQ_OVERTIME', 'HRM_REQ_CORRECTION', 'HRM_REQ_LEAVE',
    'POS_SELL', 'POS_KDS', 'POS_CA_SHIFT'
);

COMMIT TRANSACTION;
GO

-- ============================================================================
-- 7. INLINE TVF: Công thức quyền hiệu lực duy nhất toàn hệ thống
--    Effective = (RolePermissions ∪ GrantOverrides) \ RevokeOverrides
-- ============================================================================
CREATE OR ALTER FUNCTION dbo.fn_RBAC_GetEffectivePermissions
(
    @UserId INT
)
RETURNS TABLE
AS
RETURN
(
    SELECT DISTINCT
        p.PermissionId,
        p.PermissionCode,
        p.ModuleCode
    FROM dbo.Permissions p
    WHERE (
        EXISTS (
            SELECT 1
            FROM dbo.UserRoles ur
            INNER JOIN dbo.RolePermissions rp ON rp.RoleId = ur.RoleId
            WHERE ur.UserId = @UserId
              AND rp.PermissionId = p.PermissionId
        )
        OR EXISTS (
            SELECT 1
            FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = @UserId
              AND uo.PermissionId = p.PermissionId
              AND uo.IsGranted = 1
        )
    )
    AND NOT EXISTS (
        SELECT 1
        FROM dbo.UserPermissionOverrides uo
        WHERE uo.UserId = @UserId
          AND uo.PermissionId = p.PermissionId
          AND uo.IsGranted = 0
    )
);
GO

-- ============================================================================
-- 8. Cập nhật fn_Sys_GetEmployeeHierarchyLevel dùng DefaultHierarchyLevel từ dbo.Roles
-- ============================================================================
CREATE OR ALTER FUNCTION dbo.fn_Sys_GetEmployeeHierarchyLevel
(
    @EmployeeId INT
)
RETURNS TINYINT
AS
BEGIN
    DECLARE @Level TINYINT = NULL;

    SELECT @Level = MAX(ISNULL(r.DefaultHierarchyLevel, 1))
    FROM dbo.Employees e
    INNER JOIN dbo.Users u ON e.UserId = u.UserId
    INNER JOIN dbo.UserRoles ur ON u.UserId = ur.UserId
    INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
    WHERE e.EmployeeId = @EmployeeId
      AND r.RoleName <> N'Customer';

    IF @Level IS NULL
    BEGIN
        SELECT @Level = CASE
            WHEN e.Position LIKE N'%Giám đốc%' OR e.Position LIKE N'%Admin%' THEN 5
            WHEN e.Position LIKE N'%Nhân sự%' OR e.Position LIKE N'%HRM%' OR e.Position LIKE N'%Kế toán%' THEN 4
            WHEN e.Position LIKE N'%Quản lý Cửa hàng%' OR e.Position LIKE N'%Cửa hàng trưởng%' OR e.Position LIKE N'%Marketing%' THEN 3
            WHEN e.Position LIKE N'%Trưởng ca%' THEN 2
            ELSE 1
        END
        FROM dbo.Employees e
        WHERE e.EmployeeId = @EmployeeId;
    END

    RETURN ISNULL(@Level, 1);
END;
GO

-- ============================================================================
-- 9. Cập nhật sp_Auth_GetUserForLogin dùng fn_RBAC_GetEffectivePermissions
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_Auth_GetUserForLogin
    @Identifier NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Key NVARCHAR(100) = LTRIM(RTRIM(@Identifier));
    DECLARE @UserId INT = NULL;

    SELECT TOP 1 @UserId = u.UserId
    FROM dbo.Users u
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    WHERE LOWER(u.Username) = LOWER(@Key)
       OR LOWER(ISNULL(u.Email, '')) = LOWER(@Key)
       OR LOWER(ISNULL(e.EmployeeCode, '')) = LOWER(@Key);

    IF @UserId IS NULL
        RETURN;

    SELECT TOP 1
        u.UserId,
        u.Username,
        u.PasswordHash,
        u.FullName,
        u.Email,
        u.PhoneNumber,
        u.IsActive,
        ISNULL(u.IsEmailVerified, CAST(0 AS BIT)) AS IsEmailVerified,
        ISNULL(u.MustChangePassword, CAST(0 AS BIT)) AS MustChangePassword,
        u.ActiveSessionToken,
        c.CustomerId,
        e.EmployeeId,
        e.EmployeeCode,
        e.Position,
        e.Status AS EmployeeStatus,
        e.BranchId,
        b.BranchCode,
        b.BranchName,
        CASE
            WHEN e.EmployeeId IS NOT NULL THEN dbo.fn_Sys_GetEmployeeHierarchyLevel(e.EmployeeId)
            ELSE ISNULL((
                SELECT MAX(ISNULL(r.DefaultHierarchyLevel, 1))
                FROM dbo.UserRoles ur
                INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
                WHERE ur.UserId = u.UserId
            ), 1)
        END AS HierarchyLevel,
        ISNULL((
            SELECT MAX(ap.ApprovalLevel)
            FROM dbo.Approvers ap
            WHERE ap.EmployeeId = e.EmployeeId AND ap.IsActive = 1
        ), 0) AS ApprovalLevel
    FROM dbo.Users u
    LEFT JOIN dbo.Customers c ON c.UserId = u.UserId
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE u.UserId = @UserId;

    SELECT r.RoleName, ISNULL(r.DisplayName, r.Description) AS Description
    FROM dbo.UserRoles ur
    INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
    WHERE ur.UserId = @UserId
    ORDER BY r.RoleId;

    SELECT PermissionCode
    FROM dbo.fn_RBAC_GetEffectivePermissions(@UserId)
    ORDER BY PermissionCode;
END;
GO

-- ============================================================================
-- 10. Cập nhật sp_CMS_Helper_CheckManagePermission dùng fn_RBAC_GetEffectivePermissions
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CMS_Helper_CheckManagePermission
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @UserId IS NULL
        THROW 51000, N'Lỗi bảo mật: Vui lòng cung cấp mã người dùng (@UserId).', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.fn_RBAC_GetEffectivePermissions(@UserId)
        WHERE ModuleCode = 'CMS'
    )
    BEGIN
        THROW 51000, N'Lỗi bảo mật: Tài khoản của bạn không có quyền quản lý nội dung website (CMS).', 1;
    END
END;
GO

-- ============================================================================
-- 11. Cập nhật sp_POS_GetPinAuthCandidates dùng fn_RBAC_GetEffectivePermissions
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetPinAuthCandidates
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.UserId,
        u.Username,
        u.FullName,
        u.PosPinHash,
        u.PosPinFailedAttempts,
        u.PosPinLockedUntil,
        ISNULL(e.BranchId, @BranchId) AS EmployeeBranchId,
        (
            SELECT STRING_AGG(ISNULL(r.DisplayName, r.RoleName), ',')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
            WHERE ur.UserId = u.UserId
        ) AS RoleNames,
        (
            SELECT STRING_AGG(ep.PermissionCode, ',')
            FROM dbo.fn_RBAC_GetEffectivePermissions(u.UserId) ep
            WHERE ep.ModuleCode = 'POS'
        ) AS PosPermissions
    FROM dbo.Users u
    LEFT JOIN dbo.Employees e ON e.UserId = u.UserId
    WHERE u.IsActive = 1
      AND u.PosPinHash IS NOT NULL
      AND (
            EXISTS (
                SELECT 1
                FROM dbo.UserRoles ur
                INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
                WHERE ur.UserId = u.UserId AND r.RoleName = N'Admin'
            )
            OR (e.EmployeeId IS NOT NULL AND e.Status = 'active' AND (e.BranchId IS NULL OR e.BranchId = @BranchId))
      )
      AND EXISTS (
            SELECT 1
            FROM dbo.fn_RBAC_GetEffectivePermissions(u.UserId) ep
            WHERE ep.ModuleCode = 'POS'
      );
END;
GO

-- ============================================================================
-- 12. SP: Danh sách Nhóm quyền (Tab 1: Nhóm quyền)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetPermissionGroups
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        r.RoleId,
        r.RoleName,
        ISNULL(r.DisplayName, r.RoleName) AS DisplayName,
        ISNULL(r.Description, N'') AS Description,
        ISNULL(r.IsSystem, CAST(0 AS BIT)) AS IsSystem,
        CAST(ISNULL(r.DefaultHierarchyLevel, 1) AS INT) AS HierarchyLevel,
        (
            SELECT COUNT(DISTINCT ur.UserId)
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Users u ON u.UserId = ur.UserId
            WHERE ur.RoleId = r.RoleId
        ) AS MemberCount,
        (
            SELECT COUNT(1)
            FROM dbo.RolePermissions rp
            WHERE rp.RoleId = r.RoleId
        ) AS PermissionCount,
        (
            SELECT STRING_AGG(CAST(rp.PermissionId AS VARCHAR(10)), ',')
            FROM dbo.RolePermissions rp
            WHERE rp.RoleId = r.RoleId
        ) AS PermissionIds
    FROM dbo.Roles r
    WHERE r.RoleName <> N'Customer'
    ORDER BY r.IsSystem DESC, r.DefaultHierarchyLevel DESC, r.RoleId ASC;
END;
GO

-- ============================================================================
-- 13. SP: Tạo mới / Cập nhật Nhóm quyền + Ma trận checkbox quyền (Atomic)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SavePermissionGroup
    @RoleId                INT = NULL,
    @DisplayName           NVARCHAR(120),
    @Description           NVARCHAR(510) = NULL,
    @DefaultHierarchyLevel TINYINT = 2,
    @PermissionIds         NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanName NVARCHAR(120) = LTRIM(RTRIM(ISNULL(@DisplayName, N'')));
    IF LEN(@CleanName) = 0
        THROW 50040, N'Vui lòng nhập tên nhóm quyền.', 1;

    DECLARE @TargetRoleId INT = ISNULL(@RoleId, 0);

    IF EXISTS (
        SELECT 1
        FROM dbo.Roles
        WHERE (LOWER(ISNULL(DisplayName, RoleName)) = LOWER(@CleanName) OR LOWER(RoleName) = LOWER(@CleanName))
          AND RoleId <> @TargetRoleId
    )
        THROW 50041, N'Tên nhóm quyền này đã tồn tại.', 1;

    BEGIN TRANSACTION;

    IF @TargetRoleId <= 0
    BEGIN
        DECLARE @GeneratedCode NVARCHAR(100) = N'GRP_' + REPLACE(CONVERT(VARCHAR(36), NEWID()), '-', '');
        INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
        VALUES (@GeneratedCode, @CleanName, NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''), 0, ISNULL(@DefaultHierarchyLevel, 2), 1);

        SET @TargetRoleId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @TargetRoleId AND RoleName <> N'Customer')
            THROW 50042, N'Không tìm thấy nhóm quyền cần cập nhật.', 1;

        UPDATE dbo.Roles
        SET DisplayName = @CleanName,
            Description = NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''),
            DefaultHierarchyLevel = CASE WHEN RoleName = N'Admin' THEN 5 ELSE ISNULL(@DefaultHierarchyLevel, DefaultHierarchyLevel) END
        WHERE RoleId = @TargetRoleId;
    END

    -- Cập nhật danh sách quyền của nhóm
    CREATE TABLE #NewPerms (PermissionId INT PRIMARY KEY);

    IF @PermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@PermissionIds))) > 0
    BEGIN
        INSERT INTO #NewPerms (PermissionId)
        SELECT DISTINCT p.PermissionId
        FROM STRING_SPLIT(@PermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId;
    END

    -- Bảo vệ chống tự khóa đối với nhóm Quản trị (Admin)
    IF EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @TargetRoleId AND RoleName = N'Admin')
    BEGIN
        INSERT INTO #NewPerms (PermissionId)
        SELECT p.PermissionId
        FROM dbo.Permissions p
        WHERE p.PermissionCode IN ('HRM_RBAC_GROUPS', 'HRM_RBAC_ASSIGN', 'HRM_RBAC_RECOVERY')
          AND NOT EXISTS (SELECT 1 FROM #NewPerms np WHERE np.PermissionId = p.PermissionId);
    END

    DELETE FROM dbo.RolePermissions WHERE RoleId = @TargetRoleId;

    INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
    SELECT @TargetRoleId, PermissionId FROM #NewPerms;

    DROP TABLE #NewPerms;

    COMMIT TRANSACTION;

    SELECT @TargetRoleId AS RoleId;
END;
GO

-- ============================================================================
-- 14. SP: Xóa Nhóm quyền tự tạo (chặn xóa nhóm mặc định & nhóm đang có nhân sự)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_DeletePermissionGroup
    @RoleId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @IsSystem BIT;
    SELECT @IsSystem = IsSystem FROM dbo.Roles WHERE RoleId = @RoleId AND RoleName <> N'Customer';

    IF @IsSystem IS NULL
        THROW 50043, N'Không tìm thấy nhóm quyền cần xóa.', 1;

    IF @IsSystem = 1
        THROW 50044, N'Không thể xóa nhóm quyền mặc định của hệ thống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.UserRoles WHERE RoleId = @RoleId)
        THROW 50045, N'Nhóm quyền này đang có nhân sự sử dụng. Vui lòng chuyển nhân sự sang nhóm khác trước khi xóa.', 1;

    BEGIN TRANSACTION;
    DELETE FROM dbo.RolePermissions WHERE RoleId = @RoleId;
    DELETE FROM dbo.Roles WHERE RoleId = @RoleId;
    COMMIT TRANSACTION;

    SELECT @RoleId AS DeletedRoleId;
END;
GO

-- ============================================================================
-- 15. Cập nhật sp_HRM_GetRolePermissionMatrix (kèm MenuGroup)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetRolePermissionMatrix
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        PermissionId,
        PermissionCode,
        ModuleCode,
        ModuleName,
        ISNULL(MenuGroup, ModuleName) AS MenuGroup,
        PermissionName,
        Description,
        SortOrder
    FROM dbo.Permissions
    ORDER BY SortOrder ASC, PermissionId ASC;

    SELECT
        rp.RoleId,
        rp.PermissionId,
        p.PermissionCode
    FROM dbo.RolePermissions rp
    INNER JOIN dbo.Permissions p ON rp.PermissionId = p.PermissionId
    ORDER BY rp.RoleId ASC, p.SortOrder ASC;
END;
GO

-- ============================================================================
-- 16. Cập nhật sp_HRM_GetEmployeePermissionSettings (kèm Nhóm quyền chính & số quyền riêng)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetEmployeePermissionSettings
    @BranchId      INT = NULL,
    @SearchText    NVARCHAR(100) = NULL,
    @ApprovalLevel TINYINT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, u.FullName) AS FullName,
        ISNULL(e.Position, N'') AS Position,
        ISNULL(e.BranchId, 0) AS BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        e.Status AS EmployeeStatus,
        e.UserId,
        u.Username,
        ISNULL(u.IsActive, CAST(0 AS BIT)) AS IsUserActive,
        CAST(ISNULL(app.ApprovalLevel, 0) AS TINYINT) AS ApprovalLevel,
        ISNULL(al.LevelName, CASE WHEN ISNULL(app.ApprovalLevel, 0) = 0 THEN N'Không có quyền duyệt' ELSE N'Cấp ' + CAST(app.ApprovalLevel AS NVARCHAR(5)) END) AS ApprovalLevelName,
        (
            SELECT TOP 1 r.RoleId
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleId,
        (
            SELECT TOP 1 ISNULL(r.DisplayName, r.RoleName)
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleName,
        (
            SELECT STRING_AGG(ISNULL(r.DisplayName, r.RoleName), N', ')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
        ) AS RoleNames,
        (
            SELECT STRING_AGG(CAST(r.RoleId AS VARCHAR(10)), ',')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
        ) AS RoleIds,
        ISNULL((
            SELECT COUNT(1)
            FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = e.UserId AND uo.IsGranted = 1
        ), 0) AS GrantedOverrideCount,
        ISNULL((
            SELECT COUNT(1)
            FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = e.UserId AND uo.IsGranted = 0
        ), 0) AS RevokedOverrideCount
    FROM dbo.Employees e
    LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
    LEFT JOIN dbo.Users u ON e.UserId = u.UserId
    LEFT JOIN dbo.Approvers app ON e.EmployeeId = app.EmployeeId AND app.IsActive = 1
    LEFT JOIN dbo.ApprovalLevels al ON app.ApprovalLevel = al.LevelNumber
    WHERE LOWER(ISNULL(e.Status, 'active')) NOT IN ('resigned', 'terminated')
      AND (@BranchId IS NULL OR @BranchId <= 0 OR e.BranchId = @BranchId)
      AND (
          @SearchText IS NULL
          OR @SearchText = ''
          OR e.EmployeeCode LIKE '%' + @SearchText + '%'
          OR ISNULL(e.FullName, u.FullName) LIKE '%' + @SearchText + '%'
          OR e.Position LIKE '%' + @SearchText + '%'
          OR u.Username LIKE '%' + @SearchText + '%'
      )
      AND (
          @ApprovalLevel IS NULL
          OR (@ApprovalLevel = 0 AND (app.ApprovalLevel IS NULL OR app.ApprovalLevel = 0))
          OR app.ApprovalLevel = @ApprovalLevel
      )
    ORDER BY ISNULL(app.ApprovalLevel, 0) DESC, e.EmployeeId ASC;
END;
GO

-- ============================================================================
-- 17. SP: Chi tiết Nhóm quyền & Quyền riêng của 1 nhân sự (3 Result Sets)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetEmployeeAccessDetail
    @EmployeeId INT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @UserId INT;
    SELECT @UserId = UserId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;

    -- RS1: Thông tin nhân sự & Nhóm quyền chính
    SELECT TOP 1
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, u.FullName) AS FullName,
        ISNULL(e.Position, N'') AS Position,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        e.UserId,
        u.Username,
        (
            SELECT TOP 1 r.RoleId
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleId
    FROM dbo.Employees e
    LEFT JOIN dbo.Users u ON u.UserId = e.UserId
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE e.EmployeeId = @EmployeeId;

    -- RS2: Danh sách Nhóm quyền nội bộ
    SELECT
        r.RoleId,
        r.RoleName,
        ISNULL(r.DisplayName, r.RoleName) AS DisplayName,
        ISNULL(r.Description, N'') AS Description,
        ISNULL(r.IsSystem, CAST(0 AS BIT)) AS IsSystem,
        CAST(ISNULL(r.DefaultHierarchyLevel, 1) AS INT) AS HierarchyLevel
    FROM dbo.Roles r
    WHERE r.RoleName <> N'Customer'
    ORDER BY r.IsSystem DESC, r.DefaultHierarchyLevel DESC, r.RoleId ASC;

    -- RS3: Các quyền riêng (Override) hiện tại của nhân sự
    SELECT
        uo.PermissionId,
        p.PermissionCode,
        uo.IsGranted
    FROM dbo.UserPermissionOverrides uo
    INNER JOIN dbo.Permissions p ON p.PermissionId = uo.PermissionId
    WHERE @UserId IS NOT NULL AND uo.UserId = @UserId;
END;
GO

-- ============================================================================
-- 18. SP: Lưu Nhóm quyền chính (1 nhóm) + Quyền riêng Override (Delta) cho nhân sự
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveEmployeeAccess
    @EmployeeId          INT,
    @PrimaryRoleId       INT,
    @GrantPermissionIds  NVARCHAR(MAX) = NULL,
    @RevokePermissionIds NVARCHAR(MAX) = NULL,
    @UpdatedBy           NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @UserId INT;
    SELECT @UserId = UserId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;

    IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @EmployeeId)
        THROW 50050, N'Không tìm thấy nhân sự trong hệ thống.', 1;

    IF @UserId IS NULL
        THROW 50051, N'Nhân sự này chưa được cấp tài khoản đăng nhập. Vui lòng cấp tài khoản ở mục Tài khoản chưa thiết lập.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @PrimaryRoleId AND RoleName <> N'Customer')
        THROW 50052, N'Nhóm quyền được chọn không hợp lệ.', 1;

    BEGIN TRANSACTION;

    -- 1. Giữ duy nhất 1 Nhóm quyền chính (không đụng role Customer nếu có)
    DELETE ur
    FROM dbo.UserRoles ur
    INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
    WHERE ur.UserId = @UserId AND r.RoleName <> N'Customer';

    INSERT INTO dbo.UserRoles (UserId, RoleId)
    VALUES (@UserId, @PrimaryRoleId);

    -- 2. Lưu đúng phần chênh lệch (Delta Override) so với Nhóm quyền gốc
    DELETE FROM dbo.UserPermissionOverrides WHERE UserId = @UserId;

    -- 2a. Cấp thêm riêng: chỉ lưu các quyền KHÔNG có sẵn trong Nhóm quyền gốc
    IF @GrantPermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@GrantPermissionIds))) > 0
    BEGIN
        INSERT INTO dbo.UserPermissionOverrides (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy)
        SELECT DISTINCT @UserId, p.PermissionId, CAST(1 AS BIT), SYSDATETIME(), @UpdatedBy
        FROM STRING_SPLIT(@GrantPermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.RolePermissions rp
            WHERE rp.RoleId = @PrimaryRoleId AND rp.PermissionId = p.PermissionId
        );
    END

    -- 2b. Thu hồi riêng: chỉ lưu các quyền CÓ sẵn trong Nhóm quyền gốc nhưng bị tắt riêng
    IF @RevokePermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@RevokePermissionIds))) > 0
    BEGIN
        INSERT INTO dbo.UserPermissionOverrides (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy)
        SELECT DISTINCT @UserId, p.PermissionId, CAST(0 AS BIT), SYSDATETIME(), @UpdatedBy
        FROM STRING_SPLIT(@RevokePermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId
        WHERE EXISTS (
            SELECT 1 FROM dbo.RolePermissions rp
            WHERE rp.RoleId = @PrimaryRoleId AND rp.PermissionId = p.PermissionId
        )
        AND NOT EXISTS (
            SELECT 1 FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = @UserId AND uo.PermissionId = p.PermissionId
        );
    END

    COMMIT TRANSACTION;

    SELECT @EmployeeId AS EmployeeId, @UserId AS UserId, @PrimaryRoleId AS PrimaryRoleId;
END;
GO
