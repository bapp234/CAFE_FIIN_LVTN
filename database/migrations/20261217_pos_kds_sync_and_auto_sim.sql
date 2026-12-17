-- ============================================================================
-- MIGRATION: 20261217_pos_kds_sync_and_auto_sim.sql
-- Mục đích:
--   1) Bổ sung công tắc giả lập Barista tự pha (EnableAutoKdsSimulation) trên dbo.PosStoreConfigs
--      để quản trị viên bật/tắt tại Web Admin -> ERP -> Thiết lập POS.
--   2) Cung cấp 2 Stored Procedures cho KDS chạy thật qua SQL Server:
--      - dbo.sp_POS_GetKdsQueue     : Lấy hàng chờ phiếu pha chế theo Chi nhánh (FIFO)
--      - dbo.sp_POS_UpdateKdsStatus : Cập nhật trạng thái từng món hoặc cả đơn (Sent/Preparing/Ready)
-- ============================================================================
SET NOCOUNT ON;
GO

IF COL_LENGTH('dbo.PosStoreConfigs', 'EnableAutoKdsSimulation') IS NULL
BEGIN
    ALTER TABLE dbo.PosStoreConfigs
        ADD EnableAutoKdsSimulation BIT NOT NULL
            CONSTRAINT DF_PosStoreConfigs_AutoKdsSim DEFAULT (0);
END;
GO

-- ============================================================================
-- 1. Cập nhật sp_POS_GetStoreConfigs (ERP -> Thiết lập POS)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetStoreConfigs
    @BranchId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address AS BranchAddress,
        ISNULL(c.EnableFloorMap, 1)          AS EnableFloorMap,
        ISNULL(c.AllowMultiOrderPerTable, 1) AS AllowMultiOrderPerTable,
        ISNULL(c.EnableKds, 1)               AS EnableKds,
        ISNULL(c.EnableAutoKdsSimulation, 0) AS EnableAutoKdsSimulation,
        ISNULL(c.StoreTaxCode, '0316891975') AS StoreTaxCode,
        ISNULL(c.InvoiceSeries, '1C26TFC')   AS InvoiceSeries
    FROM dbo.Branches b
    LEFT JOIN dbo.PosStoreConfigs c ON c.BranchId = b.BranchId
    WHERE (@BranchId IS NULL OR b.BranchId = @BranchId)
    ORDER BY b.BranchId;
END;
GO

-- ============================================================================
-- 2. Cập nhật sp_POS_UpdateStoreConfig (giữ default = 0 để tương thích ngược)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_UpdateStoreConfig
    @BranchId                INT,
    @EnableFloorMap          BIT,
    @AllowMultiOrderPerTable BIT,
    @EnableKds               BIT,
    @EnableAutoKdsSimulation BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EffectiveAutoSim BIT = CASE WHEN @EnableKds = 1 THEN ISNULL(@EnableAutoKdsSimulation, 0) ELSE 0 END;

    IF EXISTS (SELECT 1 FROM dbo.PosStoreConfigs WHERE BranchId = @BranchId)
    BEGIN
        UPDATE dbo.PosStoreConfigs
        SET EnableFloorMap          = @EnableFloorMap,
            AllowMultiOrderPerTable = @AllowMultiOrderPerTable,
            EnableKds               = @EnableKds,
            EnableAutoKdsSimulation = @EffectiveAutoSim,
            UpdatedAt               = SYSDATETIME()
        WHERE BranchId = @BranchId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.PosStoreConfigs (
            BranchId, EnableFloorMap, AllowMultiOrderPerTable, EnableKds, EnableAutoKdsSimulation
        )
        VALUES (
            @BranchId, @EnableFloorMap, @AllowMultiOrderPerTable, @EnableKds, @EffectiveAutoSim
        );
    END;

    SELECT
        BranchId,
        EnableFloorMap,
        AllowMultiOrderPerTable,
        EnableKds,
        EnableAutoKdsSimulation,
        StoreTaxCode,
        InvoiceSeries,
        UpdatedAt
    FROM dbo.PosStoreConfigs
    WHERE BranchId = @BranchId;
END;
GO

-- ============================================================================
-- 3. Cập nhật sp_POS_GetBootstrap (trả thêm EnableAutoKdsSimulation ở result set 1)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetBootstrap
    @BranchId     INT,
    @TerminalCode VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT * INTO #ActiveTables FROM dbo.fn_POS_GetTableStatus(@BranchId);

    SELECT TOP 1
        b.BranchId, b.BranchCode, b.BranchName, b.Address AS BranchAddress,
        t.TerminalId, t.TerminalCode, t.TerminalName,
        ISNULL(c.EnableFloorMap, 1)          AS EnableFloorMap,
        ISNULL(c.AllowMultiOrderPerTable, 1) AS AllowMultiOrderPerTable,
        ISNULL(c.EnableKds, 1)               AS EnableKds,
        ISNULL(c.EnableAutoKdsSimulation, 0) AS EnableAutoKdsSimulation,
        ISNULL(c.StoreTaxCode, '0316891975') AS StoreTaxCode,
        ISNULL(c.InvoiceSeries, '1C26TFC')   AS InvoiceSeries
    FROM dbo.Branches b
    LEFT JOIN dbo.PosStoreConfigs c ON c.BranchId = b.BranchId
    LEFT JOIN dbo.PosTerminals t ON t.BranchId = b.BranchId AND t.IsActive = 1 AND (@TerminalCode IS NULL OR t.TerminalCode = @TerminalCode)
    WHERE b.BranchId = @BranchId
    ORDER BY CASE WHEN t.TerminalCode = @TerminalCode THEN 0 ELSE 1 END, t.TerminalId;

    DECLARE @OpenShiftId INT;
    SELECT TOP 1 @OpenShiftId = s.ShiftId
    FROM dbo.Shifts s
    LEFT JOIN dbo.PosTerminals t ON t.TerminalId = s.TerminalId
    WHERE s.BranchId = @BranchId AND s.ShiftStatus = 'Open'
      AND (@TerminalCode IS NULL OR t.TerminalCode = @TerminalCode OR s.PosDeviceCode = @TerminalCode)
    ORDER BY s.StartTime DESC;

    SELECT f.*, u.FullName AS CashierName
    FROM dbo.fn_POS_GetShiftCashSummary(@OpenShiftId) f
    INNER JOIN dbo.Users u ON u.UserId = f.CashierId;

    SELECT AreaId, AreaName, DisplayOrder FROM dbo.DiningAreas WHERE BranchId = @BranchId AND IsActive = 1 ORDER BY DisplayOrder, AreaId;
    SELECT TableId, AreaId, AreaName, TableCode, TableName, ActiveOrderCount, WaitingHandoffCount, ActiveTotalAmount, EarliestOpenedAt, LiveStatus FROM #ActiveTables ORDER BY AreaId, TableCode;

    SELECT TOP 1 TaxRateId, TaxCode, TaxName, RatePercent, IsTaxInclusive
    FROM dbo.TaxRates
    WHERE IsActive = 1 AND EffectiveFrom <= CAST(SYSDATETIME() AS DATE) AND (EffectiveTo IS NULL OR EffectiveTo >= CAST(SYSDATETIME() AS DATE))
    ORDER BY IsDefault DESC, TaxRateId ASC;

    SELECT CategoryId, CategoryName FROM dbo.Categories WHERE IsActive = 1 ORDER BY DisplayOrder, CategoryId;

    SELECT p.ProductId, ISNULL(p.CategoryId, 0) AS CategoryId, p.ProductCode, p.ProductName,
           ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
           p.ImageUrl, p.IsPerishable
    FROM dbo.Products p
    WHERE p.IsActive = 1 AND p.CanBeSold = 1 AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY p.ProductId;

    SELECT pv.VariantId, pv.ProductId, pv.SizeName, pv.BasePrice, va.MaxSellableQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(@BranchId) va ON va.VariantId = pv.VariantId
    WHERE pv.IsActive = 1 AND p.IsActive = 1 AND p.CanBeSold = 1 AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY pv.ProductId, pv.BasePrice;

    SELECT ToppingId, ToppingName, Price FROM dbo.Toppings WHERE IsActive = 1 ORDER BY ToppingId;

    SELECT TOP 100 c.CustomerId, u.FullName, ISNULL(u.PhoneNumber, '') AS PhoneNumber, c.LoyaltyPoints
    FROM dbo.Customers c INNER JOIN dbo.Users u ON u.UserId = c.UserId WHERE u.IsActive = 1
    ORDER BY c.LoyaltyPoints DESC, c.CustomerId;

    SELECT VoucherCode, VoucherName, DiscountType, DiscountValue, MinOrderAmount
    FROM dbo.Vouchers
    WHERE IsActive = 1 AND StartAt <= SYSDATETIME() AND EndAt >= SYSDATETIME() AND (UsageLimit IS NULL OR UsedCount < UsageLimit)
    ORDER BY VoucherId;
END;
GO

-- ============================================================================
-- 4. SP mới: Lấy hàng chờ KDS thật theo Chi nhánh (FIFO)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_GetKdsQueue
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        o.OrderId,
        o.OrderCode,
        o.OrderType,
        o.OrderStatus,
        o.PaymentStatus,
        o.DiningTableId,
        dt.TableName,
        u.FullName     AS CustomerName,
        u.PhoneNumber  AS CustomerPhone,
        o.VoucherCode,
        o.SubTotal,
        o.DiscountAmount,
        o.RoundingAmount,
        o.TotalAmount,
        ISNULL(pay.CashAmount, 0)   AS CashAmount,
        ISNULL(pay.VietQrAmount, 0) AS VietQrAmount,
        o.CreatedAt,
        o.UpdatedAt
    INTO #KdsOrders
    FROM dbo.Orders o
    LEFT JOIN dbo.DiningTables dt ON dt.TableId = o.DiningTableId
    LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
    LEFT JOIN dbo.Users u ON u.UserId = c.UserId
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN pt.PaymentMethod = 'Cash' THEN pt.Amount ELSE 0 END) AS CashAmount,
            SUM(CASE WHEN pt.PaymentMethod <> 'Cash' THEN pt.Amount ELSE 0 END) AS VietQrAmount
        FROM dbo.PaymentTransactions pt
        WHERE pt.OrderId = o.OrderId
          AND ISNULL(pt.TransactionType, 'Payment') <> 'Refund'
    ) pay
    WHERE o.BranchId = @BranchId
      AND o.OrderStatus IN ('Preparing', 'Ready')
      AND ISNULL(o.PaymentStatus, '') <> 'Refunded'
      AND o.CreatedAt >= DATEADD(HOUR, -24, SYSDATETIME())
    ORDER BY o.CreatedAt ASC, o.OrderId ASC;

    -- Result set 1: Danh sách phiếu KDS (FIFO)
    SELECT *
    FROM #KdsOrders
    ORDER BY CreatedAt ASC, OrderId ASC;

    -- Result set 2: Chi tiết từng món của các phiếu trên
    SELECT
        oi.OrderItemId,
        oi.OrderId,
        oi.VariantId,
        ISNULL(pv.ProductId, 0) AS ProductId,
        oi.ProductName,
        ISNULL(oi.SizeName, N'M') AS SizeName,
        oi.UnitPrice,
        oi.Quantity,
        oi.TotalPrice,
        ISNULL(oi.IcePercent, 100)   AS IcePercent,
        ISNULL(oi.SugarPercent, 100) AS SugarPercent,
        ISNULL(oi.Notes, N'')        AS Notes,
        ISNULL(NULLIF(oi.KdsStatus, ''), 'Sent') AS KdsStatus,
        ISNULL(oi.IsStickerPrinted, 1) AS IsStickerPrinted,
        oi.VoidReason
    FROM dbo.OrderItems oi
    INNER JOIN #KdsOrders ko ON ko.OrderId = oi.OrderId
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    ORDER BY oi.OrderId ASC, oi.OrderItemId ASC;
END;
GO

-- ============================================================================
-- 5. SP mới: Cập nhật trạng thái pha chế KDS (1 món hoặc toàn bộ đơn)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_POS_UpdateKdsStatus
    @BranchId    INT,
    @OrderId     INT,
    @OrderItemId INT         = NULL,
    @NextStatus  VARCHAR(20) -- 'Sent' | 'Preparing' | 'Ready'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @NextStatus NOT IN ('Sent', 'Preparing', 'Ready')
    BEGIN
        RAISERROR(N'Trạng thái KDS không hợp lệ (chỉ nhận Sent, Preparing hoặc Ready).', 16, 1);
        RETURN;
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Orders
        WHERE OrderId = @OrderId
          AND BranchId = @BranchId
          AND OrderStatus NOT IN ('Completed', 'Cancelled')
    )
    BEGIN
        RAISERROR(N'Không tìm thấy đơn đang pha chế thuộc chi nhánh này.', 16, 1);
        RETURN;
    END;

    BEGIN TRAN;

    IF @OrderItemId IS NOT NULL AND @OrderItemId > 0
    BEGIN
        UPDATE dbo.OrderItems
        SET KdsStatus = @NextStatus
        WHERE OrderId = @OrderId
          AND OrderItemId = @OrderItemId
          AND ISNULL(KdsStatus, 'Sent') <> 'Voided';
    END
    ELSE
    BEGIN
        UPDATE dbo.OrderItems
        SET KdsStatus = @NextStatus
        WHERE OrderId = @OrderId
          AND ISNULL(KdsStatus, 'Sent') <> 'Voided';
    END;

    DECLARE @TotalActive INT = 0, @TotalReady INT = 0;
    SELECT
        @TotalActive = COUNT(*),
        @TotalReady  = SUM(CASE WHEN KdsStatus = 'Ready' THEN 1 ELSE 0 END)
    FROM dbo.OrderItems
    WHERE OrderId = @OrderId
      AND ISNULL(KdsStatus, 'Sent') <> 'Voided';

    DECLARE @NewOrderStatus VARCHAR(20) = CASE
        WHEN @TotalActive > 0 AND @TotalActive = @TotalReady THEN 'Ready'
        ELSE 'Preparing'
    END;

    UPDATE dbo.Orders
    SET OrderStatus = @NewOrderStatus,
        UpdatedAt   = SYSDATETIME()
    WHERE OrderId = @OrderId
      AND BranchId = @BranchId;

    COMMIT TRAN;

    SELECT
        @OrderId        AS OrderId,
        @NewOrderStatus AS OrderStatus,
        @TotalActive    AS ActiveItemCount,
        @TotalReady     AS ReadyItemCount;
END;
GO
