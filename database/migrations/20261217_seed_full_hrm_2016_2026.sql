-- =============================================================================
-- Migration : 20261217_seed_full_hrm_2016_2026.sql
-- Purpose   : Nạp dữ liệu Nhân sự & Tiền lương (HRM) đầy đủ 10 năm (08/2016 -> 12/2026)
--             theo cơ cấu 4 Khối vai trò x 4 Loại hình hợp đồng, bao phủ 100% bảng,
--             cột, ràng buộc CHECK/FK/UNIQUE/Trigger và đồng bộ tài chính chính xác
--             sang báo cáo P&L của ERP (sp_ERP_GetProfitLossReport -> PayrollPeriods).
-- Idempotent: YES
-- =============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @AdminUserId INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin' ORDER BY UserId), 1);
DECLARE @AdminEmpId  INT = ISNULL((SELECT TOP 1 EmployeeId FROM dbo.Employees WHERE UserId = @AdminUserId), 1);
DECLARE @PwdHash     VARCHAR(255) = ISNULL(
    (SELECT TOP 1 PasswordHash FROM dbo.Users WHERE Username = 'barista1'),
    '$2a$11$xEqkc7iqxJsFvWFeXhgtEuRWodCADMAJrYlEbK/puuami4Iv8BfN.'
);

DECLARE @RoleOffice INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Office'), 2);
DECLARE @RoleBranch INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Branch'), 3);
DECLARE @RoleStaff  INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Staff'),  4);

BEGIN TRY
    BEGIN TRANSACTION;

    -- Tạm tắt các trigger bảo vệ kỳ khóa & đồng bộ trong lúc backfill lịch sử 10 năm
    DISABLE TRIGGER dbo.trg_Attendances_AutoCalculateAndAudit ON dbo.Attendances;
    DISABLE TRIGGER dbo.trg_Attendances_PreventModifyWhenLocked ON dbo.Attendances;
    DISABLE TRIGGER dbo.trg_EmployeeLeaves_SyncAnnualLeave ON dbo.EmployeeLeaves;
    DISABLE TRIGGER dbo.trg_EmployeeOvertimes_AutoClassifyAndAudit ON dbo.EmployeeOvertimes;
    DISABLE TRIGGER dbo.trg_Employees_AutoUpdateTimestamp ON dbo.Employees;
    DISABLE TRIGGER dbo.trg_PayrollSlips_PreventModifyWhenLocked ON dbo.PayrollSlips;
    DISABLE TRIGGER dbo.trg_PayrollSlips_PreventUpdateWhenLocked ON dbo.PayrollSlips;
    DISABLE TRIGGER dbo.trg_ShiftAssignments_PreventModifyWhenLocked ON dbo.ShiftAssignments;
    DISABLE TRIGGER dbo.trg_ShiftAssignments_PreventOverlap ON dbo.ShiftAssignments;

    -- =========================================================================
    -- PHẦN 1: CHUẨN HÓA 13 NHÂN SỰ HIỆN CÓ & BỔ SUNG 14 NHÂN SỰ MỚI (TỔNG 27 HỒ SƠ)
    --         Đủ 4 Khối (Admin / Office / Branch / Staff)
    --         Đủ 4 Loại HĐ (Vô/Có thời hạn / Part-time / Thử việc / Thanh lý)
    --         Đủ 3 Trạng thái (active / resigned / suspended)
    -- =========================================================================
    -- Bảng đặc tả chuẩn cho toàn bộ 27 hồ sơ nhân sự (13 hiện có + 14 mới)
    CREATE TABLE #StaffSpec (
        Username          VARCHAR(50)    NOT NULL PRIMARY KEY,
        EmployeeCode      VARCHAR(30)    NOT NULL,
        FullName          NVARCHAR(100)  NOT NULL,
        PhoneNumber       VARCHAR(20)    NOT NULL,
        Email             VARCHAR(100)   NOT NULL,
        RoleId            INT            NOT NULL,
        BranchId          INT            NULL,
        Position          NVARCHAR(100)  NOT NULL,
        ContractType      VARCHAR(20)    NOT NULL, -- full_time | part_time
        ContractTypeId    INT            NOT NULL, -- 1..6 (ContractTypes)
        [Status]          VARCHAR(20)    NOT NULL, -- active | resigned | suspended
        HireDate          DATE           NOT NULL,
        ResignDate        DATE           NULL,
        HourlyRate        DECIMAL(18,2)  NOT NULL,
        DateOfBirth       DATE           NOT NULL,
        Gender            VARCHAR(10)    NOT NULL, -- male | female | other
        CitizenId         VARCHAR(20)    NOT NULL,
        BankName          NVARCHAR(80)   NOT NULL,
        BankAccountNumber VARCHAR(30)    NOT NULL,
        Note              NVARCHAR(255)  NULL
    );

    INSERT INTO #StaffSpec VALUES
    -- 1. Ban điều hành (Admin)
    ('admin',      'ADGD0050', N'Quản trị viên Hệ thống', '0901000001', 'admin@fiin.vn',      1,           NULL, N'Giám đốc điều hành (Admin)', 'full_time', 6, 'active',    '2016-08-01', NULL,         0,     '1988-05-12', 'male',   '079088000001', N'Vietcombank', '0071000880001', N'Tài khoản điều hành hệ thống (không tính lương ca)'),
    -- 2. Khối Văn phòng & Kho tổng (BranchId = NULL)
    ('thukho1',    'NVTK0003', N'Phạm Hoàng Long',        '0901000008', 'thukho1@fiin.vn',    12,          NULL, N'Thủ kho & Thu mua ERP',      'full_time', 6, 'active',    '2019-06-15', NULL,         36000, '1993-04-18', 'male',   '079093000008', N'Vietcombank', '0071000930008', N'Phụ trách kho tổng và đặt hàng nhà cung cấp'),
    ('content1',   'NVCM0004', N'Nguyễn Ngọc Linh',       '0901000009', 'content1@fiin.vn',   12,          NULL, N'Chuyên viên CMS & CSKH',     'full_time', 1, 'active',    '2021-09-15', NULL,         34000, '1997-09-22', 'female', '079197000009', N'Techcombank', '1903500970009', N'Quản trị nội dung CMS và chăm sóc khách hàng'),
    ('hr_ketoan1', 'NVKT0013', N'Trần Minh Thư',          '0901000013', 'hr_ketoan1@fiin.vn', @RoleOffice, NULL, N'Kế toán & Nhân sự (HRM)',    'full_time', 1, 'active',    '2023-05-15', NULL,         38000, '1994-11-05', 'female', '079194000013', N'ACB',         '1688000940013', N'Phụ trách công lương, bảo hiểm và đối soát P&L'),
    -- 3. Quản lý 5 Chi nhánh (Role Branch)
    ('ql_q1_hung', 'NVQL0014', N'Lê Quang Hưng',          '0901000014', 'ql_q1@fiin.vn',      @RoleBranch, 1,    N'Quản lý chi nhánh Quận 1',   'full_time', 6, 'active',    '2016-08-01', NULL,         46000, '1990-02-14', 'male',   '079090000014', N'Vietcombank', '0071000900014', N'Cửa hàng trưởng kỳ cựu từ ngày khai trương 2016'),
    ('ql_q3_minh', 'NVQL0005', N'Nguyễn Minh Tuấn',       '0901000011', 'ql_q3@fiin.vn',      @RoleBranch, 2,    N'Quản lý chi nhánh Quận 3',   'full_time', 6, 'active',    '2019-06-20', NULL,         45000, '1991-07-09', 'male',   '079091000011', N'BIDV',        '3141000910011', N'Quản lý chi nhánh Võ Văn Tần Quận 3'),
    ('ql_bt_khoa', 'NVQL0007', N'Trần Đăng Khoa',         '0901000012', 'ql_bt@fiin.vn',      @RoleBranch, 3,    N'Quản lý chi nhánh Bình Thạnh','full_time',6, 'active',    '2021-09-25', NULL,         45000, '1992-08-21', 'male',   '079092000012', N'Techcombank', '1903500920012', N'Quản lý chi nhánh Điện Biên Phủ Bình Thạnh'),
    ('ql_pn_thao', 'NVQL0009', N'Võ Phương Thảo',         '0901000015', 'ql_pn@fiin.vn',      @RoleBranch, 4,    N'Quản lý chi nhánh Phú Nhuận','full_time', 1, 'active',    '2023-05-20', NULL,         44000, '1995-03-30', 'female', '079195000015', N'MBBank',      '0888000950015', N'Quản lý chi nhánh xưởng rang Phan Xích Long'),
    ('ql_td_nam',  'NVQL0011', N'Huỳnh Hải Nam',          '0901000017', 'ql_td@fiin.vn',      @RoleBranch, 5,    N'Quản lý chi nhánh Thủ Đức',  'full_time', 1, 'active',    '2025-02-18', NULL,         44000, '1995-12-11', 'male',   '079095000017', N'ACB',         '1688000950017', N'Quản lý chi nhánh TP. Thủ Đức'),
    -- 4. Staff Full-time 5 chi nhánh (6 người sẵn có)
    ('barista1',   'NVBR0002', N'Lê Quốc Bảo',            '0901000007', 'barista1@fiin.vn',   @RoleStaff,  1,    N'Nhân viên Pha chế (Barista)','full_time', 6, 'active',    '2016-08-01', NULL,         32000, '1995-06-15', 'male',   '079095000007', N'Vietcombank', '0071000950007', N'Barista trưởng ca phin truyền thống Q1'),
    ('thungan1',   'NVTN0001', N'Trần Thảo Vy',           '0901000006', 'thungan1@fiin.vn',   @RoleStaff,  1,    N'Thu ngân quầy POS',          'full_time', 1, 'active',    '2018-03-01', NULL,         31000, '1998-01-20', 'female', '079198000006', N'Techcombank', '1903500980006', N'Thu ngân chính ca sáng Q1'),
    ('br_q3_hanh', 'NVBR0006', N'Phạm Mỹ Hạnh',           '0901000021', 'br_q3@fiin.vn',      @RoleStaff,  2,    N'Nhân viên Pha chế',          'full_time', 1, 'active',    '2020-01-10', NULL,         32000, '1997-05-03', 'female', '079197000021', N'MBBank',      '0888000970021', N'Pha chế chính chi nhánh Quận 3'),
    ('tn_bt_nhi',  'NVTN0008', N'Lê Ngọc Yến Nhi',        '0901000022', 'tn_bt@fiin.vn',      @RoleStaff,  3,    N'Thu ngân & Phục vụ',         'full_time', 2, 'active',    '2022-02-10', NULL,         30000, '1999-10-12', 'female', '079199000022', N'ACB',         '1688000990022', N'Thu ngân chi nhánh Bình Thạnh'),
    ('br_pn_phuc', 'NVBR0010', N'Đặng Hoàng Phúc',        '0901000023', 'br_pn@fiin.vn',      @RoleStaff,  4,    N'Nhân viên Pha chế',          'full_time', 2, 'active',    '2023-06-05', NULL,         31000, '1998-08-25', 'male',   '079098000023', N'BIDV',        '3141000980023', N'Pha chế & hỗ trợ rang mẫu Phú Nhuận'),
    ('tn_td_tram', 'NVTN0012', N'Bùi Bảo Trâm',           '0901000024', 'tn_td@fiin.vn',      @RoleStaff,  5,    N'Thu ngân & Pha chế',         'full_time', 2, 'active',    '2025-03-01', NULL,         30000, '2000-04-17', 'female', '079200000024', N'Vietcombank', '0071002000024', N'Thu ngân chi nhánh Thủ Đức'),
    -- 5. Staff Part-time / Thời vụ (6 người trải 5 chi nhánh — lực lượng linh hoạt ca cao điểm)
    ('pt_q1_an',   'NVPT0015', N'Nguyễn Gia An',          '0901000025', 'pt_q1_an@fiin.vn',   @RoleStaff,  1,    N'Pha chế bán thời gian',      'part_time', 3, 'active',    '2017-01-10', NULL,         26000, '2001-03-11', 'male',   '079201000025', N'MBBank',      '0888002010025', N'Part-time ca sáng T2-T7'),
    ('pt_q1_vy',   'NVPT0016', N'Ngô Khánh Vy',           '0901000026', 'pt_q1_vy@fiin.vn',   @RoleStaff,  1,    N'Phục vụ bán thời gian',      'part_time', 3, 'active',    '2024-06-01', NULL,         25000, '2003-07-19', 'female', '079203000026', N'Techcombank', '1903502030026', N'Part-time ca tối sinh viên'),
    ('pt_q3_khoi', 'NVPT0017', N'Đỗ Nhật Khôi',           '0901000027', 'pt_q3_khoi@fiin.vn', @RoleStaff,  2,    N'Pha chế bán thời gian',      'part_time', 3, 'active',    '2020-08-01', NULL,         26000, '2002-11-28', 'other',  '079202000027', N'ACB',         '1688002020027', N'Part-time xoay ca sáng/tối Quận 3'),
    ('pt_bt_linh', 'NVPT0018', N'Phan Thảo Linh',         '0901000028', 'pt_bt_linh@fiin.vn', @RoleStaff,  3,    N'Thu ngân bán thời gian',     'part_time', 3, 'active',    '2022-09-01', NULL,         26000, '2002-02-05', 'female', '079202000028', N'Vietcombank', '0071002020028', N'Part-time cuối tuần & ca tối Bình Thạnh'),
    ('pt_pn_duy',  'NVPT0019', N'Vũ Thanh Duy',           '0901000029', 'pt_pn_duy@fiin.vn',  @RoleStaff,  4,    N'Phục vụ bán thời gian',      'part_time', 3, 'active',    '2024-02-01', NULL,         25000, '2003-09-14', 'male',   '079203000029', N'BIDV',        '3141002030029', N'Part-time ca tối Phú Nhuận'),
    ('pt_td_nhi',  'NVPT0020', N'Lâm Mỹ Nhi',             '0901000030', 'pt_td_nhi@fiin.vn',  @RoleStaff,  5,    N'Pha chế bán thời gian',      'part_time', 3, 'active',    '2025-04-01', NULL,         25000, '2004-06-22', 'female', '079204000030', N'MBBank',      '0888002040030', N'Part-time khu Đại học Quốc gia Thủ Đức'),
    -- 6. Thử việc / Học việc (2 người mới nhận Q4/2026 — ContractTypeId = 5 HD-THU-VIEC, 85%)
    ('tv_q1_minh', 'NVTV0021', N'Hoàng Đức Minh',         '0901000031', 'tv_q1_minh@fiin.vn', @RoleStaff,  1,    N'Học việc Pha chế',           'full_time', 5, 'active',    '2026-11-01', NULL,         25000, '2003-01-10', 'male',   '079203000031', N'Techcombank', '1903502030031', N'Đang thử việc 2 tháng (85% lương chuẩn)'),
    ('tv_td_truc', 'NVTV0022', N'Dương Thanh Trúc',       '0901000032', 'tv_td_truc@fiin.vn', @RoleStaff,  5,    N'Thử việc Thu ngân POS',      'full_time', 5, 'active',    '2026-11-15', NULL,         25000, '2002-12-03', 'female', '079202000032', N'Vietcombank', '0071002020032', N'Đang thử việc tại chi nhánh Thủ Đức'),
    -- 7. Đã nghỉ việc (3 nhân sự lịch sử — Status = 'resigned', HD-THANH-LY)
    ('cu_q1_tuan', 'NVCU0023', N'Hồ Anh Tuấn',            '0901000033', 'cu_q1_tuan@fiin.vn', @RoleStaff,  1,    N'Phục vụ bán thời gian',      'part_time', 4, 'resigned',  '2016-09-01', '2019-12-31', 25000, '1997-08-08', 'male',   '079097000033', N'ACB',         '1688000970033', N'Đã thanh lý hợp đồng (tốt nghiệp đại học)'),
    ('cu_q3_lan',  'NVCU0024', N'Đinh Thị Ngọc Lan',      '0901000034', 'cu_q3_lan@fiin.vn',  @RoleStaff,  2,    N'Thu ngân quầy POS',          'full_time', 4, 'resigned',  '2019-07-01', '2022-08-31', 30000, '1996-05-19', 'female', '079196000034', N'BIDV',        '3141000960034', N'Đã nghỉ việc chuyển công tác về quê'),
    ('cu_bt_hoa',  'NVCU0025', N'Trịnh Mỹ Hoa',           '0901000035', 'cu_bt_hoa@fiin.vn',  @RoleStaff,  3,    N'Pha chế bán thời gian',      'part_time', 4, 'resigned',  '2021-10-01', '2024-10-31', 25000, '2000-10-25', 'female', '079200000035', N'MBBank',      '0888002000035', N'Đã thanh lý hợp đồng thời vụ'),
    -- 8. Tạm đình chỉ (1 nhân sự — Status = 'suspended')
    ('td_pn_son',  'NVTD0026', N'Lý Hữu Sơn',             '0901000036', 'td_pn_son@fiin.vn',  @RoleStaff,  4,    N'Phục vụ bán thời gian',      'part_time', 3, 'suspended', '2024-03-01', '2026-11-30', 25000, '2001-04-04', 'male',   '079201000036', N'Vietcombank', '0071002010036', N'Tạm đình chỉ chờ xác minh bàn giao ca');

    -- 1.1 Tạo Users cho các nhân sự mới chưa có
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, CreatedAt, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    SELECT
        s.Username, @PwdHash, NULL, s.FullName, s.PhoneNumber, s.Email,
        CASE WHEN s.[Status] = 'active' THEN 1 ELSE 0 END,
        CAST(s.HireDate AS DATETIME2(0)), 0, 1, CAST(s.HireDate AS DATETIME2(0))
    FROM #StaffSpec s
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Users u WHERE u.Username = s.Username);

    -- Cập nhật thông tin Users tương ứng
    UPDATE u
    SET u.FullName = s.FullName,
        u.PhoneNumber = s.PhoneNumber,
        u.Email = s.Email,
        u.IsActive = CASE WHEN s.[Status] = 'active' THEN 1 ELSE 0 END
    FROM dbo.Users u
    JOIN #StaffSpec s ON s.Username = u.Username
    WHERE u.Username <> 'admin';

    -- Gán UserRoles cho nhân sự mới
    INSERT INTO dbo.UserRoles (UserId, RoleId)
    SELECT u.UserId, s.RoleId
    FROM #StaffSpec s
    JOIN dbo.Users u ON u.Username = s.Username
    WHERE NOT EXISTS (SELECT 1 FROM dbo.UserRoles ur WHERE ur.UserId = u.UserId);

    -- 1.2 Insert Employees mới chưa có
    INSERT INTO dbo.Employees (
        UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId, [Status],
        ContractType, DateOfBirth, Gender, Note, UpdatedAt, ContractTypeId,
        CitizenId, BankName, BankAccountNumber, BankAccountName, FullName, PhoneNumber
    )
    SELECT
        u.UserId, s.EmployeeCode, s.Position, s.HireDate, s.HourlyRate, s.BranchId, s.[Status],
        s.ContractType, s.DateOfBirth, s.Gender, s.Note, SYSDATETIME(), s.ContractTypeId,
        s.CitizenId, s.BankName, s.BankAccountNumber, UPPER(s.FullName), s.FullName, s.PhoneNumber
    FROM #StaffSpec s
    JOIN dbo.Users u ON u.Username = s.Username
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Employees e WHERE e.UserId = u.UserId);

    -- Cập nhật đồng bộ toàn bộ 27 Employees (giữ nguyên EmployeeId hiện có)
    UPDATE e
    SET e.Position          = s.Position,
        e.HireDate          = s.HireDate,
        e.HourlyRate        = s.HourlyRate,
        e.BranchId          = s.BranchId,
        e.[Status]          = s.[Status],
        e.ContractType      = s.ContractType,
        e.ContractTypeId    = s.ContractTypeId,
        e.DateOfBirth       = s.DateOfBirth,
        e.Gender            = s.Gender,
        e.Note              = s.Note,
        e.CitizenId         = s.CitizenId,
        e.BankName          = s.BankName,
        e.BankAccountNumber = s.BankAccountNumber,
        e.BankAccountName   = UPPER(s.FullName),
        e.FullName          = s.FullName,
        e.PhoneNumber       = s.PhoneNumber,
        e.UpdatedAt         = SYSDATETIME()
    FROM dbo.Employees e
    JOIN dbo.Users u ON u.UserId = e.UserId
    JOIN #StaffSpec s ON s.Username = u.Username;

    -- Bảng ánh xạ EmployeeId kèm ResignDate để tái sử dụng suốt migration
    SELECT
        e.EmployeeId, e.EmployeeCode, u.Username, e.FullName, e.BranchId, e.Position,
        e.ContractType, e.ContractTypeId, e.[Status], e.HireDate, s.ResignDate, e.HourlyRate
    INTO #EmpMap
    FROM dbo.Employees e
    JOIN dbo.Users u ON u.UserId = e.UserId
    JOIN #StaffSpec s ON s.Username = u.Username;

    -- =========================================================================
    -- PHẦN 2: HỢP ĐỒNG LAO ĐỘNG (dbo.EmployeeContracts — ĐỦ 6 LOẠI & 5 TRẠNG THÁI)
    -- =========================================================================
    DELETE FROM dbo.EmployeeContracts;

    -- 2.1 Hợp đồng thử việc đã hết hạn (expired) cho nhân sự full_time kỳ cựu (2016..2025)
    INSERT INTO dbo.EmployeeContracts (
        ContractCode, EmployeeId, ContractTypeId, Position, HourlyRate, Allowance,
        StartDate, EndDate, [Status], SignDate, Note, CreatedAt, UpdatedAt,
        RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ActionType
    )
    SELECT
        CONCAT('HDTV-', FORMAT(em.HireDate, 'yyyy'), '-', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        em.EmployeeId,
        5, -- HD-THU-VIEC
        em.Position,
        CAST(ROUND(em.HourlyRate * 0.85, -3) AS DECIMAL(18,2)),
        300000,
        em.HireDate,
        DATEADD(DAY, -1, DATEADD(MONTH, 2, em.HireDate)),
        'expired',
        em.HireDate,
        N'Hợp đồng thử việc 2 tháng đã hoàn thành đạt yêu cầu',
        CAST(em.HireDate AS DATETIME2(0)),
        CAST(DATEADD(MONTH, 2, em.HireDate) AS DATETIME2(0)),
        @AdminEmpId, @AdminEmpId, CAST(em.HireDate AS DATETIME2(0)), 'create'
    FROM #EmpMap em
    WHERE em.Username <> 'admin'
      AND em.ContractType = 'full_time'
      AND em.ContractTypeId <> 5
      AND em.HireDate < '2026-09-01';

    -- 2.2 Hợp đồng chính thức / hiện hành cho toàn bộ nhân sự (active / terminated)
    INSERT INTO dbo.EmployeeContracts (
        ContractCode, EmployeeId, ContractTypeId, Position, HourlyRate, Allowance,
        StartDate, EndDate, [Status], SignDate, Note, CreatedAt, UpdatedAt,
        RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ActionType
    )
    SELECT
        CONCAT('HDLD-', FORMAT(CASE WHEN em.ContractType = 'full_time' AND em.ContractTypeId <> 5 AND em.HireDate < '2026-09-01' THEN DATEADD(MONTH, 2, em.HireDate) ELSE em.HireDate END, 'yyyy'), '-', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        em.EmployeeId,
        em.ContractTypeId,
        em.Position,
        em.HourlyRate,
        ISNULL(ct.Allowance, 0),
        CASE WHEN em.ContractType = 'full_time' AND em.ContractTypeId <> 5 AND em.HireDate < '2026-09-01' THEN DATEADD(MONTH, 2, em.HireDate) ELSE em.HireDate END,
        CASE
            WHEN em.[Status] = 'resigned' THEN em.ResignDate
            WHEN ct.DurationMonths IS NULL THEN NULL
            WHEN em.ContractTypeId = 5 THEN DATEADD(MONTH, 2, em.HireDate)
            ELSE DATEADD(YEAR, 1, DATEFROMPARTS(2026, MONTH(em.HireDate), CASE WHEN DAY(em.HireDate) > 28 THEN 28 ELSE DAY(em.HireDate) END))
        END,
        CASE WHEN em.[Status] = 'resigned' THEN 'terminated' ELSE 'active' END,
        em.HireDate,
        CASE WHEN em.[Status] = 'resigned' THEN N'Đã thanh lý hợp đồng đầy đủ quyền lợi' ELSE N'Hợp đồng đang hiệu lực' END,
        CAST(em.HireDate AS DATETIME2(0)),
        SYSDATETIME(),
        @AdminEmpId, @AdminEmpId, CAST(em.HireDate AS DATETIME2(0)),
        CASE WHEN em.[Status] = 'resigned' THEN 'terminate' ELSE 'create' END
    FROM #EmpMap em
    JOIN dbo.ContractTypes ct ON ct.ContractTypeId = em.ContractTypeId
    WHERE em.Username <> 'admin';

    -- 2.3 2 Đề xuất gia hạn đang chờ duyệt (pending) & 1 đề xuất bị từ chối (rejected) tháng 12/2026
    INSERT INTO dbo.EmployeeContracts (
        ContractCode, EmployeeId, ContractTypeId, Position, HourlyRate, Allowance,
        StartDate, EndDate, [Status], SignDate, Note, CreatedAt, UpdatedAt,
        RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ActionType
    )
    SELECT TOP 2
        CONCAT('HDGH-2026-', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        em.EmployeeId, 1, em.Position, em.HourlyRate + 3000, 700000,
        '2027-01-01', '2027-12-31', 'pending', '2026-12-15',
        N'Đề xuất gia hạn hợp đồng & điều chỉnh bậc lương năm 2027',
        '2026-12-15 09:00:00', '2026-12-15 09:00:00',
        em.EmployeeId, NULL, NULL, 'renew'
    FROM #EmpMap em
    WHERE em.ContractType = 'full_time' AND em.[Status] = 'active' AND em.ContractTypeId = 2
    ORDER BY em.EmployeeId;

    INSERT INTO dbo.EmployeeContracts (
        ContractCode, EmployeeId, ContractTypeId, Position, HourlyRate, Allowance,
        StartDate, EndDate, [Status], SignDate, Note, CreatedAt, UpdatedAt,
        RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ActionType
    )
    SELECT TOP 1
        CONCAT('HDTC-2026-', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        em.EmployeeId, 1, em.Position, em.HourlyRate + 8000, 900000,
        '2026-12-01', '2027-11-30', 'rejected', '2026-11-28',
        N'Từ chối do nhân sự chưa hoàn tất kỳ đánh giá năng lực 6 tháng',
        '2026-11-28 10:00:00', '2026-11-29 15:00:00',
        em.EmployeeId, @AdminEmpId, '2026-11-29 15:00:00', 'create'
    FROM #EmpMap em
    WHERE em.ContractType = 'part_time' AND em.[Status] = 'active'
    ORDER BY em.EmployeeId;

    -- =========================================================================
    -- PHẦN 3: NGÀY LỄ 10 NĂM (dbo.Holidays: 2016 -> 2026)
    -- =========================================================================
    DELETE FROM dbo.Holidays;

    ;WITH Years AS (
        SELECT 2016 AS Yr UNION ALL SELECT 2017 UNION ALL SELECT 2018 UNION ALL SELECT 2019
        UNION ALL SELECT 2020 UNION ALL SELECT 2021 UNION ALL SELECT 2022 UNION ALL SELECT 2023
        UNION ALL SELECT 2024 UNION ALL SELECT 2025 UNION ALL SELECT 2026
    ),
    FixedHol AS (
        SELECT 1 AS Mo, 1 AS Dy, N'Tết Dương Lịch' AS HName
        UNION ALL SELECT 4, 30, N'Ngày Giải phóng miền Nam 30/4'
        UNION ALL SELECT 5, 1,  N'Ngày Quốc tế Lao động 1/5'
        UNION ALL SELECT 9, 2,  N'Ngày Quốc khánh 2/9'
        UNION ALL SELECT 9, 3,  N'Nghỉ lễ Quốc khánh (ngày kế tiếp)'
    )
    INSERT INTO dbo.Holidays (HolidayDate, HolidayName, [Year], PayMultiplier, IsPaid)
    SELECT DATEFROMPARTS(y.Yr, f.Mo, f.Dy), CONCAT(f.HName, N' ', y.Yr), y.Yr, 3.00, 1
    FROM Years y
    CROSS JOIN FixedHol f
    WHERE DATEFROMPARTS(y.Yr, f.Mo, f.Dy) >= '2016-08-01';

    -- Thêm mùng 1-3 Tết Nguyên Đán & Giỗ Tổ các năm 2017..2026
    INSERT INTO dbo.Holidays (HolidayDate, HolidayName, [Year], PayMultiplier, IsPaid)
    VALUES
    ('2017-01-28', N'Mùng 1 Tết Đinh Dậu 2017', 2017, 3.00, 1), ('2017-01-29', N'Mùng 2 Tết Đinh Dậu 2017', 2017, 3.00, 1), ('2017-04-06', N'Giỗ Tổ Hùng Vương 2017', 2017, 3.00, 1),
    ('2018-02-16', N'Mùng 1 Tết Mậu Tuất 2018', 2018, 3.00, 1), ('2018-02-17', N'Mùng 2 Tết Mậu Tuất 2018', 2018, 3.00, 1), ('2018-04-25', N'Giỗ Tổ Hùng Vương 2018', 2018, 3.00, 1),
    ('2019-02-05', N'Mùng 1 Tết Kỷ Hợi 2019',   2019, 3.00, 1), ('2019-02-06', N'Mùng 2 Tết Kỷ Hợi 2019',   2019, 3.00, 1), ('2019-04-14', N'Giỗ Tổ Hùng Vương 2019', 2019, 3.00, 1),
    ('2020-01-25', N'Mùng 1 Tết Canh Tý 2020',  2020, 3.00, 1), ('2020-01-26', N'Mùng 2 Tết Canh Tý 2020',  2020, 3.00, 1), ('2020-04-02', N'Giỗ Tổ Hùng Vương 2020', 2020, 3.00, 1),
    ('2021-02-12', N'Mùng 1 Tết Tân Sửu 2021',  2021, 3.00, 1), ('2021-02-13', N'Mùng 2 Tết Tân Sửu 2021',  2021, 3.00, 1), ('2021-04-21', N'Giỗ Tổ Hùng Vương 2021', 2021, 3.00, 1),
    ('2022-02-01', N'Mùng 1 Tết Nhâm Dần 2022', 2022, 3.00, 1), ('2022-02-02', N'Mùng 2 Tết Nhâm Dần 2022', 2022, 3.00, 1), ('2022-04-10', N'Giỗ Tổ Hùng Vương 2022', 2022, 3.00, 1),
    ('2023-01-22', N'Mùng 1 Tết Quý Mão 2023',  2023, 3.00, 1), ('2023-01-23', N'Mùng 2 Tết Quý Mão 2023',  2023, 3.00, 1), ('2023-04-29', N'Giỗ Tổ Hùng Vương 2023', 2023, 3.00, 1),
    ('2024-02-10', N'Mùng 1 Tết Giáp Thìn 2024',2024, 3.00, 1), ('2024-02-11', N'Mùng 2 Tết Giáp Thìn 2024',2024, 3.00, 1), ('2024-04-18', N'Giỗ Tổ Hùng Vương 2024', 2024, 3.00, 1),
    ('2025-01-29', N'Mùng 1 Tết Ất Tỵ 2025',    2025, 3.00, 1), ('2025-01-30', N'Mùng 2 Tết Ất Tỵ 2025',    2025, 3.00, 1), ('2025-04-07', N'Giỗ Tổ Hùng Vương 2025', 2025, 3.00, 1),
    ('2026-02-17', N'Mùng 1 Tết Bính Ngọ 2026', 2026, 3.00, 1), ('2026-02-18', N'Mùng 2 Tết Bính Ngọ 2026', 2026, 3.00, 1), ('2026-04-26', N'Giỗ Tổ Hùng Vương 2026', 2026, 3.00, 1);

    -- =========================================================================
    -- PHẦN 4: MẪU CA LÀM VIỆC, LỊCH TUẦN & PHÂN CA (ShiftTemplates / Weeks / Assignments)
    -- =========================================================================
    DELETE FROM dbo.EmployeeOvertimes;
    DELETE FROM dbo.AttendanceCorrectionRequests;
    DELETE FROM dbo.Attendances;
    DELETE FROM dbo.ShiftAssignments;
    DELETE FROM dbo.ShiftScheduleWeeks;

    DECLARE @TplSeed TABLE (ShiftCode VARCHAR(20), ShiftName NVARCHAR(100), StartTime TIME(0), EndTime TIME(0), BreakMin INT, StdHours DECIMAL(5,2), ColorCode VARCHAR(20));
    INSERT INTO @TplSeed VALUES
    ('CA-SANG',    N'Ca Sáng Full-time (06:30 – 14:30)',  '06:30:00', '14:30:00', 30, 7.50, 'emerald'),
    ('CA-CHIEU',   N'Ca Chiều Full-time (14:00 – 22:00)', '14:00:00', '22:00:00', 30, 7.50, 'amber'),
    ('CA-PT-SANG', N'Ca Part-time Sáng (07:00 – 11:30)',  '07:00:00', '11:30:00', 0,  4.50, 'sky'),
    ('CA-PT-TOI',  N'Ca Part-time Tối (17:30 – 22:00)',   '17:30:00', '22:00:00', 0,  4.50, 'rose');

    MERGE dbo.ShiftTemplates AS tgt
    USING @TplSeed AS src ON tgt.ShiftCode = src.ShiftCode
    WHEN MATCHED THEN
        UPDATE SET tgt.ShiftName = src.ShiftName, tgt.StartTime = src.StartTime, tgt.EndTime = src.EndTime,
                   tgt.BreakMinutes = src.BreakMin, tgt.StandardHours = src.StdHours, tgt.ColorCode = src.ColorCode, tgt.IsActive = 1
    WHEN NOT MATCHED THEN
        INSERT (ShiftCode, ShiftName, StartTime, EndTime, BreakMinutes, StandardHours, ColorCode, IsActive)
        VALUES (src.ShiftCode, src.ShiftName, src.StartTime, src.EndTime, src.BreakMin, src.StdHours, src.ColorCode, 1);

    DECLARE @TplSang   INT = (SELECT TOP 1 TemplateId FROM dbo.ShiftTemplates WHERE ShiftCode = 'CA-SANG');
    DECLARE @TplChieu  INT = (SELECT TOP 1 TemplateId FROM dbo.ShiftTemplates WHERE ShiftCode = 'CA-CHIEU');
    DECLARE @TplPtSang INT = (SELECT TOP 1 TemplateId FROM dbo.ShiftTemplates WHERE ShiftCode = 'CA-PT-SANG');
    DECLARE @TplPtToi  INT = (SELECT TOP 1 TemplateId FROM dbo.ShiftTemplates WHERE ShiftCode = 'CA-PT-TOI');

    -- Lịch tuần ShiftScheduleWeeks cho toàn bộ 5 chi nhánh trong năm 2026 (Tuần 1..52)
    ;WITH Weeks AS (
        SELECT TOP 51 ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS Wk
        FROM sys.all_objects
    ),
    Branches5 AS (SELECT BranchId FROM dbo.Branches WHERE BranchId BETWEEN 1 AND 5)
    INSERT INTO dbo.ShiftScheduleWeeks (BranchId, [Year], WeekNumber, StartDate, EndDate, IsLocked, LockedBy, LockedAt)
    SELECT
        b.BranchId, 2026, w.Wk,
        DATEADD(DAY, (w.Wk - 1) * 7, CAST('2026-01-05' AS DATE)),
        DATEADD(DAY, (w.Wk - 1) * 7 + 6, CAST('2026-01-05' AS DATE)),
        CASE WHEN w.Wk <= 49 THEN 1 ELSE 0 END,
        CASE WHEN w.Wk <= 49 THEN 'admin' ELSE NULL END,
        CASE WHEN w.Wk <= 49 THEN DATEADD(DAY, (w.Wk - 1) * 7 + 7, CAST('2026-01-05' AS DATETIME2(0))) ELSE NULL END
    FROM Branches5 b
    CROSS JOIN Weeks w;

    -- Phân ca chi tiết (ShiftAssignments) cho tháng 11/2026 & 12/2026 (2026-11-01 -> 2026-12-27)
    ;WITH Dates AS (
        SELECT TOP 57 DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, CAST('2026-11-01' AS DATE)) AS WorkDate
        FROM sys.all_objects
    )
    INSERT INTO dbo.ShiftAssignments (EmployeeId, TemplateId, BranchId, WorkDate, RegisteredBy, [Status], Note, CreatedAt)
    SELECT
        em.EmployeeId,
        CASE
            WHEN em.ContractType = 'part_time' THEN CASE WHEN (em.EmployeeId + DAY(d.WorkDate)) % 2 = 0 THEN @TplPtSang ELSE @TplPtToi END
            ELSE CASE WHEN (em.EmployeeId + DAY(d.WorkDate)) % 2 = 0 THEN @TplSang ELSE @TplChieu END
        END,
        em.BranchId,
        d.WorkDate,
        CASE WHEN em.ContractType = 'part_time' THEN 'employee' ELSE 'manager' END,
        CASE
            WHEN (em.EmployeeId + DAY(d.WorkDate)) % 29 = 0 THEN 'swapped'
            WHEN (em.EmployeeId + DAY(d.WorkDate)) % 43 = 0 THEN 'cancelled'
            ELSE 'scheduled'
        END,
        CASE
            WHEN (em.EmployeeId + DAY(d.WorkDate)) % 29 = 0 THEN N'Đổi ca linh hoạt theo đề xuất nhân viên'
            WHEN (em.EmployeeId + DAY(d.WorkDate)) % 43 = 0 THEN N'Hủy ca do xin nghỉ phép đột xuất'
            ELSE NULL
        END,
        DATEADD(DAY, -5, CAST(d.WorkDate AS DATETIME2(0)))
    FROM #EmpMap em
    CROSS JOIN Dates d
    WHERE em.BranchId IS NOT NULL
      AND em.[Status] = 'active'
      AND d.WorkDate >= em.HireDate
      AND DATEPART(WEEKDAY, d.WorkDate) <> ((em.EmployeeId % 7) + 1); -- 1 ngày off mỗi tuần

    -- =========================================================================
    -- PHẦN 5: KỲ CHẤM CÔNG (AttendancePeriods 2016-08 -> 2026-12), NHẬT KÝ MỞ KHÓA,
    --         CHẤM CÔNG CHI TIẾT (Attendances) & ĐƠN GIẢI TRÌNH (CorrectionRequests)
    -- =========================================================================
    DELETE FROM dbo.AttendanceUnlockLogs;
    DELETE FROM dbo.AttendancePeriods;

    -- Bảng mốc ngày mở từng chi nhánh khớp 100% ERP Orders
    CREATE TABLE #BranchOpen (BranchId INT PRIMARY KEY, OpenDate DATE NOT NULL);
    INSERT INTO #BranchOpen VALUES
    (1, '2016-08-01'), (2, '2019-07-01'), (3, '2021-10-01'), (4, '2023-06-01'), (5, '2025-03-01');

    -- 125 tháng từ 2016-08 -> 2026-12
    ;WITH M AS (
        SELECT TOP 125
            ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS mIdx,
            DATEADD(MONTH, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, CAST('2016-08-01' AS DATE)) AS MonthStart
        FROM sys.all_objects
    )
    SELECT
        mIdx,
        MonthStart,
        EOMONTH(MonthStart) AS MonthEnd,
        FORMAT(MonthStart, 'yyyy-MM') AS PeriodMonth,
        YEAR(MonthStart) AS Yr,
        MONTH(MonthStart) AS Mo
    INTO #Months10Y
    FROM M;

    -- AttendancePeriods cho toàn bộ chi nhánh đang hoạt động qua 10 năm
    INSERT INTO dbo.AttendancePeriods (BranchId, PeriodMonth, IsLocked, LockedBy, LockedAt, UnlockedBy, UnlockedAt, UnlockReason, CreatedAt)
    SELECT
        bo.BranchId,
        m.PeriodMonth,
        CASE WHEN m.PeriodMonth < '2026-12' THEN 1 ELSE 0 END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN 'admin' ELSE NULL END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN DATEADD(DAY, 2, CAST(m.MonthEnd AS DATETIME2(0))) ELSE NULL END,
        CASE WHEN m.PeriodMonth IN ('2024-09','2025-06','2026-08','2026-10') AND bo.BranchId = 1 THEN 'admin' ELSE NULL END,
        CASE WHEN m.PeriodMonth IN ('2024-09','2025-06','2026-08','2026-10') AND bo.BranchId = 1 THEN DATEADD(DAY, 4, CAST(m.MonthEnd AS DATETIME2(0))) ELSE NULL END,
        CASE WHEN m.PeriodMonth IN ('2024-09','2025-06','2026-08','2026-10') AND bo.BranchId = 1 THEN N'Mở khóa điều chỉnh bổ sung công tăng ca lễ & giải trình quên chấm công' ELSE NULL END,
        CAST(m.MonthStart AS DATETIME2(0))
    FROM #Months10Y m
    JOIN #BranchOpen bo ON m.MonthStart >= bo.OpenDate;

    -- AttendanceUnlockLogs cho các kỳ đã từng mở khóa
    INSERT INTO dbo.AttendanceUnlockLogs (PeriodId, BranchId, PeriodMonth, UnlockedBy, UnlockedAt, UnlockReason, ClientIp)
    SELECT
        ap.PeriodId, ap.BranchId, ap.PeriodMonth, 'admin',
        ISNULL(ap.UnlockedAt, DATEADD(DAY, 4, ap.LockedAt)),
        ISNULL(ap.UnlockReason, N'Mở khóa điều chỉnh số liệu chấm công trước khi tính lương'),
        '192.168.1.10'
    FROM dbo.AttendancePeriods ap
    WHERE ap.UnlockedBy IS NOT NULL
       OR (ap.PeriodMonth IN ('2023-12','2025-12','2026-05') AND ap.BranchId IN (1,2));

    -- Attendances chi tiết cho toàn bộ năm 2026 (2026-01-01 -> 2026-12-16) phủ đủ 7 Status
    ;WITH Days2026 AS (
        SELECT TOP 350 DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, CAST('2026-01-01' AS DATE)) AS WorkDate
        FROM sys.all_objects a CROSS JOIN sys.all_objects b
    ),
    WorkGrid AS (
        SELECT
            em.EmployeeId,
            em.BranchId,
            em.ContractType,
            d.WorkDate,
            sa.AssignmentId,
            CASE WHEN em.ContractType = 'part_time' THEN CAST('07:00:00' AS TIME(0)) ELSE CAST('06:30:00' AS TIME(0)) END AS SchStart,
            CASE WHEN em.ContractType = 'part_time' THEN CAST('11:30:00' AS TIME(0)) ELSE CAST('14:30:00' AS TIME(0)) END AS SchEnd,
            ABS(CHECKSUM(em.EmployeeId, d.WorkDate)) % 100 AS Rnd
        FROM #EmpMap em
        CROSS JOIN Days2026 d
        LEFT JOIN dbo.ShiftAssignments sa ON sa.EmployeeId = em.EmployeeId AND sa.WorkDate = d.WorkDate AND sa.[Status] <> 'cancelled'
        WHERE em.Username <> 'admin'
          AND d.WorkDate >= em.HireDate
          AND (em.ResignDate IS NULL OR d.WorkDate <= em.ResignDate)
          AND DATEPART(WEEKDAY, d.WorkDate) <> ((em.EmployeeId % 7) + 1)
          -- Giữ số ngày công/tháng sát thực tế để khớp bảng lương
          AND (
              (em.ContractType = 'full_time' AND DAY(d.WorkDate) <= 24)
              OR (em.ContractType = 'part_time' AND (DAY(d.WorkDate) + em.EmployeeId) % 2 = 0)
          )
    )
    INSERT INTO dbo.Attendances (
        EmployeeId, WorkDate, CheckInTime, CheckOutTime, AttendanceMethod, Notes,
        ShiftAssignmentId, ScheduledStartTime, ScheduledEndTime, WorkHours, OvertimeHours,
        LateMinutes, EarlyLeaveMinutes, [Status], IsManualAdjusted, AdjustedBy, AdjustedReason, AdjustedAt, BranchId, IsMissingPunch
    )
    SELECT
        wg.EmployeeId,
        wg.WorkDate,
        -- CheckInTime
        DATEADD(MINUTE,
            CASE WHEN wg.Rnd BETWEEN 80 AND 89 THEN 12 + (wg.Rnd % 15) ELSE -(wg.Rnd % 5) END,
            CAST(CONCAT(CONVERT(VARCHAR(10), wg.WorkDate, 23), ' ', CONVERT(VARCHAR(8), wg.SchStart, 108)) AS DATETIME2(0))
        ),
        -- CheckOutTime (NULL nếu missing_punch hoặc incomplete ngày hôm nay)
        CASE
            WHEN wg.Rnd = 95 THEN NULL
            WHEN wg.WorkDate = '2026-12-16' AND wg.EmployeeId % 7 = 0 THEN NULL
            ELSE DATEADD(MINUTE,
                CASE
                    WHEN wg.Rnd BETWEEN 90 AND 93 THEN -(15 + (wg.Rnd % 15))
                    WHEN wg.Rnd BETWEEN 70 AND 75 THEN 60 -- 1h OT
                    ELSE (wg.Rnd % 6)
                END,
                CAST(CONCAT(CONVERT(VARCHAR(10), wg.WorkDate, 23), ' ', CONVERT(VARCHAR(8), wg.SchEnd, 108)) AS DATETIME2(0))
            )
        END,
        CASE WHEN wg.Rnd % 3 = 0 THEN 'FaceId' WHEN wg.Rnd % 3 = 1 THEN 'PinCode' ELSE 'SimulatedButton' END,
        CASE
            WHEN wg.Rnd = 95 THEN N'Quên chấm công ra ca — chờ duyệt giải trình'
            WHEN wg.Rnd = 96 THEN N'Nghỉ phép năm đã duyệt'
            WHEN wg.Rnd = 97 THEN N'Vắng không phép'
            ELSE NULL
        END,
        wg.AssignmentId,
        wg.SchStart,
        wg.SchEnd,
        CASE
            WHEN wg.Rnd IN (95, 96, 97) THEN 0
            WHEN wg.WorkDate = '2026-12-16' AND wg.EmployeeId % 7 = 0 THEN 0
            WHEN wg.ContractType = 'part_time' THEN 4.50
            ELSE 7.50
        END,
        CASE WHEN wg.Rnd BETWEEN 70 AND 75 THEN 1.00 ELSE 0.00 END,
        CASE WHEN wg.Rnd BETWEEN 80 AND 89 THEN 12 + (wg.Rnd % 15) ELSE 0 END,
        CASE WHEN wg.Rnd BETWEEN 90 AND 93 THEN 15 + (wg.Rnd % 15) ELSE 0 END,
        CASE
            WHEN wg.WorkDate = '2026-12-16' AND wg.EmployeeId % 7 = 0 THEN 'incomplete'
            WHEN wg.Rnd = 95 THEN 'missing_punch'
            WHEN wg.Rnd = 96 THEN 'leave'
            WHEN wg.Rnd = 97 THEN 'absent'
            WHEN wg.Rnd BETWEEN 90 AND 93 THEN 'early_leave'
            WHEN wg.Rnd BETWEEN 80 AND 89 THEN 'late'
            ELSE 'on_time'
        END,
        CASE WHEN wg.Rnd = 88 THEN 1 ELSE 0 END,
        CASE WHEN wg.Rnd = 88 THEN N'Quản trị viên Hệ thống' ELSE NULL END,
        CASE WHEN wg.Rnd = 88 THEN N'Điều chỉnh giờ vào ca do máy chấm công mất mạng' ELSE NULL END,
        CASE WHEN wg.Rnd = 88 THEN DATEADD(DAY, 1, CAST(wg.WorkDate AS DATETIME2(0))) ELSE NULL END,
        wg.BranchId,
        CASE WHEN wg.Rnd = 95 THEN 1 ELSE 0 END
    FROM WorkGrid wg;

    -- Đơn giải trình chấm công (AttendanceCorrectionRequests ~36 dòng: pending / approved / rejected)
    ;WITH CorrSrc AS (
        SELECT TOP 36
            a.AttendanceId, a.EmployeeId, a.BranchId, a.WorkDate,
            a.ScheduledStartTime, a.ScheduledEndTime, a.CheckInTime, a.CheckOutTime,
            ROW_NUMBER() OVER (ORDER BY a.WorkDate DESC, a.AttendanceId DESC) AS rn
        FROM dbo.Attendances a
        WHERE a.[Status] IN ('missing_punch', 'late', 'early_leave')
    )
    INSERT INTO dbo.AttendanceCorrectionRequests (
        EmployeeId, BranchId, AttendanceId, WorkDate, ScheduledStart, ScheduledEnd,
        OriginalCheckIn, OriginalCheckOut, RequestedCheckIn, RequestedCheckOut,
        Reason, ApprovalStatus, ApprovedByName, ApprovedAt, ApproverNote, CreatedAt
    )
    SELECT
        cs.EmployeeId, cs.BranchId, cs.AttendanceId, cs.WorkDate,
        cs.ScheduledStartTime, cs.ScheduledEndTime, cs.CheckInTime, cs.CheckOutTime,
        ISNULL(cs.ScheduledStartTime, '06:30:00'),
        ISNULL(cs.ScheduledEndTime, '14:30:00'),
        CASE (cs.rn % 3)
            WHEN 0 THEN N'Quên bấm ra ca khi bàn giao quầy giờ cao điểm'
            WHEN 1 THEN N'Thiết bị nhận diện khuôn mặt bị chậm kết nối đầu ca'
            ELSE        N'Đi giao nguyên liệu gấp giữa 2 chi nhánh nên chấm trễ'
        END,
        CASE WHEN cs.rn <= 8 THEN 'pending' WHEN cs.rn % 6 = 0 THEN 'rejected' ELSE 'approved' END,
        CASE WHEN cs.rn <= 8 THEN NULL ELSE N'Quản trị viên Hệ thống' END,
        CASE WHEN cs.rn <= 8 THEN NULL ELSE DATEADD(DAY, 1, CAST(cs.WorkDate AS DATETIME2(0))) END,
        CASE WHEN cs.rn <= 8 THEN NULL WHEN cs.rn % 6 = 0 THEN N'Không khớp lịch camera quầy' ELSE N'Đã xác nhận với quản lý ca' END,
        DATEADD(HOUR, 18, CAST(cs.WorkDate AS DATETIME2(0)))
    FROM CorrSrc cs;

    -- =========================================================================
    -- PHẦN 6: PHÉP NĂM, ĐƠN NGHỈ PHÉP, ĐƠN TĂNG CA & ỨNG LƯƠNG (2016 -> 2026)
    -- =========================================================================
    DELETE FROM dbo.EmployeeAnnualLeaves;
    DELETE FROM dbo.EmployeeLeaves;
    DELETE FROM dbo.SalaryAdvances;

    -- 6.1 Quỹ phép năm (EmployeeAnnualLeaves) cho nhân sự full_time qua các năm 2016..2026
    ;WITH Yrs AS (
        SELECT DISTINCT Yr FROM #Months10Y
    )
    INSERT INTO dbo.EmployeeAnnualLeaves (EmployeeId, [Year], StandardDays, SeniorityDays, CarriedOverDays, UsedDays, Note, LastUpdated)
    SELECT
        em.EmployeeId,
        y.Yr,
        CASE
            WHEN YEAR(em.HireDate) = y.Yr THEN CAST(13 - MONTH(em.HireDate) AS DECIMAL(5,2))
            ELSE 12.00
        END,
        CAST(FLOOR((y.Yr - YEAR(em.HireDate)) / 5.0) AS DECIMAL(5,2)),
        CASE WHEN y.Yr > YEAR(em.HireDate) THEN CAST((em.EmployeeId + y.Yr) % 3 AS DECIMAL(5,2)) ELSE 0.00 END,
        0.00, -- sẽ đồng bộ sau từ EmployeeLeaves
        N'Quỹ phép năm tiêu chuẩn theo thâm niên',
        SYSDATETIME()
    FROM #EmpMap em
    CROSS JOIN Yrs y
    WHERE em.Username <> 'admin'
      AND em.ContractType = 'full_time'
      AND em.ContractTypeId <> 5
      AND y.Yr >= YEAR(em.HireDate)
      AND (em.ResignDate IS NULL OR y.Yr <= YEAR(em.ResignDate));

    -- 6.2 ~105 Đơn xin nghỉ phép (2016 -> 2026) phủ đủ 6 LeaveType & 5 ApprovalStatus
    ;WITH LeaveCand AS (
        SELECT
            em.EmployeeId,
            ISNULL(em.BranchId, 1) AS BranchId,
            m.MonthStart,
            m.Yr,
            ROW_NUMBER() OVER (ORDER BY m.MonthStart ASC, em.EmployeeId ASC) AS rn
        FROM #EmpMap em
        JOIN #Months10Y m ON m.MonthStart >= em.HireDate AND (em.ResignDate IS NULL OR m.MonthStart <= em.ResignDate)
        WHERE em.Username <> 'admin'
          AND (m.mIdx + em.EmployeeId) % 19 = 0
    )
    INSERT INTO dbo.EmployeeLeaves (
        EmployeeId, BranchId, FromDate, ToDate, LeaveDays, LeaveType, IsPaid,
        Reason, ApprovalStatus, ApprovedBy, ApprovedAt, CreatedAt, LeaveCode, Note
    )
    SELECT
        lc.EmployeeId,
        lc.BranchId,
        DATEADD(DAY, 8 + (lc.rn % 12), lc.MonthStart),
        DATEADD(DAY, 8 + (lc.rn % 12) + (CASE WHEN lc.rn % 17 = 0 THEN 2 ELSE 0 END), lc.MonthStart),
        CASE WHEN lc.rn % 17 = 0 THEN 3.00 WHEN lc.rn % 5 = 0 THEN 0.50 ELSE 1.00 END,
        CASE
            WHEN lc.rn % 23 = 0 THEN 'maternity'
            WHEN lc.rn % 13 = 0 THEN 'special_paid'
            WHEN lc.rn % 11 = 0 THEN 'holiday'
            WHEN lc.rn % 7  = 0 THEN 'unpaid'
            WHEN lc.rn % 4  = 0 THEN 'sick'
            ELSE 'annual'
        END,
        CASE WHEN lc.rn % 7 = 0 THEN 0 ELSE 1 END,
        CASE (lc.rn % 5)
            WHEN 0 THEN N'Xin nghỉ phép năm về quê thăm gia đình'
            WHEN 1 THEN N'Nghỉ ốm có giấy xác nhận khám bệnh'
            WHEN 2 THEN N'Có việc gia đình đột xuất cần xử lý'
            WHEN 3 THEN N'Xin nghỉ hưởng chế độ lễ / cưới hỏi'
            ELSE        N'Nghỉ bù phép theo kế hoạch cá nhân'
        END,
        CASE
            WHEN lc.MonthStart >= '2026-12-01' AND lc.rn % 3 = 0 THEN 'pending'
            WHEN lc.MonthStart >= '2026-11-01' AND lc.rn % 7 = 0 THEN 'cancel_pending'
            WHEN lc.rn % 15 = 0 THEN 'rejected'
            WHEN lc.rn % 19 = 0 THEN 'cancelled'
            ELSE 'approved'
        END,
        CASE WHEN lc.MonthStart >= '2026-12-01' AND lc.rn % 3 = 0 THEN NULL ELSE @AdminEmpId END,
        CASE WHEN lc.MonthStart >= '2026-12-01' AND lc.rn % 3 = 0 THEN NULL ELSE DATEADD(DAY, 6, CAST(lc.MonthStart AS DATETIME2(0))) END,
        DATEADD(DAY, 5, CAST(lc.MonthStart AS DATETIME2(0))),
        CONCAT('NP-', lc.Yr, '-', RIGHT('0000' + CAST(lc.rn AS VARCHAR(10)), 4)),
        N'Đơn nghỉ phép lưu hồ sơ HRM'
    FROM LeaveCand lc
    WHERE lc.rn <= 115;

    -- Bảo đảm tháng 12/2026 luôn có đơn pending & cancel_pending để test đầy đủ luồng duyệt HRM
    INSERT INTO dbo.EmployeeLeaves (
        EmployeeId, BranchId, FromDate, ToDate, LeaveDays, LeaveType, IsPaid,
        Reason, ApprovalStatus, ApprovedBy, ApprovedAt, CreatedAt, LeaveCode, Note
    )
    SELECT TOP 2
        em.EmployeeId, ISNULL(em.BranchId, 1), '2026-12-22', '2026-12-23', 2.00, 'annual', 1,
        N'Xin nghỉ phép năm cuối năm về thăm gia đình', 'pending', NULL, NULL,
        '2026-12-16 09:00:00', CONCAT('NP-2026-P', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        N'Chờ quản lý phê duyệt'
    FROM #EmpMap em
    WHERE em.ContractType = 'full_time' AND em.[Status] = 'active' AND em.BranchId IS NOT NULL
    ORDER BY em.EmployeeId ASC;

    INSERT INTO dbo.EmployeeLeaves (
        EmployeeId, BranchId, FromDate, ToDate, LeaveDays, LeaveType, IsPaid,
        Reason, ApprovalStatus, ApprovedBy, ApprovedAt, CreatedAt, LeaveCode, Note
    )
    SELECT TOP 1
        em.EmployeeId, ISNULL(em.BranchId, 1), '2026-12-24', '2026-12-24', 1.00, 'annual', 1,
        N'Đề nghị hủy đơn phép do đổi lịch làm ca lễ Noel', 'cancel_pending', @AdminEmpId, '2026-12-12 10:00:00',
        '2026-12-10 08:30:00', CONCAT('NP-2026-C', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3)),
        N'Chờ duyệt hủy phép'
    FROM #EmpMap em
    WHERE em.ContractType = 'full_time' AND em.[Status] = 'active' AND em.BranchId IS NOT NULL
    ORDER BY em.EmployeeId DESC;

    -- Đồng bộ UsedDays trên EmployeeAnnualLeaves từ đơn phép năm đã duyệt
    UPDATE al
    SET al.UsedDays = ISNULL(x.UsedSum, 0)
    FROM dbo.EmployeeAnnualLeaves al
    LEFT JOIN (
        SELECT EmployeeId, YEAR(FromDate) AS Yr, SUM(LeaveDays) AS UsedSum
        FROM dbo.EmployeeLeaves
        WHERE LeaveType = 'annual' AND ApprovalStatus = 'approved'
        GROUP BY EmployeeId, YEAR(FromDate)
    ) x ON x.EmployeeId = al.EmployeeId AND x.Yr = al.[Year];

    -- 6.3 ~95 Đơn Tăng ca (EmployeeOvertimes 2016 -> 2026) phủ đủ 3 OTType & 5 ApprovalStatus
    ;WITH OtCand AS (
        SELECT
            em.EmployeeId,
            ISNULL(em.BranchId, 1) AS BranchId,
            m.MonthStart,
            m.Yr,
            ROW_NUMBER() OVER (ORDER BY m.MonthStart ASC, em.EmployeeId ASC) AS rn
        FROM #EmpMap em
        JOIN #Months10Y m ON m.MonthStart >= em.HireDate AND (em.ResignDate IS NULL OR m.MonthStart <= em.ResignDate)
        WHERE em.Username <> 'admin'
          AND (m.mIdx + em.EmployeeId * 3) % 21 = 0
    )
    INSERT INTO dbo.EmployeeOvertimes (
        EmployeeId, BranchId, AttendanceId, WorkDate, StartTime, EndTime, Hours,
        OTType, PayMultiplier, Reason, ApprovalStatus, ApprovedBy, ApprovedAt, Note, CreatedAt, CreatedBy, OTCode
    )
    SELECT
        oc.EmployeeId,
        oc.BranchId,
        NULL,
        DATEADD(DAY, 10 + (oc.rn % 14), oc.MonthStart),
        '18:00:00',
        CASE WHEN oc.rn % 3 = 0 THEN '21:00:00' ELSE '20:00:00' END,
        CASE WHEN oc.rn % 3 = 0 THEN 3.00 ELSE 2.00 END,
        CASE
            WHEN oc.rn % 9 = 0 THEN 'holiday'
            WHEN oc.rn % 3 = 0 THEN 'weekend'
            ELSE 'normal'
        END,
        CASE
            WHEN oc.rn % 9 = 0 THEN 3.00
            WHEN oc.rn % 3 = 0 THEN 2.00
            ELSE 1.50
        END,
        CASE (oc.rn % 3)
            WHEN 0 THEN N'Tăng ca phục vụ khung giờ cao điểm cuối tuần / lễ'
            WHEN 1 THEN N'Hỗ trợ kiểm kê nguyên liệu và đóng sổ cuối tháng'
            ELSE        N'Ở lại phụ bàn giao ca tối do quán đông khách'
        END,
        CASE
            WHEN oc.MonthStart >= '2026-12-01' AND oc.rn % 3 = 0 THEN 'pending'
            WHEN oc.rn % 23 = 0 THEN 'cancel_pending'
            WHEN oc.rn % 17 = 0 THEN 'rejected'
            WHEN oc.rn % 19 = 0 THEN 'cancelled'
            ELSE 'approved'
        END,
        CASE WHEN oc.MonthStart >= '2026-12-01' AND oc.rn % 3 = 0 THEN NULL ELSE @AdminEmpId END,
        CASE WHEN oc.MonthStart >= '2026-12-01' AND oc.rn % 3 = 0 THEN NULL ELSE DATEADD(DAY, 11, CAST(oc.MonthStart AS DATETIME2(0))) END,
        N'Đã đối chiếu bảng công và lịch ca',
        DATEADD(DAY, 10, CAST(oc.MonthStart AS DATETIME2(0))),
        @AdminUserId,
        CONCAT('OT-', oc.Yr, '-', RIGHT('0000' + CAST(oc.rn AS VARCHAR(10)), 4))
    FROM OtCand oc
    WHERE oc.rn <= 95;

    INSERT INTO dbo.EmployeeOvertimes (
        EmployeeId, BranchId, AttendanceId, WorkDate, StartTime, EndTime, Hours,
        OTType, PayMultiplier, Reason, ApprovalStatus, ApprovedBy, ApprovedAt, Note, CreatedAt, CreatedBy, OTCode
    )
    SELECT TOP 2
        em.EmployeeId, ISNULL(em.BranchId, 1), NULL, '2026-12-18', '18:00:00', '20:30:00', 2.50,
        'normal', 1.50, N'Đăng ký tăng ca phục vụ sự kiện Giáng Sinh tại chi nhánh',
        'pending', NULL, NULL, N'Chờ quản lý phê duyệt', '2026-12-16 14:00:00', @AdminUserId,
        CONCAT('OT-2026-P', RIGHT('000' + CAST(em.EmployeeId AS VARCHAR(10)), 3))
    FROM #EmpMap em
    WHERE em.[Status] = 'active' AND em.BranchId IS NOT NULL
    ORDER BY em.EmployeeId ASC;

    -- 6.4 ~80 Phiếu tạm ứng lương (SalaryAdvances 2016 -> 2026) phủ đủ 6 Status
    ;WITH AdvCand AS (
        SELECT
            em.EmployeeId,
            em.BranchId,
            m.MonthStart,
            m.PeriodMonth,
            m.Yr,
            ROW_NUMBER() OVER (ORDER BY m.MonthStart ASC, em.EmployeeId ASC) AS rn
        FROM #EmpMap em
        JOIN #Months10Y m ON m.MonthStart >= em.HireDate AND (em.ResignDate IS NULL OR m.MonthStart <= em.ResignDate)
        WHERE em.Username <> 'admin'
          AND em.ContractType = 'full_time'
          AND (m.mIdx + em.EmployeeId * 5) % 23 = 0
    )
    INSERT INTO dbo.SalaryAdvances (
        AdvanceCode, EmployeeId, BranchId, PeriodMonth, RequestDate, Amount,
        PaymentMethod, Reason, [Status], ApprovedBy, ApprovedAt, DecisionNote, CreatedBy, CreatedAt, UpdatedAt
    )
    SELECT
        CONCAT('TU-', ac.Yr, '-', RIGHT('0000' + CAST(ac.rn AS VARCHAR(10)), 4)),
        ac.EmployeeId,
        ac.BranchId,
        ac.PeriodMonth,
        DATEADD(DAY, 14, ac.MonthStart),
        CASE WHEN ac.rn % 3 = 0 THEN 1000000 WHEN ac.rn % 2 = 0 THEN 700000 ELSE 500000 END,
        CASE WHEN ac.rn % 4 = 0 THEN N'Tiền mặt tại quầy' ELSE N'Chuyển khoản' END,
        CASE (ac.rn % 3)
            WHEN 0 THEN N'Ứng lương thanh toán học phí / chi phí gia đình giữa tháng'
            WHEN 1 THEN N'Ứng lương chi tiêu cá nhân đột xuất'
            ELSE        N'Ứng lương hỗ trợ chi phí khám chữa bệnh'
        END,
        CASE
            WHEN ac.PeriodMonth = '2026-12' AND ac.rn % 2 = 0 THEN 'pending'
            WHEN ac.PeriodMonth = '2026-12' THEN 'approved'
            WHEN ac.rn % 19 = 0 THEN 'cancel_pending'
            WHEN ac.rn % 17 = 0 THEN 'rejected'
            WHEN ac.rn % 13 = 0 THEN 'cancelled'
            ELSE 'deducted'
        END,
        CASE WHEN ac.PeriodMonth = '2026-12' AND ac.rn % 2 = 0 THEN NULL ELSE N'Quản trị viên Hệ thống' END,
        CASE WHEN ac.PeriodMonth = '2026-12' AND ac.rn % 2 = 0 THEN NULL ELSE DATEADD(DAY, 15, CAST(ac.MonthStart AS DATETIME2(0))) END,
        CASE WHEN ac.rn % 17 = 0 THEN N'Vượt hạn mức ứng lương 50% công thực tế' ELSE N'Đã duyệt khấu trừ vào kỳ lương tháng' END,
        N'Nhân sự tự đề xuất',
        DATEADD(DAY, 14, CAST(ac.MonthStart AS DATETIME2(0))),
        DATEADD(DAY, 15, CAST(ac.MonthStart AS DATETIME2(0)))
    FROM AdvCand ac
    WHERE ac.rn <= 80;

    -- Đảm bảo tháng 12/2026 có đủ pending & approved
    IF NOT EXISTS (SELECT 1 FROM dbo.SalaryAdvances WHERE PeriodMonth = '2026-12' AND [Status] = 'pending')
    BEGIN
        INSERT INTO dbo.SalaryAdvances (AdvanceCode, EmployeeId, BranchId, PeriodMonth, RequestDate, Amount, PaymentMethod, Reason, [Status], CreatedBy, CreatedAt, UpdatedAt)
        SELECT TOP 1 'TU-2026-9901', em.EmployeeId, em.BranchId, '2026-12', '2026-12-14', 800000, N'Chuyển khoản', N'Ứng lương giữa tháng 12/2026', 'pending', em.FullName, '2026-12-14 09:00:00', '2026-12-14 09:00:00'
        FROM #EmpMap em WHERE em.ContractType = 'full_time' AND em.[Status] = 'active' AND em.BranchId = 1;
    END;

    -- =========================================================================
    -- PHẦN 7: KỲ LƯƠNG & PHIẾU LƯƠNG 10 NĂM (PayrollPeriods & PayrollSlips: 2016-08 -> 2026-12)
    --         Cân đối chuẩn quỹ lương ~28-38% doanh thu -> ERP P&L có lãi thực tế 100%!
    -- =========================================================================
    DELETE FROM dbo.PayrollSlips;
    DELETE FROM dbo.PayrollPeriods;

    -- 7.1 Tạo PayrollPeriods cho từng chi nhánh đang hoạt động (+ Khối Văn phòng BranchId IS NULL từ 2019-06)
    INSERT INTO dbo.PayrollPeriods (PeriodMonth, BranchId, [Status], IsLocked, TotalEmployees, TotalNetPay, ApprovedBy, ApprovedAt, CreatedAt)
    SELECT
        m.PeriodMonth,
        bo.BranchId,
        CASE
            WHEN m.PeriodMonth = '2026-12' THEN 'draft'
            WHEN m.PeriodMonth = '2026-11' THEN 'approved'
            ELSE 'paid'
        END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN 1 ELSE 0 END,
        0, 0,
        CASE WHEN m.PeriodMonth < '2026-12' THEN N'Quản trị viên Hệ thống' ELSE NULL END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN DATEADD(DAY, 3, CAST(m.MonthEnd AS DATETIME2(0))) ELSE NULL END,
        CAST(m.MonthStart AS DATETIME2(0))
    FROM #Months10Y m
    JOIN #BranchOpen bo ON m.MonthStart >= bo.OpenDate;

    -- Kỳ lương Khối Văn phòng / Kho tổng (BranchId IS NULL) từ 2019-06 -> 2026-12
    INSERT INTO dbo.PayrollPeriods (PeriodMonth, BranchId, [Status], IsLocked, TotalEmployees, TotalNetPay, ApprovedBy, ApprovedAt, CreatedAt)
    SELECT
        m.PeriodMonth,
        NULL,
        CASE
            WHEN m.PeriodMonth = '2026-12' THEN 'draft'
            WHEN m.PeriodMonth = '2026-11' THEN 'approved'
            ELSE 'paid'
        END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN 1 ELSE 0 END,
        0, 0,
        CASE WHEN m.PeriodMonth < '2026-12' THEN N'Quản trị viên Hệ thống' ELSE NULL END,
        CASE WHEN m.PeriodMonth < '2026-12' THEN DATEADD(DAY, 3, CAST(m.MonthEnd AS DATETIME2(0))) ELSE NULL END,
        CAST(m.MonthStart AS DATETIME2(0))
    FROM #Months10Y m
    WHERE m.MonthStart >= '2019-06-01';

    -- 7.2 Tạo PayrollSlips chi tiết cho từng nhân sự đang làm việc trong từng kỳ lương
    -- Giờ công tiêu chuẩn căn theo loại hình & quy mô quán từng giai đoạn để tổng PayrollCost khớp thực tế F&B
    ;WITH SlipRaw AS (
        SELECT
            pp.PeriodId,
            pp.PeriodMonth,
            pp.[Status] AS PeriodStatus,
            m.MonthStart,
            m.MonthEnd,
            em.EmployeeId,
            em.ContractType,
            em.ContractTypeId,
            em.HourlyRate,
            -- Số giờ công chuẩn cân đối theo quy mô ca thực tế từng giai đoạn (quỹ lương ~28-36% doanh thu -> ERP P&L có lãi chuẩn F&B)
            CAST(
                CASE
                    WHEN m.PeriodMonth = '2026-12' THEN -- nửa tháng 12 tạm tính
                        CASE WHEN em.ContractType = 'part_time' THEN 16.00 ELSE 36.00 END
                    WHEN em.ContractType = 'part_time' THEN
                        CASE
                            WHEN m.Yr <= 2018 THEN 18.00 + ((em.EmployeeId * 3 + m.mIdx) % 8)
                            WHEN m.Yr <= 2021 THEN 20.00 + ((em.EmployeeId * 3 + m.mIdx) % 10)
                            ELSE 26.00 + ((em.EmployeeId * 5 + m.mIdx * 3) % 12)
                        END
                    WHEN em.ContractTypeId = 5 THEN
                        48.00 -- thử việc bán kỳ (x85%)
                    WHEN m.Yr <= 2018 THEN
                        38.00 + ((em.EmployeeId * 3 + m.mIdx) % 8)   -- 1 quầy phin khởi đầu 2016-2018
                    WHEN m.Yr <= 2021 THEN
                        44.00 + ((em.EmployeeId * 5 + m.mIdx * 2) % 10) -- mở rộng 2-3 CN 2019-2021
                    WHEN m.Yr <= 2023 THEN
                        54.00 + ((em.EmployeeId * 5 + m.mIdx * 2) % 12) -- 3-4 CN 2022-2023
                    ELSE
                        64.00 + ((em.EmployeeId * 7 + m.mIdx * 3) % 14) -- ổn định 5 CN 2024-2026
                END
            AS DECIMAL(5,2)) AS StdHours,
            -- Giờ OT từ đơn đã duyệt trong tháng (hoặc 0)
            CAST(ISNULL(ot.OtHours, 0) AS DECIMAL(5,2)) AS OtHours,
            ISNULL(ot.OtWeightedPayHours, 0) AS OtWeightedHours,
            -- Tạm ứng lương khấu trừ trong tháng
            ISNULL(adv.AdvAmt, 0) AS AdvAmt,
            -- Tỷ lệ lương (85% cho thử việc, 100% cho chính thức/part-time)
            CASE WHEN em.ContractTypeId = 5 THEN 0.85 ELSE 1.00 END AS SalaryRatio
        FROM dbo.PayrollPeriods pp
        JOIN #Months10Y m ON m.PeriodMonth = pp.PeriodMonth
        JOIN #EmpMap em
            ON ISNULL(em.BranchId, -1) = ISNULL(pp.BranchId, -1)
           AND em.Username <> 'admin'
           AND em.HireDate <= m.MonthEnd
           AND (em.ResignDate IS NULL OR em.ResignDate >= m.MonthStart)
        OUTER APPLY (
            SELECT
                SUM(eo.Hours) AS OtHours,
                SUM(eo.Hours * eo.PayMultiplier) AS OtWeightedPayHours
            FROM dbo.EmployeeOvertimes eo
            WHERE eo.EmployeeId = em.EmployeeId
              AND eo.ApprovalStatus = 'approved'
              AND eo.WorkDate BETWEEN m.MonthStart AND m.MonthEnd
        ) ot
        OUTER APPLY (
            SELECT SUM(sa.Amount) AS AdvAmt
            FROM dbo.SalaryAdvances sa
            WHERE sa.EmployeeId = em.EmployeeId
              AND sa.PeriodMonth = pp.PeriodMonth
              AND sa.[Status] IN ('deducted', 'approved')
        ) adv
    ),
    SlipCalc AS (
        SELECT
            sr.*,
            CAST(ROUND(sr.HourlyRate * sr.StdHours * sr.SalaryRatio, -3) AS DECIMAL(18,0)) AS BasePay,
            CAST(ROUND(sr.HourlyRate * sr.OtWeightedHours, -3) AS DECIMAL(18,0)) AS OvertimePay,
            -- Phụ cấp: cơm ca (25k/ca ~ StdHours/6) + chuyên cần 300k cho full_time đủ công
            CAST(ROUND(
                (FLOOR(sr.StdHours / 6.0) * 25000)
                + CASE WHEN sr.ContractType = 'full_time' AND sr.ContractTypeId <> 5 AND sr.StdHours >= 110 THEN 300000 ELSE 0 END,
            -3) AS DECIMAL(18,0)) AS Allowance
        FROM SlipRaw sr
    ),
    SlipFinal AS (
        SELECT
            sc.*,
            -- Khấu trừ: BHXH+BHYT+BHTN = 10.5% BasePay cho full_time chính thức (không trừ part-time & thử việc)
            CAST(ROUND(
                CASE WHEN sc.ContractType = 'full_time' AND sc.ContractTypeId <> 5 THEN sc.BasePay * 0.105 ELSE 0 END,
            -3) AS DECIMAL(18,0)) AS Deduction
        FROM SlipCalc sc
    )
    INSERT INTO dbo.PayrollSlips (
        PeriodId, EmployeeId, HourlyRate, StandardHours, OvertimeHours,
        BasePay, OvertimePay, Allowance, Deduction, Advance, NetPay, [Status], CreatedAt
    )
    SELECT
        sf.PeriodId,
        sf.EmployeeId,
        sf.HourlyRate,
        sf.StdHours,
        sf.OtHours,
        sf.BasePay,
        sf.OvertimePay,
        sf.Allowance,
        sf.Deduction,
        CASE WHEN sf.AdvAmt > (sf.BasePay + sf.OvertimePay + sf.Allowance - sf.Deduction - 200000) THEN 0 ELSE sf.AdvAmt END AS SafeAdv,
        (sf.BasePay + sf.OvertimePay + sf.Allowance - sf.Deduction)
        - CASE WHEN sf.AdvAmt > (sf.BasePay + sf.OvertimePay + sf.Allowance - sf.Deduction - 200000) THEN 0 ELSE sf.AdvAmt END AS NetPay,
        sf.PeriodStatus,
        DATEADD(DAY, 1, CAST(sf.MonthEnd AS DATETIME2(0)))
    FROM SlipFinal sf;

    -- 7.3 Đồng bộ tổng TotalEmployees & TotalNetPay trên dbo.PayrollPeriods khớp tuyệt đối từng đồng với PayrollSlips
    UPDATE pp
    SET pp.TotalEmployees = ISNULL(x.EmpCnt, 0),
        pp.TotalNetPay    = ISNULL(x.SumNet, 0)
    FROM dbo.PayrollPeriods pp
    LEFT JOIN (
        SELECT PeriodId, COUNT(*) AS EmpCnt, SUM(NetPay) AS SumNet
        FROM dbo.PayrollSlips
        GROUP BY PeriodId
    ) x ON x.PeriodId = pp.PeriodId;

    -- Xóa các kỳ lương rỗng (nếu có chi nhánh/khối chưa có nhân sự trong tháng biên)
    DELETE FROM dbo.PayrollPeriods WHERE TotalEmployees = 0;

    -- =========================================================================
    -- BẬT LẠI TOÀN BỘ TRIGGER HRM TRƯỚC KHI COMMIT
    -- =========================================================================
    ENABLE TRIGGER dbo.trg_Attendances_AutoCalculateAndAudit ON dbo.Attendances;
    ENABLE TRIGGER dbo.trg_Attendances_PreventModifyWhenLocked ON dbo.Attendances;
    ENABLE TRIGGER dbo.trg_EmployeeLeaves_SyncAnnualLeave ON dbo.EmployeeLeaves;
    ENABLE TRIGGER dbo.trg_EmployeeOvertimes_AutoClassifyAndAudit ON dbo.EmployeeOvertimes;
    ENABLE TRIGGER dbo.trg_Employees_AutoUpdateTimestamp ON dbo.Employees;
    ENABLE TRIGGER dbo.trg_PayrollSlips_PreventModifyWhenLocked ON dbo.PayrollSlips;
    ENABLE TRIGGER dbo.trg_PayrollSlips_PreventUpdateWhenLocked ON dbo.PayrollSlips;
    ENABLE TRIGGER dbo.trg_ShiftAssignments_PreventModifyWhenLocked ON dbo.ShiftAssignments;
    ENABLE TRIGGER dbo.trg_ShiftAssignments_PreventOverlap ON dbo.ShiftAssignments;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;

    ENABLE TRIGGER dbo.trg_Attendances_AutoCalculateAndAudit ON dbo.Attendances;
    ENABLE TRIGGER dbo.trg_Attendances_PreventModifyWhenLocked ON dbo.Attendances;
    ENABLE TRIGGER dbo.trg_EmployeeLeaves_SyncAnnualLeave ON dbo.EmployeeLeaves;
    ENABLE TRIGGER dbo.trg_EmployeeOvertimes_AutoClassifyAndAudit ON dbo.EmployeeOvertimes;
    ENABLE TRIGGER dbo.trg_Employees_AutoUpdateTimestamp ON dbo.Employees;
    ENABLE TRIGGER dbo.trg_PayrollSlips_PreventModifyWhenLocked ON dbo.PayrollSlips;
    ENABLE TRIGGER dbo.trg_PayrollSlips_PreventUpdateWhenLocked ON dbo.PayrollSlips;
    ENABLE TRIGGER dbo.trg_ShiftAssignments_PreventModifyWhenLocked ON dbo.ShiftAssignments;
    ENABLE TRIGGER dbo.trg_ShiftAssignments_PreventOverlap ON dbo.ShiftAssignments;

    THROW;
END CATCH;
GO

-- =============================================================================
-- PHẦN 8: VERIFY TỔNG THỂ HRM & ĐỐI SOÁT LIÊN MODULE SANG ERP P&L
-- =============================================================================
SELECT 'Employees' AS Metric, COUNT(*) AS Cnt FROM dbo.Employees
UNION ALL SELECT 'EmployeeContracts', COUNT(*) FROM dbo.EmployeeContracts
UNION ALL SELECT 'Holidays', COUNT(*) FROM dbo.Holidays
UNION ALL SELECT 'ShiftTemplates', COUNT(*) FROM dbo.ShiftTemplates
UNION ALL SELECT 'ShiftScheduleWeeks', COUNT(*) FROM dbo.ShiftScheduleWeeks
UNION ALL SELECT 'ShiftAssignments', COUNT(*) FROM dbo.ShiftAssignments
UNION ALL SELECT 'AttendancePeriods', COUNT(*) FROM dbo.AttendancePeriods
UNION ALL SELECT 'Attendances', COUNT(*) FROM dbo.Attendances
UNION ALL SELECT 'AttendanceCorrectionRequests', COUNT(*) FROM dbo.AttendanceCorrectionRequests
UNION ALL SELECT 'AttendanceUnlockLogs', COUNT(*) FROM dbo.AttendanceUnlockLogs
UNION ALL SELECT 'EmployeeAnnualLeaves', COUNT(*) FROM dbo.EmployeeAnnualLeaves
UNION ALL SELECT 'EmployeeLeaves', COUNT(*) FROM dbo.EmployeeLeaves
UNION ALL SELECT 'EmployeeOvertimes', COUNT(*) FROM dbo.EmployeeOvertimes
UNION ALL SELECT 'SalaryAdvances', COUNT(*) FROM dbo.SalaryAdvances
UNION ALL SELECT 'PayrollPeriods', COUNT(*) FROM dbo.PayrollPeriods
UNION ALL SELECT 'PayrollSlips', COUNT(*) FROM dbo.PayrollSlips;

SELECT ContractType, [Status], COUNT(*) AS Cnt FROM dbo.Employees GROUP BY ContractType, [Status] ORDER BY ContractType, [Status];
SELECT [Status], COUNT(*) AS Cnt FROM dbo.EmployeeContracts GROUP BY [Status] ORDER BY [Status];
SELECT [Status], COUNT(*) AS Cnt FROM dbo.Attendances GROUP BY [Status] ORDER BY [Status];
SELECT LeaveType, ApprovalStatus, COUNT(*) AS Cnt FROM dbo.EmployeeLeaves GROUP BY LeaveType, ApprovalStatus ORDER BY LeaveType, ApprovalStatus;
SELECT OTType, ApprovalStatus, COUNT(*) AS Cnt FROM dbo.EmployeeOvertimes GROUP BY OTType, ApprovalStatus ORDER BY OTType, ApprovalStatus;
SELECT [Status], COUNT(*) AS Cnt FROM dbo.SalaryAdvances GROUP BY [Status] ORDER BY [Status];
SELECT [Status], IsLocked, COUNT(*) AS Periods, SUM(TotalNetPay) AS SumNetPay FROM dbo.PayrollPeriods GROUP BY [Status], IsLocked ORDER BY [Status];
GO
