-- ============================================================================
-- MIGRATION 78: NÂNG CẤP KHO ERP (HÀNG BÁN THẲNG / VẬT TƯ) & NỀN TẢNG 3 KIỂU SẢN PHẨM
--   - ProductType: STANDARD (Bán thẳng 1-1) | ASSEMBLED (Định mức vật tư) | COMBO
--   - ItemType:    GOODS (Hàng bán thẳng)   | MATERIAL  (Vật tư / Nguyên liệu)
-- Database: [CoffeeShopDB] (SQL Server, 3NF, Single Source of Truth)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Mở rộng dbo.Ingredients thêm ItemType (GOODS | MATERIAL)
IF COL_LENGTH('dbo.Ingredients', 'ItemType') IS NULL
BEGIN
    ALTER TABLE dbo.Ingredients
    ADD ItemType VARCHAR(20) NOT NULL CONSTRAINT DF_Ingredients_ItemType DEFAULT ('MATERIAL');
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Ingredients_ItemType')
BEGIN
    ALTER TABLE dbo.Ingredients
    ADD CONSTRAINT CK_Ingredients_ItemType CHECK (ItemType IN ('GOODS', 'MATERIAL'));
END;
GO

-- 2. Mở rộng dbo.Products thêm ProductType, ShowOnWeb, ShowOnPos
IF COL_LENGTH('dbo.Products', 'ProductType') IS NULL
BEGIN
    ALTER TABLE dbo.Products
    ADD ProductType VARCHAR(20) NOT NULL CONSTRAINT DF_Products_ProductType DEFAULT ('STANDARD');
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Products_ProductType')
BEGIN
    ALTER TABLE dbo.Products
    ADD CONSTRAINT CK_Products_ProductType CHECK (ProductType IN ('STANDARD', 'ASSEMBLED', 'COMBO'));
END;
GO

IF COL_LENGTH('dbo.Products', 'ShowOnWeb') IS NULL
BEGIN
    ALTER TABLE dbo.Products
    ADD ShowOnWeb BIT NOT NULL CONSTRAINT DF_Products_ShowOnWeb DEFAULT (1);
END;
GO

IF COL_LENGTH('dbo.Products', 'ShowOnPos') IS NULL
BEGIN
    ALTER TABLE dbo.Products
    ADD ShowOnPos BIT NOT NULL CONSTRAINT DF_Products_ShowOnPos DEFAULT (1);
END;
GO

-- 3. Mở rộng dbo.ProductVariants thêm LinkedIngredientId (dùng cho STANDARD bán thẳng 1-1)
IF COL_LENGTH('dbo.ProductVariants', 'LinkedIngredientId') IS NULL
BEGIN
    ALTER TABLE dbo.ProductVariants
    ADD LinkedIngredientId INT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_ProductVariants_LinkedIngredient')
BEGIN
    ALTER TABLE dbo.ProductVariants
    ADD CONSTRAINT FK_ProductVariants_LinkedIngredient
        FOREIGN KEY (LinkedIngredientId) REFERENCES dbo.Ingredients(IngredientId);
END;
GO

-- 4. Tạo bảng dbo.ProductComboItems (dùng cho COMBO gồm các ProductVariant STANDARD/ASSEMBLED)
IF OBJECT_ID('dbo.ProductComboItems', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProductComboItems
    (
        ComboItemId    INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        ComboVariantId INT NOT NULL,
        ChildVariantId INT NOT NULL,
        Quantity       INT NOT NULL CONSTRAINT CK_ProductComboItems_Qty CHECK (Quantity > 0),
        CONSTRAINT UQ_ProductComboItems UNIQUE (ComboVariantId, ChildVariantId),
        CONSTRAINT CK_ProductComboItems_NoSelf CHECK (ComboVariantId <> ChildVariantId),
        CONSTRAINT FK_ProductComboItems_ComboVariant
            FOREIGN KEY (ComboVariantId) REFERENCES dbo.ProductVariants(VariantId) ON DELETE CASCADE,
        CONSTRAINT FK_ProductComboItems_ChildVariant
            FOREIGN KEY (ChildVariantId) REFERENCES dbo.ProductVariants(VariantId)
    );
END;
GO

-- ============================================================================
-- 5. INLINE TVF: Quy đổi 1 Variant + Số lượng bán -> Danh sách mã kho cần trừ
--    Hỗ trợ đồng nhất cả 3 kiểu: STANDARD | ASSEMBLED | COMBO (1 cấp)
-- ============================================================================
CREATE OR ALTER FUNCTION dbo.fn_ERP_ExpandVariantDeduction
(
    @VariantId INT,
    @OrderQty  INT
)
RETURNS TABLE
AS
RETURN
(
    WITH RawLines AS
    (
        -- 1) Sản phẩm bán thẳng (STANDARD): trừ trực tiếp LinkedIngredientId
        SELECT
            pv.LinkedIngredientId AS IngredientId,
            CAST(@OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE pv.VariantId = @VariantId
          AND p.ProductType = 'STANDARD'
          AND pv.LinkedIngredientId IS NOT NULL

        UNION ALL

        -- 2) Sản phẩm định mức vật tư (ASSEMBLED): trừ theo ProductRecipes
        SELECT
            pr.IngredientId,
            CAST(pr.Quantity * @OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        INNER JOIN dbo.ProductRecipes pr ON pr.VariantId = pv.VariantId
        WHERE pv.VariantId = @VariantId
          AND p.ProductType = 'ASSEMBLED'
          AND ISNULL(pr.IsOptional, 0) = 0

        UNION ALL

        -- 3a) Combo chứa sản phẩm bán thẳng (STANDARD)
        SELECT
            cv.LinkedIngredientId AS IngredientId,
            CAST(ci.Quantity * @OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        INNER JOIN dbo.ProductComboItems ci ON ci.ComboVariantId = pv.VariantId
        INNER JOIN dbo.ProductVariants cv ON cv.VariantId = ci.ChildVariantId
        INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
        WHERE pv.VariantId = @VariantId
          AND p.ProductType = 'COMBO'
          AND cp.ProductType = 'STANDARD'
          AND cv.LinkedIngredientId IS NOT NULL

        UNION ALL

        -- 3b) Combo chứa sản phẩm định mức vật tư (ASSEMBLED)
        SELECT
            pr.IngredientId,
            CAST(pr.Quantity * ci.Quantity * @OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        INNER JOIN dbo.ProductComboItems ci ON ci.ComboVariantId = pv.VariantId
        INNER JOIN dbo.ProductVariants cv ON cv.VariantId = ci.ChildVariantId
        INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
        INNER JOIN dbo.ProductRecipes pr ON pr.VariantId = cv.VariantId
        WHERE pv.VariantId = @VariantId
          AND p.ProductType = 'COMBO'
          AND cp.ProductType = 'ASSEMBLED'
          AND ISNULL(pr.IsOptional, 0) = 0
    )
    SELECT
        IngredientId,
        SUM(DeductQty) AS TotalDeductQty
    FROM RawLines
    WHERE DeductQty > 0
    GROUP BY IngredientId
);
GO

-- ============================================================================
-- 6. INLINE TVF: Tính số lượng tối đa có thể bán & Giá vốn (COGS) theo Chi nhánh
-- ============================================================================
CREATE OR ALTER FUNCTION dbo.fn_ERP_GetVariantAvailability
(
    @BranchId INT = NULL
)
RETURNS TABLE
AS
RETURN
(
    SELECT
        pv.VariantId,
        pv.ProductId,
        COUNT(d.IngredientId) AS ComponentCount,
        CAST(ISNULL(SUM(d.TotalDeductQty * ISNULL(bi.AverageCost, i.AverageCost)), 0) AS DECIMAL(18,2)) AS EstimatedCost,
        CASE
            WHEN COUNT(d.IngredientId) = 0 THEN NULL
            ELSE MIN(
                CASE
                    WHEN d.TotalDeductQty <= 0 THEN 0
                    ELSE CAST(FLOOR(
                        CASE
                            WHEN @BranchId IS NOT NULL AND @BranchId > 0 THEN ISNULL(bi.CurrentStock, 0)
                            ELSE ISNULL(i.CurrentStock, 0)
                        END / d.TotalDeductQty
                    ) AS INT)
                END
            )
        END AS MaxSellableQty
    FROM dbo.ProductVariants pv
    OUTER APPLY dbo.fn_ERP_ExpandVariantDeduction(pv.VariantId, 1) d
    LEFT JOIN dbo.Ingredients i ON i.IngredientId = d.IngredientId
    LEFT JOIN dbo.BranchInventory bi ON bi.IngredientId = d.IngredientId AND bi.BranchId = @BranchId
    GROUP BY pv.VariantId, pv.ProductId
);
GO

-- ============================================================================
-- 7. SP: Danh sách Kho Tổng (Hàng bán thẳng + Vật tư / Nguyên liệu)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetCentralInventory
    @Search   NVARCHAR(100) = NULL,
    @Group    NVARCHAR(50)  = NULL,
    @ItemType VARCHAR(20)   = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

    SELECT
        i.IngredientId,
        i.IngredientCode,
        i.IngredientName,
        ISNULL(i.ItemType, 'MATERIAL') AS ItemType,
        i.CategoryGroup,
        i.Unit,
        ISNULL(bi.CurrentStock, i.CurrentStock) AS CurrentStock,
        ISNULL(bi.ReorderLevel, i.ReorderLevel) AS ReorderLevel,
        ISNULL(bi.AverageCost, i.AverageCost)   AS AverageCost,
        i.IsActive,
        CASE
            WHEN ISNULL(bi.CurrentStock, i.CurrentStock) <= 0 THEN 'out_of_stock'
            WHEN ISNULL(bi.CurrentStock, i.CurrentStock) <= ISNULL(bi.ReorderLevel, i.ReorderLevel) THEN 'low_stock'
            ELSE 'in_stock'
        END AS [Status]
    FROM dbo.Ingredients i
    LEFT JOIN dbo.BranchInventory bi ON bi.IngredientId = i.IngredientId AND bi.BranchId = @CentralId
    WHERE (@Search IS NULL OR i.IngredientCode LIKE '%' + @Search + '%' OR i.IngredientName LIKE N'%' + @Search + N'%')
      AND (@Group IS NULL OR i.CategoryGroup = @Group)
      AND (@ItemType IS NULL OR ISNULL(i.ItemType, 'MATERIAL') = @ItemType)
    ORDER BY i.IngredientId DESC;
END;
GO

-- ============================================================================
-- 8. SP: Tạo mới / Cập nhật mã Hàng hóa & Vật tư Kho Tổng (Validate chặt)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveIngredient
    @IngredientId   INT = NULL,
    @IngredientCode VARCHAR(20),
    @IngredientName NVARCHAR(200),
    @ItemType       VARCHAR(20)   = 'MATERIAL',
    @CategoryGroup  NVARCHAR(100) = N'Nguyên liệu',
    @Unit           NVARCHAR(40),
    @CurrentStock   DECIMAL(12,3) = 0,
    @ReorderLevel   DECIMAL(12,3) = 0,
    @AverageCost    DECIMAL(18,2) = 0,
    @IsActive       BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(20)   = UPPER(LTRIM(RTRIM(ISNULL(@IngredientCode, ''))));
    DECLARE @CleanName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@IngredientName, N'')));
    DECLARE @CleanUnit NVARCHAR(40)  = LTRIM(RTRIM(ISNULL(@Unit, N'')));
    DECLARE @CleanType VARCHAR(20)   = UPPER(LTRIM(RTRIM(ISNULL(@ItemType, 'MATERIAL'))));
    DECLARE @CleanGroup NVARCHAR(100)= NULLIF(LTRIM(RTRIM(ISNULL(@CategoryGroup, N''))), N'');

    IF LEN(@CleanCode) = 0
        THROW 50060, N'Vui lòng nhập mã hàng / vật tư.', 1;

    IF LEN(@CleanName) = 0
        THROW 50061, N'Vui lòng nhập tên hàng / vật tư.', 1;

    IF LEN(@CleanUnit) = 0
        THROW 50062, N'Vui lòng nhập đơn vị tính (VD: Cái, Gói, Gram, Ml, Ly...).', 1;

    IF @CleanType NOT IN ('GOODS', 'MATERIAL')
        SET @CleanType = 'MATERIAL';

    IF @CleanGroup IS NULL
        SET @CleanGroup = CASE WHEN @CleanType = 'GOODS' THEN N'Hàng bán thẳng' ELSE N'Nguyên liệu' END;

    IF @CurrentStock < 0 OR @ReorderLevel < 0 OR @AverageCost < 0
        THROW 50063, N'Số lượng tồn, định mức cảnh báo và giá vốn không được âm.', 1;

    DECLARE @TargetId INT = ISNULL(@IngredientId, 0);

    IF EXISTS (
        SELECT 1
        FROM dbo.Ingredients
        WHERE UPPER(IngredientCode) = @CleanCode
          AND IngredientId <> @TargetId
    )
        THROW 50064, N'Mã hàng / vật tư này đã tồn tại trong kho.', 1;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

    BEGIN TRANSACTION;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.Ingredients (IngredientCode, IngredientName, ItemType, CategoryGroup, Unit, CurrentStock, ReorderLevel, AverageCost, IsActive)
        VALUES (@CleanCode, @CleanName, @CleanType, @CleanGroup, @CleanUnit, @CurrentStock, @ReorderLevel, @AverageCost, @IsActive);

        SET @TargetId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Ingredients WHERE IngredientId = @TargetId)
            THROW 50065, N'Không tìm thấy mã hàng / vật tư cần cập nhật.', 1;

        UPDATE dbo.Ingredients
        SET IngredientCode = @CleanCode,
            IngredientName = @CleanName,
            ItemType       = @CleanType,
            CategoryGroup  = @CleanGroup,
            Unit           = @CleanUnit,
            CurrentStock   = @CurrentStock,
            ReorderLevel   = @ReorderLevel,
            AverageCost    = @AverageCost,
            IsActive       = @IsActive
        WHERE IngredientId = @TargetId;
    END

    IF @CentralId IS NOT NULL
    BEGIN
        MERGE dbo.BranchInventory AS tgt
        USING (SELECT @CentralId AS BranchId, @TargetId AS IngredientId) AS src
        ON tgt.BranchId = src.BranchId AND tgt.IngredientId = src.IngredientId
        WHEN MATCHED THEN
            UPDATE SET CurrentStock = @CurrentStock, ReorderLevel = @ReorderLevel, AverageCost = @AverageCost, UpdatedAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (BranchId, IngredientId, CurrentStock, ReorderLevel, AverageCost)
            VALUES (@CentralId, @TargetId, @CurrentStock, @ReorderLevel, @AverageCost);
    END

    COMMIT TRANSACTION;

    SELECT @TargetId AS IngredientId;
END;
GO

-- ============================================================================
-- 9. SP: Xóa mã Hàng hóa / Vật tư chưa phát sinh liên kết sản phẩm hoặc tồn kho chi nhánh
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteIngredient
    @IngredientId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Ingredients WHERE IngredientId = @IngredientId)
        THROW 50066, N'Không tìm thấy mã hàng / vật tư cần xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE LinkedIngredientId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.ProductRecipes WHERE IngredientId = @IngredientId)
        THROW 50067, N'Mã kho này đang được gắn vào sản phẩm bán. Vui lòng gỡ liên kết hoặc chuyển sang Ngừng dùng.', 1;

    IF EXISTS (SELECT 1 FROM dbo.InventoryTransactions WHERE IngredientId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.StockTransferItems WHERE IngredientId = @IngredientId)
    BEGIN
        -- Đã có lịch sử sổ cái -> Ngừng sử dụng thay vì xóa cứng để bảo toàn dữ liệu kế toán
        UPDATE dbo.Ingredients SET IsActive = 0 WHERE IngredientId = @IngredientId;
        SELECT @IngredientId AS IngredientId, CAST(1 AS BIT) AS SoftDeleted;
        RETURN;
    END

    BEGIN TRANSACTION;
    DELETE FROM dbo.BranchInventory WHERE IngredientId = @IngredientId;
    DELETE FROM dbo.Ingredients WHERE IngredientId = @IngredientId;
    COMMIT TRANSACTION;

    SELECT @IngredientId AS IngredientId, CAST(0 AS BIT) AS SoftDeleted;
END;
GO

-- ============================================================================
-- 10. SP: Danh sách Tồn Kho Chi Nhánh (kèm ItemType)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetBranchInventory
    @BranchId INT,
    @Search   NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        i.IngredientId,
        i.IngredientCode,
        i.IngredientName,
        ISNULL(i.ItemType, 'MATERIAL') AS ItemType,
        i.CategoryGroup,
        i.Unit,
        ISNULL(bi.CurrentStock, 0) AS CurrentStock,
        ISNULL(bi.ReorderLevel, i.ReorderLevel) AS ReorderLevel,
        ISNULL(bi.AverageCost, i.AverageCost) AS AverageCost,
        CASE
            WHEN ISNULL(bi.CurrentStock, 0) <= 0 THEN 'out_of_stock'
            WHEN ISNULL(bi.CurrentStock, 0) <= ISNULL(bi.ReorderLevel, i.ReorderLevel) THEN 'low_stock'
            ELSE 'in_stock'
        END AS [Status]
    FROM dbo.Ingredients i
    LEFT JOIN dbo.BranchInventory bi ON bi.IngredientId = i.IngredientId AND bi.BranchId = @BranchId
    WHERE i.IsActive = 1
      AND (@Search IS NULL OR i.IngredientCode LIKE '%' + @Search + '%' OR i.IngredientName LIKE N'%' + @Search + N'%')
    ORDER BY i.IngredientId DESC;
END;
GO
