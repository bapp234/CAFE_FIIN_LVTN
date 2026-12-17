-- =============================================================================
-- Migration: 20261216_erp_branch_rebuild.sql
-- Mục tiêu: Xây dựng lại trọn vẹn 10 Stored Procedure cho phân hệ Chi nhánh (ERP):
--   1. sp_ERP_GetBranches / sp_ERP_SaveBranch / sp_ERP_DeleteBranch (Quản lý Chi nhánh thật)
--   2. sp_ERP_GetBranchInventory / sp_ERP_SaveBranchReorderLevel (Kho chi nhánh chuẩn 3 loại)
--   3. sp_ERP_CreateBranchTransferRequest / sp_ERP_GetStockTransferDetail / sp_ERP_ConfirmTransferReceived
--      (Phiếu đề nghị cấp hàng nhiều mặt hàng + Chứng từ Mẫu 02-VT + Nhận hàng vào kho chi nhánh)
--   4. sp_ERP_GetBranchSettings / sp_ERP_SaveBranchSettings (Giao hàng, Phí ship & GPS chi nhánh)
-- =============================================================================

SET NOCOUNT ON;
GO

-- -----------------------------------------------------------------------------
-- 1. LẤY DANH SÁCH CHI NHÁNH THẬT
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
        b.IsCentralWarehouse,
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
    ORDER BY b.IsCentralWarehouse DESC, b.BranchId ASC;
END;
GO

-- -----------------------------------------------------------------------------
-- 2. TẠO MỚI / CẬP NHẬT CHI NHÁNH (TỰ KHỞI TẠO THIẾT LẬP GIAO HÀNG MẶC ĐỊNH)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveBranch
    @BranchId            INT            = NULL,
    @BranchCode          VARCHAR(30),
    @BranchName          NVARCHAR(150),
    @Address             NVARCHAR(300),
    @PhoneNumber         VARCHAR(20)    = NULL,
    @IsCentralWarehouse  BIT            = 0,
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

    -- Khóa cứng vai trò Kho tổng trung tâm ở cấp hệ thống (không cho gán thêm hoặc chuyển đổi qua CRUD chi nhánh)
    DECLARE @HasCentral BIT = CASE WHEN EXISTS (SELECT 1 FROM dbo.Branches WHERE IsCentralWarehouse = 1) THEN 1 ELSE 0 END;

    IF @TargetId <= 0
    BEGIN
        IF @IsCentralWarehouse = 1 AND @HasCentral = 1
            THROW 50115, N'Hệ thống đã cố định Kho tổng trung tâm. Không thể tạo thêm hoặc thay thế Kho tổng qua thao tác này.', 1;
    END
    ELSE
    BEGIN
        DECLARE @WasCentral BIT = (SELECT IsCentralWarehouse FROM dbo.Branches WHERE BranchId = @TargetId);
        IF @WasCentral IS NULL
            THROW 50114, N'Không tìm thấy chi nhánh cần cập nhật.', 1;

        IF @IsCentralWarehouse <> @WasCentral
            THROW 50115, N'Vai trò Kho tổng trung tâm được khóa cố định và không thể thay đổi khi cập nhật chi nhánh.', 1;

        IF @WasCentral = 1 AND @IsActive = 0
            THROW 50116, N'Không thể tắt hoạt động chi nhánh đang giữ vai trò Kho tổng trung tâm.', 1;
    END;

    BEGIN TRAN;

    IF @TargetId <= 0
    BEGIN
        DECLARE @FinalIsCentral BIT = CASE WHEN @HasCentral = 0 THEN @IsCentralWarehouse ELSE 0 END;

        INSERT INTO dbo.Branches (
            BranchCode, BranchName, Address, PhoneNumber,
            IsActive, IsCentralWarehouse, Latitude, Longitude, AllowedRadiusMeters
        )
        VALUES (
            @CleanCode, @CleanName, @CleanAddr, @CleanPhone,
            @IsActive, @FinalIsCentral, @Latitude, @Longitude, @Radius
        );
        SET @TargetId = CAST(SCOPE_IDENTITY() AS INT);

        -- Tự khởi tạo thiết lập giao hàng mặc định cho chi nhánh mới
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

-- -----------------------------------------------------------------------------
-- 3. XÓA CHI NHÁNH (RÀNG BUỘC CHẶT KHO TỔNG & DỮ LIỆU PHÁT SINH)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteBranch
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @IsCentral BIT = (SELECT IsCentralWarehouse FROM dbo.Branches WHERE BranchId = @BranchId);
    IF @IsCentral IS NULL
        THROW 50117, N'Không tìm thấy chi nhánh cần xóa.', 1;

    IF @IsCentral = 1
        THROW 50118, N'Không thể xóa chi nhánh đang là Kho tổng trung tâm.', 1;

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
-- 4. LẤY TỒN KHO CHI NHÁNH (CHUẨN 3 LOẠI HÀNG + TỒN KHO TỔNG)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranchInventory
    @BranchId INT,
    @Search   NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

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
        ISNULL(bi.CurrentStock, 0)                AS CurrentStock,
        ISNULL(cbi.CurrentStock, pv.CurrentStock) AS CentralStock,
        ISNULL(bi.ReorderLevel, pv.ReorderLevel)  AS ReorderLevel,
        ISNULL(bi.AverageCost, pv.AverageCost)    AS AverageCost,
        CASE
            WHEN ISNULL(bi.CurrentStock, 0) <= 0 THEN 'out_of_stock'
            WHEN ISNULL(bi.CurrentStock, 0) <= ISNULL(bi.ReorderLevel, pv.ReorderLevel) THEN 'low_stock'
            ELSE 'in_stock'
        END AS [Status]
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.BranchInventory bi  ON bi.VariantId = pv.VariantId AND bi.BranchId = @BranchId
    LEFT JOIN dbo.BranchInventory cbi ON cbi.VariantId = pv.VariantId AND cbi.BranchId = @CentralId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND p.TrackInventory = 1
      AND (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
    ORDER BY pv.VariantId DESC;
END;
GO

-- -----------------------------------------------------------------------------
-- 5. CẬP NHẬT NGƯỠNG CẢNH BÁO RIÊNG CHO TỪNG CHI NHÁNH
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveBranchReorderLevel
    @BranchId     INT,
    @VariantId    INT,
    @ReorderLevel DECIMAL(12,3)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF ISNULL(@ReorderLevel, -1) < 0
        THROW 50121, N'Ngưỡng cảnh báo tồn kho không được âm.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @BranchId)
        THROW 50122, N'Chi nhánh không tồn tại.', 1;

    DECLARE @AvgCost DECIMAL(18,2) = ISNULL((SELECT AverageCost FROM dbo.ProductVariants WHERE VariantId = @VariantId), 0);

    MERGE dbo.BranchInventory AS tgt
    USING (SELECT @BranchId AS BranchId, @VariantId AS VariantId) AS src
    ON tgt.BranchId = src.BranchId AND tgt.VariantId = src.VariantId
    WHEN MATCHED THEN
        UPDATE SET ReorderLevel = @ReorderLevel, UpdatedAt = SYSDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@BranchId, @VariantId, 0, @ReorderLevel, @AvgCost);
END;
GO

-- -----------------------------------------------------------------------------
-- 6. TẠO PHIẾU ĐỀ NGHỊ CẤP HÀNG NHIỀU MẶT HÀNG (KHÔNG CHẶN KHI KHO TỔNG = 0)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_CreateBranchTransferRequest
    @ToBranchId INT,
    @Notes      NVARCHAR(255) = NULL,
    @CreatedBy  INT           = NULL,
    @ItemsJson  NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);
    IF @CentralId IS NULL
        THROW 50125, N'Hệ thống chưa cấu hình Kho tổng trung tâm.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @ToBranchId AND IsActive = 1)
        THROW 50126, N'Chi nhánh nhận hàng không tồn tại hoặc đang ngừng hoạt động.', 1;

    IF @ItemsJson IS NULL OR LEN(LTRIM(RTRIM(@ItemsJson))) <= 2
        THROW 50127, N'Phiếu đề nghị cấp hàng phải có ít nhất 1 mặt hàng.', 1;

    DECLARE @ReqItems TABLE (
        VariantId    INT           NOT NULL,
        RequestedQty DECIMAL(12,3) NOT NULL
    );

    INSERT INTO @ReqItems (VariantId, RequestedQty)
    SELECT j.IngredientId, SUM(j.RequestedQty)
    FROM OPENJSON(@ItemsJson) WITH (
        IngredientId INT           '$.ingredientId',
        RequestedQty DECIMAL(12,3) '$.requestedQty'
    ) j
    WHERE ISNULL(j.IngredientId, 0) > 0
    GROUP BY j.IngredientId;

    IF NOT EXISTS (SELECT 1 FROM @ReqItems)
        THROW 50127, N'Phiếu đề nghị cấp hàng phải có ít nhất 1 mặt hàng.', 1;

    IF EXISTS (SELECT 1 FROM @ReqItems WHERE RequestedQty <= 0)
        THROW 50128, N'Số lượng đề nghị của tất cả mặt hàng phải lớn hơn 0.', 1;

    -- Kiểm tra mặt hàng quản lý tồn kho
    IF EXISTS (
        SELECT 1
        FROM @ReqItems r
        LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId AND pv.IsActive = 1
        LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId AND p.IsActive = 1 AND p.TrackInventory = 1
        WHERE p.ProductId IS NULL
    )
        THROW 50129, N'Có mặt hàng không hợp lệ hoặc đã ngừng quản lý tồn kho.', 1;

    -- Ràng buộc số nguyên dương cho đơn vị đếm rời
    DECLARE @BadUnitName NVARCHAR(200) = (
        SELECT TOP 1 p.ProductName + N' (' + p.Unit + N')'
        FROM @ReqItems r
        JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
        JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE LOWER(LTRIM(RTRIM(ISNULL(p.Unit, N'')))) IN (
            N'cái', N'gói', N'quả', N'hũ', N'phần', N'miếng', N'lon', N'chai', N'hộp', N'bao', N'vỉ', N'cây', N'bịch', N'xấp', N'thùng'
        )
          AND r.RequestedQty <> FLOOR(r.RequestedQty)
    );
    IF @BadUnitName IS NOT NULL
    BEGIN
        DECLARE @ErrInt NVARCHAR(300) = N'Mặt hàng "' + @BadUnitName + N'" tính theo đơn vị đếm rời, vui lòng nhập số nguyên dương.';
        THROW 50130, @ErrInt, 1;
    END;

    BEGIN TRAN;

    DECLARE @Ym VARCHAR(6) = FORMAT(GETDATE(), 'yyyyMM');
    DECLARE @Seq INT = (SELECT COUNT(*) + 1 FROM dbo.StockTransfers WHERE TransferCode LIKE 'DNCH-' + @Ym + '-%');
    DECLARE @Code VARCHAR(30) = 'DNCH-' + @Ym + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    WHILE EXISTS (SELECT 1 FROM dbo.StockTransfers WHERE TransferCode = @Code)
    BEGIN
        SET @Seq = @Seq + 1;
        SET @Code = 'DNCH-' + @Ym + '-' + RIGHT('0000' + CAST(@Seq AS VARCHAR(10)), 4);
    END;

    INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy)
    VALUES (@Code, @CentralId, @ToBranchId, 'ExtraRequest', 'Requested', NULLIF(LTRIM(RTRIM(@Notes)), N''), @CreatedBy);

    DECLARE @TransferId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty)
    SELECT @TransferId, VariantId, RequestedQty
    FROM @ReqItems;

    COMMIT TRAN;
    SELECT @TransferId AS TransferId, @Code AS TransferCode;
END;
GO

-- -----------------------------------------------------------------------------
-- 7. XEM CHI TIẾT PHIẾU ĐIỀU CHUYỂN NỘI BỘ (MẪU 02-VT)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetStockTransferDetail
    @TransferId INT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

    SELECT
        t.TransferId,
        t.TransferCode,
        t.FromBranchId,
        bf.BranchName AS FromBranchName,
        t.ToBranchId,
        bt.BranchName AS ToBranchName,
        t.TransferType,
        t.[Status],
        t.Notes,
        t.CreatedAt,
        t.UpdatedAt,
        ISNULL(uc.FullName, N'Quản lý chi nhánh') AS CreatedByName,
        ua.FullName AS ApprovedByName
    FROM dbo.StockTransfers t
    INNER JOIN dbo.Branches bf ON bf.BranchId = t.FromBranchId
    INNER JOIN dbo.Branches bt ON bt.BranchId = t.ToBranchId
    LEFT JOIN dbo.Users uc ON uc.UserId = t.CreatedBy
    LEFT JOIN dbo.Users ua ON ua.UserId = t.ApprovedBy
    WHERE t.TransferId = @TransferId;

    SELECT
        ti.TransferItemId,
        ti.VariantId,
        p.ProductCode,
        p.ProductName,
        p.Unit,
        ti.RequestedQty,
        ti.ApprovedQty,
        ti.ReceivedQty,
        ISNULL(cbi.CurrentStock, pv.CurrentStock) AS CentralStock
    FROM dbo.StockTransferItems ti
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.BranchInventory cbi ON cbi.VariantId = pv.VariantId AND cbi.BranchId = @CentralId
    WHERE ti.TransferId = @TransferId
    ORDER BY ti.TransferItemId ASC;
END;
GO

-- -----------------------------------------------------------------------------
-- 8. XÁC NHẬN CHI NHÁNH ĐÃ NHẬN HÀNG (CỘNG TỒN VÀO BranchInventory + GHI SỔ CÁI)
-- -----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ConfirmTransferReceived
    @TransferId INT,
    @UserId     INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Status VARCHAR(20), @ToBranchId INT, @Code VARCHAR(30);
    SELECT @Status = [Status], @ToBranchId = ToBranchId, @Code = TransferCode
    FROM dbo.StockTransfers
    WHERE TransferId = @TransferId;

    IF @Status IS NULL
        THROW 50131, N'Không tìm thấy phiếu điều chuyển nội bộ.', 1;
    IF @Status <> 'Approved'
        THROW 50132, N'Chỉ được xác nhận nhận hàng khi Kho tổng đã duyệt xuất (Đang giao).', 1;

    BEGIN TRAN;

    UPDATE dbo.StockTransferItems
    SET ReceivedQty = ISNULL(ApprovedQty, RequestedQty)
    WHERE TransferId = @TransferId;

    -- Cộng tồn vào kho chi nhánh nhận
    MERGE dbo.BranchInventory AS tgt
    USING (
        SELECT
            @ToBranchId AS BranchId,
            ti.VariantId,
            ISNULL(ti.ReceivedQty, ti.RequestedQty) AS Qty,
            pv.ReorderLevel,
            pv.AverageCost
        FROM dbo.StockTransferItems ti
        JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
        WHERE ti.TransferId = @TransferId
    ) AS src
    ON tgt.BranchId = src.BranchId AND tgt.VariantId = src.VariantId
    WHEN MATCHED THEN
        UPDATE SET
            CurrentStock = tgt.CurrentStock + src.Qty,
            AverageCost  = CASE WHEN src.AverageCost > 0 THEN src.AverageCost ELSE tgt.AverageCost END,
            UpdatedAt    = SYSDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost)
        VALUES (src.BranchId, src.VariantId, src.Qty, src.ReorderLevel, src.AverageCost);

    -- Ghi sổ cái nhập kho chi nhánh
    INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    SELECT
        ti.VariantId,
        'StockIn',
        ISNULL(ti.ReceivedQty, ti.RequestedQty),
        bi.CurrentStock,
        NULL,
        ISNULL(@UserId, 1),
        N'Nhận hàng điều chuyển nội bộ từ Kho tổng (' + @Code + N')',
        @ToBranchId
    FROM dbo.StockTransferItems ti
    JOIN dbo.BranchInventory bi ON bi.BranchId = @ToBranchId AND bi.VariantId = ti.VariantId
    WHERE ti.TransferId = @TransferId;

    UPDATE dbo.StockTransfers
    SET [Status]  = 'Received',
        UpdatedAt = SYSDATETIME()
    WHERE TransferId = @TransferId;

    COMMIT TRAN;
END;
GO

-- -----------------------------------------------------------------------------
-- 9. LẤY & LƯU THIẾT LẬP CHI NHÁNH (GIAO HÀNG & PHÍ SHIP + GPS CHẤM CÔNG)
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
        b.IsCentralWarehouse,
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
    @IsDeliveryEnabled   BIT,
    @MaxRadiusKm         DECIMAL(5,2),
    @BaseShippingFee     DECIMAL(18,2),
    @FeePerKm            DECIMAL(18,2),
    @FreeShipMinOrder    DECIMAL(18,2),
    @SupportedAreas      NVARCHAR(300) = NULL,
    @Latitude            DECIMAL(10,6) = NULL,
    @Longitude           DECIMAL(10,6) = NULL,
    @AllowedRadiusMeters INT           = 150,
    @IsActive            BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @IsCentral BIT = (SELECT IsCentralWarehouse FROM dbo.Branches WHERE BranchId = @BranchId);
    IF @IsCentral IS NULL
        THROW 50135, N'Không tìm thấy chi nhánh cần lưu thiết lập.', 1;

    IF @IsCentral = 1 AND @IsActive = 0
        THROW 50136, N'Không thể tắt hoạt động chi nhánh đang là Kho tổng trung tâm.', 1;

    IF @MaxRadiusKm < 0 OR @BaseShippingFee < 0 OR @FeePerKm < 0 OR @FreeShipMinOrder < 0
        THROW 50137, N'Thông số bán kính và phí giao hàng không được âm.', 1;

    BEGIN TRAN;

    UPDATE dbo.Branches
    SET Latitude            = @Latitude,
        Longitude           = @Longitude,
        AllowedRadiusMeters = CASE WHEN ISNULL(@AllowedRadiusMeters, 0) < 20 THEN 150 ELSE @AllowedRadiusMeters END,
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

-- TODO [Middle Drill]:
-- Bước 1: Tạo thử Chi nhánh thứ 2 ngay trên UI (Tab 1 -> Thêm chi nhánh) rồi kiểm tra bảng:
--   SELECT BranchId, BranchCode, BranchName, IsCentralWarehouse FROM dbo.Branches;
--   SELECT * FROM dbo.BranchDeliverySettings;
-- Bước 2: Thử xóa chi nhánh đang là Kho tổng (BranchId = 1) bằng `EXEC dbo.sp_ERP_DeleteBranch 1`
--   để xác nhận SQL chặn cứng mã lỗi 50118!

PRINT N'=== ĐÃ KHỞI TẠO TRỌN BỘ 10 STORED PROCEDURE CHO PHÂN HỆ CHI NHÁNH ===';
GO
