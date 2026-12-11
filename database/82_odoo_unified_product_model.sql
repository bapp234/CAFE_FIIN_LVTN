-- ============================================================================
-- MIGRATION 82: TÁI CẤU TRÚC CHUẨN ODOO (UNIFIED PRODUCT MODEL)
--   - Gộp hoàn toàn Kho & Sản phẩm vào 1 nguồn duy nhất: dbo.Products + dbo.ProductVariants
--   - Phân vai bằng 3 cờ Odoo: CanBeSold | CanBePurchased | TrackInventory
--   - Gộp Công thức F&B & Combo/Kit thành 1 bảng BoM duy nhất: dbo.ProductRecipes (VariantId -> ComponentVariantId)
--   - Bỏ hoàn toàn bảng dbo.Ingredients và dbo.ProductComboItems (0 dòng dữ liệu)
-- Database: [CoffeeShopDB] (SQL Server, 3NF, Single Source of Truth)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- ============================================================================
-- 1. MỞ RỘNG dbo.Products & dbo.ProductVariants THEO CHUẨN ODOO
-- ============================================================================
IF COL_LENGTH('dbo.Products', 'CanBeSold') IS NULL
    ALTER TABLE dbo.Products ADD CanBeSold BIT NOT NULL CONSTRAINT DF_Products_CanBeSold DEFAULT (1);
IF COL_LENGTH('dbo.Products', 'CanBePurchased') IS NULL
    ALTER TABLE dbo.Products ADD CanBePurchased BIT NOT NULL CONSTRAINT DF_Products_CanBePurchased DEFAULT (1);
IF COL_LENGTH('dbo.Products', 'TrackInventory') IS NULL
    ALTER TABLE dbo.Products ADD TrackInventory BIT NOT NULL CONSTRAINT DF_Products_TrackInventory DEFAULT (1);
IF COL_LENGTH('dbo.Products', 'Unit') IS NULL
    ALTER TABLE dbo.Products ADD Unit NVARCHAR(40) NOT NULL CONSTRAINT DF_Products_Unit DEFAULT (N'Cái');
IF COL_LENGTH('dbo.Products', 'InventoryGroup') IS NULL
    ALTER TABLE dbo.Products ADD InventoryGroup NVARCHAR(100) NULL;
GO

IF COL_LENGTH('dbo.ProductVariants', 'CurrentStock') IS NULL
    ALTER TABLE dbo.ProductVariants ADD CurrentStock DECIMAL(12,3) NOT NULL CONSTRAINT DF_ProductVariants_CurrentStock DEFAULT (0);
IF COL_LENGTH('dbo.ProductVariants', 'ReorderLevel') IS NULL
    ALTER TABLE dbo.ProductVariants ADD ReorderLevel DECIMAL(12,3) NOT NULL CONSTRAINT DF_ProductVariants_ReorderLevel DEFAULT (0);
IF COL_LENGTH('dbo.ProductVariants', 'AverageCost') IS NULL
    ALTER TABLE dbo.ProductVariants ADD AverageCost DECIMAL(18,2) NOT NULL CONSTRAINT DF_ProductVariants_AverageCost DEFAULT (0);
GO

-- ============================================================================
-- 2. GỠ FK & INDEX CŨ TRỎ VÀO dbo.Ingredients VÀ CHUYỂN SANG dbo.ProductVariants
-- ============================================================================
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_ProductVariants_LinkedIngredient')
    ALTER TABLE dbo.ProductVariants DROP CONSTRAINT FK_ProductVariants_LinkedIngredient;
IF COL_LENGTH('dbo.ProductVariants', 'LinkedIngredientId') IS NOT NULL
    ALTER TABLE dbo.ProductVariants DROP COLUMN LinkedIngredientId;
GO

-- 2.1 BranchInventory: IngredientId -> VariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_BranchInventory_Ingredients')
    ALTER TABLE dbo.BranchInventory DROP CONSTRAINT FK_BranchInventory_Ingredients;
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_BranchInventory_Branch_Ing')
    ALTER TABLE dbo.BranchInventory DROP CONSTRAINT UQ_BranchInventory_Branch_Ing;
IF COL_LENGTH('dbo.BranchInventory', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.BranchInventory', 'VariantId') IS NULL
    EXEC sp_rename 'dbo.BranchInventory.IngredientId', 'VariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_BranchInventory_ProductVariants')
    ALTER TABLE dbo.BranchInventory ADD CONSTRAINT FK_BranchInventory_ProductVariants FOREIGN KEY (VariantId) REFERENCES dbo.ProductVariants(VariantId);
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_BranchInventory_Branch_Variant')
    ALTER TABLE dbo.BranchInventory ADD CONSTRAINT UQ_BranchInventory_Branch_Variant UNIQUE (BranchId, VariantId);
GO

-- 2.2 InventoryTransactions: IngredientId -> VariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_InventoryTransactions_Ingredients')
    ALTER TABLE dbo.InventoryTransactions DROP CONSTRAINT FK_InventoryTransactions_Ingredients;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_InventoryTransactions_IngredientId' AND object_id = OBJECT_ID('dbo.InventoryTransactions'))
    DROP INDEX IX_InventoryTransactions_IngredientId ON dbo.InventoryTransactions;
IF COL_LENGTH('dbo.InventoryTransactions', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.InventoryTransactions', 'VariantId') IS NULL
    EXEC sp_rename 'dbo.InventoryTransactions.IngredientId', 'VariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_InventoryTransactions_ProductVariants')
    ALTER TABLE dbo.InventoryTransactions ADD CONSTRAINT FK_InventoryTransactions_ProductVariants FOREIGN KEY (VariantId) REFERENCES dbo.ProductVariants(VariantId);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_InventoryTransactions_VariantId' AND object_id = OBJECT_ID('dbo.InventoryTransactions'))
    CREATE INDEX IX_InventoryTransactions_VariantId ON dbo.InventoryTransactions(VariantId);
GO

-- 2.3 PeriodicSupplyRules: IngredientId -> VariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_PeriodicRule_Ing')
    ALTER TABLE dbo.PeriodicSupplyRules DROP CONSTRAINT FK_PeriodicRule_Ing;
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_PeriodicRule_Branch_Ing')
    ALTER TABLE dbo.PeriodicSupplyRules DROP CONSTRAINT UQ_PeriodicRule_Branch_Ing;
IF COL_LENGTH('dbo.PeriodicSupplyRules', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.PeriodicSupplyRules', 'VariantId') IS NULL
    EXEC sp_rename 'dbo.PeriodicSupplyRules.IngredientId', 'VariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_PeriodicRule_ProductVariants')
    ALTER TABLE dbo.PeriodicSupplyRules ADD CONSTRAINT FK_PeriodicRule_ProductVariants FOREIGN KEY (VariantId) REFERENCES dbo.ProductVariants(VariantId);
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_PeriodicRule_Branch_Variant')
    ALTER TABLE dbo.PeriodicSupplyRules ADD CONSTRAINT UQ_PeriodicRule_Branch_Variant UNIQUE (BranchId, VariantId);
GO

-- 2.4 PurchaseOrderItems: IngredientId -> VariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_PurchaseOrderItems_Ing')
    ALTER TABLE dbo.PurchaseOrderItems DROP CONSTRAINT FK_PurchaseOrderItems_Ing;
IF COL_LENGTH('dbo.PurchaseOrderItems', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.PurchaseOrderItems', 'VariantId') IS NULL
    EXEC sp_rename 'dbo.PurchaseOrderItems.IngredientId', 'VariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_PurchaseOrderItems_ProductVariants')
    ALTER TABLE dbo.PurchaseOrderItems ADD CONSTRAINT FK_PurchaseOrderItems_ProductVariants FOREIGN KEY (VariantId) REFERENCES dbo.ProductVariants(VariantId);
GO

-- 2.5 StockTransferItems: IngredientId -> VariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_StockTransferItems_Ing')
    ALTER TABLE dbo.StockTransferItems DROP CONSTRAINT FK_StockTransferItems_Ing;
IF COL_LENGTH('dbo.StockTransferItems', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.StockTransferItems', 'VariantId') IS NULL
    EXEC sp_rename 'dbo.StockTransferItems.IngredientId', 'VariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_StockTransferItems_ProductVariants')
    ALTER TABLE dbo.StockTransferItems ADD CONSTRAINT FK_StockTransferItems_ProductVariants FOREIGN KEY (VariantId) REFERENCES dbo.ProductVariants(VariantId);
GO

-- 2.6 ProductRecipes (Unified Odoo BoM Kit): IngredientId -> ComponentVariantId
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_ProductRecipes_Ingredients')
    ALTER TABLE dbo.ProductRecipes DROP CONSTRAINT FK_ProductRecipes_Ingredients;
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_ProductRecipes_Variant_Ingredient')
    ALTER TABLE dbo.ProductRecipes DROP CONSTRAINT UQ_ProductRecipes_Variant_Ingredient;
IF COL_LENGTH('dbo.ProductRecipes', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.ProductRecipes', 'ComponentVariantId') IS NULL
    EXEC sp_rename 'dbo.ProductRecipes.IngredientId', 'ComponentVariantId', 'COLUMN';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_ProductRecipes_ComponentVariant')
    ALTER TABLE dbo.ProductRecipes ADD CONSTRAINT FK_ProductRecipes_ComponentVariant FOREIGN KEY (ComponentVariantId) REFERENCES dbo.ProductVariants(VariantId);
IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_ProductRecipes_Variant_Component')
    ALTER TABLE dbo.ProductRecipes ADD CONSTRAINT UQ_ProductRecipes_Variant_Component UNIQUE (VariantId, ComponentVariantId);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_ProductRecipes_NoSelf')
    ALTER TABLE dbo.ProductRecipes ADD CONSTRAINT CK_ProductRecipes_NoSelf CHECK (VariantId <> ComponentVariantId);
GO

-- 2.7 PosWasteLogs: giữ gọn ComponentVariantId thay IngredientId
IF COL_LENGTH('dbo.PosWasteLogs', 'IngredientId') IS NOT NULL AND COL_LENGTH('dbo.PosWasteLogs', 'ComponentVariantId') IS NULL
    EXEC sp_rename 'dbo.PosWasteLogs.IngredientId', 'ComponentVariantId', 'COLUMN';
GO

-- 2.8 Xóa bảng trùng lặp dbo.ProductComboItems & dbo.Ingredients (đã gộp 100% vào Products + ProductVariants + ProductRecipes)
IF OBJECT_ID('dbo.ProductComboItems', 'U') IS NOT NULL
    DROP TABLE dbo.ProductComboItems;
IF OBJECT_ID('dbo.Ingredients', 'U') IS NOT NULL
    DROP TABLE dbo.Ingredients;
GO

-- ============================================================================
-- 3. INLINE TVF CHUẨN ODOO: Quy đổi 1 Variant + Số lượng bán -> Danh sách Variant tồn kho cần trừ
--    Hỗ trợ đồng nhất: Hàng bán lẻ (TrackInventory=1), Món pha chế BoM, Set quà/Combo (tới 2 tầng BoM)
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
        -- 1) Chính biến thể đang theo dõi tồn kho trực tiếp (Bán lẻ 1-1: Gấu Teddy, Gói cà phê 500g...)
        SELECT
            pv.VariantId AS StockVariantId,
            CAST(@OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        WHERE pv.VariantId = @VariantId
          AND p.TrackInventory = 1

        UNION ALL

        -- 2) Tầng BoM 1: Sản phẩm không tồn sẵn (TrackInventory = 0) -> bung thành phần có TrackInventory = 1
        SELECT
            cv.VariantId AS StockVariantId,
            CAST(pr.Quantity * @OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        INNER JOIN dbo.ProductRecipes pr ON pr.VariantId = pv.VariantId
        INNER JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
        INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
        WHERE pv.VariantId = @VariantId
          AND p.TrackInventory = 0
          AND ISNULL(pr.IsOptional, 0) = 0
          AND cp.TrackInventory = 1

        UNION ALL

        -- 3) Tầng BoM 2: Combo chứa món pha chế (Component cũng có TrackInventory = 0) -> bung tiếp định mức món con
        SELECT
            gv.VariantId AS StockVariantId,
            CAST(pr1.Quantity * pr2.Quantity * @OrderQty AS DECIMAL(18,3)) AS DeductQty
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
        INNER JOIN dbo.ProductRecipes pr1 ON pr1.VariantId = pv.VariantId
        INNER JOIN dbo.ProductVariants cv ON cv.VariantId = pr1.ComponentVariantId
        INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
        INNER JOIN dbo.ProductRecipes pr2 ON pr2.VariantId = cv.VariantId
        INNER JOIN dbo.ProductVariants gv ON gv.VariantId = pr2.ComponentVariantId
        INNER JOIN dbo.Products gp ON gp.ProductId = gv.ProductId
        WHERE pv.VariantId = @VariantId
          AND p.TrackInventory = 0
          AND ISNULL(pr1.IsOptional, 0) = 0
          AND cp.TrackInventory = 0
          AND ISNULL(pr2.IsOptional, 0) = 0
          AND gp.TrackInventory = 1
    )
    SELECT
        StockVariantId AS VariantId,
        SUM(DeductQty) AS TotalDeductQty
    FROM RawLines
    WHERE DeductQty > 0
    GROUP BY StockVariantId
);
GO

-- ============================================================================
-- 4. INLINE TVF CHUẨN ODOO: Tính số lượng bán tối đa (MaxSellableQty) & Giá vốn (EstimatedCost)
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
        COUNT(d.VariantId) AS ComponentCount,
        CAST(ISNULL(SUM(d.TotalDeductQty * ISNULL(bi.AverageCost, sv.AverageCost)), 0) AS DECIMAL(18,2)) AS EstimatedCost,
        CASE
            WHEN COUNT(d.VariantId) = 0 THEN NULL
            ELSE MIN(
                CASE
                    WHEN d.TotalDeductQty <= 0 THEN 0
                    ELSE CAST(FLOOR(
                        CASE
                            WHEN @BranchId IS NOT NULL AND @BranchId > 0 THEN ISNULL(bi.CurrentStock, 0)
                            ELSE ISNULL(sv.CurrentStock, 0)
                        END / d.TotalDeductQty
                    ) AS INT)
                END
            )
        END AS MaxSellableQty
    FROM dbo.ProductVariants pv
    OUTER APPLY dbo.fn_ERP_ExpandVariantDeduction(pv.VariantId, 1) d
    LEFT JOIN dbo.ProductVariants sv ON sv.VariantId = d.VariantId
    LEFT JOIN dbo.BranchInventory bi ON bi.VariantId = d.VariantId AND bi.BranchId = @BranchId
    GROUP BY pv.VariantId, pv.ProductId
);
GO

-- ============================================================================
-- 5. SP SẢN PHẨM (ERP -> SẢN PHẨM: TAB 1 DANH SÁCH SẢN PHẨM)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductList
    @Search     NVARCHAR(100) = NULL,
    @CategoryId INT           = NULL,
    @IsActive   BIT           = NULL,
    @SortOrder  VARCHAR(10)   = 'newest',
    @Offset     INT           = 0,
    @FetchCount INT           = 200
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH VariantAvail AS
    (
        SELECT VariantId, ProductId, ComponentCount, EstimatedCost, MaxSellableQty
        FROM dbo.fn_ERP_GetVariantAvailability(NULL)
    )
    SELECT
        p.ProductId,
        pv.VariantId,
        p.ProductCode,
        p.ProductName,
        p.Unit,
        ISNULL(p.InventoryGroup, N'') AS InventoryGroup,
        p.CanBeSold,
        p.CanBePurchased,
        p.TrackInventory,
        ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
        p.CategoryId,
        ISNULL(c.CategoryName, N'Chưa phân loại') AS CategoryName,
        ISNULL(p.Description, N'') AS Description,
        p.ImageUrl,
        ISNULL(pv.SizeName, N'Tiêu chuẩn') AS SizeName,
        ISNULL(pv.BasePrice, 0) AS BasePrice,
        ISNULL(pv.CurrentStock, 0) AS CurrentStock,
        ISNULL(pv.ReorderLevel, 0) AS ReorderLevel,
        ISNULL(pv.AverageCost, 0) AS AverageCost,
        ISNULL(va.EstimatedCost, ISNULL(pv.AverageCost, 0)) AS EstimatedCost,
        (SELECT COUNT(1) FROM dbo.ProductRecipes r WHERE r.VariantId = pv.VariantId AND ISNULL(r.IsOptional, 0) = 0) AS BomCount,
        (SELECT COUNT(1) FROM dbo.ProductVariants v2 WHERE v2.ProductId = p.ProductId AND v2.IsActive = 1) AS VariantCount,
        ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) AS ShowOnWeb,
        ISNULL(p.ShowOnPos, CAST(1 AS BIT)) AS ShowOnPos,
        p.IsActive
    FROM dbo.Products p
    LEFT JOIN dbo.Categories c ON c.CategoryId = p.CategoryId
    OUTER APPLY (
        SELECT TOP 1 VariantId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost
        FROM dbo.ProductVariants
        WHERE ProductId = p.ProductId AND IsActive = 1
        ORDER BY VariantId ASC
    ) pv
    LEFT JOIN VariantAvail va ON va.VariantId = pv.VariantId
    WHERE ISNULL(p.ProductType, 'STANDARD') <> 'COMBO'
      AND (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
      AND (@CategoryId IS NULL OR p.CategoryId = @CategoryId)
      AND (@IsActive IS NULL OR p.IsActive = @IsActive)
    ORDER BY
        CASE WHEN @SortOrder = 'oldest' THEN p.ProductId END ASC,
        CASE WHEN @SortOrder <> 'oldest' THEN p.ProductId END DESC
    OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductDetail
    @ProductId INT
AS
BEGIN
    SET NOCOUNT ON;

    -- RS1: Header sản phẩm chuẩn Odoo
    SELECT TOP 1
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        p.Unit,
        ISNULL(p.InventoryGroup, N'') AS InventoryGroup,
        p.CanBeSold,
        p.CanBePurchased,
        p.TrackInventory,
        ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
        p.CategoryId,
        ISNULL(p.Description, N'') AS Description,
        p.ImageUrl,
        ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) AS ShowOnWeb,
        ISNULL(p.ShowOnPos, CAST(1 AS BIT)) AS ShowOnPos,
        p.IsActive
    FROM dbo.Products p
    WHERE p.ProductId = @ProductId;

    -- RS2: Danh sách biến thể (Size) kèm tồn kho & giá vốn
    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        pv.BasePrice,
        pv.CurrentStock,
        pv.ReorderLevel,
        pv.AverageCost,
        pv.IsActive,
        ISNULL(va.EstimatedCost, pv.AverageCost) AS EstimatedCost
    FROM dbo.ProductVariants pv
    OUTER APPLY (
        SELECT TOP 1 EstimatedCost
        FROM dbo.fn_ERP_GetVariantAvailability(NULL) a
        WHERE a.VariantId = pv.VariantId
    ) va
    WHERE pv.ProductId = @ProductId
    ORDER BY pv.VariantId ASC;

    -- RS3: Định mức thành phần (BoM)
    SELECT
        pr.RecipeId,
        pr.VariantId,
        pr.ComponentVariantId,
        cp.ProductCode AS ComponentCode,
        cp.ProductName AS ComponentName,
        cv.SizeName AS ComponentSizeName,
        cp.Unit,
        cv.AverageCost,
        pr.Quantity
    FROM dbo.ProductRecipes pr
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId
    INNER JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
    INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
    WHERE pv.ProductId = @ProductId
      AND ISNULL(pr.IsOptional, 0) = 0
    ORDER BY pr.RecipeId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetComboCandidateVariants
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        pv.VariantId,
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        p.Unit,
        p.CanBeSold,
        p.TrackInventory,
        ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
        pv.SizeName,
        pv.BasePrice,
        ISNULL(va.EstimatedCost, pv.AverageCost) AS EstimatedCost
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    OUTER APPLY (
        SELECT TOP 1 EstimatedCost
        FROM dbo.fn_ERP_GetVariantAvailability(NULL) a
        WHERE a.VariantId = pv.VariantId
    ) va
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND ISNULL(p.ProductType, 'STANDARD') <> 'COMBO'
    ORDER BY p.ProductName ASC, pv.VariantId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveProduct
    @ProductId      INT           = NULL,
    @ProductCode    VARCHAR(20),
    @ProductName    NVARCHAR(300),
    @CategoryId     INT           = NULL,
    @Unit           NVARCHAR(40)  = N'Cái',
    @InventoryGroup NVARCHAR(100) = NULL,
    @CanBeSold      BIT           = 1,
    @CanBePurchased BIT           = 1,
    @TrackInventory BIT           = 1,
    @ProductType    VARCHAR(20)   = NULL,
    @Description    NVARCHAR(1000)= NULL,
    @BasePrice      DECIMAL(18,2) = 0,
    @ImageUrl       NVARCHAR(510) = NULL,
    @ShowOnWeb      BIT           = 1,
    @ShowOnPos      BIT           = 1,
    @IsActive       BIT           = 1,
    @VariantsJson   NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(20)   = UPPER(LTRIM(RTRIM(ISNULL(@ProductCode, ''))));
    DECLARE @CleanName NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@ProductName, N'')));
    DECLARE @CleanUnit NVARCHAR(40)  = ISNULL(NULLIF(LTRIM(RTRIM(ISNULL(@Unit, N''))), N''), N'Cái');
    DECLARE @CleanGroup NVARCHAR(100)= NULLIF(LTRIM(RTRIM(ISNULL(@InventoryGroup, N''))), N'');
    DECLARE @ResolvedType VARCHAR(20)= UPPER(LTRIM(RTRIM(ISNULL(@ProductType, ''))));
    DECLARE @TargetId  INT           = ISNULL(@ProductId, 0);

    IF LEN(@CleanCode) = 0
        THROW 50070, N'Vui lòng nhập mã mặt hàng / sản phẩm.', 1;

    IF LEN(@CleanName) = 0
        THROW 50071, N'Vui lòng nhập tên mặt hàng / sản phẩm.', 1;

    IF @ResolvedType NOT IN ('STANDARD', 'ASSEMBLED', 'COMBO')
        SET @ResolvedType = CASE WHEN @TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END;

    IF @ResolvedType = 'COMBO'
        SET @TrackInventory = 0;

    IF EXISTS (
        SELECT 1 FROM dbo.Products
        WHERE UPPER(ProductCode) = @CleanCode AND ProductId <> @TargetId
    )
        THROW 50073, N'Mã sản phẩm / vật tư này đã tồn tại.', 1;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

    BEGIN TRANSACTION;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.Products (
            CategoryId, ProductCode, ProductName, Unit, InventoryGroup,
            CanBeSold, CanBePurchased, TrackInventory, ProductType,
            Description, ImageUrl, ShowOnWeb, ShowOnPos, IsActive
        )
        VALUES (
            @CategoryId, @CleanCode, @CleanName, @CleanUnit, @CleanGroup,
            @CanBeSold, @CanBePurchased, @TrackInventory, @ResolvedType,
            NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''),
            NULLIF(LTRIM(RTRIM(ISNULL(@ImageUrl, N''))), N''),
            @ShowOnWeb, @ShowOnPos, @IsActive
        );
        SET @TargetId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductId = @TargetId)
            THROW 50074, N'Không tìm thấy sản phẩm cần cập nhật.', 1;

        UPDATE dbo.Products
        SET ProductCode    = @CleanCode,
            ProductName    = @CleanName,
            CategoryId     = @CategoryId,
            Unit           = @CleanUnit,
            InventoryGroup = CASE WHEN @InventoryGroup IS NULL THEN InventoryGroup ELSE @CleanGroup END,
            CanBeSold      = @CanBeSold,
            CanBePurchased = @CanBePurchased,
            TrackInventory = @TrackInventory,
            ProductType    = @ResolvedType,
            Description    = CASE WHEN @Description IS NULL THEN Description ELSE NULLIF(LTRIM(RTRIM(@Description)), N'') END,
            ImageUrl       = CASE WHEN @ImageUrl IS NULL THEN ImageUrl ELSE NULLIF(LTRIM(RTRIM(@ImageUrl)), N'') END,
            ShowOnWeb      = @ShowOnWeb,
            ShowOnPos      = @ShowOnPos,
            IsActive       = @IsActive
        WHERE ProductId = @TargetId;
    END

    IF @VariantsJson IS NULL OR LEN(LTRIM(RTRIM(@VariantsJson))) = 0 OR ISJSON(@VariantsJson) = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE ProductId = @TargetId)
            UPDATE dbo.ProductVariants
            SET BasePrice = @BasePrice
            WHERE VariantId = (SELECT TOP 1 VariantId FROM dbo.ProductVariants WHERE ProductId = @TargetId ORDER BY VariantId ASC);
        ELSE
            INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost, IsActive)
            VALUES (@TargetId, N'Tiêu chuẩn', @BasePrice, 0, 0, 0, 1);
    END
    ELSE
    BEGIN
        CREATE TABLE #InputVariants
        (
            RowIdx            INT IDENTITY(1,1) PRIMARY KEY,
            VariantId         INT NULL,
            SizeName          NVARCHAR(40) NOT NULL,
            BasePrice         DECIMAL(18,2) NOT NULL,
            CurrentStock      DECIMAL(12,3) NOT NULL,
            ReorderLevel      DECIMAL(12,3) NOT NULL,
            AverageCost       DECIMAL(18,2) NOT NULL,
            IsActive          BIT NOT NULL,
            ResolvedVariantId INT NULL
        );

        INSERT INTO #InputVariants (VariantId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost, IsActive)
        SELECT
            NULLIF(j.variantId, 0),
            ISNULL(NULLIF(LTRIM(RTRIM(j.sizeName)), N''), N'Tiêu chuẩn'),
            ISNULL(j.basePrice, 0),
            ISNULL(j.currentStock, 0),
            ISNULL(j.reorderLevel, 0),
            ISNULL(j.averageCost, 0),
            ISNULL(j.isActive, CAST(1 AS BIT))
        FROM OPENJSON(@VariantsJson)
        WITH (
            variantId    INT           '$.variantId',
            sizeName     NVARCHAR(40)  '$.sizeName',
            basePrice    DECIMAL(18,2) '$.basePrice',
            currentStock DECIMAL(12,3) '$.currentStock',
            reorderLevel DECIMAL(12,3) '$.reorderLevel',
            averageCost  DECIMAL(18,2) '$.averageCost',
            isActive     BIT           '$.isActive'
        ) j;

        IF NOT EXISTS (SELECT 1 FROM #InputVariants)
            THROW 50076, N'Cần ít nhất 1 biến thể / đơn vị tồn kho.', 1;

        IF EXISTS (SELECT 1 FROM #InputVariants WHERE BasePrice < 0 OR CurrentStock < 0 OR ReorderLevel < 0 OR AverageCost < 0)
            THROW 50077, N'Giá bán, tồn kho, cảnh báo và giá vốn không được âm.', 1;

        DECLARE @Idx INT = 1, @MaxIdx INT = (SELECT MAX(RowIdx) FROM #InputVariants);
        DECLARE @VId INT, @VSize NVARCHAR(40), @VPrice DECIMAL(18,2), @VStock DECIMAL(12,3), @VReorder DECIMAL(12,3), @VCost DECIMAL(18,2), @VActive BIT;

        WHILE @Idx <= @MaxIdx
        BEGIN
            SELECT
                @VId = VariantId,
                @VSize = SizeName,
                @VPrice = BasePrice,
                @VStock = CurrentStock,
                @VReorder = ReorderLevel,
                @VCost = AverageCost,
                @VActive = IsActive
            FROM #InputVariants
            WHERE RowIdx = @Idx;

            IF @VId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @VId AND ProductId = @TargetId)
            BEGIN
                UPDATE dbo.ProductVariants
                SET SizeName     = @VSize,
                    BasePrice    = @VPrice,
                    CurrentStock = CASE WHEN @TrackInventory = 1 THEN @VStock ELSE CurrentStock END,
                    ReorderLevel = CASE WHEN @TrackInventory = 1 THEN @VReorder ELSE ReorderLevel END,
                    AverageCost  = CASE WHEN @TrackInventory = 1 THEN @VCost ELSE AverageCost END,
                    IsActive     = @VActive
                WHERE VariantId = @VId;
            END
            ELSE
            BEGIN
                INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost, IsActive)
                VALUES (@TargetId, @VSize, @VPrice, @VStock, @VReorder, @VCost, @VActive);
                SET @VId = SCOPE_IDENTITY();
            END

            UPDATE #InputVariants SET ResolvedVariantId = @VId WHERE RowIdx = @Idx;

            -- Đồng bộ tồn Kho Tổng (BranchInventory của Central Warehouse) nếu đang TrackInventory
            IF @TrackInventory = 1 AND @CentralId IS NOT NULL
            BEGIN
                MERGE dbo.BranchInventory AS tgt
                USING (SELECT @CentralId AS BranchId, @VId AS VariantId) AS src
                ON tgt.BranchId = src.BranchId AND tgt.VariantId = src.VariantId
                WHEN MATCHED THEN
                    UPDATE SET CurrentStock = @VStock, ReorderLevel = @VReorder, AverageCost = @VCost, UpdatedAt = SYSDATETIME()
                WHEN NOT MATCHED THEN
                    INSERT (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost)
                    VALUES (@CentralId, @VId, @VStock, @VReorder, @VCost);
            END

            SET @Idx += 1;
        END

        -- Tắt hoặc xóa các biến thể bị gỡ khỏi form
        UPDATE pv
        SET pv.IsActive = 0
        FROM dbo.ProductVariants pv
        WHERE pv.ProductId = @TargetId
          AND pv.VariantId NOT IN (SELECT ResolvedVariantId FROM #InputVariants WHERE ResolvedVariantId IS NOT NULL)
          AND (
              EXISTS (SELECT 1 FROM dbo.OrderItems oi WHERE oi.VariantId = pv.VariantId)
              OR EXISTS (SELECT 1 FROM dbo.CartItems ci WHERE ci.VariantId = pv.VariantId)
              OR EXISTS (SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.ComponentVariantId = pv.VariantId)
              OR EXISTS (SELECT 1 FROM dbo.InventoryTransactions it WHERE it.VariantId = pv.VariantId)
          );

        DELETE bi
        FROM dbo.BranchInventory bi
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = bi.VariantId
        WHERE pv.ProductId = @TargetId
          AND pv.VariantId NOT IN (SELECT ResolvedVariantId FROM #InputVariants WHERE ResolvedVariantId IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM dbo.OrderItems oi WHERE oi.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.CartItems ci WHERE ci.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.ComponentVariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.InventoryTransactions it WHERE it.VariantId = pv.VariantId);

        DELETE pv
        FROM dbo.ProductVariants pv
        WHERE pv.ProductId = @TargetId
          AND pv.VariantId NOT IN (SELECT ResolvedVariantId FROM #InputVariants WHERE ResolvedVariantId IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM dbo.OrderItems oi WHERE oi.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.CartItems ci WHERE ci.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.ComponentVariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.InventoryTransactions it WHERE it.VariantId = pv.VariantId);

        DROP TABLE #InputVariants;
    END

    COMMIT TRANSACTION;
    SELECT @TargetId AS ProductId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteProduct
    @ProductId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductId = @ProductId)
        THROW 50079, N'Không tìm thấy sản phẩm cần xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.CartItems ci INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId WHERE pv.ProductId = @ProductId)
       OR EXISTS (SELECT 1 FROM dbo.OrderItems oi INNER JOIN dbo.ProductVariants pv ON pv.VariantId = oi.VariantId WHERE pv.ProductId = @ProductId)
        THROW 50080, N'Sản phẩm đã phát sinh đơn hàng hoặc giỏ hàng, chỉ được tắt Đang dùng.', 1;

    IF EXISTS (SELECT 1 FROM dbo.ProductRecipes pr INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pr.ComponentVariantId WHERE pv.ProductId = @ProductId)
        THROW 50081, N'Mặt hàng này đang là thành phần định mức của sản phẩm khác. Vui lòng gỡ khỏi Định mức vật tư trước khi xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.InventoryTransactions it INNER JOIN dbo.ProductVariants pv ON pv.VariantId = it.VariantId WHERE pv.ProductId = @ProductId)
       OR EXISTS (SELECT 1 FROM dbo.StockTransferItems st INNER JOIN dbo.ProductVariants pv ON pv.VariantId = st.VariantId WHERE pv.ProductId = @ProductId)
       OR EXISTS (SELECT 1 FROM dbo.PurchaseOrderItems po INNER JOIN dbo.ProductVariants pv ON pv.VariantId = po.VariantId WHERE pv.ProductId = @ProductId)
        THROW 50082, N'Mặt hàng đã phát sinh lịch sử nhập/xuất kho, chỉ được tắt Đang dùng.', 1;

    BEGIN TRANSACTION;
    DELETE pr FROM dbo.ProductRecipes pr INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId WHERE pv.ProductId = @ProductId;
    DELETE bi FROM dbo.BranchInventory bi INNER JOIN dbo.ProductVariants pv ON pv.VariantId = bi.VariantId WHERE pv.ProductId = @ProductId;
    DELETE ps FROM dbo.PeriodicSupplyRules ps INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ps.VariantId WHERE pv.ProductId = @ProductId;
    DELETE FROM dbo.ProductVariants WHERE ProductId = @ProductId;
    DELETE FROM dbo.Products WHERE ProductId = @ProductId;
    COMMIT TRANSACTION;
END;
GO

-- ============================================================================
-- 6. SP KHO TỔNG & KHO CHI NHÁNH (CHUẨN ODOO: HIỂN THỊ MỌI VARIANT CÓ TrackInventory = 1)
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
        CASE WHEN p.CanBeSold = 1 THEN 'GOODS' ELSE 'MATERIAL' END AS ItemType,
        ISNULL(p.InventoryGroup, CASE WHEN p.CanBeSold = 1 THEN N'Hàng bán & Kho' ELSE N'Vật tư nội bộ' END) AS CategoryGroup,
        p.Unit,
        ISNULL(bi.CurrentStock, pv.CurrentStock) AS CurrentStock,
        ISNULL(bi.ReorderLevel, pv.ReorderLevel) AS ReorderLevel,
        ISNULL(bi.AverageCost, pv.AverageCost)   AS AverageCost,
        CAST(CASE WHEN p.IsActive = 1 AND pv.IsActive = 1 THEN 1 ELSE 0 END AS BIT) AS IsActive,
        CASE
            WHEN ISNULL(bi.CurrentStock, pv.CurrentStock) <= 0 THEN 'out_of_stock'
            WHEN ISNULL(bi.CurrentStock, pv.CurrentStock) <= ISNULL(bi.ReorderLevel, pv.ReorderLevel) THEN 'low_stock'
            ELSE 'in_stock'
        END AS [Status]
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.BranchInventory bi ON bi.VariantId = pv.VariantId AND bi.BranchId = @CentralId
    WHERE p.TrackInventory = 1
      AND (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
      AND (@Group IS NULL OR p.InventoryGroup = @Group)
      AND (
          @ItemType IS NULL
          OR (@ItemType = 'GOODS' AND p.CanBeSold = 1)
          OR (@ItemType = 'MATERIAL' AND p.CanBeSold = 0)
      )
    ORDER BY pv.VariantId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveIngredient
    @IngredientId   INT = NULL,          -- VariantId trong mô hình Odoo thống nhất
    @IngredientCode VARCHAR(20),
    @IngredientName NVARCHAR(200),
    @ItemType       VARCHAR(20)   = 'MATERIAL', -- GOODS => CanBeSold=1, MATERIAL => CanBeSold=0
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

    IF @CleanGroup IS NULL
        SET @CleanGroup = CASE WHEN @CanBeSold = 1 THEN N'Hàng bán & Kho' ELSE N'Vật tư nội bộ' END;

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

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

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
    END

    IF @CentralId IS NOT NULL
    BEGIN
        MERGE dbo.BranchInventory AS tgt
        USING (SELECT @CentralId AS BranchId, @TargetVariantId AS VariantId) AS src
        ON tgt.BranchId = src.BranchId AND tgt.VariantId = src.VariantId
        WHEN MATCHED THEN
            UPDATE SET CurrentStock = @CurrentStock, ReorderLevel = @ReorderLevel, AverageCost = @AverageCost, UpdatedAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
            INSERT (BranchId, VariantId, CurrentStock, ReorderLevel, AverageCost)
            VALUES (@CentralId, @TargetVariantId, @CurrentStock, @ReorderLevel, @AverageCost);
    END

    COMMIT TRANSACTION;
    SELECT @TargetVariantId AS IngredientId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteIngredient
    @IngredientId INT -- VariantId
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ProductId INT;
    SELECT @ProductId = ProductId FROM dbo.ProductVariants WHERE VariantId = @IngredientId;

    IF @ProductId IS NULL
        THROW 50066, N'Không tìm thấy mã kho cần xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.ProductRecipes WHERE ComponentVariantId = @IngredientId)
        THROW 50067, N'Mã kho này đang nằm trong định mức của sản phẩm khác. Vui lòng gỡ khỏi Định mức vật tư trước.', 1;

    IF EXISTS (SELECT 1 FROM dbo.OrderItems WHERE VariantId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.CartItems WHERE VariantId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.InventoryTransactions WHERE VariantId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.StockTransferItems WHERE VariantId = @IngredientId)
       OR EXISTS (SELECT 1 FROM dbo.PurchaseOrderItems WHERE VariantId = @IngredientId)
    BEGIN
        UPDATE dbo.ProductVariants SET IsActive = 0 WHERE VariantId = @IngredientId;
        IF NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE ProductId = @ProductId AND IsActive = 1)
            UPDATE dbo.Products SET IsActive = 0 WHERE ProductId = @ProductId;

        SELECT @IngredientId AS IngredientId, CAST(1 AS BIT) AS SoftDeleted;
        RETURN;
    END

    BEGIN TRANSACTION;
    DELETE FROM dbo.BranchInventory WHERE VariantId = @IngredientId;
    DELETE FROM dbo.PeriodicSupplyRules WHERE VariantId = @IngredientId;
    DELETE FROM dbo.ProductRecipes WHERE VariantId = @IngredientId;
    DELETE FROM dbo.ProductVariants WHERE VariantId = @IngredientId;

    IF NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE ProductId = @ProductId)
        DELETE FROM dbo.Products WHERE ProductId = @ProductId;

    COMMIT TRANSACTION;
    SELECT @IngredientId AS IngredientId, CAST(0 AS BIT) AS SoftDeleted;
END;
GO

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
        CASE WHEN p.CanBeSold = 1 THEN 'GOODS' ELSE 'MATERIAL' END AS ItemType,
        ISNULL(p.InventoryGroup, CASE WHEN p.CanBeSold = 1 THEN N'Hàng bán & Kho' ELSE N'Vật tư nội bộ' END) AS CategoryGroup,
        p.Unit,
        ISNULL(bi.CurrentStock, 0) AS CurrentStock,
        ISNULL(bi.ReorderLevel, pv.ReorderLevel) AS ReorderLevel,
        ISNULL(bi.AverageCost, pv.AverageCost) AS AverageCost,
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

-- ============================================================================
-- 7. SP ĐỊNH MỨC VẬT TƯ / BOM (UNIFIED ODOO KIT: VariantId -> ComponentVariantId)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductRecipes
    @Search NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        r.RecipeId,
        r.VariantId,
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        pv.SizeName,
        r.ComponentVariantId AS IngredientId,
        r.ComponentVariantId,
        cp.ProductCode AS IngredientCode,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(cv.SizeName)), N'') IS NULL OR cv.SizeName = N'Tiêu chuẩn'
                THEN cp.ProductName
            ELSE cp.ProductName + N' (' + cv.SizeName + N')'
        END AS IngredientName,
        cp.Unit,
        cv.AverageCost,
        r.Quantity,
        CAST(r.Quantity * cv.AverageCost AS DECIMAL(18,2)) AS LineCost
    FROM dbo.ProductRecipes r
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    INNER JOIN dbo.ProductVariants cv ON cv.VariantId = r.ComponentVariantId
    INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
    WHERE ISNULL(r.IsOptional, 0) = 0
      AND (
          @Search IS NULL
          OR p.ProductCode LIKE '%' + @Search + '%'
          OR p.ProductName LIKE N'%' + @Search + N'%'
          OR cp.ProductCode LIKE '%' + @Search + '%'
          OR cp.ProductName LIKE N'%' + @Search + N'%'
      )
    ORDER BY p.ProductName ASC, pv.VariantId ASC, r.RecipeId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveProductRecipe
    @RecipeId     INT = NULL,
    @VariantId    INT,
    @IngredientId INT,          -- ComponentVariantId
    @Quantity     DECIMAL(12,3)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @VariantId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @VariantId)
        THROW 50085, N'Vui lòng chọn sản phẩm / size hợp lệ.', 1;

    IF @IngredientId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @IngredientId)
        THROW 50086, N'Vui lòng chọn vật tư / thành phần hợp lệ.', 1;

    IF @VariantId = @IngredientId
        THROW 50089, N'Sản phẩm không thể tự làm thành phần của chính nó.', 1;

    -- Chặn vòng lặp A -> B -> A
    IF EXISTS (SELECT 1 FROM dbo.ProductRecipes WHERE VariantId = @IngredientId AND ComponentVariantId = @VariantId)
        THROW 50090, N'Phát hiện vòng lặp định mức giữa 2 sản phẩm.', 1;

    IF @Quantity IS NULL OR @Quantity <= 0
        THROW 50087, N'Định lượng phải lớn hơn 0.', 1;

    DECLARE @TargetId INT = ISNULL(@RecipeId, 0);

    IF EXISTS (
        SELECT 1 FROM dbo.ProductRecipes
        WHERE VariantId = @VariantId
          AND ComponentVariantId = @IngredientId
          AND ISNULL(IsOptional, 0) = 0
          AND RecipeId <> @TargetId
    )
        THROW 50088, N'Thành phần này đã có trong định mức của sản phẩm/size đang chọn.', 1;

    BEGIN TRANSACTION;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity, IsOptional)
        VALUES (@VariantId, @IngredientId, @Quantity, CAST(0 AS BIT));
        SET @TargetId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.ProductRecipes
        SET VariantId = @VariantId,
            ComponentVariantId = @IngredientId,
            Quantity = @Quantity
        WHERE RecipeId = @TargetId;
    END

    -- Sản phẩm có định mức -> tắt TrackInventory trực tiếp (trừ qua thành phần BoM chuẩn Odoo)
    UPDATE p
    SET p.TrackInventory = 0,
        p.ProductType = CASE WHEN ISNULL(p.ProductType, 'STANDARD') = 'COMBO' THEN 'COMBO' ELSE 'ASSEMBLED' END
    FROM dbo.Products p
    INNER JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
    WHERE pv.VariantId = @VariantId;

    COMMIT TRANSACTION;
    SELECT @TargetId AS RecipeId;
END;
GO

-- ============================================================================
-- 8. SP SỔ CÁI, CHUYỂN KHO, CẤP HÀNG ĐỊNH KỲ & DASHBOARD ERP
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetInventoryTransactions
    @BranchId INT = NULL,
    @TxType   VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        t.TransactionId,
        ISNULL(b.BranchName, N'Kho Tổng') AS BranchName,
        p.ProductCode AS IngredientCode,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(pv.SizeName)), N'') IS NULL OR pv.SizeName = N'Tiêu chuẩn' THEN p.ProductName
            ELSE p.ProductName + N' (' + pv.SizeName + N')'
        END AS IngredientName,
        p.Unit,
        t.TransactionType,
        t.Quantity,
        t.BalanceAfter,
        t.Notes,
        t.CreatedAt
    FROM dbo.InventoryTransactions t
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = t.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.Branches b ON b.BranchId = t.BranchId
    WHERE (@BranchId IS NULL OR t.BranchId = @BranchId)
      AND (@TxType IS NULL OR t.TransactionType = @TxType)
    ORDER BY t.TransactionId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetPeriodicRules
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        r.RuleId,
        r.BranchId,
        b.BranchName,
        r.VariantId AS IngredientId,
        r.VariantId,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(pv.SizeName)), N'') IS NULL OR pv.SizeName = N'Tiêu chuẩn' THEN p.ProductName
            ELSE p.ProductName + N' (' + pv.SizeName + N')'
        END AS IngredientName,
        p.Unit,
        r.SupplyCycle,
        r.DefaultQty,
        r.NextSupplyDate,
        r.IsActive
    FROM dbo.PeriodicSupplyRules r
    INNER JOIN dbo.Branches b ON b.BranchId = r.BranchId
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    ORDER BY r.RuleId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SavePeriodicRule
    @RuleId         INT = NULL,
    @BranchId       INT,
    @IngredientId   INT, -- VariantId
    @SupplyCycle    VARCHAR(20),
    @DefaultQty     DECIMAL(12,3),
    @NextSupplyDate DATE,
    @IsActive       BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    IF @RuleId IS NULL OR @RuleId <= 0
    BEGIN
        INSERT INTO dbo.PeriodicSupplyRules (BranchId, VariantId, SupplyCycle, DefaultQty, NextSupplyDate, IsActive)
        VALUES (@BranchId, @IngredientId, @SupplyCycle, @DefaultQty, @NextSupplyDate, @IsActive);
        SELECT SCOPE_IDENTITY() AS RuleId;
    END
    ELSE
    BEGIN
        UPDATE dbo.PeriodicSupplyRules
        SET BranchId = @BranchId, VariantId = @IngredientId, SupplyCycle = @SupplyCycle,
            DefaultQty = @DefaultQty, NextSupplyDate = @NextSupplyDate, IsActive = @IsActive
        WHERE RuleId = @RuleId;
        SELECT @RuleId AS RuleId;
    END
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetStockTransfers
    @BranchId INT = NULL,
    @Status   VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        t.TransferId,
        t.TransferCode,
        bf.BranchName AS FromBranchName,
        bt.BranchName AS ToBranchName,
        t.ToBranchId,
        t.TransferType,
        t.[Status],
        t.Notes,
        t.CreatedAt,
        (SELECT COUNT(*) FROM dbo.StockTransferItems ti WHERE ti.TransferId = t.TransferId) AS ItemCount,
        (
            SELECT TOP 1 p.ProductName + N' (' + CAST(CAST(ti.RequestedQty AS INT) AS NVARCHAR) + N' ' + p.Unit + N')'
            FROM dbo.StockTransferItems ti
            INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ti.VariantId
            INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
            WHERE ti.TransferId = t.TransferId
        ) AS SummaryItem
    FROM dbo.StockTransfers t
    INNER JOIN dbo.Branches bf ON bf.BranchId = t.FromBranchId
    INNER JOIN dbo.Branches bt ON bt.BranchId = t.ToBranchId
    WHERE (@BranchId IS NULL OR t.ToBranchId = @BranchId OR t.FromBranchId = @BranchId)
      AND (@Status IS NULL OR t.[Status] = @Status)
    ORDER BY t.TransferId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_CreateExtraTransferRequest
    @ToBranchId   INT,
    @IngredientId INT, -- VariantId
    @RequestedQty DECIMAL(12,3),
    @Notes        NVARCHAR(255) = NULL,
    @CreatedBy    INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRAN;
    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);
    DECLARE @Code VARCHAR(30) = 'REQ-' + FORMAT(SYSDATETIME(), 'yyMMddHHmmss');

    INSERT INTO dbo.StockTransfers (TransferCode, FromBranchId, ToBranchId, TransferType, [Status], Notes, CreatedBy)
    VALUES (@Code, @CentralId, @ToBranchId, 'ExtraRequest', 'Requested', @Notes, @CreatedBy);

    DECLARE @TransferId INT = SCOPE_IDENTITY();
    INSERT INTO dbo.StockTransferItems (TransferId, VariantId, RequestedQty)
    VALUES (@TransferId, @IngredientId, @RequestedQty);

    COMMIT TRAN;
    SELECT @TransferId AS TransferId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ApproveTransfer
    @TransferId INT,
    @ApprovedBy INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRAN;
    DECLARE @FromBranchId INT, @CurStatus VARCHAR(20);
    SELECT @FromBranchId = FromBranchId, @CurStatus = [Status] FROM dbo.StockTransfers WHERE TransferId = @TransferId;

    IF @CurStatus <> 'Requested'
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Chỉ được duyệt phiếu đang ở trạng thái Chờ duyệt.', 16, 1);
        RETURN;
    END

    UPDATE ti SET ApprovedQty = ti.RequestedQty
    FROM dbo.StockTransferItems ti WHERE ti.TransferId = @TransferId;

    UPDATE bi
    SET bi.CurrentStock = CASE WHEN bi.CurrentStock >= ti.RequestedQty THEN bi.CurrentStock - ti.RequestedQty ELSE 0 END,
        bi.UpdatedAt = SYSDATETIME()
    FROM dbo.BranchInventory bi
    INNER JOIN dbo.StockTransferItems ti ON ti.VariantId = bi.VariantId
    WHERE ti.TransferId = @TransferId AND bi.BranchId = @FromBranchId;

    UPDATE dbo.StockTransfers SET [Status] = 'Approved', ApprovedBy = @ApprovedBy, UpdatedAt = SYSDATETIME()
    WHERE TransferId = @TransferId;
    COMMIT TRAN;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ConfirmTransferReceived
    @TransferId INT,
    @UserId     INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRAN;
    DECLARE @ToBranchId INT, @CurStatus VARCHAR(20);
    SELECT @ToBranchId = ToBranchId, @CurStatus = [Status] FROM dbo.StockTransfers WHERE TransferId = @TransferId;

    IF @CurStatus <> 'Approved'
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Chỉ xác nhận nhận hàng cho phiếu đã được Kho Tổng duyệt xuất.', 16, 1);
        RETURN;
    END

    UPDATE ti SET ReceivedQty = ti.ApprovedQty
    FROM dbo.StockTransferItems ti WHERE ti.TransferId = @TransferId;

    MERGE dbo.BranchInventory AS tgt
    USING (
        SELECT @ToBranchId AS BranchId, ti.VariantId, ti.ApprovedQty AS Qty
        FROM dbo.StockTransferItems ti WHERE ti.TransferId = @TransferId
    ) AS src
    ON tgt.BranchId = src.BranchId AND tgt.VariantId = src.VariantId
    WHEN MATCHED THEN
        UPDATE SET CurrentStock = tgt.CurrentStock + src.Qty, UpdatedAt = SYSDATETIME()
    WHEN NOT MATCHED THEN
        INSERT (BranchId, VariantId, CurrentStock, ReorderLevel)
        VALUES (src.BranchId, src.VariantId, src.Qty, 0);

    UPDATE dbo.StockTransfers SET [Status] = 'Received', UpdatedAt = SYSDATETIME() WHERE TransferId = @TransferId;
    COMMIT TRAN;
END;
GO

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
        CAST(0 AS DECIMAL(18,2)) AS MonthlyPurchaseTotal,
        0 AS PendingPoCount,
        CAST(0 AS DECIMAL(18,2)) AS TotalSupplierDebt,
        ISNULL((
            SELECT SUM(TotalAmount)
            FROM dbo.Orders
            WHERE OrderStatus = 'Completed'
              AND PaymentStatus = 'Paid'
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

    SELECT
        CONCAT(N'T', MONTH(CreatedAt), '/', YEAR(CreatedAt)) AS [Month],
        ISNULL(SUM(TotalAmount), 0) AS Revenue,
        CAST(0 AS DECIMAL(18,2)) AS Cogs,
        ISNULL(SUM(TotalAmount), 0) AS GrossProfit,
        COUNT(*) AS OrderCount
    FROM dbo.Orders
    WHERE OrderStatus = 'Completed'
      AND PaymentStatus = 'Paid'
      AND YEAR(CreatedAt) = @Year
    GROUP BY YEAR(CreatedAt), MONTH(CreatedAt)
    ORDER BY MONTH(CreatedAt);
END;
GO

-- ============================================================================
-- 9. TRỪ / HOÀN KHO ĐƠN HÀNG & KÊNH BÁN WEB / POS (LỌC CanBeSold = 1)
-- ============================================================================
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
        ORDER BY CASE WHEN IsCentralWarehouse = 1 THEN 1 ELSE 0 END, BranchId ASC;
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

        IF EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @EffectiveBranchId AND IsCentralWarehouse = 1)
        BEGIN
            UPDATE pv
            SET pv.CurrentStock = bi.CurrentStock
            FROM dbo.ProductVariants pv
            INNER JOIN dbo.BranchInventory bi ON bi.VariantId = pv.VariantId AND bi.BranchId = @EffectiveBranchId
            INNER JOIN #DeltaItems di ON di.VariantId = pv.VariantId;
        END

        INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT di.VariantId, @TxType, ABS(di.DeltaQty), bi.CurrentStock, @OrderId, @ActorId, SYSDATETIME(), @TxNote, @EffectiveBranchId
        FROM #DeltaItems di
        INNER JOIN dbo.BranchInventory bi ON bi.VariantId = di.VariantId AND bi.BranchId = @EffectiveBranchId;
    END
    ELSE
    BEGIN
        UPDATE pv
        SET pv.CurrentStock = CASE WHEN pv.CurrentStock + di.DeltaQty < 0 THEN 0 ELSE pv.CurrentStock + di.DeltaQty END
        FROM dbo.ProductVariants pv
        INNER JOIN #DeltaItems di ON di.VariantId = pv.VariantId;

        INSERT INTO dbo.InventoryTransactions (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, CreatedAt, Notes, BranchId)
        SELECT di.VariantId, @TxType, ABS(di.DeltaQty), pv.CurrentStock, @OrderId, @ActorId, SYSDATETIME(), @TxNote, NULL
        FROM #DeltaItems di
        INNER JOIN dbo.ProductVariants pv ON pv.VariantId = di.VariantId;
    END

    DROP TABLE #DeltaItems;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SimulatePosAdvanceStatus
    @OrderId    INT,
    @NextStatus VARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRAN;

    DECLARE @CustomerId INT, @Total DECIMAL(18,2), @CurStatus VARCHAR(30), @OrderBranchId INT;
    SELECT @CustomerId = CustomerId, @Total = TotalAmount, @CurStatus = OrderStatus, @OrderBranchId = BranchId
    FROM dbo.Orders WHERE OrderId = @OrderId;

    IF @CurStatus IS NULL OR @CurStatus = 'Cancelled'
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Đơn hàng không tồn tại hoặc đã hủy.', 16, 1);
        RETURN;
    END

    UPDATE dbo.Orders
    SET OrderStatus = @NextStatus,
        PaymentStatus = CASE WHEN @NextStatus = 'Completed' THEN 'Paid' ELSE PaymentStatus END,
        UpdatedAt = SYSDATETIME()
    WHERE OrderId = @OrderId;

    IF @NextStatus = 'Processing' AND NOT EXISTS (SELECT 1 FROM dbo.InventoryTransactions WHERE ReferenceOrderId = @OrderId AND TransactionType = 'OrderDeduct')
    BEGIN
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId = @OrderId,
            @BranchId = @OrderBranchId,
            @Direction = -1,
            @PerformedByUserId = 1,
            @Reason = N'Trừ kho tự động theo đơn';
    END

    IF @NextStatus = 'Completed' AND @CustomerId IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM dbo.CustomerPointTransactions WHERE ReferenceOrderId = @OrderId AND TransactionType = 'Earn')
    BEGIN
        DECLARE @Earned INT = ISNULL(dbo.fn_CRM_CalculateFiinPoints(@Total, CAST(SYSDATETIME() AS DATE)), 0);
        DECLARE @CurPts INT;
        SELECT @CurPts = LoyaltyPoints FROM dbo.Customers WITH (UPDLOCK, ROWLOCK) WHERE CustomerId = @CustomerId;

        UPDATE dbo.Customers
        SET TotalOrders = TotalOrders + 1,
            TotalSpent = TotalSpent + @Total,
            LoyaltyPoints = LoyaltyPoints + @Earned,
            UpdatedAt = SYSDATETIME()
        WHERE CustomerId = @CustomerId;

        IF @Earned > 0
        BEGIN
            INSERT INTO dbo.CustomerPointTransactions (CustomerId, ReferenceOrderId, TransactionType, Points, BalanceAfter, [Description])
            VALUES (@CustomerId, @OrderId, 'Earn', @Earned, @CurPts + @Earned, N'Tích Điểm Fiin từ đơn hàng #' + CAST(@OrderId AS NVARCHAR));
        END
    END

    COMMIT TRAN;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Pos_SyncWasteLog
    @ClientWasteId UNIQUEIDENTIFIER,
    @BranchId INT,
    @ClientShiftId UNIQUEIDENTIFIER = NULL,
    @ClientOrderId UNIQUEIDENTIFIER = NULL,
    @ProductId INT = NULL,
    @VariantId INT = NULL,
    @IngredientId INT = NULL,
    @Quantity DECIMAL(18,3),
    @Reason NVARCHAR(300),
    @RecordedByUserId INT,
    @CreatedAt DATETIME2
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM dbo.PosWasteLogs WHERE ClientWasteId = @ClientWasteId)
    BEGIN
        SELECT WasteId FROM dbo.PosWasteLogs WHERE ClientWasteId = @ClientWasteId;
        RETURN;
    END

    DECLARE @ShiftId INT = (SELECT ShiftId FROM dbo.Shifts WHERE ClientShiftId = @ClientShiftId);
    DECLARE @OrderId INT = (SELECT OrderId FROM dbo.Orders WHERE ClientOrderId = @ClientOrderId);

    INSERT INTO dbo.PosWasteLogs (ClientWasteId, BranchId, ShiftId, OrderId, ProductId, VariantId, ComponentVariantId, Quantity, Reason, RecordedByUserId, CreatedAt)
    VALUES (@ClientWasteId, @BranchId, @ShiftId, @OrderId, @ProductId, @VariantId, @IngredientId, @Quantity, @Reason, @RecordedByUserId, @CreatedAt);

    SELECT SCOPE_IDENTITY() AS WasteId;
END;
GO

-- Cập nhật Web & POS chỉ lấy mặt hàng có CanBeSold = 1
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMenu
AS
BEGIN
    SET NOCOUNT ON;

    SELECT CategoryId, ParentCategoryId, CategoryName, DisplayOrder, DisplayOrder AS SortOrder
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY DisplayOrder ASC, CategoryId ASC;

    SELECT
        p.ProductId,
        p.CategoryId,
        c.CategoryName,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
        p.[Description],
        p.ImageUrl,
        ISNULL((SELECT MIN(pv.BasePrice) FROM dbo.ProductVariants pv WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1 AND pv.BasePrice > 0), 0) AS BasePrice
    FROM dbo.Products p
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    WHERE p.IsActive = 1
      AND p.CanBeSold = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
      AND EXISTS (SELECT 1 FROM dbo.ProductVariants pv WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1 AND pv.BasePrice > 0)
    ORDER BY p.ProductId ASC;

    SELECT pv.VariantId, pv.ProductId, pv.SizeName, pv.BasePrice, va.MaxSellableQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(NULL) va ON va.VariantId = pv.VariantId
    WHERE pv.IsActive = 1
      AND pv.BasePrice > 0
      AND p.IsActive = 1
      AND p.CanBeSold = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
    ORDER BY pv.ProductId ASC, pv.BasePrice ASC;

    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId ASC;
END;
GO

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
        ISNULL(c.EnableFloorMap, 1) AS EnableFloorMap,
        ISNULL(c.AllowMultiOrderPerTable, 1) AS AllowMultiOrderPerTable,
        ISNULL(c.EnableKds, 1) AS EnableKds,
        ISNULL(c.StoreTaxCode, '0316891975') AS StoreTaxCode,
        ISNULL(c.InvoiceSeries, '1C26TFC') AS InvoiceSeries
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

CREATE OR ALTER PROCEDURE dbo.sp_Pos_PullCatalog
    @BranchId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT BranchId, BranchCode, BranchName, Address, PhoneNumber, Latitude, Longitude, AllowedRadiusMeters FROM dbo.Branches WHERE BranchId = @BranchId;
    SELECT CategoryId, CategoryName FROM dbo.Categories WHERE IsActive = 1 ORDER BY CategoryId;

    SELECT
        p.ProductId, p.CategoryId, p.ProductCode, p.ProductName,
        ISNULL(p.ProductType, CASE WHEN p.TrackInventory = 1 THEN 'STANDARD' ELSE 'ASSEMBLED' END) AS ProductType,
        p.ImageUrl, p.IsPerishable, pv.VariantId, pv.SizeName, pv.BasePrice, va.MaxSellableQty,
        CASE WHEN ISNULL(bps.IsSoldOut, 0) = 1 OR (va.MaxSellableQty IS NOT NULL AND va.MaxSellableQty <= 0) THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsSoldOut
    FROM dbo.Products p
    INNER JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId AND pv.IsActive = 1
    LEFT JOIN dbo.BranchProductStatus bps ON bps.BranchId = @BranchId AND bps.ProductId = p.ProductId
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(@BranchId) va ON va.VariantId = pv.VariantId
    WHERE p.IsActive = 1 AND p.CanBeSold = 1 AND ISNULL(p.ShowOnPos, CAST(1 AS BIT)) = 1
    ORDER BY p.CategoryId, p.ProductName, pv.BasePrice;

    SELECT ToppingId, ToppingName, Price FROM dbo.Toppings WHERE IsActive = 1 ORDER BY ToppingName;
    SELECT AreaId, BranchId, AreaName, DisplayOrder FROM dbo.DiningAreas WHERE BranchId = @BranchId AND IsActive = 1 ORDER BY DisplayOrder, AreaId;
    SELECT TableId, AreaId, BranchId, TableCode, TableName, Capacity, TableStatus, CurrentOrderId FROM dbo.DiningTables WHERE BranchId = @BranchId AND IsActive = 1 ORDER BY AreaId, TableCode;
    SELECT UserId, Username, FullName, ManagerPinHash FROM dbo.Users WHERE IsActive = 1 AND ManagerPinHash IS NOT NULL;
END;
GO

-- 10. Cập nhật sp_Pos_SyncOrderBatch dùng sp_ERP_ApplyOrderInventoryDelta chuẩn Odoo
CREATE OR ALTER PROCEDURE dbo.sp_Pos_SyncOrderBatch
    @OrderJson NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE
        @ClientOrderId UNIQUEIDENTIFIER,
        @OrderCode VARCHAR(30),
        @OrderType VARCHAR(20),
        @BranchId INT,
        @PosDeviceCode VARCHAR(30),
        @DiningTableId INT,
        @CustomerId INT,
        @CashierId INT,
        @ClientShiftId UNIQUEIDENTIFIER,
        @ShiftId INT,
        @OrderStatus VARCHAR(30),
        @PaymentStatus VARCHAR(30),
        @SubTotal DECIMAL(18,2),
        @DiscountAmount DECIMAL(18,2),
        @TaxAmount DECIMAL(18,2),
        @RoundingAmount DECIMAL(18,2),
        @ShippingFee DECIMAL(18,2),
        @TotalAmount DECIMAL(18,2),
        @PreBillPrintCount INT,
        @IsPreBillLocked BIT,
        @VoucherCode VARCHAR(50),
        @PointsUsed INT,
        @CancelReason NVARCHAR(510),
        @CreatedAt DATETIME2;

    SELECT
        @ClientOrderId = JSON_VALUE(@OrderJson, '$.clientOrderId'),
        @OrderCode = JSON_VALUE(@OrderJson, '$.orderCode'),
        @OrderType = ISNULL(JSON_VALUE(@OrderJson, '$.orderType'), 'DineIn'),
        @BranchId = TRY_CAST(JSON_VALUE(@OrderJson, '$.branchId') AS INT),
        @PosDeviceCode = JSON_VALUE(@OrderJson, '$.posDeviceCode'),
        @DiningTableId = TRY_CAST(JSON_VALUE(@OrderJson, '$.diningTableId') AS INT),
        @CustomerId = TRY_CAST(JSON_VALUE(@OrderJson, '$.customerId') AS INT),
        @CashierId = TRY_CAST(JSON_VALUE(@OrderJson, '$.cashierId') AS INT),
        @ClientShiftId = TRY_CAST(JSON_VALUE(@OrderJson, '$.clientShiftId') AS UNIQUEIDENTIFIER),
        @OrderStatus = ISNULL(JSON_VALUE(@OrderJson, '$.orderStatus'), 'Completed'),
        @PaymentStatus = ISNULL(JSON_VALUE(@OrderJson, '$.paymentStatus'), 'Paid'),
        @SubTotal = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.subTotal') AS DECIMAL(18,2)), 0),
        @DiscountAmount = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.discountAmount') AS DECIMAL(18,2)), 0),
        @TaxAmount = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.taxAmount') AS DECIMAL(18,2)), 0),
        @RoundingAmount = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.roundingAmount') AS DECIMAL(18,2)), 0),
        @ShippingFee = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.shippingFee') AS DECIMAL(18,2)), 0),
        @TotalAmount = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.totalAmount') AS DECIMAL(18,2)), 0),
        @PreBillPrintCount = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.preBillPrintCount') AS INT), 0),
        @IsPreBillLocked = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.isPreBillLocked') AS BIT), 0),
        @VoucherCode = JSON_VALUE(@OrderJson, '$.voucherCode'),
        @PointsUsed = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.pointsUsed') AS INT), 0),
        @CancelReason = JSON_VALUE(@OrderJson, '$.cancelReason'),
        @CreatedAt = ISNULL(TRY_CAST(JSON_VALUE(@OrderJson, '$.createdAt') AS DATETIME2), SYSUTCDATETIME());

    IF @ClientOrderId IS NULL
    BEGIN
        RAISERROR(N'clientOrderId là bắt buộc để đồng bộ idempotent.', 16, 1);
        RETURN;
    END

    DECLARE @ExistingOrderId INT = (SELECT OrderId FROM dbo.Orders WHERE ClientOrderId = @ClientOrderId);
    IF @ExistingOrderId IS NOT NULL
    BEGIN
        SELECT @ExistingOrderId AS OrderId, @ClientOrderId AS ClientOrderId, CAST(1 AS BIT) AS AlreadySynced, CAST(0 AS BIT) AS HasNegativeStockWarning;
        RETURN;
    END

    IF @ClientShiftId IS NOT NULL
        SELECT @ShiftId = ShiftId FROM dbo.Shifts WHERE ClientShiftId = @ClientShiftId;

    BEGIN TRAN;

    INSERT INTO dbo.Orders (
        OrderCode, OrderType, BranchId, ClientOrderId, PosDeviceCode, DiningTableId,
        CustomerId, CashierId, ShiftId, OrderStatus, PaymentStatus,
        SubTotal, DiscountAmount, TaxAmount, RoundingAmount, ShippingFee, TotalAmount,
        PreBillPrintCount, IsPreBillLocked, VoucherCode, PointsUsed, CancelReason,
        CreatedAt, UpdatedAt, SyncedAt
    )
    VALUES (
        @OrderCode, @OrderType, @BranchId, @ClientOrderId, @PosDeviceCode, @DiningTableId,
        @CustomerId, @CashierId, @ShiftId, @OrderStatus, @PaymentStatus,
        @SubTotal, @DiscountAmount, @TaxAmount, @RoundingAmount, @ShippingFee, @TotalAmount,
        @PreBillPrintCount, @IsPreBillLocked, @VoucherCode, @PointsUsed, @CancelReason,
        @CreatedAt, SYSUTCDATETIME(), SYSUTCDATETIME()
    );

    DECLARE @NewOrderId INT = SCOPE_IDENTITY();

    DECLARE @InsertedItems TABLE (
        OrderItemId INT,
        ClientItemId UNIQUEIDENTIFIER,
        VariantId INT,
        Quantity INT,
        KdsStatus VARCHAR(20),
        IcePercent TINYINT,
        SugarPercent TINYINT
    );

    INSERT INTO dbo.OrderItems (
        OrderId, ClientItemId, VariantId, ProductName, SizeName,
        UnitPrice, Quantity, LineDiscountAmount, TotalPrice,
        Notes, KdsStatus, IsStickerPrinted, IcePercent, SugarPercent,
        VoidReason, VoidedByUserId, VoidedAt
    )
    OUTPUT INSERTED.OrderItemId, INSERTED.ClientItemId, INSERTED.VariantId, INSERTED.Quantity,
           INSERTED.KdsStatus, INSERTED.IcePercent, INSERTED.SugarPercent
    INTO @InsertedItems
    SELECT
        @NewOrderId, TRY_CAST(j.clientItemId AS UNIQUEIDENTIFIER), j.variantId, j.productName,
        ISNULL(j.sizeName, N'Tiêu chuẩn'), j.unitPrice, j.quantity, ISNULL(j.lineDiscountAmount, 0),
        j.totalPrice, j.notes, ISNULL(j.kdsStatus, 'Ready'), ISNULL(j.isStickerPrinted, 1),
        j.icePercent, j.sugarPercent, j.voidReason, j.voidedByUserId, j.voidedAt
    FROM OPENJSON(@OrderJson, '$.items') WITH (
        clientItemId VARCHAR(50) '$.clientItemId',
        variantId INT '$.variantId',
        productName NVARCHAR(300) '$.productName',
        sizeName NVARCHAR(40) '$.sizeName',
        unitPrice DECIMAL(18,2) '$.unitPrice',
        quantity INT '$.quantity',
        lineDiscountAmount DECIMAL(18,2) '$.lineDiscountAmount',
        totalPrice DECIMAL(18,2) '$.totalPrice',
        notes NVARCHAR(510) '$.notes',
        kdsStatus VARCHAR(20) '$.kdsStatus',
        isStickerPrinted BIT '$.isStickerPrinted',
        icePercent TINYINT '$.icePercent',
        sugarPercent TINYINT '$.sugarPercent',
        voidReason NVARCHAR(255) '$.voidReason',
        voidedByUserId INT '$.voidedByUserId',
        voidedAt DATETIME2 '$.voidedAt'
    ) j;

    INSERT INTO dbo.OrderItemToppings (OrderItemId, ToppingId, ToppingName, UnitPrice, Quantity, TotalPrice)
    SELECT ii.OrderItemId, t.toppingId, t.toppingName, t.unitPrice, t.quantity, t.totalPrice
    FROM OPENJSON(@OrderJson, '$.items') WITH (clientItemId VARCHAR(50) '$.clientItemId', toppings NVARCHAR(MAX) '$.toppings' AS JSON) itemJson
    INNER JOIN @InsertedItems ii ON ii.ClientItemId = TRY_CAST(itemJson.clientItemId AS UNIQUEIDENTIFIER)
    CROSS APPLY OPENJSON(itemJson.toppings) WITH (
        toppingId INT '$.toppingId', toppingName NVARCHAR(200) '$.toppingName',
        unitPrice DECIMAL(18,2) '$.unitPrice', quantity INT '$.quantity', totalPrice DECIMAL(18,2) '$.totalPrice'
    ) t;

    INSERT INTO dbo.PaymentTransactions (
        OrderId, ShiftId, TransactionType, PaymentMethod, Amount,
        TransactedBy, TransactedAt, ReferenceCode, Notes,
        VerificationMode, ConfirmedByUserId, ClientTransactionId
    )
    SELECT
        @NewOrderId, @ShiftId, ISNULL(p.transactionType, 'Payment'), p.paymentMethod, p.amount,
        ISNULL(p.transactedBy, ISNULL(@CashierId, 1)), ISNULL(p.transactedAt, @CreatedAt),
        p.referenceCode, p.notes, ISNULL(p.verificationMode, 'Manual'), p.confirmedByUserId,
        TRY_CAST(p.clientTransactionId AS UNIQUEIDENTIFIER)
    FROM OPENJSON(@OrderJson, '$.payments') WITH (
        transactionType VARCHAR(20) '$.transactionType', paymentMethod VARCHAR(20) '$.paymentMethod',
        amount DECIMAL(18,2) '$.amount', transactedBy INT '$.transactedBy', transactedAt DATETIME2 '$.transactedAt',
        referenceCode VARCHAR(100) '$.referenceCode', notes NVARCHAR(510) '$.notes',
        verificationMode VARCHAR(20) '$.verificationMode', confirmedByUserId INT '$.confirmedByUserId',
        clientTransactionId VARCHAR(50) '$.clientTransactionId'
    ) p;

    IF @PaymentStatus = 'Paid'
    BEGIN
        EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
            @OrderId = @NewOrderId,
            @BranchId = @BranchId,
            @Direction = -1,
            @PerformedByUserId = @CashierId,
            @Reason = N'Đồng bộ xuất kho bán hàng POS Offline';
    END

    COMMIT TRAN;

    SELECT @NewOrderId AS OrderId, @ClientOrderId AS ClientOrderId, CAST(0 AS BIT) AS AlreadySynced, CAST(0 AS BIT) AS HasNegativeStockWarning;
END;
GO
