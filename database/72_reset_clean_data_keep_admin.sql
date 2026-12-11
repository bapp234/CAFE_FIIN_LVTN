/* ============================================================================
   72_reset_clean_data_keep_admin.sql
   Mục tiêu: Làm sạch toàn bộ dữ liệu nghiệp vụ / mẫu trong CoffeeShopDB,
             CHỈ GIỮ LẠI:
               - Đúng tài khoản admin gốc (Users + UserRoles) với đầy đủ quyền
               - Khung RBAC (Roles, Permissions, RolePermissions)
               - Bảng danh mục lõi hệ thống (TaxRates, Provinces, Wards,
                 ContractTypes, LeaveTypes, OvertimeTypes, HrmSettings,
                 PayrollSettings, LoyaltySettings, CmsPlacements,
                 ApprovalDefinitions, ApprovalLevels)
             và reset toàn bộ IDENTITY các bảng đã xóa về 0.
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @AdminUserId INT;
    SELECT TOP 1 @AdminUserId = UserId
    FROM dbo.Users
    WHERE Username = 'admin'
    ORDER BY UserId ASC;

    IF @AdminUserId IS NULL
        THROW 51099, N'Không tìm thấy tài khoản admin gốc — hủy lệnh xóa để tránh mất quyền đăng nhập.', 1;

    -- Danh sách các bảng nghiệp vụ cần xóa trắng 100%
    DECLARE @TablesToWipe TABLE (TableName SYSNAME NOT NULL);
    INSERT INTO @TablesToWipe (TableName)
    VALUES
        -- POS & Bán hàng
        ('VatInvoices'),
        ('PaymentTransactions'),
        ('OrderItemToppings'),
        ('OrderItems'),
        ('OrderDeliveries'),
        ('Orders'),
        ('CashDrawerTransactions'),
        ('PosAuditLogs'),
        ('PosWasteLogs'),
        ('Shifts'),
        ('DiningTables'),
        ('DiningAreas'),
        ('PosTerminals'),
        ('PosStoreConfigs'),
        -- Giỏ hàng & CRM
        ('CartItemToppings'),
        ('CartItems'),
        ('CustomerReviews'),
        ('CustomerPointTransactions'),
        ('CustomerVouchers'),
        ('CustomerAuditLogs'),
        ('CustomerAddresses'),
        ('Customers'),
        ('Vouchers'),
        -- ERP, Menu & Kho
        ('BranchProductStatus'),
        ('BranchInventory'),
        ('BranchDeliverySettings'),
        ('ProductRecipes'),
        ('ProductVariants'),
        ('Products'),
        ('Categories'),
        ('Toppings'),
        ('InventoryDisposalReviews'),
        ('InventoryTransactions'),
        ('StockTransferItems'),
        ('StockTransfers'),
        ('PurchaseOrderItems'),
        ('PurchaseOrders'),
        ('PeriodicSupplyRules'),
        ('Ingredients'),
        ('Suppliers'),
        -- HRM & Phê duyệt
        ('PayrollSlips'),
        ('PayrollPeriods'),
        ('SalaryAdvances'),
        ('AttendanceCorrectionRequests'),
        ('AttendanceUnlockLogs'),
        ('Attendances'),
        ('AttendancePeriods'),
        ('EmployeeAnnualLeaves'),
        ('EmployeeLeaves'),
        ('EmployeeOvertimes'),
        ('EmployeeContracts'),
        ('ShiftAssignments'),
        ('ShiftScheduleWeeks'),
        ('ShiftTemplates'),
        ('ApprovalSteps'),
        ('ApprovalRequests'),
        ('Approvers'),
        ('Employees'),
        ('Holidays'),
        -- CMS
        ('CmsArticleCollaborators'),
        ('CmsArticles'),
        ('CmsArticleCategories'),
        ('CmsBanners'),
        ('CmsNewsletterSubscribers'),
        ('CmsStaticPages'),
        -- Chi nhánh & Phiên/Yêu cầu mật khẩu
        ('Branches'),
        ('UserAuthTokens'),
        ('PasswordChangeRequests');

    -- Tạm tắt kiểm tra FK & Trigger bảo vệ bản ghi cũ trên toàn bộ bảng trong transaction
    EXEC sp_MSforeachtable 'ALTER TABLE ? NOCHECK CONSTRAINT ALL';
    EXEC sp_MSforeachtable 'ALTER TABLE ? DISABLE TRIGGER ALL';

    DECLARE @Tbl SYSNAME;
    DECLARE @Sql NVARCHAR(MAX);

    DECLARE wipe_cursor CURSOR LOCAL FAST_FORWARD FOR
        SELECT w.TableName
        FROM @TablesToWipe w
        WHERE OBJECT_ID(N'dbo.' + QUOTENAME(w.TableName), 'U') IS NOT NULL;

    OPEN wipe_cursor;
    FETCH NEXT FROM wipe_cursor INTO @Tbl;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @Sql = N'DELETE FROM dbo.' + QUOTENAME(@Tbl) + N';';
        EXEC sp_executesql @Sql;

        -- Reset IDENTITY về 0 nếu bảng có cột Identity
        IF EXISTS (
            SELECT 1
            FROM sys.identity_columns
            WHERE object_id = OBJECT_ID(N'dbo.' + QUOTENAME(@Tbl))
        )
        BEGIN
            SET @Sql = N'DBCC CHECKIDENT (''dbo.' + @Tbl + N''', RESEED, 0) WITH NO_INFOMSGS;';
            EXEC sp_executesql @Sql;
        END

        FETCH NEXT FROM wipe_cursor INTO @Tbl;
    END
    CLOSE wipe_cursor;
    DEALLOCATE wipe_cursor;

    -- Xóa mọi tài khoản khác, chỉ giữ duy nhất tài khoản admin gốc
    DELETE FROM dbo.UserRoles WHERE UserId <> @AdminUserId;
    DELETE FROM dbo.Users     WHERE UserId <> @AdminUserId;

    -- Reset trạng thái khóa PIN (nếu có) và đảm bảo admin đang Active + có đủ toàn bộ Role nội bộ
    UPDATE dbo.Users
    SET IsActive             = 1,
        PosPinFailedAttempts = 0,
        PosPinLockedUntil    = NULL
    WHERE UserId = @AdminUserId;

    INSERT INTO dbo.UserRoles (UserId, RoleId)
    SELECT @AdminUserId, r.RoleId
    FROM dbo.Roles r
    WHERE r.RoleName <> 'Customer'
      AND NOT EXISTS (
          SELECT 1 FROM dbo.UserRoles ur
          WHERE ur.UserId = @AdminUserId AND ur.RoleId = r.RoleId
      );

    -- Tái tạo hồ sơ nhân sự cấp Toàn hệ thống (BranchId = NULL, KHÔNG tạo chi nhánh ảo) cho admin
    INSERT INTO dbo.Employees (
        UserId, EmployeeCode, FullName, PhoneNumber,
        Position, HireDate, HourlyRate, BranchId,
        Status, ContractType, Note, UpdatedAt
    )
    VALUES (
        @AdminUserId, 'ADGD0050', N'Quản trị viên Hệ thống', '0901234567',
        N'Giám đốc điều hành (Admin)', CAST(SYSDATETIME() AS DATE), 0, NULL,
        'active', 'full_time', N'Cấp quản trị toàn hệ thống (BranchId = NULL, quản lý mọi chi nhánh)', SYSDATETIME()
    );

    DECLARE @AdminEmpId INT = SCOPE_IDENTITY();
    INSERT INTO dbo.Approvers (EmployeeId, ApprovalLevel, BranchId, IsActive)
    VALUES (@AdminEmpId, 5, NULL, 1);

    -- Bật lại toàn bộ Trigger & FK và kiểm tra toàn vẹn dữ liệu
    EXEC sp_MSforeachtable 'ALTER TABLE ? ENABLE TRIGGER ALL';
    EXEC sp_MSforeachtable 'ALTER TABLE ? WITH CHECK CHECK CONSTRAINT ALL';

    COMMIT TRANSACTION;

    SELECT
        @AdminUserId AS KeptAdminUserId,
        (SELECT COUNT(*) FROM dbo.Users) AS TotalUsers,
        (SELECT COUNT(*) FROM dbo.Branches) AS TotalBranches,
        (SELECT COUNT(*) FROM dbo.Employees) AS TotalEmployees,
        (SELECT COUNT(*) FROM dbo.Products) AS TotalProducts,
        (SELECT COUNT(*) FROM dbo.Orders) AS TotalOrders,
        (SELECT COUNT(*) FROM dbo.PosTerminals) AS TotalTerminals,
        (SELECT COUNT(*) FROM dbo.Permissions) AS TotalPermissions;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sp_MSforeachtable 'ALTER TABLE ? ENABLE TRIGGER ALL';
    EXEC sp_MSforeachtable 'ALTER TABLE ? WITH CHECK CHECK CONSTRAINT ALL';
    THROW;
END CATCH;
GO
