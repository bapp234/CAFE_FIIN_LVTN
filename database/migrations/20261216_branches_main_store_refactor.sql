-- =============================================================================
-- Migration: 20261216_branches_main_store_refactor.sql
-- Mục tiêu:
--   1. Xóa sạch toàn bộ tồn kho cửa hàng trong dbo.BranchInventory (giữ nguyên
--      tồn Kho tổng trong dbo.ProductVariants).
--   2. Bỏ cột IsCentralWarehouse khỏi dbo.Branches -> thay bằng IsMainBranch
--      để phân biệt rõ "Cửa hàng chính" (1) vs "Chi nhánh" (0).
--   3. Tách bạch hoàn toàn Kho tổng (dbo.ProductVariants) với tồn kho từng cửa
--      hàng (dbo.BranchInventory) trên toàn bộ các Stored Procedure liên quan.
-- =============================================================================

SET NOCOUNT ON;
GO

-- 1. Xóa toàn bộ tồn kho của tất cả cửa hàng (Kho tổng trong ProductVariants giữ nguyên)
DELETE FROM dbo.BranchInventory;
GO

-- 2. Chuyển cột IsCentralWarehouse -> IsMainBranch trên dbo.Branches
IF COL_LENGTH('dbo.Branches', 'IsMainBranch') IS NULL
BEGIN
    ALTER TABLE dbo.Branches
    ADD IsMainBranch BIT NOT NULL CONSTRAINT DF_Branches_IsMainBranch DEFAULT (0);
END;
GO

IF COL_LENGTH('dbo.Branches', 'IsCentralWarehouse') IS NOT NULL
BEGIN
    EXEC(N'UPDATE dbo.Branches SET IsMainBranch = IsCentralWarehouse;');

    DECLARE @DropDefSql NVARCHAR(400);
    SELECT @DropDefSql = N'ALTER TABLE dbo.Branches DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';'
    FROM sys.default_constraints dc
    INNER JOIN sys.columns c
        ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
    WHERE dc.parent_object_id = OBJECT_ID('dbo.Branches')
      AND c.name = 'IsCentralWarehouse';

    IF @DropDefSql IS NOT NULL
        EXEC sp_executesql @DropDefSql;

    ALTER TABLE dbo.Branches DROP COLUMN IsCentralWarehouse;
END;
GO

-- Đảm bảo luôn có 1 Cửa hàng chính (BranchId = 1) và làm gọn tên hiển thị
IF NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE IsMainBranch = 1)
BEGIN
    UPDATE TOP (1) dbo.Branches SET IsMainBranch = 1 WHERE BranchId = 1;
END;
UPDATE dbo.Branches
SET BranchName = N'Cà Phê Fiin Quận 1'
WHERE BranchId = 1 AND BranchName = N'Cà Phê Fiin Quận 1 (Trung tâm)';
GO

-- -----------------------------------------------------------------------------
-- 3. KHO TỔNG: ĐỌC TRỰC TIẾP TỪ dbo.ProductVariants (TÁCH KHỎI BranchInventory)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetCentralInventory
    @Search   NVARCHAR(100) = NULL,
    @Group    NVARCHAR(50)  = NULL,
    @ItemType VARCHAR(20)   = NULL
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH InvBase AS (
        SELECT
            pv.VariantId AS IngredientId,
            pv.VariantId,
            p.ProductId,
            p.ProductCode AS IngredientCode,
            CASE
                WHEN NULLIF(LTRIM(RTRIM(pv.SizeName)), N'') IS NULL OR pv.SizeName = N'Tiêu chuẩn'
                    THEN p.ProductName
                ELSE p.ProductName + N' (' + pv.SizeName + N')'
            END AS IngredientName,
            p.ProductName,
            pv.SizeName,
            p.CanBeSold,
            p.CanBePurchased,
            CASE
                WHEN p.CanBeSold = 1 THEN 'GOODS'
                WHEN ISNULL(p.InventoryGroup, N'') LIKE N'%vật tư%'
                  OR ISNULL(p.InventoryGroup, N'') LIKE N'%bao bì%'
                  OR p.ProductCode LIKE 'VT-%'
                    THEN 'SUPPLY'
                ELSE 'MATERIAL'
            END AS ItemType,
            COALESCE(
                NULLIF(LTRIM(RTRIM(p.InventoryGroup)), N''),
                CASE
                    WHEN p.CanBeSold = 1 THEN N'Hàng bán & Kho'
                    WHEN p.ProductCode LIKE 'VT-%' THEN N'Vật tư & Bao bì'
                    ELSE N'Nguyên liệu pha chế'
                END
            ) AS CategoryGroup,
            p.Unit,
            pv.CurrentStock,
            pv.ReorderLevel,
            pv.AverageCost,
            CAST(CASE WHEN p.IsActive = 1 AND pv.IsActive = 1 THEN 1 ELSE 0 END AS BIT) AS IsActive,
            CASE
                WHEN pv.CurrentStock <= 0 THEN 'out_of_stock'
                WHEN pv.CurrentStock <= pv.ReorderLevel THEN 'low_stock'
                ELSE 'in_stock'
            END AS [Status]
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE p.TrackInventory = 1
          AND (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
          AND (@Group IS NULL OR p.InventoryGroup = @Group)
    )
    SELECT *
    FROM InvBase
    WHERE @ItemType IS NULL OR ItemType = UPPER(LTRIM(RTRIM(@ItemType)))
    ORDER BY VariantId DESC;
END;
GO

-- -----------------------------------------------------------------------------
-- 4. LƯU MÃ HÀNG KHO TỔNG (KHÔNG GHI TRÙNG VÀO BranchInventory CỦA CỬA HÀNG)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveIngredient
    @IngredientId   INT = NULL,
    @IngredientCode VARCHAR(20),
    @IngredientName NVARCHAR(200),
    @ItemType       VARCHAR(20)   = 'MATERIAL',
    @CategoryGroup  NVARCHAR(100) = NULL,
    @Unit           NVARCHAR(40),
    @CurrentStock   DECIMAL(12,3) = 0,
    @ReorderLevel   DECIMAL(12,3) = 0,
    @AverageCost    DECIMAL(18,2) = 0,
    @IsActive       BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(20)    = UPPER(LTRIM(RTRIM(ISNULL(@IngredientCode, ''))));
    DECLARE @CleanName NVARCHAR(200)  = LTRIM(RTRIM(ISNULL(@IngredientName, N'')));
    DECLARE @CleanUnit NVARCHAR(40)   = LTRIM(RTRIM(ISNULL(@Unit, N'')));
    DECLARE @CleanType VARCHAR(20)    = UPPER(LTRIM(RTRIM(ISNULL(@ItemType, 'MATERIAL'))));
    DECLARE @CanBeSold BIT            = CASE WHEN @CleanType = 'GOODS' THEN 1 ELSE 0 END;
    DECLARE @CleanGroup NVARCHAR(100) = NULLIF(LTRIM(RTRIM(ISNULL(@CategoryGroup, N''))), N'');

    IF LEN(@CleanCode) = 0
        THROW 50060, N'Vui lòng nhập mã hàng / vật tư.', 1;
    IF LEN(@CleanName) = 0
        THROW 50061, N'Vui lòng nhập tên hàng / vật tư.', 1;
    IF LEN(@CleanUnit) = 0
        THROW 50062, N'Vui lòng nhập đơn vị tính.', 1;
    IF @CurrentStock < 0 OR @ReorderLevel < 0 OR @AverageCost < 0
        THROW 50063, N'Tồn kho, cảnh báo và giá vốn không được âm.', 1;

    IF @CleanGroup IS NULL OR @CleanGroup IN (N'Vật tư nội bộ', N'Hàng bán & Kho', N'Hàng bán thẳng', N'Nguyên liệu pha chế', N'Nguyên liệu', N'Vật tư & Bao bì')
    BEGIN
        SET @CleanGroup = CASE @CleanType
            WHEN 'GOODS'  THEN N'Hàng bán & Kho'
            WHEN 'SUPPLY' THEN N'Vật tư & Bao bì'
            ELSE N'Nguyên liệu pha chế'
        END;
    END;

    DECLARE @TargetVariantId INT = ISNULL(@IngredientId, 0);
    DECLARE @TargetProductId INT = NULL;
    IF @TargetVariantId > 0
        SELECT @TargetProductId = ProductId FROM dbo.ProductVariants WHERE VariantId = @TargetVariantId;

    IF EXISTS (
        SELECT 1 FROM dbo.Products
        WHERE UPPER(ProductCode) = @CleanCode
          AND ProductId <> ISNULL(@TargetProductId, 0)
    )
        THROW 50064, N'Mã kho này đã tồn tại trong danh mục hàng hóa.', 1;

    BEGIN TRANSACTION;

    IF @TargetVariantId <= 0 OR @TargetProductId IS NULL
    BEGIN
        INSERT INTO dbo.Products (
            ProductCode, ProductName, Unit, InventoryGroup,
            CanBeSold, CanBePurchased, TrackInventory, ProductType,
            ShowOnWeb, ShowOnPos, IsActive
        )
        VALUES (
            @CleanCode, @CleanName, @CleanUnit, @CleanGroup,
            @CanBeSold, CAST(1 AS BIT), CAST(1 AS BIT), 'STANDARD',
            @CanBeSold, @CanBeSold, @IsActive
        );
        SET @TargetProductId = SCOPE_IDENTITY();

        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost, IsActive)
        VALUES (@TargetProductId, N'Tiêu chuẩn', 0, @CurrentStock, @ReorderLevel, @AverageCost, @IsActive);
        SET @TargetVariantId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.Products
        SET ProductCode    = @CleanCode,
            ProductName    = @CleanName,
            Unit           = @CleanUnit,
            InventoryGroup = @CleanGroup,
            CanBeSold      = @CanBeSold,
            CanBePurchased = 1,
            TrackInventory = 1,
            IsActive       = @IsActive
        WHERE ProductId = @TargetProductId;

        UPDATE dbo.ProductVariants
        SET CurrentStock = @CurrentStock,
            ReorderLevel = @ReorderLevel,
            AverageCost  = @AverageCost,
            IsActive     = @IsActive
        WHERE VariantId = @TargetVariantId;
    END;

    COMMIT TRANSACTION;
    SELECT @TargetVariantId AS IngredientId;
END;
GO

-- -----------------------------------------------------------------------------
-- 5. DUYỆT PHIẾU XUẤT KHO TỔNG -> TRỪ THẲNG TỒN KHO TỔNG (dbo.ProductVariants)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ApproveTransfer
    @TransferId INT,
    @ApprovedBy INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CurStatus VARCHAR(20), @TransferCode VARCHAR(30), @ToBranchId INT;
    SELECT @CurStatus = [Status], @TransferCode = TransferCode, @ToBranchId = ToBranchId
    FROM dbo.StockTransfers
    WHERE TransferId = @TransferId;

    IF @CurStatus IS NULL
        THROW 50140, N'Không tìm thấy phiếu đề nghị cấp hàng.', 1;
    IF @CurStatus <> 'Requested'
        THROW 50141, N'Chỉ được duyệt phiếu đang ở trạng thái Chờ duyệt.', 1;

    DECLARE @ShortItem NVARCHAR(200) = (
        SELECT TOP 1 p.ProductName
        FROM dbo.StockTransferItems ti
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE ti.TransferId = @TransferId
          AND pv.CurrentStock < ti.RequestedQty
    );
    IF @ShortItem IS NOT NULL
    BEGIN
        DECLARE @ShortMsg NVARCHAR(300) = N'Kho tổng không đủ tồn cho mặt hàng: ' + @ShortItem + N'. Vui lòng nhập thêm từ nhà cung cấp trước khi duyệt xuất.';
        THROW 50142, @ShortMsg, 1;
    END;

    DECLARE @ActorId INT = ISNULL(NULLIF(@ApprovedBy, 0), (SELECT TOP 1 UserId FROM dbo.Users ORDER BY UserId ASC));

    BEGIN TRAN;

    UPDATE ti
    SET ApprovedQty = ti.RequestedQty
    FROM dbo.StockTransferItems ti
    WHERE ti.TransferId = @TransferId;

    UPDATE pv
    SET pv.CurrentStock = pv.CurrentStock - ti.RequestedQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.StockTransferItems ti ON ti.VariantId = pv.VariantId
    WHERE ti.TransferId = @TransferId;

    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, CreatedBy, CreatedAt, Notes, BranchId)
    SELECT
        ti.VariantId,
        'Adjustment',
        ti.RequestedQty,
        pv.CurrentStock,
        @ActorId,
        SYSDATETIME(),
        N'Xuất Kho tổng cấp chi nhánh theo phiếu ' + @TransferCode,
        @ToBranchId
    FROM dbo.StockTransferItems ti
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
    WHERE ti.TransferId = @TransferId;

    UPDATE dbo.StockTransfers
    SET [Status]   = 'Approved',
        ApprovedBy = @ApprovedBy,
        UpdatedAt  = SYSDATETIME()
    WHERE TransferId = @TransferId;

    COMMIT TRAN;
END;
GO

-- -----------------------------------------------------------------------------
-- 6. TRỪ / HOÀN KHO THEO ĐƠN HÀNG (CHỈ TRỪ BranchInventory CỦA CỬA HÀNG BÁN)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ApplyOrderInventoryDelta
    @OrderId           INT,
    @BranchId          INT = NULL,
    @Direction         INT = -1,
    @PerformedByUserId INT = 1,
    @Reason            NVARCHAR(255) = NULL,
    @OnlyNonPerishable BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EffectiveBranchId INT = @BranchId;
    IF @EffectiveBranchId IS NULL OR @EffectiveBranchId <= 0
    BEGIN
        SELECT TOP 1 @EffectiveBranchId = BranchId
        FROM dbo.Branches
        ORDER BY IsMainBranch DESC, BranchId ASC;
    END

    DECLARE @ActorId INT = ISNULL(NULLIF(@PerformedByUserId, 0), (SELECT TOP 1 UserId FROM dbo.Users ORDER BY UserId ASC));
    DECLARE @TxType VARCHAR(20) = CASE WHEN @Direction < 0 THEN 'OrderDeduct' ELSE 'Adjustment' END;
    DECLARE @TxNote NVARCHAR(255) = ISNULL(@Reason, CASE WHEN @Direction < 0 THEN N'Xuất kho tự động theo đơn hàng' ELSE N'Hoàn kho hủy/trả đơn hàng' END);

    CREATE TABLE #DeltaItems
    (
        VariantId INT PRIMARY KEY,
        DeltaQty  DECIMAL(18,3) NOT NULL
    );

    INSERT INTO #DeltaItems (VariantId, DeltaQty)
    SELECT
        d.VariantId,
        SUM(d.TotalDeductQty) * @Direction AS DeltaQty
    FROM dbo.OrderItems oi
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    CROSS APPLY dbo.fn_ERP_ExpandVariantDeduction(oi.VariantId, oi.Quantity) d
    WHERE oi.OrderId = @OrderId
      AND ISNULL(oi.KdsStatus, '') <> 'Voided'
      AND (@OnlyNonPerishable = 0 OR ISNULL(p.IsPerishable, 0) = 0)
    GROUP BY d.VariantId
    HAVING SUM(d.TotalDeductQty) > 0;

    IF NOT EXISTS (SELECT 1 FROM #DeltaItems)
    BEGIN
        DROP TABLE #DeltaItems;
        RETURN;
    END

    IF @EffectiveBranchId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @EffectiveBranchId)
    BEGIN
        INSERT INTO dbo.BranchInventory (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost, UpdatedAt)
        SELECT @EffectiveBranchId, di.VariantId, 0, pv.ReorderLevel, pv.AverageCost, SYSDATETIME()
        FROM #DeltaItems di
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = di.VariantId
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.BranchInventory bi
            WHERE bi.BranchId = @EffectiveBranchId AND bi.VariantId = di.VariantId
        );

        UPDATE bi
        SET bi.CurrentStock = CASE WHEN bi.CurrentStock + di.DeltaQty < 0 THEN 0 ELSE bi.CurrentStock + di.DeltaQty END,
            bi.UpdatedAt = SYSDATETIME()
        FROM dbo.BranchInventory bi
        INNER JOIN #DeltaItems di ON di.VariantId = bi.VariantId
        WHERE bi.BranchId = @EffectiveBranchId;

        INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT di.VariantId, @TxType, ABS(di.DeltaQty), bi.CurrentStock, @OrderId, @ActorId, SYSDATETIME(), @TxNote, @EffectiveBranchId
        FROM #DeltaItems di
        INNER JOIN dbo.BranchInventory bi ON bi.VariantId = di.VariantId AND bi.BranchId = @EffectiveBranchId;
    END;

    DROP TABLE #DeltaItems;
END;
GO

-- -----------------------------------------------------------------------------
-- 7. DANH SÁCH / LƯU / XÓA CHI NHÁNH (PHÂN BIỆT CỬA HÀNG CHÍNH VS CHI NHÁNH)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranches
    @Search   NVARCHAR(100) = NULL,
    @IsActive BIT           = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address,
        b.PhoneNumber,
        b.IsActive,
        b.IsMainBranch,
        b.Latitude,
        b.Longitude,
        b.AllowedRadiusMeters,
        b.CreatedAt,
        ISNULL(ds.IsDeliveryEnabled, 0) AS IsDeliveryEnabled,
        ISNULL(inv.StockedItemCount, 0) AS StockedItemCount,
        ISNULL(emp.EmployeeCount, 0)    AS EmployeeCount
    FROM dbo.Branches b
    LEFT JOIN dbo.BranchDeliverySettings ds ON ds.BranchId = b.BranchId
    OUTER APPLY (
        SELECT COUNT(*) AS StockedItemCount
        FROM dbo.BranchInventory bi
        WHERE bi.BranchId = b.BranchId AND bi.CurrentStock > 0
    ) inv
    OUTER APPLY (
        SELECT COUNT(*) AS EmployeeCount
        FROM dbo.Employees e
        WHERE e.BranchId = b.BranchId
    ) emp
    WHERE (@IsActive IS NULL OR b.IsActive = @IsActive)
      AND (
          @Search IS NULL
          OR b.BranchCode LIKE N'%' + @Search + N'%'
          OR b.BranchName LIKE N'%' + @Search + N'%'
          OR b.Address LIKE N'%' + @Search + N'%'
      )
    ORDER BY b.IsMainBranch DESC, b.BranchId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveBranch
    @BranchId            INT            = NULL,
    @BranchCode          VARCHAR(30),
    @BranchName          NVARCHAR(150),
    @Address             NVARCHAR(300),
    @PhoneNumber         VARCHAR(20)    = NULL,
    @IsMainBranch        BIT            = 0,
    @Latitude            DECIMAL(10,6)  = NULL,
    @Longitude           DECIMAL(10,6)  = NULL,
    @AllowedRadiusMeters INT            = 150,
    @IsActive            BIT            = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(30)   = UPPER(LTRIM(RTRIM(ISNULL(@BranchCode, ''))));
    DECLARE @CleanName NVARCHAR(150) = LTRIM(RTRIM(ISNULL(@BranchName, N'')));
    DECLARE @CleanAddr NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@Address, N'')));
    DECLARE @CleanPhone VARCHAR(20)  = NULLIF(LTRIM(RTRIM(ISNULL(@PhoneNumber, ''))), '');
    DECLARE @Radius INT              = CASE WHEN ISNULL(@AllowedRadiusMeters, 0) < 20 THEN 150 ELSE @AllowedRadiusMeters END;

    IF LEN(@CleanCode) = 0
        THROW 50110, N'Vui lòng nhập mã chi nhánh.', 1;
    IF LEN(@CleanName) = 0
        THROW 50111, N'Vui lòng nhập tên chi nhánh.', 1;
    IF LEN(@CleanAddr) = 0
        THROW 50112, N'Vui lòng nhập địa chỉ chi nhánh.', 1;

    DECLARE @TargetId INT = ISNULL(@BranchId, 0);

    IF EXISTS (SELECT 1 FROM dbo.Branches WHERE UPPER(BranchCode) = @CleanCode AND BranchId <> @TargetId)
        THROW 50113, N'Mã chi nhánh này đã tồn tại trong hệ thống.', 1;

    DECLARE @HasMain BIT = CASE WHEN EXISTS (SELECT 1 FROM dbo.Branches WHERE IsMainBranch = 1) THEN 1 ELSE 0 END;

    IF @TargetId <= 0
    BEGIN
        IF @IsMainBranch = 1 AND @HasMain = 1
            THROW 50115, N'Hệ thống đã cố định Cửa hàng chính. Không thể tạo thêm Cửa hàng chính thứ hai.', 1;
    END
    ELSE
    BEGIN
        DECLARE @WasMain BIT = (SELECT IsMainBranch FROM dbo.Branches WHERE BranchId = @TargetId);
        IF @WasMain IS NULL
            THROW 50114, N'Không tìm thấy chi nhánh cần cập nhật.', 1;

        IF @IsMainBranch <> @WasMain
            THROW 50115, N'Vai trò Cửa hàng chính được khóa cố định và không thể thay đổi khi cập nhật chi nhánh.', 1;

        IF @WasMain = 1 AND @IsActive = 0
            THROW 50116, N'Không thể tắt hoạt động Cửa hàng chính.', 1;
    END;

    BEGIN TRAN;

    IF @TargetId <= 0
    BEGIN
        DECLARE @FinalIsMain BIT = CASE WHEN @HasMain = 0 THEN @IsMainBranch ELSE 0 END;

        INSERT INTO dbo.Branches (
            BranchCode, BranchName, Address, PhoneNumber,
            IsActive, IsMainBranch, Latitude, Longitude, AllowedRadiusMeters
        )
        VALUES (
            @CleanCode, @CleanName, @CleanAddr, @CleanPhone,
            @IsActive, @FinalIsMain, @Latitude, @Longitude, @Radius
        );
        SET @TargetId = CAST(SCOPE_IDENTITY() AS INT);

        IF NOT EXISTS (SELECT 1 FROM dbo.BranchDeliverySettings WHERE BranchId = @TargetId)
        BEGIN
            INSERT INTO dbo.BranchDeliverySettings (
                BranchId, IsDeliveryEnabled, MaxRadiusKm, BaseShippingFee, FeePerKm, FreeShipMinOrder, SupportedAreas
            )
            VALUES (
                @TargetId, 1, 5.0, 15000, 5000, 200000, N'Khu vực lân cận chi nhánh'
            );
        END;
    END
    ELSE
    BEGIN
        UPDATE dbo.Branches
        SET BranchCode          = @CleanCode,
            BranchName          = @CleanName,
            Address             = @CleanAddr,
            PhoneNumber         = @CleanPhone,
            IsActive            = @IsActive,
            Latitude            = @Latitude,
            Longitude           = @Longitude,
            AllowedRadiusMeters = @Radius
        WHERE BranchId = @TargetId;
    END;

    COMMIT TRAN;
    SELECT @TargetId AS BranchId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteBranch
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @IsMain BIT = (SELECT IsMainBranch FROM dbo.Branches WHERE BranchId = @BranchId);
    IF @IsMain IS NULL
        THROW 50117, N'Không tìm thấy chi nhánh cần xóa.', 1;

    IF @IsMain = 1
        THROW 50118, N'Không thể xóa Cửa hàng chính.', 1;

    IF EXISTS (SELECT 1 FROM dbo.BranchInventory WHERE BranchId = @BranchId AND CurrentStock > 0)
        THROW 50119, N'Chi nhánh vẫn còn hàng tồn kho, chỉ được tắt Hoạt động.', 1;

    IF EXISTS (SELECT 1 FROM dbo.StockTransfers WHERE FromBranchId = @BranchId OR ToBranchId = @BranchId)
       OR EXISTS (SELECT 1 FROM dbo.PurchaseOrders WHERE BranchId = @BranchId)
       OR EXISTS (SELECT 1 FROM dbo.Employees WHERE BranchId = @BranchId)
       OR EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE BranchId = @BranchId)
       OR EXISTS (SELECT 1 FROM dbo.VatInvoices WHERE BranchId = @BranchId)
       OR EXISTS (SELECT 1 FROM dbo.Attendances WHERE BranchId = @BranchId)
        THROW 50120, N'Chi nhánh đã phát sinh nhân sự, đơn mua hoặc lịch sử vận hành — chỉ được tắt Hoạt động.', 1;

    BEGIN TRAN;
    DELETE FROM dbo.BranchDeliverySettings WHERE BranchId = @BranchId;
    DELETE FROM dbo.BranchProductStatus    WHERE BranchId = @BranchId;
    DELETE FROM dbo.BranchInventory        WHERE BranchId = @BranchId;
    DELETE FROM dbo.PeriodicSupplyRules    WHERE BranchId = @BranchId;
    DELETE FROM dbo.DiningTables           WHERE AreaId IN (SELECT AreaId FROM dbo.DiningAreas WHERE BranchId = @BranchId);
    DELETE FROM dbo.DiningAreas            WHERE BranchId = @BranchId;
    DELETE FROM dbo.PosStoreConfigs        WHERE BranchId = @BranchId;
    DELETE FROM dbo.Branches               WHERE BranchId = @BranchId;
    COMMIT TRAN;
END;
GO

-- -----------------------------------------------------------------------------
-- 8. TỒN KHO CHI NHÁNH & LẬP PHIẾU ĐỀ NGHỊ CẤP HÀNG TỪ KHO TỔNG
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranchInventory
    @BranchId INT,
    @Search   NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        pv.VariantId AS IngredientId,
        pv.VariantId,
        p.ProductCode AS IngredientCode,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(pv.SizeName)), N'') IS NULL OR pv.SizeName = N'Tiêu chuẩn'
                THEN p.ProductName
            ELSE p.ProductName + N' (' + pv.SizeName + N')'
        END AS IngredientName,
        CASE
            WHEN p.CanBeSold = 1 THEN 'GOODS'
            WHEN ISNULL(p.InventoryGroup, N'') LIKE N'%vật tư%'
              OR ISNULL(p.InventoryGroup, N'') LIKE N'%bao bì%'
              OR p.ProductCode LIKE 'VT-%'
                THEN 'SUPPLY'
            ELSE 'MATERIAL'
        END AS ItemType,
        p.Unit,
        ISNULL(bi.CurrentStock, 0)               AS CurrentStock,
        pv.CurrentStock                          AS CentralStock,
        ISNULL(bi.ReorderLevel, pv.ReorderLevel) AS ReorderLevel,
        ISNULL(bi.AverageCost, pv.AverageCost)   AS AverageCost,
        CASE
            WHEN ISNULL(bi.CurrentStock, 0) <= 0 THEN 'out_of_stock'
            WHEN ISNULL(bi.CurrentStock, 0) <= ISNULL(bi.ReorderLevel, pv.ReorderLevel) THEN 'low_stock'
            ELSE 'in_stock'
        END AS [Status]
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.BranchInventory bi ON bi.VariantId = pv.VariantId AND bi.BranchId = @BranchId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND p.TrackInventory = 1
      AND (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
    ORDER BY pv.VariantId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_CreateBranchTransferRequest
    @ToBranchId INT,
    @Notes      NVARCHAR(300) = NULL,
    @CreatedBy  INT           = NULL,
    @ItemsJson  NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @ToBranchId AND IsActive = 1)
        THROW 50125, N'Chi nhánh đề nghị không tồn tại hoặc đang tạm đóng.', 1;

    DECLARE @FromAnchorBranchId INT = (SELECT TOP 1 BranchId FROM dbo.Branches ORDER BY IsMainBranch DESC, BranchId ASC);
    IF @FromAnchorBranchId IS NULL
        THROW 50126, N'Chưa có cửa hàng nào trong hệ thống.', 1;

    IF NULLIF(LTRIM(RTRIM(ISNULL(@ItemsJson, N''))), N'') IS NULL
        THROW 50128, N'Vui lòng chọn ít nhất 1 mặt hàng cần cấp.', 1;

    DECLARE @Lines TABLE (
        VariantId    INT           NOT NULL,
        RequestedQty DECIMAL(18,3) NOT NULL
    );

    INSERT INTO @Lines (VariantId, RequestedQty)
    SELECT
        TRY_CAST(j.ingredientId AS INT),
        SUM(TRY_CAST(j.requestedQty AS DECIMAL(18,3)))
    FROM OPENJSON(@ItemsJson) WITH (
        ingredientId INT           '$.ingredientId',
        requestedQty DECIMAL(18,3) '$.requestedQty'
    ) j
    WHERE TRY_CAST(j.ingredientId AS INT) > 0
      AND TRY_CAST(j.requestedQty AS DECIMAL(18,3)) > 0
    GROUP BY TRY_CAST(j.ingredientId AS INT);

    IF NOT EXISTS (SELECT 1 FROM @Lines)
        THROW 50129, N'Danh sách mặt hàng đề nghị không hợp lệ hoặc số lượng <= 0.', 1;

    IF EXISTS (
        SELECT 1
        FROM @Lines l
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = l.VariantId
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE LOWER(LTRIM(RTRIM(ISNULL(p.Unit, N'')))) IN (
            N'cái', N'gói', N'quả', N'hũ', N'phần', N'miếng', N'lon', N'chai', N'hộp', N'bao', N'vỉ', N'cây', N'bịch', N'xấp', N'thùng'
        )
          AND l.RequestedQty <> FLOOR(l.RequestedQty)
    )
        THROW 50130, N'Mặt hàng tính theo đơn vị đếm nguyên (cái, hộp, lon, gói, cây...) phải nhập số lượng nguyên.', 1;

    DECLARE @Prefix VARCHAR(16) = 'DNCH-' + FORMAT(SYSDATETIME(), 'yyyyMM') + '-';
    DECLARE @NextSeq INT = ISNULL((
        SELECT MAX(TRY_CAST(RIGHT(TransferCode, 4) AS INT))
        FROM dbo.StockTransfers
        WHERE TransferCode LIKE @Prefix + '%'
    ), 0) + 1;
    DECLARE @TransferCode VARCHAR(30) = @Prefix + RIGHT('0000' + CAST(@NextSeq AS VARCHAR(10)), 4);

    BEGIN TRAN;

    INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy)
    VALUES (@TransferCode, @FromAnchorBranchId, @ToBranchId, 'ExtraRequest', 'Requested', NULLIF(LTRIM(RTRIM(@Notes)), N''), @CreatedBy);

    DECLARE @TransferId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty)
    SELECT @TransferId, VariantId, RequestedQty
    FROM @Lines;

    COMMIT TRAN;

    SELECT @TransferId AS TransferId, @TransferCode AS TransferCode;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetStockTransferDetail
    @TransferId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        t.TransferId,
        t.TransferCode,
        t.FromBranchId,
        N'Kho tổng Cà Phê Fiin'              AS FromBranchName,
        t.ToBranchId,
        ISNULL(tb.BranchName, N'Chi nhánh')  AS ToBranchName,
        ISNULL(tb.BranchCode, '')            AS ToBranchCode,
        ISNULL(tb.Address, N'')              AS ToBranchAddress,
        t.TransferType,
        t.[Status],
        ISNULL(t.Notes, N'')                 AS Notes,
        t.CreatedAt,
        t.UpdatedAt,
        ISNULL(cu.FullName, N'Quản lý cửa hàng') AS CreatedByName,
        ISNULL(au.FullName, N'')                 AS ApprovedByName
    FROM dbo.StockTransfers t
    LEFT JOIN dbo.Branches tb ON tb.BranchId = t.ToBranchId
    LEFT JOIN dbo.Users cu ON cu.UserId = t.CreatedBy
    LEFT JOIN dbo.Users au ON au.UserId = t.ApprovedBy
    WHERE t.TransferId = @TransferId;

    SELECT
        ti.TransferItemId,
        ti.VariantId,
        p.ProductCode,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(pv.SizeName)), N'') IS NULL OR pv.SizeName = N'Tiêu chuẩn'
                THEN p.ProductName
            ELSE p.ProductName + N' (' + pv.SizeName + N')'
        END AS ProductName,
        p.Unit,
        ti.RequestedQty,
        ti.ApprovedQty,
        ti.ReceivedQty,
        pv.CurrentStock AS CentralStock
    FROM dbo.StockTransferItems ti
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ti.TransferId = @TransferId
    ORDER BY ti.TransferItemId ASC;
END;
GO

-- -----------------------------------------------------------------------------
-- 9. THIẾT LẬP CHI NHÁNH (DÙNG IsMainBranch)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranchSettings
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.BranchId,
        b.BranchCode,
        b.BranchName,
        b.Address,
        b.PhoneNumber,
        b.IsActive,
        b.IsMainBranch,
        b.Latitude,
        b.Longitude,
        b.AllowedRadiusMeters,
        ISNULL(ds.IsDeliveryEnabled, 1)    AS IsDeliveryEnabled,
        ISNULL(ds.MaxRadiusKm, 5.0)        AS MaxRadiusKm,
        ISNULL(ds.BaseShippingFee, 15000)  AS BaseShippingFee,
        ISNULL(ds.FeePerKm, 5000)          AS FeePerKm,
        ISNULL(ds.FreeShipMinOrder, 200000) AS FreeShipMinOrder,
        ISNULL(ds.SupportedAreas, N'')     AS SupportedAreas
    FROM dbo.Branches b
    LEFT JOIN dbo.BranchDeliverySettings ds ON ds.BranchId = b.BranchId
    WHERE b.BranchId = @BranchId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveBranchSettings
    @BranchId            INT,
    @IsDeliveryEnabled   BIT            = 1,
    @MaxRadiusKm         DECIMAL(5,2)   = 5.0,
    @BaseShippingFee     DECIMAL(18,2)  = 15000,
    @FeePerKm            DECIMAL(18,2)  = 5000,
    @FreeShipMinOrder    DECIMAL(18,2)  = 200000,
    @SupportedAreas      NVARCHAR(500)  = NULL,
    @Latitude            DECIMAL(10,6)  = NULL,
    @Longitude           DECIMAL(10,6)  = NULL,
    @AllowedRadiusMeters INT            = 150,
    @IsActive            BIT            = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @IsMain BIT = (SELECT IsMainBranch FROM dbo.Branches WHERE BranchId = @BranchId);
    IF @IsMain IS NULL
        THROW 50135, N'Không tìm thấy chi nhánh cần lưu thiết lập.', 1;
    IF @IsMain = 1 AND @IsActive = 0
        THROW 50136, N'Không thể tắt hoạt động Cửa hàng chính.', 1;
    IF @MaxRadiusKm < 0 OR @BaseShippingFee < 0 OR @FeePerKm < 0 OR @FreeShipMinOrder < 0
        THROW 50137, N'Thông số bán kính và phí giao hàng không được âm.', 1;

    DECLARE @Radius INT = CASE WHEN ISNULL(@AllowedRadiusMeters, 0) < 20 THEN 150 ELSE @AllowedRadiusMeters END;

    BEGIN TRAN;

    UPDATE dbo.Branches
    SET Latitude            = @Latitude,
        Longitude           = @Longitude,
        AllowedRadiusMeters = @Radius,
        IsActive            = @IsActive
    WHERE BranchId = @BranchId;

    MERGE dbo.BranchDeliverySettings AS tgt
    USING (SELECT @BranchId AS BranchId) AS src
    ON tgt.BranchId = src.BranchId
    WHEN MATCHED THEN
        UPDATE SET
            IsDeliveryEnabled = @IsDeliveryEnabled,
            MaxRadiusKm       = @MaxRadiusKm,
            BaseShippingFee   = @BaseShippingFee,
            FeePerKm          = @FeePerKm,
            FreeShipMinOrder  = @FreeShipMinOrder,
            SupportedAreas    = NULLIF(LTRIM(RTRIM(@SupportedAreas)), N''),
            UpdatedAt         = SYSDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (BranchId, IsDeliveryEnabled, MaxRadiusKm, BaseShippingFee, FeePerKm, FreeShipMinOrder, SupportedAreas)
        VALUES (@BranchId, @IsDeliveryEnabled, @MaxRadiusKm, @BaseShippingFee, @FeePerKm, @FreeShipMinOrder, NULLIF(LTRIM(RTRIM(@SupportedAreas)), N''));

    COMMIT TRAN;
END;
GO

PRINT N'=== ĐÃ XÓA SẠCH TỒN KHO CỬA HÀNG & CHUYỂN SANG PHÂN BIỆT CỬA HÀNG CHÍNH (IsMainBranch) ===';
GO
