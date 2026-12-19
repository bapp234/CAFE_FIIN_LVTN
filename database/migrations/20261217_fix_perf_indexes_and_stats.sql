-- ============================================================================
-- MIGRATION: 20261217_fix_perf_indexes_and_stats.sql
-- Mục đích:
--   1) Bổ sung các index còn thiếu cho các bảng nóng (>31k dòng) nhằm triệt tiêu
--      lỗi Execution Timeout Expired ở POS Bootstrap, KDS, Đơn hàng & Khách hàng.
--   2) Cập nhật thống kê phân bố dữ liệu (Statistics) để SQL Server lập execution
--      plan chuẩn ngay lập tức sau khi seed dữ liệu 10 năm.
-- ============================================================================
SET NOCOUNT ON;
GO

-- 1. PaymentTransactions(ShiftId) -> tối ưu dbo.fn_POS_GetShiftCashSummary (trong sp_POS_GetBootstrap)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.PaymentTransactions')
      AND name = N'IX_PaymentTransactions_ShiftId'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_PaymentTransactions_ShiftId
        ON dbo.PaymentTransactions (ShiftId)
        INCLUDE (PaymentMethod, TransactionType, Amount);
END;
GO

-- 2. CashDrawerTransactions(ShiftId) -> tối ưu phần thu/chi két trong dbo.fn_POS_GetShiftCashSummary
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.CashDrawerTransactions')
      AND name = N'IX_CashDrawerTransactions_ShiftId'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_CashDrawerTransactions_ShiftId
        ON dbo.CashDrawerTransactions (ShiftId)
        INCLUDE (TxType, Amount);
END;
GO

-- 3. Orders(CustomerId, OrderId DESC) -> tối ưu dbo.sp_CUST_GetMyOrders (GET /api/v1/customer/orders)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Orders')
      AND name = N'IX_Orders_CustomerId_OrderId'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Orders_CustomerId_OrderId
        ON dbo.Orders (CustomerId, OrderId DESC)
        INCLUDE (OrderCode, OrderType, OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount, CancelReason, CreatedAt);
END;
GO

-- 4. Orders(OrderType, BranchId, OrderId DESC) -> tối ưu dbo.sp_Pos_GetOnlineOrders & hàng chờ KDS
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Orders')
      AND name = N'IX_Orders_OrderType_BranchId_OrderId'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Orders_OrderType_BranchId_OrderId
        ON dbo.Orders (OrderType, BranchId, OrderId DESC);
END;
GO

-- 5. Cập nhật Statistics cho các bảng giao dịch & danh mục lớn
UPDATE STATISTICS dbo.PaymentTransactions WITH FULLSCAN;
UPDATE STATISTICS dbo.CashDrawerTransactions;
UPDATE STATISTICS dbo.Orders;
UPDATE STATISTICS dbo.OrderItems;
UPDATE STATISTICS dbo.Wards;
UPDATE STATISTICS dbo.Provinces;
GO
