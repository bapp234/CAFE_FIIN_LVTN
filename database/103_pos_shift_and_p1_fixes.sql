/* ==========================================================================
   103_pos_shift_and_p1_fixes.sql
   1) dbo.sp_POS_OpenShift           : Mo ca that trong dbo.Shifts cho POS
   2) dbo.sp_ERP_SimulatePosAdvanceStatus : Bo sung PreparedAt / DeliveringAt /
      DeliveryDistanceKm / EstimatedDeliveryAt / DeliveredAt de Tracking ETA chuan
   3) dbo.sp_CUST_PlaceOrder + BranchDeliverySettings: Dong bo phi ship 15.000d
      (FreeShipMinOrder = 200.000d cho Branch 1, bo qua nguong <= 0)
   4) dbo.CmsStaticPages (CMS_DIARY_BOOK): Cap nhat 5 anh cf-*.png sang Cloudinary
   ========================================================================== */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 1. dbo.sp_POS_OpenShift (Idempotent: neu terminal dang co ca Open thi tra ve)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_OpenShift
    @BranchId     INT,
    @TerminalId   INT           = NULL,
    @TerminalCode VARCHAR(30)   = NULL,
    @CashierId    INT,
    @StartingCash DECIMAL(18,0) = 0,
    @Notes        NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @BranchId IS NULL OR @BranchId <= 0
        THROW 52101, N'Chi nhánh không hợp lệ khi mở ca POS.', 1;

    IF @CashierId IS NULL OR @CashierId <= 0
        THROW 52102, N'Nhân viên thu ngân không hợp lệ.', 1;

    IF ISNULL(@StartingCash, 0) < 0
        THROW 52103, N'Tiền mặt đầu ca không được âm.', 1;

    DECLARE @ResolvedTerminalId INT = @TerminalId;
    DECLARE @ResolvedCode VARCHAR(30) = NULLIF(LTRIM(RTRIM(@TerminalCode)), '');

    IF @ResolvedTerminalId IS NULL AND @ResolvedCode IS NOT NULL
    BEGIN
        SELECT TOP 1 @ResolvedTerminalId = TerminalId
        FROM dbo.PosTerminals
        WHERE BranchId = @BranchId AND TerminalCode = @ResolvedCode AND IsActive = 1;
    END;

    IF @ResolvedCode IS NULL AND @ResolvedTerminalId IS NOT NULL
    BEGIN
        SELECT TOP 1 @ResolvedCode = TerminalCode
        FROM dbo.PosTerminals
        WHERE TerminalId = @ResolvedTerminalId;
    END;

    IF @ResolvedTerminalId IS NULL
    BEGIN
        SELECT TOP 1 @ResolvedTerminalId = TerminalId, @ResolvedCode = ISNULL(@ResolvedCode, TerminalCode)
        FROM dbo.PosTerminals
        WHERE BranchId = @BranchId AND IsActive = 1
        ORDER BY TerminalId ASC;
    END;

    BEGIN TRAN;

    DECLARE @OpenShiftId INT = NULL;
    SELECT TOP 1 @OpenShiftId = s.ShiftId
    FROM dbo.Shifts s WITH (UPDLOCK, HOLDLOCK)
    LEFT JOIN dbo.PosTerminals t ON t.TerminalId = s.TerminalId
    WHERE s.BranchId = @BranchId
      AND s.ShiftStatus = 'Open'
      AND (
          (@ResolvedTerminalId IS NOT NULL AND s.TerminalId = @ResolvedTerminalId)
          OR (@ResolvedCode IS NOT NULL AND (t.TerminalCode = @ResolvedCode OR s.PosDeviceCode = @ResolvedCode))
          OR (@ResolvedTerminalId IS NULL AND @ResolvedCode IS NULL)
      )
    ORDER BY s.StartTime DESC;

    IF @OpenShiftId IS NULL
    BEGIN
        INSERT INTO dbo.Shifts (
            CashierId, StartTime, StartingCash, TotalCashSales, ShiftStatus,
            Notes, ClientShiftId, BranchId, PosDeviceCode,
            TotalCashIn, TotalCashOut, ExpectedCash, TerminalId
        )
        VALUES (
            @CashierId, SYSDATETIME(), ISNULL(@StartingCash, 0), 0, 'Open',
            @Notes, NEWID(), @BranchId, @ResolvedCode,
            0, 0, ISNULL(@StartingCash, 0), @ResolvedTerminalId
        );

        SET @OpenShiftId = CAST(SCOPE_IDENTITY() AS INT);
    END;

    COMMIT TRAN;

    SELECT f.*, u.FullName AS CashierName
    FROM dbo.fn_POS_GetShiftCashSummary(@OpenShiftId) f
    INNER JOIN dbo.Users u ON u.UserId = f.CashierId;
END;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 2. dbo.sp_ERP_SimulatePosAdvanceStatus (Bo sung moc thoi gian & ETA giao hang)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SimulatePosAdvanceStatus
    @OrderId    INT,
    @NextStatus VARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @CustomerId INT, @Total DECIMAL(18,2), @CurStatus VARCHAR(30), @OrderBranchId INT;
    SELECT @CustomerId = CustomerId, @Total = TotalAmount, @CurStatus = OrderStatus, @OrderBranchId = BranchId
    FROM dbo.Orders WITH (UPDLOCK, HOLDLOCK)
    WHERE OrderId = @OrderId;

    IF @CurStatus IS NULL OR @CurStatus = 'Cancelled'
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Đơn hàng không tồn tại hoặc đã hủy.', 16, 1);
        RETURN;
    END;

    DECLARE @NowVn DATETIME2 = DATEADD(HOUR, 7, SYSUTCDATETIME());

    UPDATE dbo.Orders
    SET OrderStatus         = @NextStatus,
        PaymentStatus       = CASE WHEN @NextStatus = 'Completed' THEN 'Paid' ELSE PaymentStatus END,
        PreparedAt          = CASE WHEN @NextStatus IN ('Ready', 'Delivering', 'Completed') THEN ISNULL(PreparedAt, @NowVn) ELSE PreparedAt END,
        DeliveringAt        = CASE WHEN @NextStatus = 'Delivering' THEN ISNULL(DeliveringAt, @NowVn) ELSE DeliveringAt END,
        DeliveryDistanceKm  = CASE WHEN @NextStatus = 'Delivering' THEN ISNULL(DeliveryDistanceKm, 2.5) ELSE DeliveryDistanceKm END,
        EstimatedDeliveryAt = CASE WHEN @NextStatus = 'Delivering' THEN ISNULL(EstimatedDeliveryAt, DATEADD(MINUTE, 22, @NowVn)) ELSE EstimatedDeliveryAt END,
        DeliveredAt         = CASE WHEN @NextStatus = 'Completed' THEN ISNULL(DeliveredAt, @NowVn) ELSE DeliveredAt END,
        UpdatedAt           = @NowVn
    WHERE OrderId = @OrderId;

    IF @NextStatus = 'Processing'
       AND NOT EXISTS (SELECT 1 FROM dbo.InventoryTransactions WHERE ReferenceOrderId = @OrderId AND TransactionType = 'OrderDeduct')
    BEGIN
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId = @OrderId,
            @BranchId = @OrderBranchId,
            @Direction = -1,
            @PerformedByUserId = 1,
            @Reason = N'Trừ kho tự động theo đơn';
    END;

    IF @NextStatus = 'Completed' AND @CustomerId IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM dbo.CustomerPointTransactions WHERE ReferenceOrderId = @OrderId AND TransactionType = 'Earn')
    BEGIN
        DECLARE @Earned INT = ISNULL(dbo.fn_CRM_CalculateFiinPoints(@Total, CAST(@NowVn AS DATE)), 0);
        DECLARE @CurPts INT;
        SELECT @CurPts = LoyaltyPoints FROM dbo.Customers WITH (UPDLOCK, ROWLOCK) WHERE CustomerId = @CustomerId;

        UPDATE dbo.Customers
        SET TotalOrders = TotalOrders + 1,
            TotalSpent = TotalSpent + @Total,
            LoyaltyPoints = LoyaltyPoints + @Earned,
            UpdatedAt = @NowVn
        WHERE CustomerId = @CustomerId;

        IF @Earned > 0
        BEGIN
            INSERT INTO dbo.CustomerPointTransactions (CustomerId, ReferenceOrderId, TransactionType, Points, BalanceAfter, [Description])
            VALUES (@CustomerId, @OrderId, 'Earn', @Earned, @CurPts + @Earned, N'Tích Điểm Fiin từ đơn hàng #' + CAST(@OrderId AS NVARCHAR));
        END;
    END;

    COMMIT TRAN;
END;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 3. Dong bo phi giao hang 15.000d (FreeShipMinOrder = 200.000d)
-- ============================================================================
UPDATE dbo.BranchDeliverySettings
SET FreeShipMinOrder = 200000.00
WHERE ISNULL(FreeShipMinOrder, 0) <= 0;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CUST_PlaceOrder
    @UserId            INT,
    @OrderType         VARCHAR(20) = 'OnlineDelivery',
    @CustomerVoucherId INT         = NULL,
    @BranchId          INT         = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.CartItems WHERE CustomerId = @CustomerId)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Giỏ hàng đang trống.', 16, 1);
        RETURN;
    END;

    DECLARE @SubTotal DECIMAL(18,2) = (
        SELECT ISNULL(SUM(pv.BasePrice * ci.Quantity), 0)
        FROM dbo.CartItems ci
        JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
        WHERE ci.CustomerId = @CustomerId
    );

    -- Tu dong tinh uu dai Combo Tu Chon (ghep cap 1 Do uong le + 1 Banh ngot le = giam 10.000d/cap)
    DECLARE @DrinkQty INT = 0, @PastryQty INT = 0;
    SELECT
        @DrinkQty  = ISNULL(SUM(CASE WHEN p.CategoryId IN (1, 2, 3, 4) AND ISNULL(p.ProductType, '') <> 'COMBO' THEN ci.Quantity ELSE 0 END), 0),
        @PastryQty = ISNULL(SUM(CASE WHEN p.CategoryId = 5 AND ISNULL(p.ProductType, '') <> 'COMBO' THEN ci.Quantity ELSE 0 END), 0)
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId;

    DECLARE @PairCount INT = CASE WHEN @DrinkQty < @PastryQty THEN @DrinkQty ELSE @PastryQty END;
    DECLARE @PairDiscount DECIMAL(18,2) = CAST(@PairCount * 10000 AS DECIMAL(18,2));

    DECLARE @VoucherDiscount DECIMAL(18,2) = 0;
    DECLARE @VoucherId INT = NULL;
    IF @CustomerVoucherId IS NOT NULL
    BEGIN
        SELECT @VoucherId = cv.VoucherId
        FROM dbo.CustomerVouchers cv
        WHERE cv.CustomerVoucherId = @CustomerVoucherId AND cv.CustomerId = @CustomerId AND cv.[Status] = 'Available';

        IF @VoucherId IS NOT NULL
            SET @VoucherDiscount = dbo.fn_CUST_CalculateVoucherDiscount(@VoucherId, @SubTotal);
    END;

    DECLARE @Discount DECIMAL(18,2) = @PairDiscount + @VoucherDiscount;
    IF @Discount > @SubTotal SET @Discount = @SubTotal;

    DECLARE @ShipFee DECIMAL(18,2) = 0;
    IF @OrderType = 'OnlineDelivery'
    BEGIN
        DECLARE @CfgShipFee DECIMAL(18,2) = NULL;
        SELECT TOP 1
            @CfgShipFee = CASE
                WHEN ISNULL(FreeShipMinOrder, 0) > 0 AND @SubTotal >= FreeShipMinOrder THEN 0
                ELSE ISNULL(BaseShippingFee, 15000)
            END
        FROM dbo.BranchDeliverySettings
        WHERE (@BranchId IS NULL OR BranchId = @BranchId) AND IsDeliveryEnabled = 1
        ORDER BY CASE WHEN BranchId = @BranchId THEN 0 ELSE 1 END, BranchId ASC;

        SET @ShipFee = ISNULL(@CfgShipFee, 15000);
    END;

    DECLARE @Total DECIMAL(18,2) = CASE WHEN @SubTotal - @Discount + @ShipFee < 0 THEN 0 ELSE @SubTotal - @Discount + @ShipFee END;
    DECLARE @OrderCode VARCHAR(30) = 'ORD-' + FORMAT(SYSDATETIME(), 'yyMMddHHmmss');

    INSERT INTO dbo.Orders (OrderCode, OrderType, CustomerId, BranchId, OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount)
    VALUES (@OrderCode, @OrderType, @CustomerId, @BranchId, 'Pending', 'Unpaid', @SubTotal, @Discount, @ShipFee, @Total);

    DECLARE @OrderId INT = SCOPE_IDENTITY();

    INSERT INTO dbo.OrderItems (OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice, Notes)
    SELECT @OrderId, ci.VariantId, p.ProductName, pv.SizeName, pv.BasePrice, ci.Quantity, pv.BasePrice * ci.Quantity, ci.Notes
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId;

    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @OrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @UserId,
        @Reason = N'Xuất kho đơn hàng Web';

    IF @VoucherId IS NOT NULL AND @VoucherDiscount > 0
    BEGIN
        UPDATE dbo.CustomerVouchers SET [Status] = 'Used', UsedAt = SYSDATETIME(), UsedOrderId = @OrderId
        WHERE CustomerVoucherId = @CustomerVoucherId;
        UPDATE dbo.Vouchers SET UsedCount = UsedCount + 1 WHERE VoucherId = @VoucherId;
    END;

    DELETE FROM dbo.CartItems WHERE CustomerId = @CustomerId;

    COMMIT TRAN;
    SELECT @OrderId AS OrderId, @OrderCode AS OrderCode, @Total AS TotalAmount;
END;
GO

-- ============================================================================
-- 4. Cap nhat 5 anh Sổ Nhật Ký 3D trong dbo.CmsStaticPages sang Cloudinary
-- ============================================================================
UPDATE dbo.CmsStaticPages
SET ContentJson = REPLACE(
        REPLACE(
            REPLACE(
                REPLACE(
                    REPLACE(
                        ContentJson,
                        N'/assets/images/products/cf-den.png',
                        N'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204138/fiin/products/cf-den.png'
                    ),
                    N'/assets/images/products/cf-sua.png',
                    N'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204145/fiin/products/cf-sua.png'
                ),
                N'/assets/images/products/cf-bacxiu.png',
                N'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204131/fiin/products/cf-bacxiu.png'
            ),
            N'/assets/images/products/cf-kemuoi.png',
            N'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204141/fiin/products/cf-kemuoi.png'
        ),
        N'/assets/images/products/cf-trung.png',
        N'https://res.cloudinary.com/dtcndan1a/image/upload/f_auto,q_auto/v1798204148/fiin/products/cf-trung.png'
    ),
    UpdatedAt = SYSDATETIME()
WHERE PageCode = 'CMS_DIARY_BOOK'
  AND ContentJson LIKE N'%/assets/images/products/cf-%';
GO

PRINT N'=== 103_pos_shift_and_p1_fixes.sql APPLIED SUCCESSFULLY ===';
GO
