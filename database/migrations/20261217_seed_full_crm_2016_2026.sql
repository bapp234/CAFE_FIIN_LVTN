-- =============================================================================
-- Migration : 20261217_seed_full_crm_2016_2026.sql
-- Purpose   : Nạp dữ liệu khách hàng & CRM đầy đủ 10 năm (08/2016 -> 12/2026)
--             bao phủ toàn bộ bảng, cột, ràng buộc CHECK/FK/UNIQUE/Trigger và
--             tất cả kịch bản lọc/báo cáo của module CRM mà KHÔNG làm sai lệch
--             doanh thu/P&L lịch sử của ERP:
--             1. 361 Khách hàng (khachhang demo + kh_fiin_001..360) rải đều cả
--                125 tháng (08/2016 -> 12/2026), đủ 4 hạng (VIP/Gold/Silver/Standard),
--                đủ 4 tệp (high_spend/loyal/regular/new), đủ 10 tỉnh/thành khớp
--                dbo.Provinces.Name, đủ giới tính, ngày sinh, ghi chú.
--             2. ~541 CustomerAddresses (Nhà riêng mặc định + Văn phòng).
--             3. Phân bổ lại Orders.CustomerId giữ nguyên 100% doanh thu ERP +
--                12 đơn vận hành ngày 17/12/2026 phủ đủ mọi OrderStatus & PaymentStatus.
--             4. OrderDeliveries cho toàn bộ đơn OnlineDelivery + PaymentTransactions
--                cho toàn bộ đơn đã thanh toán/hoàn tiền (Cash & VietQR).
--             5. 5 LoyaltyRules đủ 4 loại (earn/combo/holiday/redeem) + LoyaltySettings.
--             6. 16 Vouchers (2016-2027) + ~720 CustomerVouchers (Used/Available/Expired).
--             7. ~2.400+ CustomerPointTransactions (Earn/Redeem/Adjust/Expire) khớp
--                tuyệt đối số dư BalanceAfter -> Customers.LoyaltyPoints.
--             8. ~480 CustomerReviews (2016-2026, đủ 1-5 sao, có/chưa phản hồi, ẩn/hiện,
--                cả đánh giá món thật & đánh giá chung ProductId IS NULL).
--             9. ~280 CustomerAuditLogs (2016-2026, đủ ProfileUpdate/AddressUpdate/PasswordChange).
--            10. 24 CartItems (Giỏ hàng bỏ quên 12/2026).
-- Idempotent: YES
-- =============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @AdminUserId INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin' ORDER BY UserId), 1);
DECLARE @CustomerRoleId INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Customer'), 10);
DECLARE @PwdHash VARCHAR(255) = ISNULL(
    (SELECT TOP 1 PasswordHash FROM dbo.Users WHERE Username = 'kh_fiin_001'),
    '$2a$11$xEqkc7iqxJsFvWFeXhgtEuRWodCADMAJrYlEbK/puuami4Iv8BfN.'
);

BEGIN TRY
    BEGIN TRANSACTION;

    -- Tạm tắt các trigger auto-audit / auto-sync trong lúc backfill lịch sử 10 năm
    -- (bắt buộc bật lại đầy đủ ở cuối transaction và trong CATCH)
    DISABLE TRIGGER dbo.trg_Customers_AuditChanges ON dbo.Customers;
    DISABLE TRIGGER dbo.trg_Users_AuditCustomerChanges ON dbo.Users;
    DISABLE TRIGGER dbo.trg_Customers_AutoSyncTierAndTimestamp ON dbo.Customers;
    DISABLE TRIGGER dbo.trg_Customers_GenerateCustomerCode ON dbo.Customers;
    DISABLE TRIGGER dbo.trg_CustomerAddresses_MaintainDefault ON dbo.CustomerAddresses;
    DISABLE TRIGGER dbo.trg_CustomerPointTransactions_SyncBalance ON dbo.CustomerPointTransactions;
    DISABLE TRIGGER dbo.trg_CustomerVouchers_SyncVoucherUsage ON dbo.CustomerVouchers;

    -- =========================================================================
    -- PHẦN 1: CHUẨN HÓA & TẠO ĐỦ 361 TÀI KHOẢN KHÁCH HÀNG (08/2016 -> 12/2026)
    -- =========================================================================
    -- 1.1 Đảm bảo tài khoản demo storefront 'khachhang' (UserId=111) có hồ sơ Customers
    IF EXISTS (SELECT 1 FROM dbo.Users WHERE Username = 'khachhang')
    BEGIN
        DECLARE @DemoUserId INT = (SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'khachhang');
        UPDATE dbo.Users
        SET CreatedAt = '2020-05-12 08:30:00',
            IsActive = 1,
            IsEmailVerified = 1,
            EmailVerifiedAt = '2020-05-12 08:35:00'
        WHERE UserId = @DemoUserId;

        IF NOT EXISTS (SELECT 1 FROM dbo.UserRoles WHERE UserId = @DemoUserId AND RoleId = @CustomerRoleId)
            INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@DemoUserId, @CustomerRoleId);

        IF NOT EXISTS (SELECT 1 FROM dbo.Customers WHERE UserId = @DemoUserId)
        BEGIN
            INSERT INTO dbo.Customers (UserId, DefaultAddress, CreatedAt, MembershipTier, LoyaltyPoints, TotalOrders, TotalSpent, DateOfBirth, Gender, Notes, UpdatedAt)
            VALUES (
                @DemoUserId,
                N'84 Lý Tự Trọng, Phường Bến Thành, Quận 1, Thành phố Hồ Chí Minh',
                '2020-05-12 08:30:00',
                'Standard', 0, 0, 0, '1996-08-18', N'Nam',
                N'Tài khoản khách hàng thân thiết dùng thử đặt món trực tuyến',
                '2026-12-16 10:00:00'
            );
        END
    END;

    -- 1.2 Bảng danh mục họ/đệm/tên và 10 Tỉnh/Thành khớp 100% dbo.Provinces.Name
    DECLARE @Surnames TABLE (Idx INT PRIMARY KEY, Val NVARCHAR(30));
    INSERT INTO @Surnames VALUES
    (0,N'Nguyễn'),(1,N'Trần'),(2,N'Lê'),(3,N'Phạm'),(4,N'Hoàng'),
    (5,N'Huỳnh'),(6,N'Phan'),(7,N'Vũ'),(8,N'Võ'),(9,N'Đặng'),
    (10,N'Bùi'),(11,N'Đỗ'),(12,N'Hồ'),(13,N'Ngô'),(14,N'Dương'),
    (15,N'Lý'),(16,N'Đinh'),(17,N'Trịnh'),(18,N'Đoàn'),(19,N'Lâm');

    DECLARE @MiddleNames TABLE (Idx INT PRIMARY KEY, Gender NVARCHAR(10), Val NVARCHAR(30));
    INSERT INTO @MiddleNames VALUES
    (0,N'Nam',N'Minh'),(1,N'Nữ',N'Thị'),(2,N'Nam',N'Quốc'),(3,N'Nữ',N'Ngọc'),
    (4,N'Nam',N'Thanh'),(5,N'Nữ',N'Hoài'),(6,N'Nam',N'Gia'),(7,N'Nữ',N'Phương'),
    (8,N'Nam',N'Hoàng'),(9,N'Nữ',N'Thảo'),(10,N'Nam',N'Đức'),(11,N'Nữ',N'Khánh'),
    (12,N'Nam',N'Anh'),(13,N'Nữ',N'Mỹ'),(14,N'Nam',N'Hữu'),(15,N'Khác',N'Nhật');

    DECLARE @GivenNames TABLE (Idx INT PRIMARY KEY, Val NVARCHAR(30));
    INSERT INTO @GivenNames VALUES
    (0,N'An'),(1,N'Bình'),(2,N'Châu'),(3,N'Duy'),(4,N'Hân'),
    (5,N'Hùng'),(6,N'Hương'),(7,N'Khoa'),(8,N'Khôi'),(9,N'Lan'),
    (10,N'Linh'),(11,N'Long'),(12,N'Mai'),(13,N'Nam'),(14,N'Nga'),
    (15,N'Ngân'),(16,N'Nhi'),(17,N'Phúc'),(18,N'Quân'),(19,N'Tâm'),
    (20,N'Thảo'),(21,N'Trang'),(22,N'Tuấn'),(23,N'Vy');

    DECLARE @ProvincePool TABLE (
        Slot INT PRIMARY KEY,
        ProvinceName NVARCHAR(120),
        District NVARCHAR(120),
        Street NVARCHAR(120)
    );
    INSERT INTO @ProvincePool VALUES
    (0,  N'Thành phố Hồ Chí Minh', N'Phường Bến Nghé, Quận 1',           N'Đường Đồng Khởi'),
    (1,  N'Thành phố Hồ Chí Minh', N'Phường Võ Thị Sáu, Quận 3',         N'Đường Võ Văn Tần'),
    (2,  N'Thành phố Hồ Chí Minh', N'Phường 2, Quận Phú Nhuận',          N'Đường Phan Xích Long'),
    (3,  N'Thành phố Hồ Chí Minh', N'Phường 25, Quận Bình Thạnh',        N'Đường Điện Biên Phủ'),
    (4,  N'Thành phố Hồ Chí Minh', N'Phường Linh Trung, TP. Thủ Đức',    N'Đường Võ Văn Ngân'),
    (5,  N'Thành phố Hồ Chí Minh', N'Phường Tân Phong, Quận 7',          N'Đường Nguyễn Văn Linh'),
    (6,  N'Thành phố Hồ Chí Minh', N'Phường 12, Quận Tân Bình',          N'Đường Cộng Hòa'),
    (7,  N'Thành phố Hồ Chí Minh', N'Phường 14, Quận 10',                N'Đường Ba Tháng Hai'),
    (8,  N'Thành phố Hồ Chí Minh', N'Phường 7, Quận 5',                  N'Đường Trần Hưng Đạo'),
    (9,  N'Thành phố Hồ Chí Minh', N'Phường 11, Quận Gò Vấp',            N'Đường Quang Trung'),
    (10, N'Thành phố Hồ Chí Minh', N'Phường 6, Quận 4',                  N'Đường Hoàng Diệu'),
    (11, N'Thành phố Hồ Chí Minh', N'Phường Thảo Điền, TP. Thủ Đức',     N'Đường Xuân Thủy'),
    (12, N'Tỉnh Bình Dương',       N'Phường Phú Cường, TP. Thủ Dầu Một', N'Đại lộ Bình Dương'),
    (13, N'Tỉnh Bình Dương',       N'Phường Dĩ An, TP. Dĩ An',           N'Đường Nguyễn An Ninh'),
    (14, N'Tỉnh Đồng Nai',         N'Phường Tân Phong, TP. Biên Hòa',    N'Đường Đồng Khởi'),
    (15, N'Thành phố Hà Nội',      N'Phường Tràng Tiền, Quận Hoàn Kiếm', N'Phố Lý Thường Kiệt'),
    (16, N'Thành phố Đà Nẵng',     N'Phường Hải Châu 1, Quận Hải Châu',  N'Đường Bạch Đằng'),
    (17, N'Thành phố Cần Thơ',     N'Phường Tân An, Quận Ninh Kiều',     N'Đường Hai Bà Trưng'),
    (18, N'Tỉnh Bà Rịa - Vũng Tàu',N'Phường 1, TP. Vũng Tàu',            N'Đường Hạ Long'),
    (19, N'Tỉnh Long An',          N'Phường 2, TP. Tân An',              N'Đường Hùng Vương'),
    (20, N'Tỉnh Lâm Đồng',         N'Phường 1, TP. Đà Lạt',              N'Đường Nguyễn Chí Thanh'),
    (21, N'Tỉnh Khánh Hòa',        N'Phường Lộc Thọ, TP. Nha Trang',     N'Đường Trần Phú');

    -- 1.3 Tạo đủ 360 tài khoản kh_fiin_001 .. kh_fiin_360 (giữ nguyên 001..060, thêm 061..360)
    -- Phân bổ ngày gia nhập trên toàn bộ 125 tháng (08/2016 -> 12/2026) với đường cong tăng trưởng thực tế
    ;WITH Nums AS (
        SELECT TOP 360 ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n
        FROM sys.all_objects a CROSS JOIN sys.all_objects b
    ),
    SeedUsers AS (
        SELECT
            n,
            CONCAT('kh_fiin_', RIGHT('000' + CAST(n AS VARCHAR(10)), 3)) AS Username,
            CONCAT(s.Val, N' ', m.Val, N' ', g.Val) AS FullName,
            CASE (n % 4)
                WHEN 0 THEN CONCAT('090', RIGHT('0000000' + CAST(1000000 + n * 17389 AS VARCHAR(10)), 7))
                WHEN 1 THEN CONCAT('091', RIGHT('0000000' + CAST(2000000 + n * 19421 AS VARCHAR(10)), 7))
                WHEN 2 THEN CONCAT('088', RIGHT('0000000' + CAST(3000000 + n * 15817 AS VARCHAR(10)), 7))
                ELSE        CONCAT('039', RIGHT('0000000' + CAST(4000000 + n * 13691 AS VARCHAR(10)), 7))
            END AS PhoneNumber,
            CONCAT('kh_fiin_', RIGHT('000' + CAST(n AS VARCHAR(10)), 3),
                   CASE WHEN n % 3 = 0 THEN '@fiin.vn' ELSE '@gmail.com' END) AS Email,
            -- Ánh xạ 360 khách vào 125 tháng (0 = 2016-08 ... 124 = 2026-12):
            -- 125 khách đầu đảm bảo MỖI THÁNG 0..124 đều có ít nhất 1 khách; 235 khách sau tăng dần theo thời gian
            DATEADD(
                MINUTE,
                480 + ((n * 53) % 720),
                DATEADD(
                    DAY,
                    (n * 7) % 27,
                    DATEADD(
                        MONTH,
                        CASE
                            WHEN n <= 125 THEN n - 1
                            ELSE CAST(FLOOR(POWER(CAST(n - 125 AS FLOAT) / 235.0, 0.72) * 124.99) AS INT)
                        END,
                        CAST('2016-08-01' AS DATETIME2(0))
                    )
                )
            ) AS JoinedAt,
            CASE WHEN n % 37 = 0 THEN 0 ELSE 1 END AS IsActive,
            CASE WHEN n % 5 = 0 THEN 0 ELSE 1 END AS IsEmailVerified,
            DATEADD(DAY, (n * 197) % 12000, CAST('1973-01-15' AS DATE)) AS DateOfBirth,
            m.Gender,
            CONCAT(
                CAST(12 + ((n * 13) % 380) AS NVARCHAR(10)), N' ',
                pp.Street, N', ', pp.District, N', ', pp.ProvinceName
            ) AS DefaultAddress,
            CASE (n % 9)
                WHEN 0 THEN N'Khách quen buổi sáng, thích cà phê phin ít đường'
                WHEN 1 THEN N'Thường đặt giao văn phòng giờ nghỉ trưa'
                WHEN 2 THEN N'Ưa chuộng trà trái cây ít đá và bánh flan'
                WHEN 3 THEN N'Thành viên từ giai đoạn mở rộng chi nhánh'
                WHEN 4 THEN N'Thích nhận ưu đãi qua email dịp sinh nhật'
                WHEN 5 THEN N'Không dùng ống hút nhựa khi mang về'
                ELSE NULL
            END AS Notes
        FROM Nums
        JOIN @Surnames s ON s.Idx = (n * 7) % 20
        JOIN @MiddleNames m ON m.Idx = (n * 3) % 16
        JOIN @GivenNames g ON g.Idx = (n * 11) % 24
        JOIN @ProvincePool pp ON pp.Slot = (n * 5) % 22
    )
    SELECT * INTO #SeedUsers FROM SeedUsers;

    -- Clamping JoinedAt: khách đầu tiên (n=1) gia nhập đúng 2016-08-01 07:00:00 trước đơn đầu tiên (08:47)
    -- và không vượt quá 2026-12-14 09:30:00
    UPDATE #SeedUsers SET JoinedAt = '2016-08-01 07:00:00' WHERE n = 1;
    UPDATE #SeedUsers
    SET JoinedAt = '2026-12-14 09:30:00'
    WHERE JoinedAt > '2026-12-15 20:00:00';

    -- Insert các User chưa tồn tại (061..360)
    INSERT INTO dbo.Users (Username, PasswordHash, PasswordSalt, FullName, PhoneNumber, Email, IsActive, CreatedAt, MustChangePassword, IsEmailVerified, EmailVerifiedAt)
    SELECT
        su.Username, @PwdHash, NULL, su.FullName, su.PhoneNumber, su.Email,
        su.IsActive, su.JoinedAt, 0, su.IsEmailVerified,
        CASE WHEN su.IsEmailVerified = 1 THEN DATEADD(MINUTE, 5, su.JoinedAt) ELSE NULL END
    FROM #SeedUsers su
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Users u WHERE u.Username = su.Username);

    -- Cập nhật CreatedAt, IsEmailVerified cho toàn bộ kh_fiin_001..360 cho chuẩn 10 năm
    UPDATE u
    SET u.CreatedAt = su.JoinedAt,
        u.IsActive = su.IsActive,
        u.IsEmailVerified = su.IsEmailVerified,
        u.EmailVerifiedAt = CASE WHEN su.IsEmailVerified = 1 THEN DATEADD(MINUTE, 5, su.JoinedAt) ELSE NULL END
    FROM dbo.Users u
    JOIN #SeedUsers su ON su.Username = u.Username;

    -- Gán Role Customer (10) cho toàn bộ user mới
    INSERT INTO dbo.UserRoles (UserId, RoleId)
    SELECT u.UserId, @CustomerRoleId
    FROM dbo.Users u
    JOIN #SeedUsers su ON su.Username = u.Username
    WHERE NOT EXISTS (SELECT 1 FROM dbo.UserRoles ur WHERE ur.UserId = u.UserId AND ur.RoleId = @CustomerRoleId);

    -- Insert Customers cho user chưa có bản ghi Customers
    INSERT INTO dbo.Customers (UserId, DefaultAddress, CreatedAt, MembershipTier, LoyaltyPoints, TotalOrders, TotalSpent, DateOfBirth, Gender, Notes, UpdatedAt)
    SELECT
        u.UserId, su.DefaultAddress, su.JoinedAt,
        'Standard', 0, 0, 0, su.DateOfBirth, su.Gender, su.Notes, su.JoinedAt
    FROM #SeedUsers su
    JOIN dbo.Users u ON u.Username = su.Username
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Customers c WHERE c.UserId = u.UserId);

    -- Cập nhật chuẩn DefaultAddress (chứa đúng tên Tỉnh/Thành trong dbo.Provinces), DateOfBirth, Gender, Notes, CreatedAt cho 001..360
    UPDATE c
    SET c.DefaultAddress = su.DefaultAddress,
        c.CreatedAt      = su.JoinedAt,
        c.DateOfBirth    = su.DateOfBirth,
        c.Gender         = su.Gender,
        c.Notes          = su.Notes,
        c.UpdatedAt      = su.JoinedAt
    FROM dbo.Customers c
    JOIN dbo.Users u ON u.UserId = c.UserId
    JOIN #SeedUsers su ON su.Username = u.Username;

    -- =========================================================================
    -- PHẦN 2: SỔ ĐỊA CHỈ KHÁCH HÀNG (dbo.CustomerAddresses) ~ 541 BẢN GHI
    -- =========================================================================
    DELETE FROM dbo.CustomerAddresses;

    -- 2.1 Mỗi khách hàng có 1 địa chỉ mặc định (Nhà riêng) khớp DefaultAddress
    INSERT INTO dbo.CustomerAddresses (CustomerId, Label, ReceiverName, ReceiverPhone, FullAddress, IsDefault, CreatedAt, UpdatedAt)
    SELECT
        c.CustomerId,
        N'Nhà riêng',
        u.FullName,
        ISNULL(u.PhoneNumber, '0901234567'),
        ISNULL(c.DefaultAddress, N'84 Lý Tự Trọng, Phường Bến Thành, Quận 1, Thành phố Hồ Chí Minh'),
        1,
        c.CreatedAt,
        c.CreatedAt
    FROM dbo.Customers c
    JOIN dbo.Users u ON u.UserId = c.UserId;

    -- 2.2 ~50% khách hàng có thêm địa chỉ thứ 2 (Văn phòng / Cơ quan)
    INSERT INTO dbo.CustomerAddresses (CustomerId, Label, ReceiverName, ReceiverPhone, FullAddress, IsDefault, CreatedAt, UpdatedAt)
    SELECT
        c.CustomerId,
        CASE WHEN c.CustomerId % 4 = 0 THEN N'Nhà người thân' ELSE N'Văn phòng' END,
        u.FullName,
        ISNULL(u.PhoneNumber, '0901234567'),
        CONCAT(
            N'Tầng ', CAST(2 + (c.CustomerId % 14) AS NVARCHAR(10)), N', Tòa nhà Fiin Tower, ',
            CAST(20 + (c.CustomerId * 7) % 240 AS NVARCHAR(10)), N' ',
            pp.Street, N', ', pp.District, N', ', pp.ProvinceName
        ),
        0,
        DATEADD(DAY, 15, c.CreatedAt),
        DATEADD(DAY, 15, c.CreatedAt)
    FROM dbo.Customers c
    JOIN dbo.Users u ON u.UserId = c.UserId
    JOIN @ProvincePool pp ON pp.Slot = (c.CustomerId * 3) % 12
    WHERE c.CustomerId % 2 = 0;

    -- =========================================================================
    -- PHẦN 3: PHÂN BỔ LẠI Orders.CustomerId THEO COHORT THỰC TẾ (GIỮ 100% DOANH THU ERP)
    --         Đảm bảo đủ 4 Hạng (VIP/Gold/Silver/Standard) & 4 Tệp (high_spend/loyal/regular/new)
    --         và 100% đơn có CreatedAt >= Customers.CreatedAt
    -- =========================================================================
    -- Xóa 12 đơn live cũ của lần chạy trước (nếu có) để idempotent
    DELETE pt FROM dbo.PaymentTransactions pt
    JOIN dbo.Orders o ON o.OrderId = pt.OrderId
    WHERE o.OrderCode LIKE 'ORD-CRM-LIVE-%';

    DELETE od FROM dbo.OrderDeliveries od
    JOIN dbo.Orders o ON o.OrderId = od.OrderId
    WHERE o.OrderCode LIKE 'ORD-CRM-LIVE-%';

    DELETE oi FROM dbo.OrderItems oi
    JOIN dbo.Orders o ON o.OrderId = oi.OrderId
    WHERE o.OrderCode LIKE 'ORD-CRM-LIVE-%';

    DELETE FROM dbo.Orders WHERE OrderCode LIKE 'ORD-CRM-LIVE-%';

    -- Phân 361 khách hàng thành 7 Cohort theo thứ tự gia nhập (người gia nhập sớm ưu tiên VIP/Gold)
    ;WITH RankedCust AS (
        SELECT
            c.CustomerId,
            u.Username,
            c.CreatedAt,
            ROW_NUMBER() OVER (
                ORDER BY
                    CASE WHEN u.Username = 'khachhang' THEN 0 ELSE 1 END,
                    c.CreatedAt ASC,
                    c.CustomerId ASC
            ) AS Rn
        FROM dbo.Customers c
        JOIN dbo.Users u ON u.UserId = c.UserId
    )
    SELECT
        CustomerId,
        Username,
        CreatedAt,
        CASE
            WHEN Username = 'khachhang' THEN 'GOLD'       -- Tài khoản demo storefront là Hạng Vàng
            WHEN Rn BETWEEN 2 AND 56    THEN 'VIP'        -- 55 Thượng Khách (>= 15 triệu)
            WHEN Rn BETWEEN 57 AND 140  THEN 'GOLD'       -- 84 Hạng Vàng + 1 demo = 85 Gold (5M - 15M)
            WHEN Rn BETWEEN 141 AND 235 THEN 'SILVER'     -- 95 Hạng Bạc (1M - 5M)
            WHEN Rn BETWEEN 236 AND 270 THEN 'STD_HIGH'   -- 35 Standard / high_spend (500k - 999k)
            WHEN Rn BETWEEN 271 AND 305 THEN 'STD_LOYAL'  -- 35 Standard / loyal (>=3 đơn, <500k)
            WHEN Rn BETWEEN 306 AND 335 THEN 'STD_REG'    -- 30 Standard / regular (1-2 đơn, <500k)
            ELSE 'STD_NEW'                                -- 26 Standard / new (0 đơn, 0đ)
        END AS Cohort
    INTO #CustCohorts
    FROM RankedCust;

    -- Đánh số trong từng Cohort
    ALTER TABLE #CustCohorts ADD CohortSeq INT NULL;
    ;WITH C AS (
        SELECT CustomerId, ROW_NUMBER() OVER (PARTITION BY Cohort ORDER BY CreatedAt ASC, CustomerId ASC) AS Seq
        FROM #CustCohorts
    )
    UPDATE cc SET CohortSeq = c.Seq
    FROM #CustCohorts cc JOIN C ON C.CustomerId = cc.CustomerId;

    -- Tạo bảng tạm gom tất cả đơn hàng đã gắn khách (Completed) chia theo 2 nhóm giá trị:
    -- Nhóm Small (<= 115k) dùng cho STD_LOYAL và STD_REG; Nhóm Normal còn lại chia cho STD_HIGH, SILVER, GOLD, VIP
    SELECT
        o.OrderId,
        o.CreatedAt,
        o.TotalAmount,
        CASE WHEN o.TotalAmount <= 115000 THEN 1 ELSE 0 END AS IsSmall,
        CAST(NULL AS INT) AS NewCustomerId
    INTO #CustOrders
    FROM dbo.Orders o
    WHERE o.CustomerId IS NOT NULL
      AND o.OrderStatus = 'Completed';

    -- 3.1 Gán cho 35 STD_LOYAL: mỗi khách 3-4 đơn nhỏ (<= 115k) -> TotalOrders = 3..4, TotalSpent < 460k -> Segment 'loyal'
    ;WITH SmallPool AS (
        SELECT OrderId, ROW_NUMBER() OVER (ORDER BY CreatedAt DESC, OrderId DESC) AS rn
        FROM #CustOrders
        WHERE IsSmall = 1 AND NewCustomerId IS NULL
    )
    UPDATE co
    SET co.NewCustomerId = cc.CustomerId
    FROM #CustOrders co
    JOIN SmallPool sp ON sp.OrderId = co.OrderId
    JOIN #CustCohorts cc ON cc.Cohort = 'STD_LOYAL' AND cc.CohortSeq = ((sp.rn - 1) % 35) + 1
    WHERE sp.rn <= 125; -- 35 khách x 3..4 đơn = 125 đơn

    -- 3.2 Gán cho 30 STD_REG: mỗi khách 1-2 đơn nhỏ (<= 115k) -> TotalOrders = 1..2, TotalSpent < 230k -> Segment 'regular'
    ;WITH RegPool AS (
        SELECT OrderId, ROW_NUMBER() OVER (ORDER BY CreatedAt DESC, OrderId DESC) AS rn
        FROM #CustOrders
        WHERE IsSmall = 1 AND NewCustomerId IS NULL
    )
    UPDATE co
    SET co.NewCustomerId = cc.CustomerId
    FROM #CustOrders co
    JOIN RegPool rp ON rp.OrderId = co.OrderId
    JOIN #CustCohorts cc ON cc.Cohort = 'STD_REG' AND cc.CohortSeq = ((rp.rn - 1) % 30) + 1
    WHERE rp.rn <= 45; -- 30 khách x 1..2 đơn = 45 đơn

    -- 3.3 Gán cho 35 STD_HIGH: mỗi khách 3 đơn tầm 180k-280k -> TotalSpent ~600k-850k -> Standard / high_spend
    ;WITH StdHighPool AS (
        SELECT OrderId, ROW_NUMBER() OVER (ORDER BY CreatedAt DESC, OrderId DESC) AS rn
        FROM #CustOrders
        WHERE NewCustomerId IS NULL AND TotalAmount BETWEEN 170000 AND 280000
    )
    UPDATE co
    SET co.NewCustomerId = cc.CustomerId
    FROM #CustOrders co
    JOIN StdHighPool hp ON hp.OrderId = co.OrderId
    JOIN #CustCohorts cc ON cc.Cohort = 'STD_HIGH' AND cc.CohortSeq = ((hp.rn - 1) % 35) + 1
    WHERE hp.rn <= 105; -- 35 khách x 3 đơn = 105 đơn

    -- 3.4 Gán cho 95 SILVER: mỗi khách 8..16 đơn (TB ~220k -> 1.8M..3.8M -> Silver)
    ;WITH SilverPool AS (
        SELECT OrderId, ROW_NUMBER() OVER (ORDER BY CreatedAt DESC, OrderId DESC) AS rn
        FROM #CustOrders
        WHERE NewCustomerId IS NULL AND TotalAmount BETWEEN 130000 AND 290000
    )
    UPDATE co
    SET co.NewCustomerId = cc.CustomerId
    FROM #CustOrders co
    JOIN SilverPool sp ON sp.OrderId = co.OrderId
    JOIN #CustCohorts cc ON cc.Cohort = 'SILVER' AND cc.CohortSeq = ((sp.rn - 1) % 95) + 1
    WHERE sp.rn <= 1140; -- 95 khách x 12 đơn = 1,140 đơn

    -- 3.5 Gán cho 85 GOLD (gồm 'khachhang'): mỗi khách 34..42 đơn (TB ~230k -> 7.5M..10.5M -> Gold)
    ;WITH GoldPool AS (
        SELECT OrderId, ROW_NUMBER() OVER (ORDER BY CreatedAt DESC, OrderId DESC) AS rn
        FROM #CustOrders
        WHERE NewCustomerId IS NULL AND TotalAmount BETWEEN 140000 AND 320000
    )
    UPDATE co
    SET co.NewCustomerId = cc.CustomerId
    FROM #CustOrders co
    JOIN GoldPool gp ON gp.OrderId = co.OrderId
    JOIN #CustCohorts cc ON cc.Cohort = 'GOLD' AND cc.CohortSeq = ((gp.rn - 1) % 85) + 1
    WHERE gp.rn <= 3230; -- 85 khách x 38 đơn = 3,230 đơn

    -- 3.6 Tất cả đơn còn lại (~14,376 đơn) gán cho 55 VIP NHƯNG CHỈ chọn trong nhóm VIP
    --     đã gia nhập trước thời điểm đơn hàng (v.CreatedAt <= co.CreatedAt) -> giữ nguyên
    --     100% phân bổ tháng gia nhập 08/2016 -> 12/2026, tuyệt đối không time-travel!
    UPDATE co
    SET co.NewCustomerId = picked.CustomerId
    FROM #CustOrders co
    CROSS APPLY (
        SELECT COUNT(*) AS EligibleCnt
        FROM #CustCohorts v
        WHERE v.Cohort = 'VIP'
          AND v.CreatedAt <= co.CreatedAt
    ) elig
    CROSS APPLY (
        SELECT TOP 1 v2.CustomerId
        FROM #CustCohorts v2
        WHERE v2.Cohort = 'VIP'
          AND v2.CohortSeq = CASE
                WHEN elig.EligibleCnt <= 1 THEN 1
                ELSE (ABS(CHECKSUM(co.OrderId)) % elig.EligibleCnt) + 1
              END
    ) picked
    WHERE co.NewCustomerId IS NULL;

    -- Áp NewCustomerId vào dbo.Orders
    UPDATE o
    SET o.CustomerId = co.NewCustomerId
    FROM dbo.Orders o
    JOIN #CustOrders co ON co.OrderId = o.OrderId
    WHERE co.NewCustomerId IS NOT NULL;

    -- Đảm bảo KHÔNG CÓ khách hàng nào có đơn sớm hơn ngày gia nhập (chỉ áp cho vài trường hợp biên 2025-2026)
    ;WITH EarliestOrder AS (
        SELECT CustomerId, MIN(CreatedAt) AS FirstOrderAt
        FROM dbo.Orders
        WHERE CustomerId IS NOT NULL
        GROUP BY CustomerId
    )
    UPDATE c
    SET c.CreatedAt = CASE
            WHEN DATEADD(HOUR, -2, eo.FirstOrderAt) < '2016-08-01 07:00:00' THEN '2016-08-01 07:00:00'
            ELSE DATEADD(HOUR, -2, eo.FirstOrderAt)
        END
    FROM dbo.Customers c
    JOIN EarliestOrder eo ON eo.CustomerId = c.CustomerId
    WHERE c.CreatedAt > eo.FirstOrderAt;

    UPDATE u
    SET u.CreatedAt = c.CreatedAt
    FROM dbo.Users u
    JOIN dbo.Customers c ON c.UserId = u.UserId
    WHERE u.CreatedAt <> c.CreatedAt;

    UPDATE ca
    SET ca.CreatedAt = c.CreatedAt,
        ca.UpdatedAt = c.CreatedAt
    FROM dbo.CustomerAddresses ca
    JOIN dbo.Customers c ON c.CustomerId = ca.CustomerId
    WHERE ca.IsDefault = 1 AND ca.CreatedAt > c.CreatedAt;

    -- 3.7 Đồng bộ 100% chính xác TotalOrders, TotalSpent, MembershipTier trên dbo.Customers từ dbo.Orders
    ;WITH CustStats AS (
        SELECT
            CustomerId,
            COUNT(*) AS OrdCnt,
            ISNULL(SUM(TotalAmount), 0) AS SpentSum,
            MAX(CreatedAt) AS LastOrderAt
        FROM dbo.Orders
        WHERE CustomerId IS NOT NULL
          AND OrderStatus = 'Completed'
        GROUP BY CustomerId
    )
    UPDATE c
    SET c.TotalOrders    = ISNULL(cs.OrdCnt, 0),
        c.TotalSpent     = ISNULL(cs.SpentSum, 0),
        c.MembershipTier = dbo.fn_CUST_ResolveMembershipTier(ISNULL(cs.SpentSum, 0)),
        c.UpdatedAt      = ISNULL(cs.LastOrderAt, c.CreatedAt)
    FROM dbo.Customers c
    LEFT JOIN CustStats cs ON cs.CustomerId = c.CustomerId;

    -- Đồng bộ lại DefaultAddress và CustomerCode theo đúng công thức trigger
    UPDATE c
    SET c.DefaultAddress = ISNULL((
            SELECT TOP 1 ca.FullAddress
            FROM dbo.CustomerAddresses ca
            WHERE ca.CustomerId = c.CustomerId
            ORDER BY ca.IsDefault DESC, ca.AddressId ASC
        ), c.DefaultAddress)
    FROM dbo.Customers c;

    UPDATE c
    SET c.CustomerCode =
        'KH'
        + CASE c.MembershipTier
            WHEN 'Silver' THEN 'SL'
            WHEN 'Gold'   THEN 'GD'
            WHEN 'VIP'    THEN 'VP'
            ELSE 'ST'
          END
        + ISNULL((
            SELECT TOP 1 RIGHT('00' + p.ProvinceId, 2)
            FROM dbo.Provinces p
            WHERE c.DefaultAddress LIKE N'%' + p.Name + N'%'
            ORDER BY LEN(p.Name) DESC
          ), '00')
        + CASE
            WHEN c.CustomerId < 10 THEN RIGHT('00' + CAST(c.CustomerId AS VARCHAR(10)), 2)
            ELSE CAST(c.CustomerId AS VARCHAR(10))
          END
    FROM dbo.Customers c;

    -- =========================================================================
    -- PHẦN 4: 12 ĐƠN VẬN HÀNH TRỰC TIẾP NGÀY 17/12/2026 (PHỦ ĐỦ MỌI TRẠNG THÁI CRM)
    -- =========================================================================
    DECLARE @SampleVar1 INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.CategoryId = 1 AND pv.IsActive = 1 ORDER BY pv.VariantId);
    DECLARE @SampleVar2 INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.CategoryId = 5 AND pv.IsActive = 1 ORDER BY pv.VariantId);
    DECLARE @Var1Name NVARCHAR(200) = (SELECT TOP 1 p.ProductName FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE pv.VariantId = @SampleVar1);
    DECLARE @Var1Size NVARCHAR(50)  = (SELECT TOP 1 SizeName FROM dbo.ProductVariants WHERE VariantId = @SampleVar1);
    DECLARE @Var1Price DECIMAL(18,2)= (SELECT TOP 1 BasePrice FROM dbo.ProductVariants WHERE VariantId = @SampleVar1);
    DECLARE @Var2Name NVARCHAR(200) = (SELECT TOP 1 p.ProductName FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE pv.VariantId = @SampleVar2);
    DECLARE @Var2Size NVARCHAR(50)  = (SELECT TOP 1 SizeName FROM dbo.ProductVariants WHERE VariantId = @SampleVar2);
    DECLARE @Var2Price DECIMAL(18,2)= (SELECT TOP 1 BasePrice FROM dbo.ProductVariants WHERE VariantId = @SampleVar2);

    DECLARE @DemoCustId INT = (SELECT TOP 1 c.CustomerId FROM dbo.Customers c JOIN dbo.Users u ON u.UserId = c.UserId WHERE u.Username = 'khachhang');

    DECLARE @LiveOrders TABLE (
        Idx           INT PRIMARY KEY,
        OrderCode     VARCHAR(30),
        OrderType     VARCHAR(20),
        CustomerId    INT,
        BranchId      INT,
        OrderStatus   VARCHAR(30),
        PaymentStatus VARCHAR(30),
        SubTotal      DECIMAL(18,2),
        DiscountAmt   DECIMAL(18,2),
        ShippingFee   DECIMAL(18,2),
        TotalAmount   DECIMAL(18,2),
        VoucherCode   VARCHAR(50),
        PointsUsed    INT,
        CancelReason  NVARCHAR(300),
        CreatedAt     DATETIME2(0)
    );

    INSERT INTO @LiveOrders VALUES
    (1,  'ORD-CRM-LIVE-001', 'OnlineDelivery', ISNULL(@DemoCustId, 1), 1, 'Pending',    'Unpaid',            95000,  10000, 15000, 100000, 'COMBOSANG',  0,  NULL,                                          '2026-12-17 08:15:00'),
    (2,  'ORD-CRM-LIVE-002', 'OnlineDelivery', 2,                      2, 'Pending',    'Paid',              145000, 21750, 0,     123250, 'FIIN10NAM',  0,  NULL,                                          '2026-12-17 08:30:00'),
    (3,  'ORD-CRM-LIVE-003', 'OnlinePickUp',   3,                      1, 'Confirmed',  'Paid',              88000,  10000, 0,     78000,  NULL,         10, NULL,                                          '2026-12-17 09:05:00'),
    (4,  'ORD-CRM-LIVE-004', 'OnlineDelivery', 4,                      3, 'Confirmed',  'Unpaid',            120000, 20000, 15000, 115000, 'FREESHIP25', 0,  NULL,                                          '2026-12-17 09:20:00'),
    (5,  'ORD-CRM-LIVE-005', 'InStore',        5,                      1, 'Processing', 'Paid',              110000, 0,     0,     110000, NULL,         0,  NULL,                                          '2026-12-17 09:45:00'),
    (6,  'ORD-CRM-LIVE-006', 'OnlineDelivery', 6,                      4, 'Processing', 'Paid',              165000, 16500, 15000, 163500, 'TRACHIEU20', 0,  NULL,                                          '2026-12-17 10:10:00'),
    (7,  'ORD-CRM-LIVE-007', 'OnlinePickUp',   7,                      5, 'Ready',      'Paid',              75000,  15000, 0,     60000,  'CHAOBANMOI', 0,  NULL,                                          '2026-12-17 10:35:00'),
    (8,  'ORD-CRM-LIVE-008', 'TakeAway',       NULL,                   2, 'Ready',      'Unpaid',            64000,  0,     0,     64000,  NULL,         0,  NULL,                                          '2026-12-17 10:50:00'),
    (9,  'ORD-CRM-LIVE-009', 'OnlineDelivery', 8,                      1, 'Delivering', 'Paid',              210000, 42000, 0,     168000, 'VIPFIIN35',  0,  NULL,                                          '2026-12-17 11:05:00'),
    (10, 'ORD-CRM-LIVE-010', 'OnlineDelivery', 9,                      3, 'Delivering', 'Unpaid',            130000, 10000, 15000, 135000, 'COMBOSANG',  0,  NULL,                                          '2026-12-17 11:20:00'),
    (11, 'ORD-CRM-LIVE-011', 'OnlineDelivery', 10,                     2, 'Cancelled',  'Unpaid',            90000,  0,     15000, 105000, NULL,         0,  N'Khách đổi ý đặt nhầm địa chỉ giao hàng',    '2026-12-17 11:40:00'),
    (12, 'ORD-CRM-LIVE-012', 'OnlinePickUp',   11,                     4, 'Cancelled',  'PartiallyRefunded', 155000, 15000, 0,     140000, 'CHAOBANMOI', 0,  N'Hết bánh ngọt trong đơn — hoàn phần món hủy','2026-12-17 12:00:00');

    INSERT INTO dbo.Orders (
        OrderCode, OrderType, CustomerId, CashierId, ShiftId, OrderStatus, PaymentStatus,
        SubTotal, DiscountAmount, ShippingFee, TotalAmount, CancelReason,
        CreatedAt, UpdatedAt, BranchId, VoucherCode, PointsUsed
    )
    SELECT
        OrderCode, OrderType, CustomerId, @AdminUserId, NULL, OrderStatus, PaymentStatus,
        SubTotal, DiscountAmt, ShippingFee, TotalAmount, CancelReason,
        CreatedAt, CreatedAt, BranchId, VoucherCode, PointsUsed
    FROM @LiveOrders;

    -- Gắn OrderItems thật cho 12 đơn live
    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        o.OrderId, @SampleVar1, @Var1Name, @Var1Size, @Var1Price, 2, @Var1Price * 2,
        N'Ít đá, 70% đường',
        CASE o.OrderStatus
            WHEN 'Pending' THEN 'Pending'
            WHEN 'Confirmed' THEN 'Pending'
            WHEN 'Processing' THEN 'Preparing'
            ELSE 'Completed'
        END,
        CASE WHEN o.OrderStatus IN ('Processing','Ready','Delivering') THEN 1 ELSE 0 END,
        0, 50, 70
    FROM dbo.Orders o
    WHERE o.OrderCode LIKE 'ORD-CRM-LIVE-%';

    INSERT INTO dbo.OrderItems (
        OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
        Notes, KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
    )
    SELECT
        o.OrderId, @SampleVar2, @Var2Name, @Var2Size, @Var2Price, 1, @Var2Price,
        N'Hâm nóng trước khi giao',
        CASE o.OrderStatus
            WHEN 'Pending' THEN 'Pending'
            WHEN 'Confirmed' THEN 'Pending'
            WHEN 'Processing' THEN 'Preparing'
            ELSE 'Completed'
        END,
        CASE WHEN o.OrderStatus IN ('Processing','Ready','Delivering') THEN 1 ELSE 0 END,
        0, NULL, NULL
    FROM dbo.Orders o
    WHERE o.OrderCode LIKE 'ORD-CRM-LIVE-%';

    -- =========================================================================
    -- PHẦN 5: BACKFILL OrderDeliveries & PaymentTransactions (10 NĂM)
    -- =========================================================================
    DELETE FROM dbo.OrderDeliveries;

    INSERT INTO dbo.OrderDeliveries (
        OrderId, ReceiverName, ReceiverPhone, DeliveryAddress, ShipperNotes, DispatchedAt, DeliveredAt
    )
    SELECT
        o.OrderId,
        ISNULL(u.FullName, N'Khách đặt giao hàng'),
        ISNULL(u.PhoneNumber, '0909000111'),
        ISNULL(c.DefaultAddress, N'84 Lý Tự Trọng, Phường Bến Thành, Quận 1, Thành phố Hồ Chí Minh'),
        CASE (o.OrderId % 5)
            WHEN 0 THEN N'Gọi trước 5 phút khi tới sảnh tòa nhà'
            WHEN 1 THEN N'Để riêng đá, gói kỹ không tràn cà phê'
            WHEN 2 THEN N'Gửi lễ tân tầng trệt giúp mình'
            WHEN 3 THEN N'Giao giờ hành chính, tránh giờ họp 14h'
            ELSE NULL
        END,
        CASE
            WHEN o.OrderStatus IN ('Delivering','Completed') THEN DATEADD(MINUTE, 10, o.CreatedAt)
            ELSE NULL
        END,
        CASE
            WHEN o.OrderStatus = 'Completed' THEN DATEADD(MINUTE, 24 + (o.OrderId % 14), o.CreatedAt)
            ELSE NULL
        END
    FROM dbo.Orders o
    LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
    LEFT JOIN dbo.Users u ON u.UserId = c.UserId
    WHERE o.OrderType = 'OnlineDelivery';

    DELETE FROM dbo.PaymentTransactions;

    -- Giao dịch thanh toán cho mọi đơn Paid / Refunded / PartiallyRefunded
    INSERT INTO dbo.PaymentTransactions (
        OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, TransactedAt,
        ReferenceCode, Notes, ShiftId, VerificationMode, ConfirmedByUserId
    )
    SELECT
        o.OrderId,
        'Payment',
        CASE
            WHEN o.OrderType IN ('OnlineDelivery','OnlinePickUp') THEN 'VietQR'
            WHEN o.OrderId % 3 = 0 THEN 'VietQR'
            ELSE 'Cash'
        END,
        CASE WHEN o.TotalAmount > 0 THEN o.TotalAmount ELSE 35000 END,
        ISNULL(o.CashierId, @AdminUserId),
        o.CreatedAt,
        CASE
            WHEN o.OrderType IN ('OnlineDelivery','OnlinePickUp') OR o.OrderId % 3 = 0
                THEN CONCAT('VQR-', FORMAT(o.CreatedAt, 'yyyyMMdd'), '-', RIGHT('000000' + CAST(o.OrderId AS VARCHAR(10)), 6))
            ELSE NULL
        END,
        N'Thanh toán đơn hàng ' + o.OrderCode,
        o.ShiftId,
        CASE WHEN o.OrderType IN ('OnlineDelivery','OnlinePickUp') THEN 'Auto' ELSE 'Manual' END,
        @AdminUserId
    FROM dbo.Orders o
    WHERE o.PaymentStatus IN ('Paid','Refunded','PartiallyRefunded')
      AND o.TotalAmount > 0;

    -- Giao dịch hoàn tiền cho đơn Refunded & PartiallyRefunded
    INSERT INTO dbo.PaymentTransactions (
        OrderId, TransactionType, PaymentMethod, Amount, TransactedBy, TransactedAt,
        ReferenceCode, Notes, ShiftId, VerificationMode, ConfirmedByUserId
    )
    SELECT
        o.OrderId,
        'Refund',
        CASE WHEN o.OrderType IN ('OnlineDelivery','OnlinePickUp') THEN 'VietQR' ELSE 'Cash' END,
        CASE
            WHEN o.PaymentStatus = 'PartiallyRefunded' THEN CAST(ROUND(o.TotalAmount * 0.35, -3) AS DECIMAL(18,2))
            ELSE o.TotalAmount
        END,
        @AdminUserId,
        DATEADD(MINUTE, 15, o.CreatedAt),
        CONCAT('REF-', FORMAT(o.CreatedAt, 'yyyyMMdd'), '-', RIGHT('000000' + CAST(o.OrderId AS VARCHAR(10)), 6)),
        ISNULL(o.CancelReason, N'Hoàn tiền hủy đơn'),
        o.ShiftId,
        'Manual',
        @AdminUserId
    FROM dbo.Orders o
    WHERE o.PaymentStatus IN ('Refunded','PartiallyRefunded')
      AND o.TotalAmount > 0;

    -- =========================================================================
    -- PHẦN 6: LOYALTY RULES (ĐỦ 4 LOẠI earn/combo/holiday/redeem) & SETTINGS
    -- =========================================================================
    UPDATE dbo.LoyaltySettings
    SET IsActive = 1,
        EarnAmountPerPoint = 10000,
        PointsPerStep = 1,
        MinOrderAmount = 20000,
        RedeemValuePerPoint = 1000,
        UpdatedByUserId = @AdminUserId,
        UpdatedAt = '2026-08-01 08:00:00'
    WHERE SettingId = 1;

    -- Chuẩn hóa rule typo FIIN_cOMBO_std -> FIIN_COMBO_STD
    UPDATE dbo.LoyaltyRules
    SET RuleCode = 'FIIN_COMBO_STD',
        RuleName = N'Nhân đôi Điểm Fiin khi đặt Combo Bữa Sáng',
        UpdatedByUserId = @AdminUserId
    WHERE RuleCode = 'FIIN_cOMBO_std';

    DECLARE @Rules TABLE (
        RuleCode VARCHAR(50), RuleName NVARCHAR(150), RuleType VARCHAR(20),
        EarnAmt DECIMAL(18,2), PtsStep INT, Mult DECIMAL(5,2),
        MinOrd DECIMAL(18,2), RedeemVal DECIMAL(18,2),
        StartDate DATE, EndDate DATE, IsDefault BIT, IsActive BIT
    );
    INSERT INTO @Rules VALUES
    ('FIIN_EARN_STD',     N'Tích Điểm Fiin mặc định (10.000đ = 1 điểm)',       'earn',    10000, 1,  1.00, 20000, 1000, NULL,         NULL,         1, 1),
    ('FIIN_COMBO_STD',    N'Nhân đôi Điểm Fiin khi đặt Combo Bữa Sáng',        'combo',   10000, 1,  2.00, 50000, 1000, NULL,         NULL,         0, 1),
    ('FIIN_HOLIDAY_10Y',  N'Kỷ niệm 10 năm Fiin — Nhân đôi điểm toàn hệ thống','holiday', 10000, 1,  2.00, 40000, 1000, '2026-08-01', '2026-12-31', 0, 1),
    ('FIIN_HOLIDAY_TET26',N'Xuân Bính Ngọ 2026 — Nhân 3 điểm đầu năm',         'holiday', 10000, 1,  3.00, 60000, 1000, '2026-01-25', '2026-02-05', 0, 0),
    ('FIIN_REDEEM_STD',   N'Quy đổi Điểm Fiin trừ trực tiếp hóa đơn (1đ=1k)',  'redeem',  0,     10, 1.00, 50000, 1000, NULL,         NULL,         0, 1);

    MERGE dbo.LoyaltyRules AS tgt
    USING @Rules AS src ON tgt.RuleCode = src.RuleCode
    WHEN MATCHED THEN
        UPDATE SET
            tgt.RuleName = src.RuleName,
            tgt.RuleType = src.RuleType,
            tgt.EarnAmountPerPoint = src.EarnAmt,
            tgt.PointsPerStep = src.PtsStep,
            tgt.Multiplier = src.Mult,
            tgt.MinOrderAmount = src.MinOrd,
            tgt.RedeemValuePerPoint = src.RedeemVal,
            tgt.StartDate = src.StartDate,
            tgt.EndDate = src.EndDate,
            tgt.IsDefault = src.IsDefault,
            tgt.IsActive = src.IsActive,
            tgt.UpdatedByUserId = @AdminUserId
    WHEN NOT MATCHED THEN
        INSERT (RuleCode, RuleName, RuleType, EarnAmountPerPoint, PointsPerStep, Multiplier, MinOrderAmount, RedeemValuePerPoint, StartDate, EndDate, IsDefault, IsActive, UpdatedByUserId)
        VALUES (src.RuleCode, src.RuleName, src.RuleType, src.EarnAmt, src.PtsStep, src.Mult, src.MinOrd, src.RedeemVal, src.StartDate, src.EndDate, src.IsDefault, src.IsActive, @AdminUserId);

    -- =========================================================================
    -- PHẦN 7: 16 VOUCHERS (2016 -> 2027) & ~720 CustomerVouchers (Used/Available/Expired)
    -- =========================================================================
    DECLARE @VoucherSeed TABLE (
        VoucherCode VARCHAR(30), VoucherName NVARCHAR(150), [Description] NVARCHAR(500),
        DiscountType VARCHAR(20), DiscountValue DECIMAL(18,2), MaxDiscountAmount DECIMAL(18,2),
        MinOrderAmount DECIMAL(18,2), PointsCost INT, UsageLimit INT,
        StartAt DATETIME2(0), EndAt DATETIME2(0), IsActive BIT, CreatedAt DATETIME2(0)
    );
    INSERT INTO @VoucherSeed VALUES
    -- 6 mã đang hoạt động (khớp 100% CMS HOME_VOUCHERS & storefront)
    ('FIIN10NAM',       N'Kỷ niệm 10 năm Cà Phê Fiin',        N'Tri ân 10 năm Cà Phê Fiin · Giảm 15% tối đa 50.000đ',     'Percent',     15,    50000,  80000,  0,   5000, '2026-08-01', '2027-12-31', 1, '2026-07-20'),
    ('CHAOBANMOI',      N'Ưu đãi khách hàng mới',             N'Quà chào bạn mới đặt món · Giảm trực tiếp 15.000đ',       'FixedAmount', 15000, NULL,   50000,  0,   8000, '2016-08-01', '2027-12-31', 1, '2016-08-01'),
    ('COMBOSANG',       N'Combo Cà phê sáng & Bánh',          N'Ưu đãi bữa sáng Sài Gòn · Giảm 10.000đ cho đơn từ 65k',   'FixedAmount', 10000, NULL,   65000,  50,  6000, '2019-01-01', '2027-12-31', 1, '2018-12-20'),
    ('TRACHIEU20',      N'Trà trái cây chiều thư giãn',       N'Giảm 10% khung giờ trà chiều · Tối đa 35.000đ',           'Percent',     10,    35000,  90000,  80,  3000, '2021-01-01', '2027-12-31', 1, '2020-12-22'),
    ('FREESHIP25',      N'Hỗ trợ giao hàng nội thành',        N'Giảm 20.000đ cho đơn đặt giao tận nơi từ 120.000đ',       'FixedAmount', 20000, NULL,   120000, 100, 3000, '2023-01-01', '2027-12-31', 1, '2022-12-25'),
    ('VIPFIIN35',       N'Đặc quyền Thượng Khách VIP',        N'Giảm 20% tối đa 80.000đ dành riêng thành viên VIP/Gold',  'Percent',     20,    80000,  150000, 200, 1500, '2024-01-01', '2027-12-31', 1, '2023-12-28'),
    -- 2 mã đang chạy mùa lễ hội / không giới hạn lượt
    ('NOEL2026',        N'Giáng Sinh Ấm Áp Tại Fiin',         N'Giảm 25.000đ cho nhóm đi từ 2 người · Đơn từ 110.000đ',   'FixedAmount', 25000, NULL,   110000, 60,  1000, '2026-12-01', '2026-12-31', 1, '2026-11-25'),
    ('SINHNHATFIIN',    N'Quà Chúc Mừng Sinh Nhật Thành Viên',N'Giảm 30% tối đa 60.000đ trong tháng sinh nhật khách hàng','Percent',     30,    60000,  60000,  0,   NULL, '2020-01-01', '2027-12-31', 1, '2020-01-01'),
    -- 8 chiến dịch lịch sử đã hết hạn (2016 -> 2025) để bao phủ trạng thái Expired & lịch sử 10 năm
    ('KHAITRUONG2016',  N'Khai Trương Quầy Phin Đầu Tiên Q1', N'Kỷ niệm ngày mở cửa đầu tiên 08/2016 tại Quận 1',         'FixedAmount', 10000, NULL,   30000,  0,   500,  '2016-08-01', '2016-10-31', 0, '2016-08-01'),
    ('TETMAUTUAT2018',  N'Tết Mậu Tuất 2018 — Lì Xì Đầu Xuân',N'Lì xì 15.000đ đầu năm cho khách quen Cà Phê Fiin',        'FixedAmount', 15000, NULL,   50000,  30,  800,  '2018-02-01', '2018-03-15', 0, '2018-01-20'),
    ('HESAIGON2019',    N'Giải Nhiệt Hè Sài Gòn 2019',        N'Giảm 12% dòng Trà Trái Cây & Nước Ép mùa nắng nóng',      'Percent',     12,    30000,  60000,  40,  1000, '2019-04-01', '2019-07-31', 0, '2019-03-25'),
    ('QUAN3OPEN2020',   N'Chào Đón Chi Nhánh Võ Văn Tần Q3',  N'Ưu đãi khai trương chi nhánh thứ 2 tại Quận 3',           'FixedAmount', 20000, NULL,   70000,  0,   1200, '2020-06-01', '2020-09-30', 0, '2020-05-20'),
    ('VUOTDICH2021',    N'Cùng Sài Gòn Vượt Qua 2021',        N'Hỗ trợ giao cà phê tận nhà trong giai đoạn giãn cách',    'FixedAmount', 25000, NULL,   80000,  0,   1500, '2021-07-01', '2021-12-31', 0, '2021-06-28'),
    ('PHANXICHLONG22',  N'Khai Trương Xưởng Rang Phú Nhuận',  N'Giảm 15% nhân dịp ra mắt xưởng rang Phan Xích Long',      'Percent',     15,    40000,  80000,  50,  1500, '2022-05-01', '2022-08-31', 0, '2022-04-20'),
    ('SINHNHAT7NAM',    N'Kỷ Niệm 7 Năm Giữ Vị Phin (2023)',  N'Ưu đãi tri ân 7 năm đồng hành cùng khách hàng Sài Gòn',   'Percent',     15,    45000,  90000,  80,  2000, '2023-08-01', '2023-09-30', 0, '2023-07-25'),
    ('THUDUCOPEN2025',  N'Chạm Mốc 5 Cửa Hàng — TP. Thủ Đức', N'Chào đón chi nhánh thứ 5 tại TP. Thủ Đức (03/2025)',      'FixedAmount', 20000, NULL,   85000,  50,  2000, '2025-03-01', '2025-06-30', 0, '2025-02-20');

    MERGE dbo.Vouchers AS tgt
    USING @VoucherSeed AS src ON tgt.VoucherCode = src.VoucherCode
    WHEN MATCHED THEN
        UPDATE SET
            tgt.VoucherName = src.VoucherName,
            tgt.[Description] = src.[Description],
            tgt.DiscountType = src.DiscountType,
            tgt.DiscountValue = src.DiscountValue,
            tgt.MaxDiscountAmount = src.MaxDiscountAmount,
            tgt.MinOrderAmount = src.MinOrderAmount,
            tgt.PointsCost = src.PointsCost,
            tgt.UsageLimit = src.UsageLimit,
            tgt.StartAt = src.StartAt,
            tgt.EndAt = src.EndAt,
            tgt.IsActive = src.IsActive
    WHEN NOT MATCHED THEN
        INSERT (VoucherCode, VoucherName, [Description], DiscountType, DiscountValue, MaxDiscountAmount, MinOrderAmount, PointsCost, UsageLimit, UsedCount, StartAt, EndAt, IsActive, CreatedAt)
        VALUES (src.VoucherCode, src.VoucherName, src.[Description], src.DiscountType, src.DiscountValue, src.MaxDiscountAmount, src.MinOrderAmount, src.PointsCost, src.UsageLimit, 0, src.StartAt, src.EndAt, src.IsActive, src.CreatedAt);

    -- Làm sạch & nạp lại ~720 CustomerVouchers lịch sử 10 năm phủ đủ Used / Available / Expired
    DELETE FROM dbo.CustomerVouchers;

    -- 7.1 ~420 voucher đã sử dụng (Used) gắn với đơn hàng thật có CustomerId (2016 -> 2026)
    ;WITH ActiveOrdersWithVoucher AS (
        SELECT
            o.OrderId,
            o.CustomerId,
            o.CreatedAt,
            ISNULL(vMatch.VoucherId, vFallback.VoucherId) AS VoucherId,
            ROW_NUMBER() OVER (ORDER BY o.CreatedAt ASC, o.OrderId ASC) AS rn
        FROM dbo.Orders o
        LEFT JOIN dbo.Vouchers vMatch ON vMatch.VoucherCode = o.VoucherCode
        CROSS APPLY (
            SELECT TOP 1 VoucherId
            FROM dbo.Vouchers v2
            WHERE o.CreatedAt BETWEEN v2.StartAt AND v2.EndAt
            ORDER BY CASE WHEN v2.IsActive = 0 THEN 0 ELSE 1 END, (o.OrderId + v2.VoucherId) % 7
        ) vFallback
        WHERE o.CustomerId IS NOT NULL
          AND o.OrderStatus = 'Completed'
          AND (o.VoucherCode IS NOT NULL OR o.OrderId % 41 = 0)
    )
    INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, Status, RedeemedAt, UsedAt, UsedOrderId)
    SELECT
        CustomerId,
        VoucherId,
        'Used',
        DATEADD(DAY, -3, CreatedAt),
        CreatedAt,
        OrderId
    FROM ActiveOrdersWithVoucher
    WHERE rn <= 420;

    -- 7.2 ~180 voucher đang khả dụng (Available) cho các khách hàng đang hoạt động (kể cả 'khachhang')
    ;WITH ActiveVouchers AS (
        SELECT VoucherId, ROW_NUMBER() OVER (ORDER BY VoucherId) AS vrn
        FROM dbo.Vouchers
        WHERE IsActive = 1
    ),
    CustAvail AS (
        SELECT
            c.CustomerId,
            c.CreatedAt,
            ROW_NUMBER() OVER (ORDER BY CASE WHEN u.Username = 'khachhang' THEN 0 ELSE 1 END, c.CustomerId ASC) AS crn
        FROM dbo.Customers c
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE u.IsActive = 1
    )
    INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, Status, RedeemedAt, UsedAt, UsedOrderId)
    SELECT
        ca.CustomerId,
        av.VoucherId,
        'Available',
        DATEADD(DAY, -((ca.crn * 3) % 25), CAST('2026-12-16 10:00:00' AS DATETIME2(0))),
        NULL,
        NULL
    FROM CustAvail ca
    JOIN ActiveVouchers av ON av.vrn = ((ca.crn - 1) % (SELECT COUNT(*) FROM ActiveVouchers)) + 1
    WHERE ca.crn <= 180;

    -- Tặng thêm 2 mã Available nữa cho tài khoản demo 'khachhang' để vào trang Ví Voucher thấy đẹp
    IF @DemoCustId IS NOT NULL
    BEGIN
        INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, Status, RedeemedAt, UsedAt, UsedOrderId)
        SELECT @DemoCustId, v.VoucherId, 'Available', '2026-12-05 09:00:00', NULL, NULL
        FROM dbo.Vouchers v
        WHERE v.VoucherCode IN ('FIIN10NAM', 'COMBOSANG', 'NOEL2026')
          AND NOT EXISTS (
              SELECT 1 FROM dbo.CustomerVouchers cv
              WHERE cv.CustomerId = @DemoCustId AND cv.VoucherId = v.VoucherId AND cv.Status = 'Available'
          );
    END;

    -- 7.3 ~120 voucher đã hết hạn (Expired) từ các chiến dịch 2016 -> 2025
    ;WITH ExpiredVouchers AS (
        SELECT VoucherId, StartAt, EndAt, ROW_NUMBER() OVER (ORDER BY StartAt ASC) AS vrn
        FROM dbo.Vouchers
        WHERE IsActive = 0
    ),
    CustExp AS (
        SELECT CustomerId, CreatedAt, ROW_NUMBER() OVER (ORDER BY CreatedAt ASC, CustomerId ASC) AS crn
        FROM dbo.Customers
    )
    INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, Status, RedeemedAt, UsedAt, UsedOrderId)
    SELECT
        ce.CustomerId,
        ev.VoucherId,
        'Expired',
        DATEADD(DAY, 5, ev.StartAt),
        NULL,
        NULL
    FROM CustExp ce
    JOIN ExpiredVouchers ev ON ev.vrn = ((ce.crn - 1) % (SELECT COUNT(*) FROM ExpiredVouchers)) + 1
    WHERE ce.crn <= 120
      AND ce.CreatedAt <= ev.EndAt;

    -- Đồng bộ Vouchers.UsedCount khớp chính xác (không vượt UsageLimit)
    UPDATE v
    SET v.UsedCount = ISNULL(x.UsedCnt, 0)
    FROM dbo.Vouchers v
    LEFT JOIN (
        SELECT VoucherId, COUNT(*) AS UsedCnt
        FROM dbo.CustomerVouchers
        WHERE Status = 'Used'
        GROUP BY VoucherId
    ) x ON x.VoucherId = v.VoucherId;

    -- =========================================================================
    -- PHẦN 8: SỔ CÁI ĐIỂM FIIN 10 NĂM (CustomerPointTransactions: Earn/Redeem/Adjust/Expire)
    --         Tính BalanceAfter cộng dồn chuẩn xác >= 0 -> đồng bộ Customers.LoyaltyPoints
    -- =========================================================================
    DELETE FROM dbo.CustomerPointTransactions;

    -- 8.1 Tập giao dịch điểm ứng viên (lấy mẫu theo nhịp đều từ đơn thật 2016->2026 + Redeem/Adjust/Expire)
    CREATE TABLE #RawPts (
        CustomerId       INT NOT NULL,
        ReferenceOrderId INT NULL,
        TransactionType  VARCHAR(20) NOT NULL,
        Points           INT NOT NULL,
        [Description]    NVARCHAR(255) NOT NULL,
        CreatedAt        DATETIME2(0) NOT NULL
    );

    -- Earn từ đơn hàng thật (mỗi khách lấy tối đa 8 đơn tiêu biểu rải đều lịch sử để vừa nhanh vừa đủ chi tiết ~2,100 dòng)
    ;WITH CustOrdRanked AS (
        SELECT
            o.CustomerId,
            o.OrderId,
            o.OrderCode,
            o.TotalAmount,
            o.CreatedAt,
            COUNT(*) OVER (PARTITION BY o.CustomerId) AS TotalOrd,
            ROW_NUMBER() OVER (PARTITION BY o.CustomerId ORDER BY o.CreatedAt ASC, o.OrderId ASC) AS rn
        FROM dbo.Orders o
        WHERE o.CustomerId IS NOT NULL
          AND o.OrderStatus = 'Completed'
    )
    INSERT INTO #RawPts (CustomerId, ReferenceOrderId, TransactionType, Points, [Description], CreatedAt)
    SELECT
        CustomerId,
        OrderId,
        'Earn',
        CASE
            WHEN TotalOrd <= 12 THEN CAST(FLOOR(TotalAmount / 10000.0) AS INT)
            ELSE CAST(FLOOR((TotalAmount * (CAST(TotalOrd AS FLOAT) / 10.0)) / 10000.0) AS INT)
        END,
        N'Tích Điểm Fiin từ đơn hàng ' + OrderCode,
        DATEADD(MINUTE, 5, CreatedAt)
    FROM CustOrdRanked
    WHERE TotalOrd <= 12
       OR rn IN (1, TotalOrd)
       OR (rn % CASE WHEN TotalOrd / 8 < 1 THEN 1 ELSE TotalOrd / 8 END = 0);

    -- Đảm bảo mọi dòng Earn đều >= 1 điểm
    UPDATE #RawPts SET Points = 5 WHERE TransactionType = 'Earn' AND Points < 1;

    -- Redeem: khách đổi điểm lấy voucher / trừ trực tiếp hóa đơn (gắn với CustomerVouchers có PointsCost > 0)
    INSERT INTO #RawPts (CustomerId, ReferenceOrderId, TransactionType, Points, [Description], CreatedAt)
    SELECT
        cv.CustomerId,
        cv.UsedOrderId,
        'Redeem',
        -v.PointsCost,
        N'Quy đổi ' + CAST(v.PointsCost AS NVARCHAR(10)) + N' Điểm Fiin nhận mã ' + v.VoucherCode,
        cv.RedeemedAt
    FROM dbo.CustomerVouchers cv
    JOIN dbo.Vouchers v ON v.VoucherId = cv.VoucherId
    WHERE v.PointsCost > 0;

    -- Adjust: thưởng điểm sinh nhật / tri ân 10 năm / bù điểm hỗ trợ khách hàng (90 dòng rải 2017->2026)
    ;WITH AdjCust AS (
        SELECT CustomerId, CreatedAt, MembershipTier, ROW_NUMBER() OVER (ORDER BY CustomerId) AS rn
        FROM dbo.Customers
        WHERE TotalOrders > 0
    )
    INSERT INTO #RawPts (CustomerId, ReferenceOrderId, TransactionType, Points, [Description], CreatedAt)
    SELECT
        CustomerId,
        NULL,
        'Adjust',
        CASE
            WHEN MembershipTier = 'VIP'  THEN 150
            WHEN MembershipTier = 'Gold' THEN 100
            ELSE 50
        END,
        CASE (rn % 3)
            WHEN 0 THEN N'Thưởng Điểm Fiin chúc mừng sinh nhật thành viên'
            WHEN 1 THEN N'Quà tri ân cột mốc 10 năm Cà Phê Fiin (2016 – 2026)'
            ELSE        N'Điều chỉnh cộng bù điểm chăm sóc khách hàng'
        END,
        CASE
            WHEN CreatedAt < '2026-08-15' THEN DATEADD(DAY, (rn * 7) % 100, CAST('2026-08-15 09:00:00' AS DATETIME2(0)))
            ELSE DATEADD(DAY, 1, CreatedAt)
        END
    FROM AdjCust
    WHERE rn <= 90;

    -- Expire: hết hạn điểm cuối năm cho ~45 khách kỳ cựu (2018 -> 2025)
    ;WITH ExpCust AS (
        SELECT CustomerId, CreatedAt, ROW_NUMBER() OVER (ORDER BY CreatedAt ASC, CustomerId ASC) AS rn
        FROM dbo.Customers
        WHERE CreatedAt < '2024-06-01' AND TotalOrders >= 6
    )
    INSERT INTO #RawPts (CustomerId, ReferenceOrderId, TransactionType, Points, [Description], CreatedAt)
    SELECT
        CustomerId,
        NULL,
        'Expire',
        -(20 + (rn % 40)),
        N'Hết hạn Điểm Fiin cuối năm ' + CAST(2019 + (rn % 7) AS NVARCHAR(4)) + N' theo chính sách thành viên',
        DATETIME2FROMPARTS(2019 + (rn % 7), 12, 31, 23, 55, 0, 0, 0)
    FROM ExpCust
    WHERE rn <= 45
      AND DATETIME2FROMPARTS(2019 + (rn % 7), 12, 31, 23, 55, 0, 0, 0) > DATEADD(MONTH, 6, CreatedAt);

    -- Tính lũy kế BalanceAfter theo đúng thứ tự thời gian từng khách, đảm bảo BalanceAfter >= 0 tuyệt đối
    ;WITH OrderedPts AS (
        SELECT
            CustomerId, ReferenceOrderId, TransactionType, Points, [Description], CreatedAt,
            ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY CreatedAt ASC,
                CASE TransactionType WHEN 'Earn' THEN 1 WHEN 'Adjust' THEN 2 WHEN 'Redeem' THEN 3 ELSE 4 END ASC) AS Seq
        FROM #RawPts
    ),
    RunningCalc AS (
        SELECT
            op.*,
            SUM(op.Points) OVER (PARTITION BY op.CustomerId ORDER BY op.Seq ROWS UNBOUNDED PRECEDING) AS RawBal
        FROM OrderedPts op
    ),
    CustMinBal AS (
        SELECT CustomerId, MIN(RawBal) AS MinBal
        FROM RunningCalc
        GROUP BY CustomerId
    ),
    FixedPts AS (
        -- Nếu có khách nào bị âm tạm thời ở giữa chuỗi do Redeem/Expire rơi trước Earn lớn, bỏ các giao dịch âm dư hoặc giữ an toàn >= 0
        SELECT
            rc.CustomerId, rc.ReferenceOrderId, rc.TransactionType,
            CASE
                WHEN rc.RawBal < 0 AND rc.Points < 0 THEN 0
                ELSE rc.Points
            END AS SafePoints,
            rc.[Description], rc.CreatedAt, rc.Seq
        FROM RunningCalc rc
    ),
    ReCalc AS (
        SELECT
            CustomerId, ReferenceOrderId, TransactionType, SafePoints AS Points, [Description], CreatedAt, Seq,
            SUM(SafePoints) OVER (PARTITION BY CustomerId ORDER BY Seq ROWS UNBOUNDED PRECEDING) AS BalanceAfter
        FROM FixedPts
        WHERE SafePoints <> 0
    )
    INSERT INTO dbo.CustomerPointTransactions (CustomerId, ReferenceOrderId, TransactionType, Points, BalanceAfter, [Description], CreatedAt)
    SELECT
        CustomerId, ReferenceOrderId, TransactionType, Points,
        CASE WHEN BalanceAfter < 0 THEN 0 ELSE BalanceAfter END,
        [Description], CreatedAt
    FROM ReCalc
    WHERE BalanceAfter >= 0
    ORDER BY CreatedAt ASC, CustomerId ASC, Seq ASC;

    -- Đồng bộ Customers.LoyaltyPoints theo đúng dòng cuối cùng của CustomerPointTransactions (khách chưa có giao dịch = 0)
    ;WITH FinalBal AS (
        SELECT
            CustomerId,
            BalanceAfter,
            ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY PointTxId DESC) AS rn
        FROM dbo.CustomerPointTransactions
    )
    UPDATE c
    SET c.LoyaltyPoints = ISNULL(fb.BalanceAfter, 0)
    FROM dbo.Customers c
    LEFT JOIN FinalBal fb ON fb.CustomerId = c.CustomerId AND fb.rn = 1;

    -- Cập nhật PointsUsed trên một số đơn đã dùng điểm (khớp thực tế không sửa TotalAmount ERP)
    UPDATE o
    SET o.PointsUsed = CASE WHEN o.DiscountAmount >= 20000 THEN 15 ELSE 10 END
    FROM dbo.Orders o
    WHERE o.OrderId IN (
        SELECT TOP 40 ReferenceOrderId
        FROM dbo.CustomerPointTransactions
        WHERE TransactionType = 'Redeem' AND ReferenceOrderId IS NOT NULL
        ORDER BY PointTxId DESC
    )
    AND o.DiscountAmount >= 10000;

    -- =========================================================================
    -- PHẦN 9: ~480 ĐÁNH GIÁ KHÁCH HÀNG (CustomerReviews 2016 -> 2026)
    --         Đủ 1-5 sao, có/chưa AdminReply, IsVisible=1 & 0, món thật + đánh giá chung
    -- =========================================================================
    DELETE FROM dbo.CustomerReviews;

    DECLARE @PositiveComments TABLE (Idx INT PRIMARY KEY, Rating TINYINT, Comment NVARCHAR(500), Reply NVARCHAR(500));
    INSERT INTO @PositiveComments VALUES
    (0, 5, N'Cà phê phin đậm đà đúng gu Sài Gòn, giao tới vẫn còn nóng và thơm phức.', N'Cà Phê Fiin cảm ơn anh/chị đã yêu thích hương vị phin rang mộc. Hẹn gặp lại anh/chị ở đơn kế tiếp!'),
    (1, 5, N'Bạc xỉu béo dịu không bị ngọt gắt, đóng gói kỹ không hề đổ ra ngoài.', N'Cảm ơn anh/chị đã tin chọn Fiin! Quán luôn bọc màng chống tràn kỹ lưỡng cho mọi đơn giao.'),
    (2, 5, N'Combo bánh mì que giòn rụm kèm phin sữa đá rất tiện cho bữa sáng văn phòng.', N'Cảm ơn anh/chị! Chương trình ghép cặp bữa sáng giảm 10.000đ luôn sẵn sàng mỗi sáng ạ.'),
    (3, 5, N'Trà đào cam sả thơm rõ mùi trà lá, đào miếng giòn ngọt rất đã khát.', N'Fiin ủ trà nguyên lá mới mỗi 4 giờ nên giữ được hương thanh mát. Rất vui vì anh/chị hài lòng!'),
    (4, 5, N'Không gian quán Quận 1 mộc mạc dễ chịu, nhân viên pha chế nhanh và thân thiện.', N'Cảm ơn anh/chị đã ghé thăm góc quán Fiin Quận 1. Chúc anh/chị một ngày làm việc thật nhiều năng lượng!'),
    (5, 5, N'Cà phê muối siêu đất lớp kem mặn mịn màng, hậu vị đậm sâu uống là ghiền.', N'Cà phê muối là một trong 6 món thập kỷ của Fiin. Cảm ơn anh/chị đã dành lời khen ạ!'),
    (6, 4, N'Nước ngon chuẩn vị, giá hợp lý khi áp thêm mã FIIN10NAM, giao hàng nhanh.', N'Cảm ơn anh/chị đã ủng hộ chương trình tri ân 10 năm của Cà Phê Fiin!'),
    (7, 4, N'Bánh flan cà phê mềm mịn thơm mùi trứng sữa, hộp đóng gói sạch sẽ.', N'Cảm ơn anh/chị đã góp ý tích cực! Fiin sẽ tiếp tục giữ vững chất lượng bánh mỗi ngày.'),
    (8, 4, N'Trà sữa oolong rang thơm, chọn 50% đường uống vừa miệng không ngán.', N'Cảm ơn phản hồi của anh/chị, rất vui khi mức đường 50% hợp khẩu vị ạ.'),
    (9, 3, N'Cà phê ngon nhưng giờ cao điểm buổi sáng đợi hơi lâu khoảng 15 phút.', N'Fiin xin lỗi anh/chị vì thời gian chờ giờ cao điểm. Quán đã bổ sung thêm máy pha để phục vụ nhanh hơn!'),
    (10, 3, N'Ly nước ổn, mong quán bổ sung thêm lựa chọn ít đá rõ hơn trên tem dán.', N'Cảm ơn anh/chị đã góp ý rất thiết thực! Bộ phận vận hành đã cập nhật hiển thị % đá lớn hơn trên tem.'),
    (11, 2, N'Giao hàng hơi trễ nên đá tan khá nhiều làm vị cà phê bị loãng.', N'Fiin thành thật xin lỗi vì trải nghiệm chưa trọn vẹn. Quán đã gửi mã bù ưu đãi vào ví thành viên của anh/chị!'),
    (12, 1, N'Đơn bị thiếu 1 phần bánh ngọt đi kèm, cần kiểm tra kỹ hơn trước khi bàn giao shipper.', N'Fiin vô cùng xin lỗi về sai sót đóng gói! CSKH đã liên hệ hoàn tiền phần món thiếu và rút kinh nghiệm tại chi nhánh.');

    -- 9.1 ~456 đánh giá gắn đơn hàng thật & món thật (CategoryId IS NOT NULL) trải đều 2016 -> 2026
    ;WITH OrderProdSample AS (
        SELECT
            o.OrderId,
            o.CustomerId,
            o.CreatedAt,
            p.ProductId,
            ROW_NUMBER() OVER (ORDER BY o.CreatedAt ASC, o.OrderId ASC) AS rn
        FROM dbo.Orders o
        CROSS APPLY (
            SELECT TOP 1 pv.ProductId
            FROM dbo.OrderItems oi
            JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
            JOIN dbo.Products pr ON pr.ProductId = pv.ProductId
            WHERE oi.OrderId = o.OrderId
              AND pr.CategoryId IS NOT NULL
            ORDER BY oi.OrderItemId ASC
        ) p
        WHERE o.CustomerId IS NOT NULL
          AND o.OrderStatus = 'Completed'
          AND o.OrderId % 41 = 0
    )
    INSERT INTO dbo.CustomerReviews (
        CustomerId, OrderId, ProductId, Rating, Comment, AdminReply, RepliedByUserId, RepliedAt, IsVisible, CreatedAt
    )
    SELECT
        ops.CustomerId,
        ops.OrderId,
        ops.ProductId,
        pc.Rating,
        pc.Comment,
        -- ~70% đã được Admin phản hồi, ~30% chờ phản hồi (đặc biệt một số đơn mới 12/2026)
        CASE WHEN ops.rn % 10 IN (0, 3, 7) THEN NULL ELSE pc.Reply END,
        CASE WHEN ops.rn % 10 IN (0, 3, 7) THEN NULL ELSE @AdminUserId END,
        CASE WHEN ops.rn % 10 IN (0, 3, 7) THEN NULL ELSE DATEADD(HOUR, 4, ops.CreatedAt) END,
        -- ~3% bị ẩn kiểm duyệt (IsVisible = 0)
        CASE WHEN ops.rn % 33 = 0 THEN 0 ELSE 1 END,
        DATEADD(HOUR, 2, ops.CreatedAt)
    FROM OrderProdSample ops
    JOIN @PositiveComments pc ON pc.Idx = (
        CASE
            WHEN ops.rn % 35 = 0 THEN 12  -- 1 sao (~3%)
            WHEN ops.rn % 21 = 0 THEN 11  -- 2 sao (~5%)
            WHEN ops.rn % 11 = 0 THEN 9 + (ops.rn % 2) -- 3 sao (~9%)
            WHEN ops.rn % 4  = 0 THEN 6 + (ops.rn % 3) -- 4 sao (~24%)
            ELSE ops.rn % 6                            -- 5 sao (~59%)
        END
    )
    WHERE ops.rn <= 456;

    -- 9.2 24 đánh giá chung về dịch vụ/quán (ProductId IS NULL) rải 2016 -> 2026 (gồm cả 5 bình luận spam bị ẩn)
    ;WITH GenCust AS (
        SELECT CustomerId, CreatedAt, ROW_NUMBER() OVER (ORDER BY CreatedAt ASC, CustomerId ASC) AS rn
        FROM dbo.Customers
        WHERE TotalOrders >= 3
    )
    INSERT INTO dbo.CustomerReviews (
        CustomerId, OrderId, ProductId, Rating, Comment, AdminReply, RepliedByUserId, RepliedAt, IsVisible, CreatedAt
    )
    SELECT
        gc.CustomerId,
        NULL,
        NULL,
        CASE WHEN gc.rn <= 5 THEN 1 WHEN gc.rn % 3 = 0 THEN 4 ELSE 5 END,
        CASE
            WHEN gc.rn <= 5 THEN N'Quảng cáo spam không liên quan dịch vụ quán — đã ẩn bởi kiểm duyệt viên.'
            WHEN gc.rn % 2 = 0 THEN N'Dịch vụ chăm sóc khách hàng của Cà Phê Fiin rất chu đáo, tích điểm minh bạch dễ đổi quà.'
            ELSE N'Gắn bó với Fiin nhiều năm nay, từ chi nhánh Quận 1 tới Thủ Đức chất lượng vẫn đồng nhất.'
        END,
        CASE WHEN gc.rn <= 5 THEN N'Đã ẩn bình luận vi phạm quy chuẩn cộng đồng.'
             WHEN gc.rn % 4 = 0 THEN NULL
             ELSE N'Cà Phê Fiin chân thành cảm ơn sự đồng hành của anh/chị trong suốt 10 năm qua!' END,
        CASE WHEN gc.rn % 4 = 0 AND gc.rn > 5 THEN NULL ELSE @AdminUserId END,
        CASE WHEN gc.rn % 4 = 0 AND gc.rn > 5 THEN NULL ELSE DATEADD(DAY, 10, gc.CreatedAt) END,
        CASE WHEN gc.rn <= 5 THEN 0 ELSE 1 END,
        DATEADD(DAY, 9, gc.CreatedAt)
    FROM GenCust gc
    WHERE gc.rn <= 24;

    -- =========================================================================
    -- PHẦN 10: ~280 NHẬT KÝ CHỈNH SỬA KHÁCH HÀNG (CustomerAuditLogs 2016 -> 2026)
    --          Phủ đủ 3 ActionType khớp bộ lọc UI: ProfileUpdate / AddressUpdate / PasswordChange
    -- =========================================================================
    DELETE FROM dbo.CustomerAuditLogs;

    ;WITH AuditPool AS (
        SELECT
            c.CustomerId,
            u.FullName,
            u.PhoneNumber,
            c.DefaultAddress,
            c.Gender,
            c.CreatedAt,
            ROW_NUMBER() OVER (ORDER BY c.CreatedAt ASC, c.CustomerId ASC) AS rn
        FROM dbo.Customers c
        JOIN dbo.Users u ON u.UserId = c.UserId
    )
    INSERT INTO dbo.CustomerAuditLogs (CustomerId, ActionType, FieldChanged, OldValue, NewValue, ChangedAt)
    SELECT
        ap.CustomerId,
        CASE (ap.rn % 4)
            WHEN 0 THEN 'AddressUpdate'
            WHEN 1 THEN 'PasswordChange'
            ELSE        'ProfileUpdate'
        END,
        CASE (ap.rn % 4)
            WHEN 0 THEN N'Địa chỉ mặc định'
            WHEN 1 THEN N'Mật khẩu'
            WHEN 2 THEN N'Số điện thoại'
            ELSE        N'Họ tên'
        END,
        CASE (ap.rn % 4)
            WHEN 0 THEN N'120 Nguyễn Thị Minh Khai, Quận 3, Thành phố Hồ Chí Minh'
            WHEN 1 THEN N'***'
            WHEN 2 THEN CONCAT('090', RIGHT('0000000' + CAST(9000000 - ap.rn * 1234 AS VARCHAR(10)), 7))
            ELSE        LEFT(ap.FullName, LEN(ap.FullName) - 1)
        END,
        CASE (ap.rn % 4)
            WHEN 0 THEN ap.DefaultAddress
            WHEN 1 THEN N'Đã đổi mật khẩu'
            WHEN 2 THEN ISNULL(ap.PhoneNumber, '0901234567')
            ELSE        ap.FullName
        END,
        CASE
            WHEN DATEADD(DAY, 30 + (ap.rn * 9) % 180, ap.CreatedAt) > '2026-12-16 18:00:00'
                THEN DATEADD(HOUR, -ap.rn % 72, CAST('2026-12-16 18:00:00' AS DATETIME2(0)))
            ELSE DATEADD(DAY, 30 + (ap.rn * 9) % 180, ap.CreatedAt)
        END
    FROM AuditPool ap
    WHERE ap.rn <= 280;

    -- =========================================================================
    -- PHẦN 11: 24 GIỎ HÀNG BỎ QUÊN (CartItems — sp_CRM_GetAbandonedCarts)
    -- =========================================================================
    DELETE FROM dbo.CartItemToppings;
    DELETE FROM dbo.CartItems;

    ;WITH StorefrontVars AS (
        SELECT
            pv.VariantId,
            ROW_NUMBER() OVER (ORDER BY p.CategoryId ASC, pv.VariantId ASC) AS vrn
        FROM dbo.ProductVariants pv
        JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE p.CategoryId IS NOT NULL
          AND p.IsActive = 1
          AND pv.IsActive = 1
    ),
    CartCusts AS (
        SELECT
            c.CustomerId,
            ROW_NUMBER() OVER (ORDER BY c.UpdatedAt DESC, c.CustomerId DESC) AS crn
        FROM dbo.Customers c
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE u.IsActive = 1
    )
    INSERT INTO dbo.CartItems (CustomerId, BranchId, VariantId, Quantity, Notes, CreatedAt, UpdatedAt)
    SELECT
        cc.CustomerId,
        ((cc.crn - 1) % 5) + 1,
        sv.VariantId,
        1 + (cc.crn % 3),
        CASE (cc.crn % 5)
            WHEN 0 THEN N'Ít đá, 50% đường'
            WHEN 1 THEN N'Để riêng đá, giao giờ trưa'
            WHEN 2 THEN N'Thêm sữa đặc, không khuấy sẵn'
            WHEN 3 THEN N'Hâm nóng bánh trước khi giao'
            ELSE NULL
        END,
        DATEADD(HOUR, -(cc.crn * 9), CAST('2026-12-17 12:30:00' AS DATETIME2(0))),
        DATEADD(HOUR, -(cc.crn * 9) + 1, CAST('2026-12-17 12:30:00' AS DATETIME2(0)))
    FROM CartCusts cc
    JOIN StorefrontVars sv ON sv.vrn = ((cc.crn - 1) % (SELECT COUNT(*) FROM StorefrontVars)) + 1
    WHERE cc.crn <= 24;

    -- =========================================================================
    -- BẬT LẠI TOÀN BỘ TRIGGER TRƯỚC KHI COMMIT
    -- =========================================================================
    ENABLE TRIGGER dbo.trg_Customers_AuditChanges ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_Users_AuditCustomerChanges ON dbo.Users;
    ENABLE TRIGGER dbo.trg_Customers_AutoSyncTierAndTimestamp ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_Customers_GenerateCustomerCode ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_CustomerAddresses_MaintainDefault ON dbo.CustomerAddresses;
    ENABLE TRIGGER dbo.trg_CustomerPointTransactions_SyncBalance ON dbo.CustomerPointTransactions;
    ENABLE TRIGGER dbo.trg_CustomerVouchers_SyncVoucherUsage ON dbo.CustomerVouchers;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;

    -- Bảo đảm luôn bật lại trigger kể cả khi xảy ra lỗi
    ENABLE TRIGGER dbo.trg_Customers_AuditChanges ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_Users_AuditCustomerChanges ON dbo.Users;
    ENABLE TRIGGER dbo.trg_Customers_AutoSyncTierAndTimestamp ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_Customers_GenerateCustomerCode ON dbo.Customers;
    ENABLE TRIGGER dbo.trg_CustomerAddresses_MaintainDefault ON dbo.CustomerAddresses;
    ENABLE TRIGGER dbo.trg_CustomerPointTransactions_SyncBalance ON dbo.CustomerPointTransactions;
    ENABLE TRIGGER dbo.trg_CustomerVouchers_SyncVoucherUsage ON dbo.CustomerVouchers;

    THROW;
END CATCH;
GO

-- =============================================================================
-- PHẦN 12: VERIFY TỔNG THỂ SAU KHI NẠP
-- =============================================================================
SELECT 'Customers' AS Metric, COUNT(*) AS Cnt FROM dbo.Customers
UNION ALL SELECT 'CustomerAddresses', COUNT(*) FROM dbo.CustomerAddresses
UNION ALL SELECT 'CustomerPointTransactions', COUNT(*) FROM dbo.CustomerPointTransactions
UNION ALL SELECT 'Vouchers', COUNT(*) FROM dbo.Vouchers
UNION ALL SELECT 'CustomerVouchers', COUNT(*) FROM dbo.CustomerVouchers
UNION ALL SELECT 'CustomerReviews', COUNT(*) FROM dbo.CustomerReviews
UNION ALL SELECT 'CustomerAuditLogs', COUNT(*) FROM dbo.CustomerAuditLogs
UNION ALL SELECT 'CartItems (Abandoned)', COUNT(*) FROM dbo.CartItems
UNION ALL SELECT 'OrderDeliveries', COUNT(*) FROM dbo.OrderDeliveries
UNION ALL SELECT 'PaymentTransactions', COUNT(*) FROM dbo.PaymentTransactions
UNION ALL SELECT 'LoyaltyRules', COUNT(*) FROM dbo.LoyaltyRules;

SELECT MembershipTier, COUNT(*) AS Cnt, MIN(TotalOrders) AS MinOrd, MAX(TotalOrders) AS MaxOrd,
       MIN(TotalSpent) AS MinSpent, MAX(TotalSpent) AS MaxSpent
FROM dbo.Customers
GROUP BY MembershipTier
ORDER BY MIN(TotalSpent) DESC;

SELECT dbo.fn_CRM_ResolveCustomerSegment(TotalOrders, TotalSpent) AS Segment, COUNT(*) AS Cnt
FROM dbo.Customers
GROUP BY dbo.fn_CRM_ResolveCustomerSegment(TotalOrders, TotalSpent);

SELECT YEAR(CreatedAt) AS JoinYear, COUNT(DISTINCT MONTH(CreatedAt)) AS ActiveMonths, COUNT(*) AS NewCustomers
FROM dbo.Customers
GROUP BY YEAR(CreatedAt)
ORDER BY JoinYear;
GO
