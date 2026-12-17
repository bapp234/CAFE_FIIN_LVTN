-- =============================================================================
-- Migration/Seed: 20261216_seed_full_erp_2016_2026.sql
-- Mục tiêu: Đổ dữ liệu thực tế toàn diện 10 năm (08/2016 -> 12/2026) cho toàn bộ
--           phân hệ ERP và các phân hệ liên quan (CRM, HRM chi nhánh),
--           KHÔNG chạm vào bảng cấu hình / ca làm POS (PosTerminals, PosStoreConfigs,
--           PosPairingRequests, Shifts).
-- Idempotent: Kiểm tra dấu mốc trước khi chèn để tránh lặp dữ liệu.
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

IF EXISTS (SELECT 1 FROM dbo.Orders WHERE OrderCode = 'ORD-202612-0042')
BEGIN
    PRINT N'Dữ liệu 10 năm (08/2016 -> 12/2026) đã được đổ đầy đủ trước đó. Bỏ qua để tránh trùng lặp.';
    RETURN;
END;
GO

-- Đảm bảo cột OrderItems.SizeName đủ rộng chứa các tên size dài (vd: "Phin Sữa Lớn (Size M)")
IF COL_LENGTH('dbo.OrderItems', 'SizeName') < 120
BEGIN
    ALTER TABLE dbo.OrderItems ALTER COLUMN SizeName NVARCHAR(60) NOT NULL;
END;
GO

-- -----------------------------------------------------------------------------
-- 1. CẬP NHẬT NGÀY KHAI TRƯƠNG 5 CHI NHÁNH THEO LỘ TRÌNH 10 NĂM (2016 -> 2026)
-- -----------------------------------------------------------------------------
UPDATE dbo.Branches SET CreatedAt = '2016-08-01 08:00:00' WHERE BranchId = 1; -- Cửa hàng chính Q1
UPDATE dbo.Branches SET CreatedAt = '2019-07-01 08:00:00' WHERE BranchId = 2; -- Quận 3
UPDATE dbo.Branches SET CreatedAt = '2021-10-01 08:00:00' WHERE BranchId = 3; -- Bình Thạnh
UPDATE dbo.Branches SET CreatedAt = '2023-06-01 08:00:00' WHERE BranchId = 4; -- Phú Nhuận
UPDATE dbo.Branches SET CreatedAt = '2025-03-01 08:00:00' WHERE BranchId = 5; -- Thủ Đức
GO

-- -----------------------------------------------------------------------------
-- 2. HRM CHI NHÁNH: BỔ SUNG 8 NHÂN SỰ CHO 4 CHI NHÁNH (Q3, BT, PN, TĐ)
-- -----------------------------------------------------------------------------
DECLARE @PwdHash VARCHAR(200) = (SELECT TOP 1 PasswordHash FROM dbo.Users WHERE UserId = 1);
DECLARE @StaffRoleId INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Staff'), 4);
DECLARE @BranchRoleId INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Branch'), 3);

DECLARE @NewStaff TABLE (
    Username     VARCHAR(50),
    FullName     NVARCHAR(120),
    Phone        VARCHAR(20),
    Email        VARCHAR(120),
    EmpCode      VARCHAR(20),
    BranchId     INT,
    Position     NVARCHAR(100),
    HireDate     DATE,
    HourlyRate   DECIMAL(18,2),
    Gender       NVARCHAR(10),
    IsMgr        BIT
);

INSERT INTO @NewStaff VALUES
('ql_q3_minh',   N'Nguyễn Minh Tuấn',   '0903112201', 'minhtuan.q3@fiincoffee.vn',   'NVQL0005', 2, N'Quản lý chi nhánh',       '2019-06-20', 55000, N'male',   1),
('br_q3_hanh',   N'Phạm Mỹ Hạnh',       '0903112202', 'myhanh.q3@fiincoffee.vn',     'NVBR0006', 2, N'Nhân viên Pha chế',       '2022-04-15', 34000, N'female', 0),
('ql_bt_khoa',   N'Trần Đăng Khoa',     '0903112203', 'dangkhoa.bt@fiincoffee.vn',   'NVQL0007', 3, N'Quản lý chi nhánh',       '2021-09-25', 55000, N'male',   1),
('tn_bt_nhi',    N'Lê Ngọc Yến Nhi',    '0903112204', 'yennhi.bt@fiincoffee.vn',     'NVTN0008', 3, N'Thu ngân & Phục vụ',      '2023-02-10', 32000, N'female', 0),
('ql_pn_thao',   N'Võ Phương Thảo',     '0903112205', 'phuongthao.pn@fiincoffee.vn', 'NVQL0009', 4, N'Quản lý chi nhánh',       '2023-05-20', 54000, N'female', 1),
('br_pn_phuc',   N'Đặng Hoàng Phúc',    '0903112206', 'hoangphuc.pn@fiincoffee.vn',  'NVBR0010', 4, N'Nhân viên Pha chế',       '2024-01-08', 33000, N'male',   0),
('ql_td_nam',    N'Huỳnh Hải Nam',      '0903112207', 'hainam.td@fiincoffee.vn',     'NVQL0011', 5, N'Quản lý chi nhánh',       '2025-02-18', 52000, N'male',   1),
('tn_td_tram',   N'Bùi Bảo Trâm',       '0903112208', 'baotram.td@fiincoffee.vn',    'NVTN0012', 5, N'Thu ngân & Pha chế',      '2025-03-05', 32000, N'female', 0);

DECLARE @UName VARCHAR(50), @FName NVARCHAR(120), @Phone VARCHAR(20), @Email VARCHAR(120),
        @ECode VARCHAR(20), @BrId INT, @Pos NVARCHAR(100), @HDate DATE, @HRate DECIMAL(18,2),
        @Gen NVARCHAR(10), @IsMgr BIT, @NewUid INT;

DECLARE curStaff CURSOR LOCAL FAST_FORWARD FOR
SELECT Username, FullName, Phone, Email, EmpCode, BranchId, Position, HireDate, HourlyRate, Gender, IsMgr FROM @NewStaff;

OPEN curStaff;
FETCH NEXT FROM curStaff INTO @UName, @FName, @Phone, @Email, @ECode, @BrId, @Pos, @HDate, @HRate, @Gen, @IsMgr;
WHILE @@FETCH_STATUS = 0
BEGIN
    SELECT @NewUid = UserId FROM dbo.Users WHERE Username = @UName;
    IF @NewUid IS NULL
    BEGIN
        INSERT INTO dbo.Users (Username, PasswordHash, FullName, PhoneNumber, Email, IsActive, CreatedAt, MustChangePassword, IsEmailVerified)
        VALUES (@UName, @PwdHash, @FName, @Phone, @Email, 1, CAST(@HDate AS DATETIME2), 0, 1);
        SET @NewUid = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.UserRoles (UserId, RoleId)
        VALUES (@NewUid, CASE WHEN @IsMgr = 1 THEN @BranchRoleId ELSE @StaffRoleId END);
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeCode = @ECode)
    BEGIN
        INSERT INTO dbo.Employees (
            UserId, EmployeeCode, Position, HireDate, HourlyRate, BranchId,
            [Status], ContractType, Gender, UpdatedAt, FullName, PhoneNumber
        )
        VALUES (
            @NewUid, @ECode, @Pos, @HDate, @HRate, @BrId,
            'active', 'full_time', @Gen, SYSDATETIME(), @FName, @Phone
        );
    END;

    SET @NewUid = NULL;
    FETCH NEXT FROM curStaff INTO @UName, @FName, @Phone, @Email, @ECode, @BrId, @Pos, @HDate, @HRate, @Gen, @IsMgr;
END;
CLOSE curStaff;
DEALLOCATE curStaff;
GO

-- -----------------------------------------------------------------------------
-- 3. CRM: 60 KHÁCH HÀNG THÀNH VIÊN (08/2016 -> 12/2026) & 6 VOUCHER
-- -----------------------------------------------------------------------------
DECLARE @PwdHash2 VARCHAR(200) = (SELECT TOP 1 PasswordHash FROM dbo.Users WHERE UserId = 1);
DECLARE @CustRoleId INT = ISNULL((SELECT TOP 1 RoleId FROM dbo.Roles WHERE RoleName = 'Customer'), 10);

DECLARE @LastNames TABLE (Idx INT, Val NVARCHAR(30));
INSERT INTO @LastNames VALUES
(0,N'Nguyễn'),(1,N'Trần'),(2,N'Lê'),(3,N'Phạm'),(4,N'Hoàng'),
(5,N'Huỳnh'),(6,N'Phan'),(7,N'Vũ'),(8,N'Võ'),(9,N'Đặng');

DECLARE @MidNames TABLE (Idx INT, Val NVARCHAR(30));
INSERT INTO @MidNames VALUES
(0,N'Minh'),(1,N'Thị'),(2,N'Quốc'),(3,N'Ngọc'),(4,N'Thanh'),
(5,N'Phương'),(6,N'Gia'),(7,N'Hoài'),(8,N'Khánh'),(9,N'Đức');

DECLARE @FirstNames TABLE (Idx INT, Val NVARCHAR(30));
INSERT INTO @FirstNames VALUES
(0,N'Anh'),(1,N'Hương'),(2,N'Duy'),(3,N'Trang'),(4,N'Khang'),
(5,N'Linh'),(6,N'Huy'),(7,N'Thảo'),(8,N'Phát'),(9,N'Vy'),
(10,N'Tú'),(11,N'Nhi'),(12,N'Bảo'),(13,N'Châu'),(14,N'Long');

DECLARE @Districts TABLE (Idx INT, Val NVARCHAR(80));
INSERT INTO @Districts VALUES
(0,N'Phường Bến Thành, Quận 1, TP.HCM'),
(1,N'Phường Xuân Hòa, Quận 3, TP.HCM'),
(2,N'Phường Thạnh Mỹ Tây, Bình Thạnh, TP.HCM'),
(3,N'Phường Cầu Kiệu, Phú Nhuận, TP.HCM'),
(4,N'Phường Linh Chiểu, TP. Thủ Đức, TP.HCM'),
(5,N'Phường Tân Định, Quận 1, TP.HCM');

DECLARE @c INT = 1;
WHILE @c <= 60
BEGIN
    DECLARE @cUser VARCHAR(50) = 'kh_fiin_' + RIGHT('000' + CAST(@c AS VARCHAR(10)), 3);
    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Username = @cUser)
    BEGIN
        DECLARE @cFull NVARCHAR(120) =
            (SELECT Val FROM @LastNames WHERE Idx = (@c * 3) % 10) + N' ' +
            (SELECT Val FROM @MidNames WHERE Idx = (@c * 7) % 10) + N' ' +
            (SELECT Val FROM @FirstNames WHERE Idx = @c % 15);
        DECLARE @cPhone VARCHAR(20) = '09' + RIGHT('00000000' + CAST(18000000 + @c * 13791 AS VARCHAR(20)), 8);
        DECLARE @cEmail VARCHAR(120) = @cUser + '@gmail.com';
        DECLARE @cDate DATETIME2 = DATEADD(DAY, (@c * 61) % 3750, CAST('2016-08-05 09:00:00' AS DATETIME2));
        IF @cDate > '2026-12-10 18:00:00' SET @cDate = '2026-12-01 10:00:00';
        DECLARE @cAddr NVARCHAR(250) = CAST((10 + @c * 7) AS NVARCHAR(10)) + N' Đường số ' + CAST((1 + @c % 18) AS NVARCHAR(10)) + N', ' + (SELECT Val FROM @Districts WHERE Idx = @c % 6);
        DECLARE @cGen NVARCHAR(10) = CASE WHEN @c % 2 = 0 THEN N'Nữ' ELSE N'Nam' END;

        INSERT INTO dbo.Users (Username, PasswordHash, FullName, PhoneNumber, Email, IsActive, CreatedAt, MustChangePassword, IsEmailVerified)
        VALUES (@cUser, @PwdHash2, @cFull, @cPhone, @cEmail, 1, @cDate, 0, 1);

        DECLARE @cUid INT = CAST(SCOPE_IDENTITY() AS INT);
        INSERT INTO dbo.UserRoles (UserId, RoleId) VALUES (@cUid, @CustRoleId);

        INSERT INTO dbo.Customers (
            UserId, DefaultAddress, CreatedAt, MembershipTier, LoyaltyPoints,
            TotalOrders, TotalSpent, Gender, UpdatedAt, CustomerCode
        )
        VALUES (
            @cUid, @cAddr, @cDate, 'Standard', 0,
            0, 0, @cGen, SYSDATETIME(), 'KH' + RIGHT('0000' + CAST(@c AS VARCHAR(10)), 4)
        );
    END;
    SET @c += 1;
END;

-- 6 Vouchers thực tế
IF NOT EXISTS (SELECT 1 FROM dbo.Vouchers WHERE VoucherCode = 'FIIN10NAM')
BEGIN
    INSERT INTO dbo.Vouchers (
        VoucherCode, VoucherName, [Description], DiscountType, DiscountValue, MaxDiscountAmount,
        MinOrderAmount, PointsCost, UsageLimit, UsedCount, StartAt, EndAt, IsActive, CreatedAt
    )
    VALUES
    ('FIIN10NAM',   N'Kỷ niệm 10 năm Cà Phê Fiin',   N'Giảm 15% tối đa 30.000đ cho đơn từ 80.000đ',     'Percent',     15, 30000,  80000,   0, 2000, 0, '2026-08-01', '2026-12-31', 1, '2026-07-25'),
    ('CHAOBANMOI',  N'Ưu đãi khách hàng mới',         N'Giảm ngay 15.000đ cho đơn đầu tiên từ 50.000đ',  'FixedAmount', 15000, NULL,  50000,   0, 5000, 0, '2016-08-01', '2027-12-31', 1, '2016-08-01'),
    ('COMBOSANG',   N'Combo Cà phê sáng & Bánh',      N'Giảm 10.000đ khi mua từ 65.000đ khung giờ sáng', 'FixedAmount', 10000, NULL,  65000,  50, 3000, 0, '2019-01-01', '2027-12-31', 1, '2019-01-01'),
    ('TRACHIEU20',  N'Trà trái cây chiều thư giãn',   N'Giảm 10% tối đa 20.000đ đơn từ 90.000đ',         'Percent',     10, 20000,  90000,  80, 1500, 0, '2021-01-01', '2027-12-31', 1, '2021-01-01'),
    ('FREESHIP25',  N'Hỗ trợ giao hàng nội thành',    N'Giảm 20.000đ phí ship cho đơn giao hàng',        'FixedAmount', 20000, NULL, 120000, 100, 1000, 0, '2023-01-01', '2027-12-31', 1, '2023-01-01'),
    ('VIPFIIN35',   N'Đặc quyền thành viên VIP',      N'Giảm 20% tối đa 50.000đ dành cho khách VIP',     'Percent',     20, 50000, 150000, 200,  500, 0, '2024-01-01', '2027-12-31', 1, '2024-01-01');
END;
GO

-- -----------------------------------------------------------------------------
-- 4. ERP NHẬP HÀNG & NCC: 125 PHIẾU LỊCH SỬ (08/2016 -> 12/2026) + 5 PHIẾU ĐANG XỬ LÝ
-- -----------------------------------------------------------------------------
DECLARE @InvPool TABLE (
    RowNum       INT IDENTITY(1,1) PRIMARY KEY,
    VariantId    INT,
    ProductName  NVARCHAR(200),
    Unit         NVARCHAR(40),
    AverageCost  DECIMAL(18,2),
    CurrentStock DECIMAL(18,3),
    ReorderLevel DECIMAL(18,3)
);

INSERT INTO @InvPool (VariantId, ProductName, Unit, AverageCost, CurrentStock, ReorderLevel)
SELECT pv.VariantId, p.ProductName, p.Unit,
       CASE WHEN pv.AverageCost > 0 THEN pv.AverageCost ELSE 1500 END,
       pv.CurrentStock, pv.ReorderLevel
FROM dbo.ProductVariants pv
INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
WHERE p.TrackInventory = 1 AND p.IsActive = 1 AND pv.IsActive = 1
ORDER BY pv.VariantId;

DECLARE @InvCount INT = (SELECT COUNT(*) FROM @InvPool);

DECLARE @SupPool TABLE (RowNum INT IDENTITY(1,1) PRIMARY KEY, SupplierId INT);
INSERT INTO @SupPool (SupplierId)
SELECT SupplierId FROM dbo.Suppliers WHERE IsActive = 1 ORDER BY SupplierId;
DECLARE @SupCount INT = (SELECT COUNT(*) FROM @SupPool);

DECLARE @Vat8Id INT = ISNULL((SELECT TOP 1 TaxRateId FROM dbo.TaxRates WHERE RatePercent = 8), 1);
DECLARE @AdminUid INT = 1;
DECLARE @BuyerUid INT = ISNULL((SELECT TOP 1 UserId FROM dbo.Employees WHERE EmployeeCode = 'NVTK0003'), 1);

DECLARE @MonthIdx INT = 0; -- 0 = 2016-08 ... 124 = 2026-12
WHILE @MonthIdx <= 124
BEGIN
    DECLARE @MonthStart DATE = DATEADD(MONTH, @MonthIdx, CAST('2016-08-01' AS DATE));
    DECLARE @Yr INT = YEAR(@MonthStart);
    DECLARE @Mo INT = MONTH(@MonthStart);
    DECLARE @Ym VARCHAR(6) = FORMAT(@MonthStart, 'yyyyMM');
    DECLARE @PoDate DATETIME2 = DATEADD(HOUR, 9, DATEADD(DAY, 3 + (@MonthIdx % 8), CAST(@MonthStart AS DATETIME2)));
    IF @PoDate > '2026-12-12 16:00:00' SET @PoDate = '2026-12-05 09:30:00';
    DECLARE @RecDate DATETIME2 = DATEADD(HOUR, 28, @PoDate);

    -- Quy mô nhập hàng tăng dần theo số lượng chi nhánh đang mở
    DECLARE @Scale DECIMAL(6,2) = CASE
        WHEN @MonthStart < '2019-07-01' THEN 1.00
        WHEN @MonthStart < '2021-10-01' THEN 1.55
        WHEN @MonthStart < '2023-06-01' THEN 2.15
        WHEN @MonthStart < '2025-03-01' THEN 2.80
        ELSE 3.50
    END;

    DECLARE @SupId INT = (SELECT SupplierId FROM @SupPool WHERE RowNum = ((@MonthIdx % @SupCount) + 1));
    DECLARE @PoCode VARCHAR(30) = 'POH-' + @Ym + '-0001';
    DECLARE @PnkCode VARCHAR(30) = 'PNK-' + @Ym + '-0001';
    DECLARE @UncCode VARCHAR(30) = 'UNC-' + @Ym + '-0001';

    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @PoCode)
    BEGIN
        INSERT INTO dbo.PurchaseOrders (
            PoCode, SupplierId, BranchId, [Status], PaymentStatus,
            SubTotal, TaxAmount, TotalAmount, PaidAmount,
            Notes, CreatedBy, CreatedAt, ReceivedAt, QuotedAt, ExpectedDeliveryDate,
            InvoiceSerial, InvoiceNumber, InvoiceDate, InvoiceLookupCode,
            ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId
        )
        VALUES (
            @PoCode, @SupId, 1, 'Received', 'Paid',
            0, 0, 0, 0,
            N'Nhập nguyên vật liệu & hàng hóa định kỳ tháng ' + CAST(@Mo AS NVARCHAR(2)) + N'/' + CAST(@Yr AS NVARCHAR(4)),
            @BuyerUid, @PoDate, @RecDate, DATEADD(HOUR, 4, @PoDate), CAST(@RecDate AS DATE),
            '1C' + RIGHT(CAST(@Yr AS VARCHAR(4)), 2) + 'TFI',
            RIGHT('0000000' + CAST(1000 + @MonthIdx AS VARCHAR(10)), 7),
            CAST(@RecDate AS DATE),
            'CQT' + @Ym + RIGHT('000' + CAST(@MonthIdx AS VARCHAR(4)), 3),
            @PnkCode, N'Nguyễn Văn Giao', '152', '331', @BuyerUid
        );
        DECLARE @NewPoId INT = CAST(SCOPE_IDENTITY() AS INT);

        DECLARE @k INT = 0, @PoSub DECIMAL(18,2) = 0;
        WHILE @k < 3
        BEGIN
            DECLARE @PickRow INT = (((@MonthIdx * 3) + @k) % @InvCount) + 1;
            DECLARE @VId INT, @VName NVARCHAR(200), @VUnit NVARCHAR(40), @VCost DECIMAL(18,2), @VBal DECIMAL(18,3);
            SELECT @VId = VariantId, @VName = ProductName, @VUnit = Unit, @VCost = AverageCost, @VBal = CurrentStock
            FROM @InvPool WHERE RowNum = @PickRow;

            -- Giá vốn lịch sử điều chỉnh nhẹ theo lạm phát (85% năm 2016 -> 100% năm 2026)
            DECLARE @HistPrice DECIMAL(18,2) = ROUND(@VCost * (0.85 + (0.15 * @MonthIdx / 124.0)), 0);
            IF @HistPrice < 50 SET @HistPrice = 50;

            DECLARE @Qty DECIMAL(12,3) = CASE
                WHEN LOWER(@VUnit) IN (N'gam', N'ml') THEN ROUND(1500 * @Scale, 0)
                ELSE ROUND(20 * @Scale, 0)
            END;
            DECLARE @LSub DECIMAL(18,2) = ROUND(@Qty * @HistPrice, 0);
            DECLARE @LTax DECIMAL(18,2) = ROUND(@LSub * 0.08, 0);

            INSERT INTO dbo.PurchaseOrderItems (
                PoId, VariantId, Quantity, UnitPrice, ItemName, Unit,
                OrderedQty, ReceivedQty, TaxRateId, VatRateSnapshot,
                LineSubTotal, LineTaxAmount, LineTotal, IsUnavailable
            )
            VALUES (
                @NewPoId, @VId, @Qty, @HistPrice, @VName, @VUnit,
                @Qty, @Qty, @Vat8Id, 8.00,
                @LSub, @LTax, @LSub + @LTax, 0
            );
            SET @PoSub += @LSub;

            -- Ghi sổ cái StockIn cho mỗi quý (tối ưu số dòng Sổ cái gọn nhanh)
            IF @k = 0 AND (@MonthIdx % 2 = 0 OR @MonthIdx >= 118)
            BEGIN
                INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, CreatedBy, CreatedAt, Notes, BranchId)
                VALUES (@VId, 'StockIn', @Qty, @VBal, @BuyerUid, @RecDate, N'Nhập kho tổng theo phiếu ' + @PnkCode, 1);
            END;

            SET @k += 1;
        END;

        DECLARE @PoTax DECIMAL(18,2) = ROUND(@PoSub * 0.08, 0);
        DECLARE @PoTot DECIMAL(18,2) = @PoSub + @PoTax;

        UPDATE dbo.PurchaseOrders
        SET SubTotal = @PoSub, TaxAmount = @PoTax, TotalAmount = @PoTot, PaidAmount = @PoTot
        WHERE PoId = @NewPoId;

        INSERT INTO dbo.SupplierPayments (PoId, Amount, PaymentMethod, PaymentRefCode, PaidAt, CreatedBy, Notes, VoucherCode)
        VALUES (
            @NewPoId, @PoTot,
            CASE WHEN @MonthIdx % 5 = 0 THEN 'Cash' ELSE 'BankTransfer' END,
            'FT' + @Ym + RIGHT('0000' + CAST(@NewPoId AS VARCHAR(6)), 4),
            DATEADD(HOUR, 36, @PoDate), @AdminUid,
            N'Thanh toán tiền hàng phiếu ' + @PoCode, @UncCode
        );
    END;

    SET @MonthIdx += 1;
END;

-- 5 phiếu mua hàng tháng 12/2026 đang vận hành đủ các trạng thái quy trình (Draft, SentRfq, Quoted, Ordered, Received-Unpaid)
DECLARE @OpPos TABLE (
    Code VARCHAR(30), SupIdx INT, St VARCHAR(20), PaySt VARCHAR(20), DayOff INT, Note NVARCHAR(200)
);
INSERT INTO @OpPos VALUES
('PO-202612-0101', 1, 'Draft',    'Unpaid', 15, N'Dự trù nhập bổ sung cà phê hạt cuối tháng 12'),
('PO-202612-0102', 3, 'SentRfq',  'Unpaid', 14, N'Đã gửi Gmail yêu cầu báo giá sữa tươi & kem béo'),
('PO-202612-0103', 5, 'Quoted',   'Unpaid', 13, N'NCC đã phản hồi báo giá qua Magic Link, chờ duyệt'),
('PO-202612-0104', 7, 'Ordered',  'Unpaid', 12, N'Đã chốt đơn đặt hàng ly PET & ống hút, chờ giao'),
('PO-202612-0105', 2, 'Received', 'Unpaid', 11, N'Đã nhập kho tổng lô đường & syrup, công nợ trả sau 15 ngày');

DECLARE @OpCode VARCHAR(30), @OpSupIdx INT, @OpSt VARCHAR(20), @OpPay VARCHAR(20), @OpDay INT, @OpNote NVARCHAR(200);
DECLARE curOpPo CURSOR LOCAL FAST_FORWARD FOR SELECT Code, SupIdx, St, PaySt, DayOff, Note FROM @OpPos;
OPEN curOpPo;
FETCH NEXT FROM curOpPo INTO @OpCode, @OpSupIdx, @OpSt, @OpPay, @OpDay, @OpNote;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE PoCode = @OpCode)
    BEGIN
        DECLARE @SId INT = (SELECT SupplierId FROM @SupPool WHERE RowNum = ((@OpSupIdx - 1) % @SupCount) + 1);
        DECLARE @OpDt DATETIME2 = DATEFROMPARTS(2026, 12, @OpDay);
        DECLARE @ItemV INT, @ItemN NVARCHAR(200), @ItemU NVARCHAR(40), @ItemC DECIMAL(18,2);
        SELECT @ItemV = VariantId, @ItemN = ProductName, @ItemU = Unit, @ItemC = AverageCost
        FROM @InvPool WHERE RowNum = ((@OpSupIdx * 5) % @InvCount) + 1;

        DECLARE @OpQty DECIMAL(12,3) = CASE WHEN LOWER(@ItemU) IN (N'gam', N'ml') THEN 5000 ELSE 60 END;
        DECLARE @OpSub DECIMAL(18,2) = ROUND(@OpQty * @ItemC, 0);
        DECLARE @OpTax DECIMAL(18,2) = ROUND(@OpSub * 0.08, 0);

        INSERT INTO dbo.PurchaseOrders (
            PoCode, SupplierId, BranchId, [Status], PaymentStatus,
            SubTotal, TaxAmount, TotalAmount, PaidAmount,
            Notes, CreatedBy, CreatedAt,
            QuotedAt, ReceivedAt, ExpectedDeliveryDate,
            ReceiptCode, DeliveryPersonName, DebitAccount, CreditAccount, ReceivedByUserId
        )
        VALUES (
            @OpCode, @SId, 1, @OpSt, @OpPay,
            @OpSub, @OpTax, @OpSub + @OpTax, 0,
            @OpNote, @BuyerUid, @OpDt,
            CASE WHEN @OpSt IN ('Quoted','Ordered','Received') THEN DATEADD(HOUR, 5, @OpDt) ELSE NULL END,
            CASE WHEN @OpSt = 'Received' THEN DATEADD(DAY, 1, @OpDt) ELSE NULL END,
            DATEADD(DAY, 2, CAST(@OpDt AS DATE)),
            CASE WHEN @OpSt = 'Received' THEN 'PNK-202612-0105' ELSE NULL END,
            CASE WHEN @OpSt = 'Received' THEN N'Trần Quốc Trung' ELSE NULL END,
            '152', '331',
            CASE WHEN @OpSt = 'Received' THEN @BuyerUid ELSE NULL END
        );
        DECLARE @OpId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.PurchaseOrderItems (
            PoId, VariantId, Quantity, UnitPrice, ItemName, Unit,
            OrderedQty, ReceivedQty, TaxRateId, VatRateSnapshot,
            LineSubTotal, LineTaxAmount, LineTotal, IsUnavailable
        )
        VALUES (
            @OpId, @ItemV, @OpQty, @ItemC, @ItemN, @ItemU,
            @OpQty, CASE WHEN @OpSt = 'Received' THEN @OpQty ELSE 0 END,
            @Vat8Id, 8.00, @OpSub, @OpTax, @OpSub + @OpTax, 0
        );
    END;
    FETCH NEXT FROM curOpPo INTO @OpCode, @OpSupIdx, @OpSt, @OpPay, @OpDay, @OpNote;
END;
CLOSE curOpPo;
DEALLOCATE curOpPo;
GO

-- -----------------------------------------------------------------------------
-- 5. ERP KHO CHI NHÁNH, PHIẾU ĐIỀU CHUYỂN & LỊCH CẤP ĐỊNH KỲ (5 CHI NHÁNH)
-- -----------------------------------------------------------------------------
DECLARE @InvList TABLE (
    RowNum       INT IDENTITY(1,1) PRIMARY KEY,
    VariantId    INT,
    Unit         NVARCHAR(40),
    AverageCost  DECIMAL(18,2),
    ReorderLevel DECIMAL(18,3),
    CurrentStock DECIMAL(18,3)
);
INSERT INTO @InvList (VariantId, Unit, AverageCost, ReorderLevel, CurrentStock)
SELECT pv.VariantId, p.Unit, pv.AverageCost, pv.ReorderLevel, pv.CurrentStock
FROM dbo.ProductVariants pv
INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
WHERE p.TrackInventory = 1 AND p.IsActive = 1 AND pv.IsActive = 1
ORDER BY pv.VariantId;

DECLARE @TotalInv INT = (SELECT COUNT(*) FROM @InvList);

-- 5a. Cấp tồn kho thực tế vào dbo.BranchInventory cho cả 5 chi nhánh
--     (Đủ cả in_stock, một vài mã low_stock và chừa vài mã out_of_stock để demo cảnh báo)
DECLARE @b INT = 1;
WHILE @b <= 5
BEGIN
    DECLARE @TrCode VARCHAR(30) = 'DNCH-202612-000' + CAST(@b AS VARCHAR(2));
    DECLARE @TrDt DATETIME2 = DATEFROMPARTS(2026, 12, @b + 1);

    IF NOT EXISTS (SELECT 1 FROM dbo.StockTransfers WHERE TransferCode = @TrCode)
    BEGIN
        INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy, ApprovedBy, CreatedAt, UpdatedAt)
        VALUES (@TrCode, 1, @b, 'Periodic', 'Received', N'Cấp phát định kỳ đầu tháng 12/2026 cho chi nhánh', 1, 1, @TrDt, DATEADD(HOUR, 6, @TrDt));
        DECLARE @TId INT = CAST(SCOPE_IDENTITY() AS INT);

        -- Cấp 65/79 mã hàng về mỗi chi nhánh (để lại ~14 mã = 0 cho trạng thái Hết hàng và ~8 mã <= Reorder cho Sắp hết)
        INSERT INTO dbo.BranchInventory (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt)
        SELECT
            @b,
            il.VariantId,
            CASE
                WHEN (il.RowNum + @b) % 9 = 0 THEN ROUND(ISNULL(NULLIF(il.ReorderLevel, 0), 10) * 0.4, 0) -- low_stock
                WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1800 + ((il.RowNum * 130 + @b * 200) % 2500)
                ELSE 18 + ((il.RowNum * 5 + @b * 7) % 45)
            END,
            CASE
                WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 500
                ELSE 10
            END,
            il.AverageCost,
            DATEADD(HOUR, 6, @TrDt)
        FROM @InvList il
        WHERE (il.RowNum + @b) % 6 <> 0;

        -- Ghi 6 dòng tiêu biểu vào phiếu điều chuyển Received đầu tháng
        INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty, ApprovedQty, ReceivedQty)
        SELECT TOP 6
            @TId, bi.VariantId, bi.CurrentStock, bi.CurrentStock, bi.CurrentStock
        FROM dbo.BranchInventory bi
        WHERE bi.BranchId = @b
        ORDER BY bi.VariantId;

        INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT TOP 2
            ti.VariantId, 'Adjustment', ti.ReceivedQty, pv.CurrentStock, 1, DATEADD(HOUR, 6, @TrDt),
            N'Xuất Kho tổng cấp chi nhánh theo phiếu ' + @TrCode, @b
        FROM dbo.StockTransferItems ti
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
        WHERE ti.TransferId = @TId;
    END;
    SET @b += 1;
END;

-- 5b. Bổ sung 40 phiếu điều chuyển lịch sử (2019 -> 11/2026) đã hoàn tất (Received)
DECLARE @ht INT = 1;
WHILE @ht <= 40
BEGIN
    DECLARE @HtDt DATETIME2 = DATEADD(MONTH, @ht * 2, CAST('2019-08-10 08:30:00' AS DATETIME2));
    IF @HtDt > '2026-11-25 17:00:00' SET @HtDt = DATEADD(DAY, -@ht, CAST('2026-11-28 09:00:00' AS DATETIME2));
    DECLARE @HtBr INT = CASE
        WHEN @HtDt < '2021-10-01' THEN 1 + (@ht % 2)
        WHEN @HtDt < '2023-06-01' THEN 1 + (@ht % 3)
        WHEN @HtDt < '2025-03-01' THEN 1 + (@ht % 4)
        ELSE 1 + (@ht % 5)
    END;
    DECLARE @HtCode VARCHAR(30) = 'DNCH-' + FORMAT(@HtDt, 'yyyyMM') + '-' + RIGHT('0000' + CAST(100 + @ht AS VARCHAR(6)), 4);

    IF NOT EXISTS (SELECT 1 FROM dbo.StockTransfers WHERE TransferCode = @HtCode)
    BEGIN
        INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy, ApprovedBy, CreatedAt, UpdatedAt)
        VALUES (@HtCode, 1, @HtBr, CASE WHEN @ht % 3 = 0 THEN 'ExtraRequest' ELSE 'Periodic' END, 'Received',
                N'Cấp nguyên vật liệu định kỳ từ Kho tổng', 1, 1, @HtDt, DATEADD(HOUR, 5, @HtDt));
        DECLARE @HtId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty, ApprovedQty, ReceivedQty)
        SELECT @HtId, il.VariantId,
               CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1500 ELSE 20 END,
               CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1500 ELSE 20 END,
               CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1500 ELSE 20 END
        FROM @InvList il
        WHERE il.RowNum IN (((@ht * 3) % @TotalInv) + 1, ((@ht * 3 + 5) % @TotalInv) + 1);
    END;
    SET @ht += 1;
END;

-- 5c. 6 phiếu điều chuyển tháng 12/2026 đang mở để demo duyệt & nhận hàng:
--     3 Requested (chờ Kho tổng duyệt), 2 Approved (đang giao -> bấm Xác nhận nhận hàng), 1 Rejected
DECLARE @OpenTr TABLE (Code VARCHAR(30), ToBr INT, St VARCHAR(20), Note NVARCHAR(200), DayNum INT);
INSERT INTO @OpenTr VALUES
('DNCH-202612-0011', 2, 'Requested', N'Đề nghị cấp bổ sung cà phê Robusta & sữa đặc cho cuối tuần', 15),
('DNCH-202612-0012', 4, 'Requested', N'Bổ sung ly PET 500ml và nắp cầu đang gần cạn', 15),
('DNCH-202612-0013', 5, 'Requested', N'Xin cấp thêm bánh ngọt & đá viên chi nhánh Thủ Đức', 16),
('DNCH-202612-0014', 2, 'Approved',  N'Kho tổng đã xuất giao chi nhánh Quận 3 — chờ ký nhận', 14),
('DNCH-202612-0015', 3, 'Approved',  N'Kho tổng đã xuất giao chi nhánh Bình Thạnh — đang vận chuyển', 15),
('DNCH-202612-0016', 5, 'Rejected',  N'Từ chối do chi nhánh vừa nhận lô tương tự hôm qua', 13);

DECLARE @OTrCode VARCHAR(30), @OTrBr INT, @OTrSt VARCHAR(20), @OTrNote NVARCHAR(200), @OTrDay INT;
DECLARE curOTr CURSOR LOCAL FAST_FORWARD FOR SELECT Code, ToBr, St, Note, DayNum FROM @OpenTr;
OPEN curOTr;
FETCH NEXT FROM curOTr INTO @OTrCode, @OTrBr, @OTrSt, @OTrNote, @OTrDay;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.StockTransfers WHERE TransferCode = @OTrCode)
    BEGIN
        DECLARE @OTrDt DATETIME2 = DATEFROMPARTS(2026, 12, @OTrDay);
        INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy, ApprovedBy, CreatedAt, UpdatedAt)
        VALUES (@OTrCode, 1, @OTrBr, 'ExtraRequest', @OTrSt, @OTrNote, 1,
                CASE WHEN @OTrSt IN ('Approved','Rejected') THEN 1 ELSE NULL END,
                @OTrDt, DATEADD(HOUR, 2, @OTrDt));
        DECLARE @OTrId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty, ApprovedQty, ReceivedQty)
        SELECT TOP 3
            @OTrId, il.VariantId,
            CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1000 ELSE 15 END,
            CASE WHEN @OTrSt = 'Approved' THEN (CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 1000 ELSE 15 END) ELSE 0 END,
            0
        FROM @InvList il
        WHERE il.RowNum > (@OTrBr * 7)
        ORDER BY il.RowNum;
    END;
    FETCH NEXT FROM curOTr INTO @OTrCode, @OTrBr, @OTrSt, @OTrNote, @OTrDay;
END;
CLOSE curOTr;
DEALLOCATE curOTr;

-- 5d. 15 Quy tắc cấp hàng định kỳ (PeriodicSupplyRules) cho 5 chi nhánh
IF NOT EXISTS (SELECT 1 FROM dbo.PeriodicSupplyRules)
BEGIN
    DECLARE @pb INT = 1;
    WHILE @pb <= 5
    BEGIN
        INSERT INTO dbo.PeriodicSupplyRules (BranchId, VariantId, SupplyCycle, DefaultQty, NextSupplyDate, IsActive)
        SELECT TOP 3
            @pb,
            il.VariantId,
            CASE WHEN il.RowNum % 2 = 0 THEN 'Weekly' ELSE 'BiWeekly' END,
            CASE WHEN LOWER(il.Unit) IN (N'gam', N'ml') THEN 2000 ELSE 30 END,
            DATEADD(DAY, @pb + 2, CAST('2026-12-16' AS DATE)),
            1
        FROM @InvList il
        WHERE il.RowNum BETWEEN 1 AND 15
        ORDER BY (il.RowNum + @pb * 3) % 15;
        SET @pb += 1;
    END;
END;
GO

-- -----------------------------------------------------------------------------
-- 6. ĐƠN HÀNG & HÓA ĐƠN VAT 10 NĂM (08/2016 -> 12/2026) + GIÁM SÁT ĐƠN + HAO HỤT
--    (KHÔNG gắn ShiftId / PosDeviceCode để tách biệt sạch khỏi POS)
-- -----------------------------------------------------------------------------
DECLARE @MenuPool TABLE (
    RowNum      INT IDENTITY(1,1) PRIMARY KEY,
    VariantId   INT,
    ProductId   INT,
    ProductName NVARCHAR(200),
    SizeName    NVARCHAR(50),
    BasePrice   DECIMAL(18,2)
);
INSERT INTO @MenuPool (VariantId, ProductId, ProductName, SizeName, BasePrice)
SELECT pv.VariantId, p.ProductId, p.ProductName, pv.SizeName, pv.BasePrice
FROM dbo.ProductVariants pv
INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
WHERE p.CanBeSold = 1 AND p.IsActive = 1 AND pv.IsActive = 1 AND pv.BasePrice > 0
ORDER BY pv.VariantId;
DECLARE @MenuCount INT = (SELECT COUNT(*) FROM @MenuPool);

DECLARE @CustPool TABLE (RowNum INT IDENTITY(1,1) PRIMARY KEY, CustomerId INT, CreatedAt DATETIME2);
INSERT INTO @CustPool (CustomerId, CreatedAt)
SELECT CustomerId, CreatedAt FROM dbo.Customers ORDER BY CustomerId;
DECLARE @CustCount INT = (SELECT COUNT(*) FROM @CustPool);

DECLARE @Vat8 INT = ISNULL((SELECT TOP 1 TaxRateId FROM dbo.TaxRates WHERE RatePercent = 8), 1);

DECLARE @m INT = 0; -- 0 = 2016-08 ... 124 = 2026-12
DECLARE @InvSeq INT = 1;

WHILE @m <= 124
BEGIN
    DECLARE @MStart DATE = DATEADD(MONTH, @m, CAST('2016-08-01' AS DATE));
    DECLARE @YM VARCHAR(6) = FORMAT(@MStart, 'yyyyMM');
    DECLARE @DaysInM INT = CASE WHEN @m = 124 THEN 15 ELSE DAY(EOMONTH(@MStart)) END;

    -- Số chi nhánh đang mở tại tháng @MStart
    DECLARE @ActiveBranches INT = CASE
        WHEN @MStart < '2019-07-01' THEN 1
        WHEN @MStart < '2021-10-01' THEN 2
        WHEN @MStart < '2023-06-01' THEN 3
        WHEN @MStart < '2025-03-01' THEN 4
        ELSE 5
    END;

    -- Số đơn/tháng tăng trưởng đều theo quy mô chuỗi (12 -> 34 đơn/tháng; tháng 12/2026 có 42 đơn)
    DECLARE @OrdersThisMonth INT = CASE
        WHEN @m = 124 THEN 42
        ELSE 12 + (@ActiveBranches - 1) * 5 + (@m % 4)
    END;

    DECLARE @o INT = 1;
    WHILE @o <= @OrdersThisMonth
    BEGIN
        DECLARE @ODay INT = 1 + ((@o * 7 + @m * 3) % @DaysInM);
        DECLARE @OHour INT = 7 + ((@o * 5 + @m) % 14); -- 07:00 -> 20:59
        DECLARE @OMin INT = (@o * 17 + @m * 11) % 60;
        DECLARE @ODt DATETIME2 = DATEADD(MINUTE, @OMin, DATEADD(HOUR, @OHour, CAST(DATEFROMPARTS(YEAR(@MStart), MONTH(@MStart), @ODay) AS DATETIME2)));
        DECLARE @OBr INT = 1 + ((@o + @m) % @ActiveBranches);
        DECLARE @OCode VARCHAR(30) = 'ORD-' + @YM + '-' + RIGHT('0000' + CAST(@o AS VARCHAR(6)), 4);
        IF EXISTS (SELECT 1 FROM dbo.Orders WHERE OrderCode = @OCode)
        BEGIN
            SET @InvSeq += 1;
            SET @o += 1;
            CONTINUE;
        END;

        DECLARE @OType VARCHAR(20) = CASE (@o + @m) % 10
            WHEN 0 THEN 'OnlineDelivery'
            WHEN 1 THEN 'OnlineDelivery'
            WHEN 2 THEN 'OnlinePickUp'
            WHEN 3 THEN 'TakeAway'
            WHEN 4 THEN 'TakeAway'
            WHEN 5 THEN 'TakeAway'
            ELSE 'InStore'
        END;

        -- 70% đơn gắn khách hàng thành viên (đã đăng ký), 30% khách vãng lai
        DECLARE @OCustId INT = NULL;
        IF (@o % 10) < 7 AND @CustCount > 0
        BEGIN
            SELECT @OCustId = CustomerId FROM @CustPool WHERE RowNum = ((@m * 11 + @o * 3) % @CustCount) + 1;
        END;

        DECLARE @VCode VARCHAR(30) = NULL;
        DECLARE @Disc DECIMAL(18,2) = 0;
        DECLARE @ShipFee DECIMAL(18,2) = CASE WHEN @OType = 'OnlineDelivery' THEN 15000 ELSE 0 END;

        -- Tạo 1..3 món cho mỗi đơn
        DECLARE @ItemCnt INT = 1 + ((@o + @m) % 3);
        DECLARE @Sub DECIMAL(18,2) = 0;

        DECLARE @PickItems TABLE (
            VariantId INT, ProductName NVARCHAR(200), SizeName NVARCHAR(50),
            UnitPrice DECIMAL(18,2), Qty INT, LineTotal DECIMAL(18,2)
        );
        DELETE FROM @PickItems;

        DECLARE @it INT = 0;
        WHILE @it < @ItemCnt
        BEGIN
            DECLARE @MRow INT = ((@m * 13 + @o * 7 + @it * 19) % @MenuCount) + 1;
            DECLARE @MVar INT, @MName NVARCHAR(200), @MSize NVARCHAR(50), @MPrice DECIMAL(18,2);
            SELECT @MVar = VariantId, @MName = ProductName, @MSize = SizeName, @MPrice = BasePrice
            FROM @MenuPool WHERE RowNum = @MRow;

            DECLARE @IQty INT = CASE WHEN (@o + @it) % 6 = 0 THEN 2 ELSE 1 END;
            INSERT INTO @PickItems VALUES (@MVar, @MName, @MSize, @MPrice, @IQty, @MPrice * @IQty);
            SET @Sub += (@MPrice * @IQty);
            SET @it += 1;
        END;

        IF @Sub >= 80000 AND (@o % 7 = 0)
        BEGIN
            SET @VCode = CASE WHEN @m >= 120 THEN 'FIIN10NAM' ELSE 'COMBOSANG' END;
            SET @Disc = CASE WHEN @VCode = 'FIIN10NAM' THEN ROUND(@Sub * 0.15, 0) ELSE 10000 END;
            IF @Disc > 30000 SET @Disc = 30000;
        END;

        DECLARE @Tot DECIMAL(18,2) = @Sub - @Disc + @ShipFee;
        IF @Tot < 0 SET @Tot = 0;
        DECLARE @Net DECIMAL(18,2) = ROUND(@Tot / 1.08, 0);
        DECLARE @Tax DECIMAL(18,2) = @Tot - @Net;

        INSERT INTO dbo.Orders (
            OrderCode, OrderType, CustomerId, CashierId, ShiftId,
            OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount,
            CreatedAt, UpdatedAt, BranchId, TaxAmount, RoundingAmount,
            PreBillPrintCount, IsPreBillLocked, VoucherCode, PointsUsed
        )
        VALUES (
            @OCode, @OType, @OCustId, 1, NULL,
            'Completed', 'Paid', @Sub, @Disc, @ShipFee, @Tot,
            @ODt, DATEADD(MINUTE, 12, @ODt), @OBr, @Tax, 0,
            0, 0, @VCode, 0
        );
        DECLARE @NewOrdId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.OrderItems (
            OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
            KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
        )
        SELECT
            @NewOrdId, VariantId, ProductName, SizeName, UnitPrice, Qty, LineTotal,
            'Served', 1, 0, 100, 100
        FROM @PickItems;

        INSERT INTO dbo.VatInvoices (
            OrderId, BranchId, TaxRateId, InvoiceSeries, InvoiceNumber, LookupCode,
            StoreTaxCode, VatRateSnapshot, NetAmount, VatAmount, GrandTotal, IssuedAt
        )
        VALUES (
            @NewOrdId, @OBr, @Vat8,
            '1C' + RIGHT(CAST(YEAR(@MStart) AS VARCHAR(4)), 2) + 'TFI',
            RIGHT('0000000' + CAST(@InvSeq AS VARCHAR(10)), 7),
            'FIIN' + @YM + RIGHT('00000' + CAST(@InvSeq AS VARCHAR(8)), 5),
            '0318999888', 8.00, @Net, @Tax, @Tot, DATEADD(MINUTE, 12, @ODt)
        );
        SET @InvSeq += 1;

        SET @o += 1;
    END;

    -- Ghi 1 bút toán tổng hợp OrderDeduct / tháng vào Sổ cái kho (từ 08/2016 -> 12/2026)
    DECLARE @DedVar INT, @DedBal DECIMAL(18,3);
    SELECT TOP 1 @DedVar = pv.VariantId, @DedBal = pv.CurrentStock
    FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE p.ProductCode = 'NL-CF-ROB';
    IF @DedVar IS NOT NULL
    BEGIN
        INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, CreatedBy, CreatedAt, Notes, BranchId)
        VALUES (
            @DedVar, 'OrderDeduct', 250 * @ActiveBranches, @DedBal, 1,
            CASE WHEN @m = 124 THEN CAST('2026-12-15 21:00:00' AS DATETIME2) ELSE DATEADD(HOUR, 21, CAST(EOMONTH(@MStart) AS DATETIME2)) END,
            N'Xuất kho tự động theo đơn bán hàng tháng ' + FORMAT(@MStart, 'MM/yyyy'),
            1
        );
    END;

    SET @m += 1;
END;
GO

-- 6b. 8 Đơn hàng ĐANG VẬN HÀNH TRỰC TIẾP (Live Orders) ngày 16/12/2026 cho tab Giám sát đơn
DECLARE @LiveSpecs TABLE (
    Code VARCHAR(30), OType VARCHAR(20), St VARCHAR(20), PaySt VARCHAR(20), BrId INT, MinsAgo INT
);
INSERT INTO @LiveSpecs VALUES
('ORD-202612-9001', 'OnlineDelivery', 'Pending',    'Unpaid', 1, 5),
('ORD-202612-9002', 'OnlinePickUp',   'Pending',    'Paid',   2, 9),
('ORD-202612-9003', 'OnlineDelivery', 'Confirmed',  'Paid',   3, 14),
('ORD-202612-9004', 'InStore',        'Confirmed',  'Paid',   1, 18),
('ORD-202612-9005', 'TakeAway',       'Processing', 'Paid',   4, 22),
('ORD-202612-9006', 'OnlineDelivery', 'Processing', 'Paid',   5, 25),
('ORD-202612-9007', 'OnlinePickUp',   'Ready',      'Paid',   2, 31),
('ORD-202612-9008', 'OnlineDelivery', 'Delivering', 'Paid',   1, 38);

DECLARE @LCode VARCHAR(30), @LType VARCHAR(20), @LSt VARCHAR(20), @LPay VARCHAR(20), @LBr INT, @LMins INT;
DECLARE curLive CURSOR LOCAL FAST_FORWARD FOR SELECT Code, OType, St, PaySt, BrId, MinsAgo FROM @LiveSpecs;
OPEN curLive;
FETCH NEXT FROM curLive INTO @LCode, @LType, @LSt, @LPay, @LBr, @LMins;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Orders WHERE OrderCode = @LCode)
    BEGIN
        DECLARE @LDt DATETIME2 = DATEADD(MINUTE, -@LMins, SYSDATETIME());
        DECLARE @LCust INT = (SELECT TOP 1 CustomerId FROM dbo.Customers ORDER BY NEWID());
        DECLARE @LVar INT, @LName NVARCHAR(200), @LSize NVARCHAR(50), @LPrice DECIMAL(18,2);
        SELECT TOP 1 @LVar = pv.VariantId, @LName = p.ProductName, @LSize = pv.SizeName, @LPrice = pv.BasePrice
        FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE p.CanBeSold = 1 AND pv.BasePrice > 0 ORDER BY NEWID();

        DECLARE @LShip DECIMAL(18,2) = CASE WHEN @LType = 'OnlineDelivery' THEN 15000 ELSE 0 END;
        DECLARE @LSub DECIMAL(18,2) = @LPrice * 2;
        DECLARE @LTot DECIMAL(18,2) = @LSub + @LShip;

        INSERT INTO dbo.Orders (
            OrderCode, OrderType, CustomerId, CashierId, ShiftId,
            OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount,
            CreatedAt, UpdatedAt, BranchId, TaxAmount, RoundingAmount, PreBillPrintCount, IsPreBillLocked, PointsUsed
        )
        VALUES (
            @LCode, @LType, @LCust, 1, NULL,
            @LSt, @LPay, @LSub, 0, @LShip, @LTot,
            @LDt, @LDt, @LBr, ROUND(@LTot - @LTot / 1.08, 0), 0, 0, 0, 0
        );
        DECLARE @LOid INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.OrderItems (
            OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
            KdsStatus, IsStickerPrinted, LineDiscountAmount, IcePercent, SugarPercent
        )
        VALUES (
            @LOid, @LVar, @LName, @LSize, @LPrice, 2, @LSub,
            CASE WHEN @LSt IN ('Ready','Delivering') THEN 'Ready' WHEN @LSt = 'Processing' THEN 'Preparing' ELSE 'Pending' END,
            0, 0, 70, 70
        );
    END;
    FETCH NEXT FROM curLive INTO @LCode, @LType, @LSt, @LPay, @LBr, @LMins;
END;
CLOSE curLive;
DEALLOCATE curLive;

-- 6c. 14 Đơn hủy / Trả món gắn InventoryDisposalReviews (5 PendingManagerReview + 9 Reviewed) + bút toán WasteLoss
DECLARE @DispSpecs TABLE (
    Idx INT, Code VARCHAR(30), BrId INT, RStatus VARCHAR(30), SitType VARCHAR(40),
    Reason NVARCHAR(200), MgrNote NVARCHAR(250), DaysAgo INT
);
INSERT INTO @DispSpecs VALUES
(1,  'ORD-202612-8001', 1, 'PendingManagerReview', 'MadeWrong',        N'Pha nhầm mức đường, khách đổi lại ly mới',              NULL, 0),
(2,  'ORD-202612-8002', 2, 'PendingManagerReview', 'Spilled',          N'Đổ ly trà trái cây lúc mang ra bàn',                     NULL, 0),
(3,  'ORD-202612-8003', 3, 'PendingManagerReview', 'CustomerCancelled',N'Khách hủy đơn online khi barista đã pha xong',           NULL, 1),
(4,  'ORD-202612-8004', 4, 'PendingManagerReview', 'QualityIssue',     N'Sữa tạo bọt bị tách lớp, hủy pha lại ly mới',            NULL, 1),
(5,  'ORD-202612-8005', 5, 'PendingManagerReview', 'CustomerNoShow',   N'Khách đặt lấy tại quán nhưng không đến nhận sau 2 giờ',  NULL, 2),
(6,  'ORD-202612-8006', 1, 'Reviewed',             'MadeWrong',        N'Pha nhầm size M thay vì size L',                         N'Đã duyệt ghi nhận hao hụt nguyên liệu pha chế', 4),
(7,  'ORD-202612-8007', 2, 'Reviewed',             'Spilled',          N'Rớt bánh Croissant khi đóng hộp mang đi',                N'Đã xác nhận hủy hàng bán thẳng', 7),
(8,  'ORD-202612-8008', 3, 'Reviewed',             'CustomerCancelled',N'Khách đổi ý hủy đơn trước khi pha chế',                  N'Chưa pha chế — duyệt hoàn kho 100%', 10),
(9,  'ORD-202612-8009', 1, 'Reviewed',             'QualityIssue',     N'Cà phê chiết xuất quá gắt, pha lại ly mới cho khách',    N'Duyệt ghi nhận hao hụt 18g cà phê bột', 14),
(10, 'ORD-202611-8010', 4, 'Reviewed',             'CustomerNoShow',   N'Shipper không liên hệ được khách giao hàng',             N'Hủy ly đá xay, hoàn kho bánh chưa mở hộp', 25),
(11, 'ORD-202610-8011', 2, 'Reviewed',             'MadeWrong',        N'Khách gọi không đá nhưng pha có đá',                     N'Duyệt ghi nhận hao hụt', 50),
(12, 'ORD-202609-8012', 5, 'Reviewed',             'Spilled',          N'Đổ ly bạc xỉu tại quầy pha chế',                         N'Đã kiểm tra camera quầy và duyệt hao hụt', 85),
(13, 'ORD-202608-8013', 1, 'Reviewed',             'CustomerCancelled',N'Khách hủy đơn online do chờ giao lâu',                   N'Hoàn kho vật tư không hư hỏng', 115),
(14, 'ORD-202606-8014', 3, 'Reviewed',             'QualityIssue',     N'Bánh Tiramisu gần hết hạn trong ngày',                   N'Duyệt xuất hủy cuối ngày theo quy định ATTP', 175);

DECLARE @DIdx INT, @DCode VARCHAR(30), @DBr INT, @DSt VARCHAR(30), @DSit VARCHAR(40), @DRea NVARCHAR(200), @DMgr NVARCHAR(250), @DDays INT;
DECLARE curDisp CURSOR LOCAL FAST_FORWARD FOR SELECT Idx, Code, BrId, RStatus, SitType, Reason, MgrNote, DaysAgo FROM @DispSpecs;
OPEN curDisp;
FETCH NEXT FROM curDisp INTO @DIdx, @DCode, @DBr, @DSt, @DSit, @DRea, @DMgr, @DDays;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Orders WHERE OrderCode = @DCode)
    BEGIN
        DECLARE @DDt DATETIME2 = DATEADD(DAY, -@DDays, SYSDATETIME());
        DECLARE @DVar INT, @DName NVARCHAR(200), @DSize NVARCHAR(50), @DPrice DECIMAL(18,2);
        SELECT TOP 1 @DVar = pv.VariantId, @DName = p.ProductName, @DSize = pv.SizeName, @DPrice = pv.BasePrice
        FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE p.CanBeSold = 1 AND pv.BasePrice > 0 ORDER BY (pv.VariantId + @DIdx * 7) % 87;

        INSERT INTO dbo.Orders (
            OrderCode, OrderType, CustomerId, CashierId, ShiftId,
            OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount,
            CancelReason, CreatedAt, UpdatedAt, BranchId, TaxAmount, RoundingAmount, PreBillPrintCount, IsPreBillLocked, PointsUsed
        )
        VALUES (
            @DCode, 'InStore', NULL, 1, NULL,
            'Cancelled', 'Refunded', @DPrice, 0, 0, @DPrice,
            @DRea, @DDt, DATEADD(MINUTE, 15, @DDt), @DBr, 0, 0, 0, 0, 0
        );
        DECLARE @DOid INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.OrderItems (
            OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice,
            KdsStatus, IsStickerPrinted, LineDiscountAmount, VoidReason, VoidedByUserId, VoidedAt
        )
        VALUES (
            @DOid, @DVar, @DName, @DSize, @DPrice, 1, @DPrice,
            'Voided', 0, 0, @DRea, 1, DATEADD(MINUTE, 10, @DDt)
        );

        INSERT INTO dbo.InventoryDisposalReviews (OrderId, ReviewStatus, SituationType, ManagerDecisionNotes, ReviewedBy, ReviewedAt)
        VALUES (
            @DOid, @DSt, @DSit, @DMgr,
            CASE WHEN @DSt = 'Reviewed' THEN 1 ELSE NULL END,
            CASE WHEN @DSt = 'Reviewed' THEN DATEADD(HOUR, 2, @DDt) ELSE NULL END
        );

        IF @DSt = 'Reviewed'
        BEGIN
            DECLARE @WVar INT, @WBal DECIMAL(18,3);
            SELECT TOP 1 @WVar = pv.VariantId, @WBal = pv.CurrentStock
            FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
            WHERE p.TrackInventory = 1 ORDER BY (pv.VariantId + @DIdx * 5) % 79;

            INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
            VALUES (@WVar, 'WasteLoss', 1, @WBal, @DOid, 1, DATEADD(HOUR, 2, @DDt), N'Hao hụt / hủy món theo phiếu ' + @DCode, @DBr);
        END;
    END;
    FETCH NEXT FROM curDisp INTO @DIdx, @DCode, @DBr, @DSt, @DSit, @DRea, @DMgr, @DDays;
END;
CLOSE curDisp;
DEALLOCATE curDisp;
GO

-- -----------------------------------------------------------------------------
-- 7. ĐỒNG BỘ THỐNG KÊ CRM (KHÁCH HÀNG, ĐIỂM THƯỞNG, VOUCHER, ĐÁNH GIÁ SẢN PHẨM)
-- -----------------------------------------------------------------------------
UPDATE c
SET c.TotalOrders   = ISNULL(agg.OrdCnt, 0),
    c.TotalSpent    = ISNULL(agg.Spent, 0),
    c.LoyaltyPoints = CAST(FLOOR(ISNULL(agg.Spent, 0) / 10000.0) AS INT),
    c.MembershipTier = CASE
        WHEN ISNULL(agg.Spent, 0) >= 8000000 THEN 'VIP'
        WHEN ISNULL(agg.Spent, 0) >= 4000000 THEN 'Gold'
        WHEN ISNULL(agg.Spent, 0) >= 1500000 THEN 'Silver'
        ELSE 'Standard'
    END,
    c.UpdatedAt = SYSDATETIME()
FROM dbo.Customers c
LEFT JOIN (
    SELECT CustomerId, COUNT(*) AS OrdCnt, SUM(TotalAmount) AS Spent
    FROM dbo.Orders
    WHERE CustomerId IS NOT NULL AND OrderStatus = 'Completed' AND PaymentStatus = 'Paid'
    GROUP BY CustomerId
) agg ON agg.CustomerId = c.CustomerId;

-- Cập nhật UsedCount trên Vouchers theo số đơn thực tế đã áp mã
UPDATE v
SET v.UsedCount = ISNULL(u.Cnt, 0)
FROM dbo.Vouchers v
LEFT JOIN (
    SELECT VoucherCode, COUNT(*) AS Cnt
    FROM dbo.Orders
    WHERE VoucherCode IS NOT NULL
    GROUP BY VoucherCode
) u ON u.VoucherCode = v.VoucherCode;

-- Tạo CustomerPointTransactions (tích điểm Earn từ đơn hàng mới nhất của mỗi khách)
IF NOT EXISTS (SELECT 1 FROM dbo.CustomerPointTransactions)
BEGIN
    INSERT INTO dbo.CustomerPointTransactions (CustomerId, ReferenceOrderId, TransactionType, Points, BalanceAfter, [Description], CreatedAt)
    SELECT
        c.CustomerId,
        lo.OrderId,
        'Earn',
        c.LoyaltyPoints,
        c.LoyaltyPoints,
        N'Tích điểm lũy kế thành viên Cà Phê Fiin',
        ISNULL(lo.CreatedAt, c.CreatedAt)
    FROM dbo.Customers c
    OUTER APPLY (
        SELECT TOP 1 OrderId, CreatedAt FROM dbo.Orders WHERE CustomerId = c.CustomerId ORDER BY CreatedAt DESC
    ) lo
    WHERE c.LoyaltyPoints > 0;
END;

-- Tạo CustomerVouchers (Available & Used) cho khách hàng
IF NOT EXISTS (SELECT 1 FROM dbo.CustomerVouchers)
BEGIN
    DECLARE @V1 INT = (SELECT TOP 1 VoucherId FROM dbo.Vouchers WHERE VoucherCode = 'FIIN10NAM');
    DECLARE @V2 INT = (SELECT TOP 1 VoucherId FROM dbo.Vouchers WHERE VoucherCode = 'COMBOSANG');
    IF @V1 IS NOT NULL
    BEGIN
        INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, [Status], RedeemedAt)
        SELECT TOP 25 CustomerId, @V1, 'Available', DATEADD(DAY, -5, SYSDATETIME())
        FROM dbo.Customers ORDER BY TotalSpent DESC;
    END;
    IF @V2 IS NOT NULL
    BEGIN
        INSERT INTO dbo.CustomerVouchers (CustomerId, VoucherId, [Status], RedeemedAt, UsedAt)
        SELECT TOP 15 CustomerId, @V2, 'Used', DATEADD(DAY, -20, SYSDATETIME()), DATEADD(DAY, -10, SYSDATETIME())
        FROM dbo.Customers ORDER BY CustomerId ASC;
    END;
END;

-- Tạo 60 Đánh giá sản phẩm (CustomerReviews) trải từ 2020 -> 12/2026
IF NOT EXISTS (SELECT 1 FROM dbo.CustomerReviews)
BEGIN
    DECLARE @Comments TABLE (Idx INT, Rating TINYINT, Body NVARCHAR(300), Reply NVARCHAR(300));
    INSERT INTO @Comments VALUES
    (0, 5, N'Cà phê đậm vị Sài Gòn xưa, thơm béo vừa miệng, không bị gắt cổ.', N'Cà Phê Fiin cảm ơn bạn đã yêu thích hương vị rang mộc của quán ạ!'),
    (1, 5, N'Bạc xỉu và cà phê kem muối uống cực kỳ cuốn, giao hàng đá vẫn còn nguyên.', N'Cảm ơn bạn đã ủng hộ Cà Phê Fiin, hẹn gặp lại bạn ở lần đặt tới nhé!'),
    (2, 4, N'Trà trái cây tươi, vị thanh mát. Giờ trưa giao hơi đông nên đợi thêm 5 phút.', N'Fiin xin ghi nhận góp ý về thời gian giao giờ cao điểm để cải thiện nhanh hơn ạ.'),
    (3, 5, N'Bánh Croissant nóng giòn, ăn kèm cà phê đen đá rất hợp buổi sáng.', N'Cảm ơn bạn nhiều! Sáng nào Fiin cũng nướng bánh mới mỗi mẻ ạ.'),
    (4, 5, N'Không gian quán ấm cúng, nhân viên pha chế nhiệt tình và nhanh nhẹn.', NULL),
    (5, 4, N'Cà phê cốt dừa đá xay béo thơm, ít ngọt sẽ hợp khẩu vị mình hơn.', NULL),
    (6, 3, N'Nước ép cam ngon nhưng lần này giao thiếu ống hút, quán lưu ý kiểm tra kỹ nhé.', N'Fiin thành thật xin lỗi vì sơ suất đóng gói, quán đã nhắc lại quầy kiểm tra kỹ hơn ạ!'),
    (7, 5, N'Trà sữa trân châu đường đen dẻo thơm, uống 10 năm nay vẫn giữ chất lượng ổn định.', N'Cảm ơn bạn đã đồng hành cùng Cà Phê Fiin suốt chặng đường 10 năm!');

    INSERT INTO dbo.CustomerReviews (CustomerId, OrderId, ProductId, Rating, Comment, AdminReply, RepliedByUserId, RepliedAt, IsVisible, CreatedAt)
    SELECT TOP 60
        o.CustomerId,
        o.OrderId,
        pv.ProductId,
        cm.Rating,
        cm.Body,
        cm.Reply,
        CASE WHEN cm.Reply IS NOT NULL THEN 1 ELSE NULL END,
        CASE WHEN cm.Reply IS NOT NULL THEN DATEADD(HOUR, 6, o.CreatedAt) ELSE NULL END,
        1,
        DATEADD(HOUR, 2, o.CreatedAt)
    FROM (
        SELECT o.OrderId, o.CustomerId, o.CreatedAt,
               ROW_NUMBER() OVER (ORDER BY o.CreatedAt DESC) AS rn
        FROM dbo.Orders o
        WHERE o.CustomerId IS NOT NULL AND o.OrderStatus = 'Completed' AND o.CreatedAt >= '2020-01-01'
    ) o
    CROSS APPLY (SELECT TOP 1 VariantId FROM dbo.OrderItems WHERE OrderId = o.OrderId) oi
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    INNER JOIN @Comments cm ON cm.Idx = o.rn % 8
    WHERE o.rn % 20 = 1;
END;
GO

-- -----------------------------------------------------------------------------
-- 8. ĐỒNG BỘ sp_ERP_GetDashboardSummary TÍNH SỐ LIỆU THẬT (PO, CÔNG NỢ, GIÁ VỐN BOM)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetDashboardSummary
    @BranchId INT = NULL,
    @Year     INT = NULL,
    @Month    INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Year  = ISNULL(@Year, YEAR(SYSDATETIME()));
    SET @Month = ISNULL(@Month, MONTH(SYSDATETIME()));

    SELECT
        ISNULL((SELECT SUM(pv.CurrentStock * pv.AverageCost) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1), 0) AS TotalInventoryValue,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1 AND pv.CurrentStock > 0 AND pv.CurrentStock <= pv.ReorderLevel) AS LowStockCount,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1 AND pv.CurrentStock <= 0) AS OutOfStockCount,
        (SELECT COUNT(*) FROM dbo.ProductVariants pv INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.IsActive = 1 AND pv.IsActive = 1 AND p.TrackInventory = 1) AS TotalSkuCount,
        ISNULL((SELECT SUM(TotalAmount) FROM dbo.PurchaseOrders WHERE [Status] = 'Received' AND YEAR(ISNULL(ReceivedAt, CreatedAt)) = @Year AND MONTH(ISNULL(ReceivedAt, CreatedAt)) = @Month), 0) AS MonthlyPurchaseTotal,
        (SELECT COUNT(*) FROM dbo.PurchaseOrders WHERE [Status] IN ('Draft','SentRfq','Quoted','Ordered')) AS PendingPoCount,
        ISNULL((SELECT SUM(CASE WHEN TotalAmount > PaidAmount THEN TotalAmount - PaidAmount ELSE 0 END) FROM dbo.PurchaseOrders WHERE [Status] = 'Received' AND PaymentStatus <> 'Paid'), 0) AS TotalSupplierDebt,
        ISNULL((
            SELECT SUM(TotalAmount)
            FROM dbo.Orders
            WHERE OrderStatus = 'Completed'
              AND PaymentStatus = 'Paid'
              AND (@BranchId IS NULL OR @BranchId <= 0 OR BranchId = @BranchId)
              AND YEAR(CreatedAt) = @Year
              AND MONTH(CreatedAt) = @Month
        ), 0) AS MonthlyGrossRevenue;

    SELECT TOP 20
        pv.VariantId AS Id,
        p.ProductCode AS Code,
        p.ProductName AS Name,
        p.Unit,
        pv.CurrentStock,
        pv.ReorderLevel AS MinStock,
        CASE WHEN pv.CurrentStock <= 0 THEN 'out_of_stock' ELSE 'low_stock' END AS [Status]
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND p.TrackInventory = 1
      AND pv.CurrentStock <= pv.ReorderLevel
    ORDER BY pv.CurrentStock ASC;

    ;WITH VariantUnitCost AS (
        SELECT
            pv.VariantId,
            CASE
                WHEN p.TrackInventory = 1 AND p.CanBeSold = 1 THEN pv.AverageCost
                ELSE ISNULL(r.BomCost, 0)
            END AS UnitCogs
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        OUTER APPLY (
            SELECT SUM(pr.Quantity * iv.AverageCost) AS BomCost
            FROM dbo.ProductRecipes pr
            INNER JOIN dbo.ProductVariants iv ON iv.VariantId = pr.ComponentVariantId
            WHERE pr.VariantId = pv.VariantId AND ISNULL(pr.IsOptional, 0) = 0
        ) r
    ),
    OrderCogs AS (
        SELECT
            oi.OrderId,
            SUM(oi.Quantity * ISNULL(vuc.UnitCogs, 0)) AS OrderCogsAmt
        FROM dbo.OrderItems oi
        LEFT JOIN VariantUnitCost vuc ON vuc.VariantId = oi.VariantId
        WHERE ISNULL(oi.KdsStatus, '') <> 'Voided'
        GROUP BY oi.OrderId
    )
    SELECT
        CONCAT(N'T', MONTH(o.CreatedAt), '/', YEAR(o.CreatedAt)) AS [Month],
        ISNULL(SUM(o.TotalAmount), 0) AS Revenue,
        ROUND(ISNULL(SUM(ISNULL(oc.OrderCogsAmt, 0)), 0), 0) AS Cogs,
        ROUND(ISNULL(SUM(o.TotalAmount) - SUM(ISNULL(oc.OrderCogsAmt, 0)), 0), 0) AS GrossProfit,
        COUNT(*) AS OrderCount
    FROM dbo.Orders o
    LEFT JOIN OrderCogs oc ON oc.OrderId = o.OrderId
    WHERE o.OrderStatus = 'Completed'
      AND o.PaymentStatus = 'Paid'
      AND (@BranchId IS NULL OR @BranchId <= 0 OR o.BranchId = @BranchId)
      AND YEAR(o.CreatedAt) = @Year
    GROUP BY YEAR(o.CreatedAt), MONTH(o.CreatedAt)
    ORDER BY MONTH(o.CreatedAt);
END;
GO

PRINT N'=== ĐÃ ĐỔ XONG DỮ LIỆU 10 NĂM (08/2016 -> 12/2026) CHO ERP & CÁC PHÂN HỆ LIÊN QUAN (TRỪ POS) ===';
GO
