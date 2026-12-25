-- =============================================================================
-- 102_p0_bugfixes.sql
-- Vá 2 lỗi P0 ở tầng SQL Server:
--   1. sp_CUST_AddToCart: Không trả OK âm thầm khi thiếu hồ sơ khách hàng (THROW 52001).
--   2. CRM Performance & Pagination:
--      - Tách nhánh ORDER BY (tránh CASE WHEN không dùng được index) cho sp_CRM_GetOrders,
--        sp_CRM_GetPointTransactions, sp_CRM_GetCustomerVouchers, sp_CRM_GetCustomerAuditLogs.
--      - Bổ sung phân trang mặc định (@Offset = 0, @FetchCount = 100) tránh đổ 3.490 dòng
--        làm treo trình duyệt ở tab Lịch sử Điểm Fiin & Lịch sử Voucher.
--      - Tạo 3 nonclustered index nhẹ phục vụ sort CreatedAt/RedeemedAt DESC.
-- Lưu ý: Luôn chạy qua run_sql.ps1 (bật -I QUOTED_IDENTIFIER ON).
-- =============================================================================
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Nonclustered indexes phục vụ sort nhanh cho CRM Orders & History
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_Orders_CreatedAt_OrderId' AND object_id = OBJECT_ID(N'dbo.Orders')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Orders_CreatedAt_OrderId
    ON dbo.Orders (CreatedAt DESC, OrderId DESC)
    INCLUDE (OrderCode, CustomerId, OrderType, OrderStatus, PaymentStatus, SubTotal, DiscountAmount, TotalAmount);
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_CustomerPointTransactions_CreatedAt' AND object_id = OBJECT_ID(N'dbo.CustomerPointTransactions')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_CustomerPointTransactions_CreatedAt
    ON dbo.CustomerPointTransactions (CreatedAt DESC, PointTxId DESC)
    INCLUDE (CustomerId, TransactionType, Points, BalanceAfter, Description);
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_CustomerVouchers_RedeemedAt' AND object_id = OBJECT_ID(N'dbo.CustomerVouchers')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_CustomerVouchers_RedeemedAt
    ON dbo.CustomerVouchers (RedeemedAt DESC, CustomerVoucherId DESC)
    INCLUDE (CustomerId, VoucherId, Status, UsedAt);
END;
GO

-- 2. Vá sp_CUST_AddToCart: báo lỗi tường minh nếu không tìm thấy Customer thay vì RETURN âm thầm
CREATE OR ALTER PROCEDURE dbo.sp_CUST_AddToCart
    @UserId    INT,
    @VariantId INT,
    @Quantity  INT = 1,
    @Notes     NVARCHAR(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL
        THROW 52001, N'Không tìm thấy hồ sơ khách hàng hợp lệ.', 1;

    IF @Quantity IS NULL OR @Quantity <= 0
        SET @Quantity = 1;

    IF EXISTS (
        SELECT 1
        FROM dbo.CartItems
        WHERE CustomerId = @CustomerId
          AND VariantId = @VariantId
          AND ISNULL(Notes, N'') = ISNULL(@Notes, N'')
    )
    BEGIN
        UPDATE dbo.CartItems
        SET Quantity = Quantity + @Quantity,
            UpdatedAt = DATEADD(HOUR, 7, SYSUTCDATETIME())
        WHERE CustomerId = @CustomerId
          AND VariantId = @VariantId
          AND ISNULL(Notes, N'') = ISNULL(@Notes, N'');
    END
    ELSE
    BEGIN
        INSERT INTO dbo.CartItems (CustomerId, VariantId, Quantity, Notes)
        VALUES (@CustomerId, @VariantId, @Quantity, @Notes);
    END
END;
GO

-- 3. Tối ưu sp_CRM_GetOrders: tách nhánh ORDER BY để SQL Server dùng Index Seek (tránh HTTP 503 timeout)
CREATE OR ALTER PROCEDURE dbo.sp_CRM_GetOrders
    @Search        NVARCHAR(100) = NULL,
    @OrderType     VARCHAR(20)   = NULL,
    @OrderStatus   VARCHAR(30)   = NULL,
    @PaymentStatus VARCHAR(30)   = NULL,
    @SortOrder     VARCHAR(10)   = 'newest',
    @Offset        INT           = 0,
    @FetchCount    INT           = 50
AS
BEGIN
    SET NOCOUNT ON;

    SET @Offset = CASE WHEN @Offset IS NULL OR @Offset < 0 THEN 0 ELSE @Offset END;
    SET @FetchCount = CASE WHEN @FetchCount IS NULL OR @FetchCount < 1 THEN 50 WHEN @FetchCount > 200 THEN 200 ELSE @FetchCount END;

    IF @SortOrder = 'oldest'
    BEGIN
        SELECT
            o.OrderId,
            o.OrderCode,
            ISNULL(u.FullName, N'Khách lẻ') AS CustomerName,
            u.PhoneNumber,
            o.OrderType,
            o.OrderStatus,
            o.PaymentStatus,
            o.SubTotal,
            o.DiscountAmount,
            o.TotalAmount,
            o.CreatedAt
        FROM dbo.Orders o
        LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
        LEFT JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR o.OrderCode LIKE '%' + @Search + '%' OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%')
          AND (@OrderType IS NULL OR o.OrderType = @OrderType)
          AND (@OrderStatus IS NULL OR o.OrderStatus = @OrderStatus)
          AND (@PaymentStatus IS NULL OR o.PaymentStatus = @PaymentStatus)
        ORDER BY o.CreatedAt ASC, o.OrderId ASC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
    ELSE
    BEGIN
        SELECT
            o.OrderId,
            o.OrderCode,
            ISNULL(u.FullName, N'Khách lẻ') AS CustomerName,
            u.PhoneNumber,
            o.OrderType,
            o.OrderStatus,
            o.PaymentStatus,
            o.SubTotal,
            o.DiscountAmount,
            o.TotalAmount,
            o.CreatedAt
        FROM dbo.Orders o
        LEFT JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
        LEFT JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR o.OrderCode LIKE '%' + @Search + '%' OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%')
          AND (@OrderType IS NULL OR o.OrderType = @OrderType)
          AND (@OrderStatus IS NULL OR o.OrderStatus = @OrderStatus)
          AND (@PaymentStatus IS NULL OR o.PaymentStatus = @PaymentStatus)
        ORDER BY o.CreatedAt DESC, o.OrderId DESC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
END;
GO

-- 4. Phân trang & tối ưu sp_CRM_GetPointTransactions (tránh đổ 3.490 dòng làm treo tab trình duyệt)
CREATE OR ALTER PROCEDURE dbo.sp_CRM_GetPointTransactions
    @Search        NVARCHAR(100) = NULL,
    @SortOrder     VARCHAR(10)   = 'newest',
    @BalanceFilter VARCHAR(20)   = NULL,
    @Offset        INT           = 0,
    @FetchCount    INT           = 100
AS
BEGIN
    SET NOCOUNT ON;

    SET @Offset = CASE WHEN @Offset IS NULL OR @Offset < 0 THEN 0 ELSE @Offset END;
    SET @FetchCount = CASE WHEN @FetchCount IS NULL OR @FetchCount < 1 THEN 100 WHEN @FetchCount > 200 THEN 200 ELSE @FetchCount END;

    IF @SortOrder = 'oldest'
    BEGIN
        SELECT pt.PointTxId, u.FullName AS CustomerName, u.PhoneNumber,
               pt.TransactionType, pt.Points, pt.BalanceAfter, pt.Description, pt.CreatedAt
        FROM dbo.CustomerPointTransactions pt
        JOIN dbo.Customers c ON c.CustomerId = pt.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR pt.Description LIKE N'%' + @Search + N'%')
          AND (
              @BalanceFilter IS NULL
              OR (@BalanceFilter = 'earn'     AND pt.TransactionType = 'Earn')
              OR (@BalanceFilter = 'redeem'   AND pt.TransactionType = 'Redeem')
              OR (@BalanceFilter = 'positive' AND pt.BalanceAfter > 0)
          )
        ORDER BY pt.CreatedAt ASC, pt.PointTxId ASC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
    ELSE
    BEGIN
        SELECT pt.PointTxId, u.FullName AS CustomerName, u.PhoneNumber,
               pt.TransactionType, pt.Points, pt.BalanceAfter, pt.Description, pt.CreatedAt
        FROM dbo.CustomerPointTransactions pt
        JOIN dbo.Customers c ON c.CustomerId = pt.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR pt.Description LIKE N'%' + @Search + N'%')
          AND (
              @BalanceFilter IS NULL
              OR (@BalanceFilter = 'earn'     AND pt.TransactionType = 'Earn')
              OR (@BalanceFilter = 'redeem'   AND pt.TransactionType = 'Redeem')
              OR (@BalanceFilter = 'positive' AND pt.BalanceAfter > 0)
          )
        ORDER BY pt.CreatedAt DESC, pt.PointTxId DESC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
END;
GO

-- 5. Phân trang & tối ưu sp_CRM_GetCustomerVouchers
CREATE OR ALTER PROCEDURE dbo.sp_CRM_GetCustomerVouchers
    @Search       NVARCHAR(100) = NULL,
    @SortOrder    VARCHAR(10)   = 'newest',
    @StatusFilter VARCHAR(20)   = NULL,
    @Offset       INT           = 0,
    @FetchCount   INT           = 100
AS
BEGIN
    SET NOCOUNT ON;

    SET @Offset = CASE WHEN @Offset IS NULL OR @Offset < 0 THEN 0 ELSE @Offset END;
    SET @FetchCount = CASE WHEN @FetchCount IS NULL OR @FetchCount < 1 THEN 100 WHEN @FetchCount > 200 THEN 200 ELSE @FetchCount END;

    IF @SortOrder = 'oldest'
    BEGIN
        SELECT cv.CustomerVoucherId, u.FullName AS CustomerName, u.PhoneNumber,
               v.VoucherCode, v.VoucherName, cv.Status, cv.RedeemedAt, cv.UsedAt
        FROM dbo.CustomerVouchers cv
        JOIN dbo.Customers c ON c.CustomerId = cv.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        JOIN dbo.Vouchers v ON v.VoucherId = cv.VoucherId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR v.VoucherCode LIKE '%' + @Search + '%')
          AND (@StatusFilter IS NULL OR cv.Status = @StatusFilter)
        ORDER BY cv.RedeemedAt ASC, cv.CustomerVoucherId ASC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
    ELSE
    BEGIN
        SELECT cv.CustomerVoucherId, u.FullName AS CustomerName, u.PhoneNumber,
               v.VoucherCode, v.VoucherName, cv.Status, cv.RedeemedAt, cv.UsedAt
        FROM dbo.CustomerVouchers cv
        JOIN dbo.Customers c ON c.CustomerId = cv.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        JOIN dbo.Vouchers v ON v.VoucherId = cv.VoucherId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR v.VoucherCode LIKE '%' + @Search + '%')
          AND (@StatusFilter IS NULL OR cv.Status = @StatusFilter)
        ORDER BY cv.RedeemedAt DESC, cv.CustomerVoucherId DESC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
END;
GO

-- 6. Phân trang & tối ưu sp_CRM_GetCustomerAuditLogs
CREATE OR ALTER PROCEDURE dbo.sp_CRM_GetCustomerAuditLogs
    @Search       NVARCHAR(100) = NULL,
    @SortOrder    VARCHAR(10)   = 'newest',
    @ActionFilter VARCHAR(30)   = NULL,
    @Offset       INT           = 0,
    @FetchCount   INT           = 100
AS
BEGIN
    SET NOCOUNT ON;

    SET @Offset = CASE WHEN @Offset IS NULL OR @Offset < 0 THEN 0 ELSE @Offset END;
    SET @FetchCount = CASE WHEN @FetchCount IS NULL OR @FetchCount < 1 THEN 100 WHEN @FetchCount > 200 THEN 200 ELSE @FetchCount END;

    IF @SortOrder = 'oldest'
    BEGIN
        SELECT al.AuditId, u.FullName AS CustomerName, u.PhoneNumber,
               al.ActionType, al.FieldChanged, al.OldValue, al.NewValue, al.ChangedAt
        FROM dbo.CustomerAuditLogs al
        JOIN dbo.Customers c ON c.CustomerId = al.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR al.FieldChanged LIKE N'%' + @Search + N'%')
          AND (@ActionFilter IS NULL OR al.ActionType = @ActionFilter)
        ORDER BY al.ChangedAt ASC, al.AuditId ASC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
    ELSE
    BEGIN
        SELECT al.AuditId, u.FullName AS CustomerName, u.PhoneNumber,
               al.ActionType, al.FieldChanged, al.OldValue, al.NewValue, al.ChangedAt
        FROM dbo.CustomerAuditLogs al
        JOIN dbo.Customers c ON c.CustomerId = al.CustomerId
        JOIN dbo.Users u ON u.UserId = c.UserId
        WHERE (@Search IS NULL OR u.FullName LIKE N'%' + @Search + N'%' OR u.PhoneNumber LIKE '%' + @Search + '%' OR al.FieldChanged LIKE N'%' + @Search + N'%')
          AND (@ActionFilter IS NULL OR al.ActionType = @ActionFilter)
        ORDER BY al.ChangedAt DESC, al.AuditId DESC
        OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY
        OPTION (RECOMPILE);
    END
END;
GO
