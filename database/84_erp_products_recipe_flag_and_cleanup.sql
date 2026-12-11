-- =============================================================================
-- Migration 84: ERP Products Recipe Flag (Cách 2: Thiếu công thức)
--               + Central Stock 1-1 Retail Toggle & Audited Stock Adjustment
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- 1. Add RequiresRecipe flag on dbo.Products & widen ProductVariants.SizeName
IF COL_LENGTH('dbo.Products', 'RequiresRecipe') IS NULL
BEGIN
    ALTER TABLE dbo.Products ADD RequiresRecipe BIT NOT NULL CONSTRAINT DF_Products_RequiresRecipe DEFAULT (0);
END;
GO

IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'ProductVariants' AND COLUMN_NAME = 'SizeName' AND CHARACTER_MAXIMUM_LENGTH < 60
)
BEGIN
    ALTER TABLE dbo.ProductVariants ALTER COLUMN SizeName NVARCHAR(60) NOT NULL;
END;
GO

-- Backfill RequiresRecipe = 1 for existing recipe drinks (CanBeSold = 1 AND TrackInventory = 0)
UPDATE dbo.Products
SET RequiresRecipe = 1
WHERE CanBeSold = 1 AND TrackInventory = 0 AND RequiresRecipe = 0;
GO

-- 2. sp_ERP_GetProductList: trả thêm RequiresRecipe, RecipeCount, MissingRecipe
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductList
    @Search     NVARCHAR(150) = NULL,
    @CategoryId INT = NULL,
    @IsActive   BIT = NULL,
    @SortOrder  VARCHAR(20) = 'newest',
    @Offset     INT = 0,
    @FetchCount INT = 100
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH VariantCosts AS (
        SELECT
            pv.ProductId,
            pv.VariantId,
            pv.BasePrice,
            pv.CurrentStock,
            CASE
                WHEN p.TrackInventory = 1 THEN ISNULL(pv.AverageCost, 0)
                ELSE ISNULL(rec.RecipeCost, 0)
            END AS VariantEstCost,
            ISNULL(rec.RecipeLines, 0) AS RecipeLines
        FROM dbo.ProductVariants pv
        JOIN dbo.Products p ON p.ProductId = pv.ProductId
        OUTER APPLY (
            SELECT
                COUNT(*) AS RecipeLines,
                SUM(pr.Quantity * ISNULL(cv.AverageCost, 0)) AS RecipeCost
            FROM dbo.ProductRecipes pr
            JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
            WHERE pr.VariantId = pv.VariantId
        ) rec
        WHERE pv.IsActive = 1
    ),
    ProdAgg AS (
        SELECT
            p.ProductId,
            p.ProductCode,
            p.ProductName,
            p.CategoryId,
            c.CategoryName,
            p.ImageUrl,
            p.Description,
            p.IsActive,
            p.CanBeSold,
            p.CanBePurchased,
            p.TrackInventory,
            p.RequiresRecipe,
            p.Unit,
            p.ShowOnWeb,
            p.ShowOnPos,
            ISNULL(MIN(vc.BasePrice), 0) AS BasePrice,
            COUNT(vc.VariantId) AS VariantCount,
            ISNULL(SUM(vc.CurrentStock), 0) AS TotalStock,
            ISNULL(SUM(vc.RecipeLines), 0) AS RecipeCount,
            ISNULL(AVG(vc.VariantEstCost), 0) AS EstimatedCost
        FROM dbo.Products p
        LEFT JOIN dbo.Categories c ON c.CategoryId = p.CategoryId
        LEFT JOIN VariantCosts vc ON vc.ProductId = p.ProductId
        WHERE p.CanBeSold = 1
          AND (@CategoryId IS NULL OR (@CategoryId = -1 AND p.CategoryId IS NULL) OR p.CategoryId = @CategoryId)
          AND (@IsActive IS NULL OR p.IsActive = @IsActive)
          AND (@Search IS NULL OR p.ProductCode LIKE N'%' + @Search + N'%' OR p.ProductName LIKE N'%' + @Search + N'%')
        GROUP BY
            p.ProductId, p.ProductCode, p.ProductName, p.CategoryId, c.CategoryName,
            p.ImageUrl, p.Description, p.IsActive, p.CanBeSold, p.CanBePurchased,
            p.TrackInventory, p.RequiresRecipe, p.Unit, p.ShowOnWeb, p.ShowOnPos
    )
    SELECT
        ProductId,
        ProductCode,
        ProductName,
        CategoryId,
        CategoryName,
        ImageUrl,
        Description,
        IsActive,
        CanBeSold,
        CanBePurchased,
        TrackInventory,
        RequiresRecipe,
        Unit,
        ShowOnWeb,
        ShowOnPos,
        BasePrice,
        VariantCount,
        TotalStock,
        RecipeCount,
        CAST(ROUND(EstimatedCost, 2) AS DECIMAL(18,2)) AS EstimatedCost,
        CASE WHEN TrackInventory = 0 AND RequiresRecipe = 1 AND RecipeCount = 0 THEN 1 ELSE 0 END AS MissingRecipe,
        COUNT(*) OVER() AS TotalCount
    FROM ProdAgg
    ORDER BY
        CASE WHEN @SortOrder = 'name_asc'   THEN ProductName END ASC,
        CASE WHEN @SortOrder = 'price_asc'  THEN BasePrice   END ASC,
        CASE WHEN @SortOrder = 'price_desc' THEN BasePrice   END DESC,
        CASE WHEN @SortOrder = 'oldest'     THEN ProductId   END ASC,
        ProductId DESC
    OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY;
END;
GO

-- 3. sp_ERP_GetProductDetail: trả thêm RequiresRecipe
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductDetail
    @ProductId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        p.ProductId, p.ProductCode, p.ProductName, p.CategoryId, p.ImageUrl, p.Description,
        p.IsActive, p.CanBeSold, p.CanBePurchased, p.TrackInventory, p.RequiresRecipe,
        p.Unit, p.InventoryGroup, p.ShowOnWeb, p.ShowOnPos
    FROM dbo.Products p
    WHERE p.ProductId = @ProductId;

    SELECT
        pv.VariantId, pv.ProductId, pv.SizeName, pv.BasePrice, pv.IsActive,
        pv.CurrentStock, pv.ReorderLevel, pv.AverageCost,
        CAST(ROUND(
            CASE
                WHEN p.TrackInventory = 1 THEN pv.AverageCost
                ELSE ISNULL((
                    SELECT SUM(pr.Quantity * ISNULL(cv.AverageCost, 0))
                    FROM dbo.ProductRecipes pr
                    JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
                    WHERE pr.VariantId = pv.VariantId
                ), 0)
            END, 2) AS DECIMAL(18,2)) AS EstimatedCost
    FROM dbo.ProductVariants pv
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE pv.ProductId = @ProductId
    ORDER BY pv.VariantId ASC;

    SELECT
        pr.RecipeId,
        pr.VariantId,
        pr.ComponentVariantId AS IngredientId,
        cp.ProductCode AS IngredientCode,
        cp.ProductName + CASE WHEN cv.SizeName <> N'Tiêu chuẩn' THEN N' (' + cv.SizeName + N')' ELSE N'' END AS IngredientName,
        cp.Unit,
        pr.Quantity,
        cv.AverageCost,
        CAST(ROUND(pr.Quantity * ISNULL(cv.AverageCost, 0), 2) AS DECIMAL(18,2)) AS LineCost
    FROM dbo.ProductRecipes pr
    JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId
    JOIN dbo.ProductVariants cv ON cv.VariantId = pr.ComponentVariantId
    JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
    WHERE pv.ProductId = @ProductId
    ORDER BY pr.VariantId, pr.RecipeId;
END;
GO

-- 4. sp_ERP_SaveProduct: hỗ trợ RequiresRecipe + lưu luôn Recipes gắn theo từng Size trong 1 transaction
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveProduct
    @ProductId      INT = NULL,
    @ProductCode    VARCHAR(20),
    @ProductName    NVARCHAR(150),
    @CategoryId     INT = NULL,
    @BasePrice      DECIMAL(18,2) = 0,
    @ImageUrl       NVARCHAR(255) = NULL,
    @IsActive       BIT = 1,
    @Unit           NVARCHAR(40) = N'Ly',
    @InventoryGroup NVARCHAR(100) = NULL,
    @CanBeSold      BIT = 1,
    @CanBePurchased BIT = 0,
    @TrackInventory BIT = 0,
    @RequiresRecipe BIT = 0,
    @ProductType    VARCHAR(20) = NULL,
    @Description    NVARCHAR(500) = NULL,
    @ShowOnWeb      BIT = 1,
    @ShowOnPos      BIT = 1,
    @VariantsJson   NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @ProductCode = UPPER(LTRIM(RTRIM(@ProductCode)));
    SET @ProductName = LTRIM(RTRIM(@ProductName));
    IF @ProductCode = '' OR @ProductName = ''
        THROW 50001, N'Vui lòng nhập mã và tên sản phẩm.', 1;

    BEGIN TRAN;

    DECLARE @TargetProdId INT = @ProductId;
    IF @TargetProdId IS NULL OR @TargetProdId <= 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @ProductCode)
            THROW 50002, N'Mã sản phẩm đã tồn tại.', 1;

        INSERT INTO dbo.Products
            (ProductCode, ProductName, CategoryId, ImageUrl, Description, IsActive, CanBeSold, CanBePurchased, TrackInventory, RequiresRecipe, Unit, InventoryGroup, ProductType, ShowOnWeb, ShowOnPos)
        VALUES
            (@ProductCode, @ProductName, @CategoryId, @ImageUrl, @Description, @IsActive,
             @CanBeSold, @CanBePurchased, @TrackInventory,
             CASE WHEN @TrackInventory = 1 THEN 0 ELSE @RequiresRecipe END,
             ISNULL(NULLIF(LTRIM(RTRIM(@Unit)), N''), N'Ly'),
             @InventoryGroup, 'STANDARD', @ShowOnWeb, @ShowOnPos);

        SET @TargetProdId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @ProductCode AND ProductId <> @TargetProdId)
            THROW 50003, N'Mã sản phẩm đã được dùng bởi mặt hàng khác.', 1;

        UPDATE dbo.Products
        SET ProductCode    = @ProductCode,
            ProductName    = @ProductName,
            CategoryId     = @CategoryId,
            ImageUrl       = @ImageUrl,
            Description    = COALESCE(@Description, Description),
            IsActive       = @IsActive,
            CanBeSold      = @CanBeSold,
            CanBePurchased = @CanBePurchased,
            TrackInventory = @TrackInventory,
            RequiresRecipe = CASE WHEN @TrackInventory = 1 THEN 0 ELSE @RequiresRecipe END,
            Unit           = ISNULL(NULLIF(LTRIM(RTRIM(@Unit)), N''), Unit),
            InventoryGroup = COALESCE(@InventoryGroup, InventoryGroup)
        WHERE ProductId = @TargetProdId;
    END

    IF @VariantsJson IS NOT NULL AND LEN(LTRIM(RTRIM(@VariantsJson))) > 2
    BEGIN
        DECLARE @Incoming TABLE (
            RowIdx       INT IDENTITY(1,1),
            VariantId    INT NULL,
            SizeName     NVARCHAR(60),
            BasePrice    DECIMAL(18,2),
            CurrentStock DECIMAL(18,3),
            ReorderLevel DECIMAL(18,3),
            AverageCost  DECIMAL(18,2),
            IsActive     BIT,
            RecipesJson  NVARCHAR(MAX) NULL
        );

        INSERT INTO @Incoming (VariantId, SizeName, BasePrice, CurrentStock, ReorderLevel, AverageCost, IsActive, RecipesJson)
        SELECT
            CASE WHEN j.VariantId > 0 THEN j.VariantId ELSE NULL END,
            ISNULL(NULLIF(LTRIM(RTRIM(j.SizeName)), N''), N'Tiêu chuẩn'),
            ISNULL(j.BasePrice, 0),
            ISNULL(j.CurrentStock, 0),
            ISNULL(j.ReorderLevel, 0),
            ISNULL(j.AverageCost, 0),
            ISNULL(j.IsActive, 1),
            j.RecipesJson
        FROM OPENJSON(@VariantsJson) WITH (
            VariantId    INT           '$.variantId',
            SizeName     NVARCHAR(60)  '$.sizeName',
            BasePrice    DECIMAL(18,2) '$.basePrice',
            CurrentStock DECIMAL(18,3) '$.currentStock',
            ReorderLevel DECIMAL(18,3) '$.reorderLevel',
            AverageCost  DECIMAL(18,2) '$.averageCost',
            IsActive     BIT           '$.isActive',
            RecipesJson  NVARCHAR(MAX) '$.recipes' AS JSON
        ) j;

        -- Soft-deactivate removed variants
        UPDATE dbo.ProductVariants
        SET IsActive = 0
        WHERE ProductId = @TargetProdId
          AND VariantId NOT IN (SELECT VariantId FROM @Incoming WHERE VariantId IS NOT NULL);

        DECLARE @Idx INT = 1, @MaxIdx INT = (SELECT ISNULL(MAX(RowIdx), 0) FROM @Incoming);
        WHILE @Idx <= @MaxIdx
        BEGIN
            DECLARE @vId INT, @vSize NVARCHAR(60), @vPrice DECIMAL(18,2), @vStock DECIMAL(18,3), @vReorder DECIMAL(18,3), @vCost DECIMAL(18,2), @vActive BIT, @vRecJson NVARCHAR(MAX);
            SELECT @vId = VariantId, @vSize = SizeName, @vPrice = BasePrice, @vStock = CurrentStock, @vReorder = ReorderLevel, @vCost = AverageCost, @vActive = IsActive, @vRecJson = RecipesJson
            FROM @Incoming WHERE RowIdx = @Idx;

            IF @vId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @vId AND ProductId = @TargetProdId)
            BEGIN
                -- Không ghi đè tay CurrentStock/AverageCost trên sản phẩm đã tồn tại (giữ sổ kho chuẩn)
                UPDATE dbo.ProductVariants
                SET SizeName     = @vSize,
                    BasePrice    = @vPrice,
                    ReorderLevel = @vReorder,
                    IsActive     = @vActive
                WHERE VariantId = @vId;
            END
            ELSE
            BEGIN
                INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
                VALUES (@TargetProdId, @vSize, @vPrice, @vActive,
                        CASE WHEN @TrackInventory = 1 THEN @vStock ELSE 0 END,
                        @vReorder,
                        CASE WHEN @TrackInventory = 1 THEN @vCost ELSE 0 END);
                SET @vId = CAST(SCOPE_IDENTITY() AS INT);
            END

            -- Nếu có gửi danh sách công thức kèm theo biến thể này
            IF @vRecJson IS NOT NULL
            BEGIN
                DELETE FROM dbo.ProductRecipes WHERE VariantId = @vId;

                IF @TrackInventory = 0 AND @RequiresRecipe = 1 AND LEN(LTRIM(RTRIM(@vRecJson))) > 2
                BEGIN
                    INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity)
                    SELECT @vId, r.IngredientId, r.Quantity
                    FROM OPENJSON(@vRecJson) WITH (
                        IngredientId INT           '$.ingredientId',
                        Quantity     DECIMAL(18,3) '$.quantity'
                    ) r
                    WHERE r.IngredientId > 0 AND r.IngredientId <> @vId AND ISNULL(r.Quantity, 0) > 0;
                END
            END
            ELSE IF @TrackInventory = 1 OR @RequiresRecipe = 0
            BEGIN
                -- Tắt công thức thì gỡ định mức cũ nếu có
                DELETE FROM dbo.ProductRecipes WHERE VariantId = @vId;
            END

            SET @Idx = @Idx + 1;
        END
    END
    ELSE IF NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE ProductId = @TargetProdId)
    BEGIN
        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@TargetProdId, N'Tiêu chuẩn', ISNULL(@BasePrice, 0), 1, 0, 0, 0);
    END

    COMMIT TRAN;
    SELECT @TargetProdId AS ProductId;
END;
GO

-- 5. sp_PUBLIC_GetMenu: Chặn sản phẩm thiếu danh mục, giá <= 0, hoặc đang Thiếu công thức (Cách 2)
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMenu
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        p.CategoryId,
        c.CategoryName,
        p.Description,
        p.ImageUrl,
        p.Unit,
        pv.VariantId,
        pv.SizeName,
        pv.BasePrice
    FROM dbo.Products p
    JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId AND pv.IsActive = 1
    WHERE p.IsActive = 1
      AND p.CanBeSold = 1
      AND p.ShowOnWeb = 1
      AND pv.BasePrice > 0
      AND NOT (p.TrackInventory = 0 AND p.RequiresRecipe = 1 AND NOT EXISTS (
          SELECT 1 FROM dbo.ProductRecipes pr WHERE pr.VariantId = pv.VariantId
      ))
    ORDER BY c.DisplayOrder ASC, p.ProductId DESC, pv.VariantId ASC;
END;
GO

-- 6. sp_ERP_ToggleRetail1to1: Nút "Mở bán 1-1" / "Ngừng bán 1-1" ngay từ Kho tổng
CREATE OR ALTER PROCEDURE dbo.sp_ERP_ToggleRetail1to1
    @VariantId   INT,
    @CanBeSold   BIT,
    @ProductName NVARCHAR(150) = NULL,
    @CategoryId  INT = NULL,
    @SellPrice   DECIMAL(18,2) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @ProductId INT;
    SELECT @ProductId = ProductId FROM dbo.ProductVariants WHERE VariantId = @VariantId;
    IF @ProductId IS NULL
        THROW 51090, N'Không tìm thấy mã hàng trong kho.', 1;

    IF @CanBeSold = 1 AND ISNULL(@SellPrice, 0) <= 0
        THROW 51091, N'Vui lòng nhập Giá bán lớn hơn 0 khi mở bán 1-1.', 1;

    UPDATE dbo.Products
    SET CanBeSold      = @CanBeSold,
        ProductName    = COALESCE(NULLIF(LTRIM(RTRIM(@ProductName)), N''), ProductName),
        CategoryId     = CASE WHEN @CanBeSold = 1 THEN @CategoryId ELSE CategoryId END,
        InventoryGroup = CASE WHEN @CanBeSold = 1 THEN N'Hàng bán & Kho' ELSE N'Nguyên liệu pha chế' END,
        ShowOnPos      = @CanBeSold
    WHERE ProductId = @ProductId;

    IF @CanBeSold = 1
    BEGIN
        UPDATE dbo.ProductVariants
        SET BasePrice = @SellPrice
        WHERE VariantId = @VariantId;
    END

    SELECT @VariantId AS VariantId, @ProductId AS ProductId, @CanBeSold AS CanBeSold;
END;
GO

-- 7. sp_ERP_AdjustCentralStock: Kiểm kê / Điều chỉnh tồn kho có ghi sổ InventoryTransactions
CREATE OR ALTER PROCEDURE dbo.sp_ERP_AdjustCentralStock
    @VariantId   INT,
    @ActualStock DECIMAL(18,3),
    @Reason      NVARCHAR(300),
    @CreatedBy   INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF ISNULL(@ActualStock, -1) < 0
        THROW 51092, N'Số tồn kho thực tế không được âm.', 1;
    IF NULLIF(LTRIM(RTRIM(@Reason)), N'') IS NULL
        THROW 51093, N'Vui lòng nhập lý do kiểm kê / điều chỉnh tồn kho.', 1;

    BEGIN TRAN;

    DECLARE @OldStock DECIMAL(18,3);
    SELECT @OldStock = ISNULL(CurrentStock, 0)
    FROM dbo.ProductVariants WITH (UPDLOCK, HOLDLOCK)
    WHERE VariantId = @VariantId;

    IF @OldStock IS NULL
        THROW 51094, N'Không tìm thấy mã hàng trong kho.', 1;

    DECLARE @Delta DECIMAL(18,3) = @ActualStock - @OldStock;

    UPDATE dbo.ProductVariants
    SET CurrentStock = @ActualStock
    WHERE VariantId = @VariantId;

    INSERT INTO dbo.InventoryTransactions
        (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    VALUES
        (@VariantId, 'Adjustment', @Delta, @ActualStock, NULL, ISNULL(@CreatedBy, 1),
         N'Kiểm kê kho tổng: ' + LTRIM(RTRIM(@Reason)), NULL);

    COMMIT TRAN;

    SELECT @VariantId AS VariantId, @OldStock AS OldStock, @ActualStock AS NewStock, @Delta AS Delta;
END;
GO
