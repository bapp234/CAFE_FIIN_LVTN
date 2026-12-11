-- ============================================================================
-- MIGRATION 81: TÁCH SẠCH 3 TAB ERP SẢN PHẨM (DANH SÁCH SP · DANH MỤC · ĐỊNH MỨC VẬT TƯ)
--               + QUY TẮC CategoryId = NULL CHẶN HIỂN THỊ WEB (CMS LÀM SAU)
-- Database: [CoffeeShopDB] (SQL Server, 3NF)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Thêm quyền ERP_PRODUCTS_RECIPES cho Tab 3 (Định mức vật tư) trong ERP -> Thực đơn & Món
IF NOT EXISTS (SELECT 1 FROM dbo.Permissions WHERE PermissionCode = 'ERP_PRODUCTS_RECIPES')
BEGIN
    INSERT INTO dbo.Permissions (PermissionCode, ModuleCode, ModuleName, MenuGroup, PermissionName, Description, SortOrder)
    VALUES (
        'ERP_PRODUCTS_RECIPES',
        'ERP',
        N'ERP · Vận hành & Kho',
        N'Thực đơn & Món',
        N'Định mức vật tư',
        N'Thiết lập định lượng vật tư / nguyên liệu trừ kho cho từng biến thể sản phẩm',
        403
    );

    DECLARE @PermId INT = SCOPE_IDENTITY();
    INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
    SELECT r.RoleId, @PermId
    FROM dbo.Roles r
    WHERE r.RoleName IN (N'Admin', N'Office')
      AND NOT EXISTS (SELECT 1 FROM dbo.RolePermissions rp WHERE rp.RoleId = r.RoleId AND rp.PermissionId = @PermId);
END;
GO

-- 2. Cập nhật sp_PUBLIC_GetMenu: Chặn sản phẩm thiếu Danh mục (CategoryId IS NULL) hoặc Giá <= 0 lên Web
CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMenu
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        CategoryId,
        ParentCategoryId,
        CategoryName,
        DisplayOrder,
        DisplayOrder AS SortOrder
    FROM dbo.Categories
    WHERE IsActive = 1
    ORDER BY DisplayOrder ASC, CategoryId ASC;

    SELECT
        p.ProductId,
        p.CategoryId,
        c.CategoryName,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.[Description],
        p.ImageUrl,
        ISNULL((SELECT MIN(pv.BasePrice) FROM dbo.ProductVariants pv WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1 AND pv.BasePrice > 0), 0) AS BasePrice
    FROM dbo.Products p
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    WHERE p.IsActive = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
      AND EXISTS (
          SELECT 1 FROM dbo.ProductVariants pv
          WHERE pv.ProductId = p.ProductId AND pv.IsActive = 1 AND pv.BasePrice > 0
      )
    ORDER BY p.ProductId ASC;

    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        pv.BasePrice,
        va.MaxSellableQty
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    INNER JOIN dbo.Categories c ON c.CategoryId = p.CategoryId AND c.IsActive = 1
    LEFT JOIN dbo.fn_ERP_GetVariantAvailability(NULL) va ON va.VariantId = pv.VariantId
    WHERE pv.IsActive = 1
      AND pv.BasePrice > 0
      AND p.IsActive = 1
      AND ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) = 1
    ORDER BY pv.ProductId ASC, pv.BasePrice ASC;

    SELECT ToppingId, ToppingName, Price
    FROM dbo.Toppings
    WHERE IsActive = 1
    ORDER BY ToppingId ASC;
END;
GO

-- 3. Cập nhật sp_ERP_GetProductList: ERP mặc định chỉ hiện sản phẩm gốc (STANDARD | ASSEMBLED; Combo quản lý ở CMS sau)
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductList
    @Search     NVARCHAR(100) = NULL,
    @CategoryId INT           = NULL,
    @IsActive   BIT           = NULL,
    @SortOrder  VARCHAR(10)   = 'newest',
    @Offset     INT           = 0,
    @FetchCount INT           = 100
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
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.CategoryId,
        ISNULL(c.CategoryName, N'Chưa phân loại') AS CategoryName,
        ISNULL(p.Description, N'') AS Description,
        p.ImageUrl,
        ISNULL(pv.SizeName, N'Tiêu chuẩn') AS SizeName,
        ISNULL(pv.BasePrice, 0) AS BasePrice,
        ISNULL(va.EstimatedCost, 0) AS EstimatedCost,
        ISNULL(va.ComponentCount, 0) AS ComponentCount,
        (SELECT COUNT(1) FROM dbo.ProductVariants v2 WHERE v2.ProductId = p.ProductId AND v2.IsActive = 1) AS VariantCount,
        ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) AS ShowOnWeb,
        ISNULL(p.ShowOnPos, CAST(1 AS BIT)) AS ShowOnPos,
        p.IsActive
    FROM dbo.Products p
    LEFT JOIN dbo.Categories c ON c.CategoryId = p.CategoryId
    OUTER APPLY (
        SELECT TOP 1 VariantId, SizeName, BasePrice, LinkedIngredientId
        FROM dbo.ProductVariants
        WHERE ProductId = p.ProductId AND IsActive = 1
        ORDER BY BasePrice ASC, VariantId ASC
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

-- 4. Cập nhật sp_ERP_SaveProduct: Bảo toàn ProductRecipes/ProductComboItems khi form không gửi mảng đó
CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveProduct
    @ProductId    INT           = NULL,
    @ProductCode  VARCHAR(20),
    @ProductName  NVARCHAR(300),
    @ProductType  VARCHAR(20)   = 'STANDARD',
    @CategoryId   INT           = NULL,
    @Description  NVARCHAR(1000)= NULL,
    @BasePrice    DECIMAL(18,2) = 0,
    @ImageUrl     NVARCHAR(510) = NULL,
    @ShowOnWeb    BIT           = 1,
    @ShowOnPos    BIT           = 1,
    @IsActive     BIT           = 1,
    @VariantsJson NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanCode VARCHAR(20)   = UPPER(LTRIM(RTRIM(ISNULL(@ProductCode, ''))));
    DECLARE @CleanName NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@ProductName, N'')));
    DECLARE @CleanType VARCHAR(20)   = UPPER(LTRIM(RTRIM(ISNULL(@ProductType, 'STANDARD'))));
    DECLARE @TargetId  INT           = ISNULL(@ProductId, 0);

    IF LEN(@CleanCode) = 0
        THROW 50070, N'Vui lòng nhập mã sản phẩm.', 1;

    IF LEN(@CleanName) = 0
        THROW 50071, N'Vui lòng nhập tên sản phẩm.', 1;

    IF @CleanType NOT IN ('STANDARD', 'ASSEMBLED', 'COMBO')
        THROW 50072, N'Kiểu sản phẩm không hợp lệ.', 1;

    IF EXISTS (
        SELECT 1 FROM dbo.Products
        WHERE UPPER(ProductCode) = @CleanCode AND ProductId <> @TargetId
    )
        THROW 50073, N'Mã sản phẩm này đã tồn tại.', 1;

    BEGIN TRANSACTION;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.Products (CategoryId, ProductCode, ProductName, ProductType, Description, ImageUrl, ShowOnWeb, ShowOnPos, IsActive)
        VALUES (@CategoryId, @CleanCode, @CleanName, @CleanType, NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''), NULLIF(LTRIM(RTRIM(ISNULL(@ImageUrl, N''))), N''), @ShowOnWeb, @ShowOnPos, @IsActive);
        SET @TargetId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Products WHERE ProductId = @TargetId)
            THROW 50074, N'Không tìm thấy sản phẩm cần cập nhật.', 1;

        IF @CleanType = 'COMBO' AND EXISTS (
            SELECT 1
            FROM dbo.ProductComboItems ci
            INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ci.ChildVariantId
            WHERE pv.ProductId = @TargetId
        )
            THROW 50075, N'Sản phẩm này đang nằm trong một Combo khác nên không thể chuyển thành kiểu Combo.', 1;

        UPDATE dbo.Products
        SET ProductCode = @CleanCode,
            ProductName = @CleanName,
            ProductType = @CleanType,
            CategoryId  = @CategoryId,
            Description = CASE WHEN @Description IS NULL THEN Description ELSE NULLIF(LTRIM(RTRIM(@Description)), N'') END,
            ImageUrl    = CASE WHEN @ImageUrl IS NULL THEN ImageUrl ELSE NULLIF(LTRIM(RTRIM(@ImageUrl)), N'') END,
            ShowOnWeb   = @ShowOnWeb,
            ShowOnPos   = @ShowOnPos,
            IsActive    = @IsActive
        WHERE ProductId = @TargetId;
    END

    IF @VariantsJson IS NULL OR LEN(LTRIM(RTRIM(@VariantsJson))) = 0 OR ISJSON(@VariantsJson) = 0
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE ProductId = @TargetId)
            UPDATE dbo.ProductVariants
            SET BasePrice = @BasePrice
            WHERE VariantId = (SELECT TOP 1 VariantId FROM dbo.ProductVariants WHERE ProductId = @TargetId ORDER BY VariantId ASC);
        ELSE
            INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive)
            VALUES (@TargetId, N'Tiêu chuẩn', @BasePrice, 1);
    END
    ELSE
    BEGIN
        CREATE TABLE #InputVariants
        (
            RowIdx             INT IDENTITY(1,1) PRIMARY KEY,
            VariantId          INT NULL,
            SizeName           NVARCHAR(40) NOT NULL,
            BasePrice          DECIMAL(18,2) NOT NULL,
            LinkedIngredientId INT NULL,
            IsActive           BIT NOT NULL,
            RecipesJson        NVARCHAR(MAX) NULL,
            ComboItemsJson     NVARCHAR(MAX) NULL,
            ResolvedVariantId  INT NULL
        );

        INSERT INTO #InputVariants (VariantId, SizeName, BasePrice, LinkedIngredientId, IsActive, RecipesJson, ComboItemsJson)
        SELECT
            NULLIF(j.variantId, 0),
            ISNULL(NULLIF(LTRIM(RTRIM(j.sizeName)), N''), N'Tiêu chuẩn'),
            ISNULL(j.basePrice, 0),
            NULLIF(j.linkedIngredientId, 0),
            ISNULL(j.isActive, CAST(1 AS BIT)),
            j.recipes,
            j.comboItems
        FROM OPENJSON(@VariantsJson)
        WITH (
            variantId          INT           '$.variantId',
            sizeName           NVARCHAR(40)  '$.sizeName',
            basePrice          DECIMAL(18,2) '$.basePrice',
            linkedIngredientId INT           '$.linkedIngredientId',
            isActive           BIT           '$.isActive',
            recipes            NVARCHAR(MAX) '$.recipes' AS JSON,
            comboItems         NVARCHAR(MAX) '$.comboItems' AS JSON
        ) j;

        IF NOT EXISTS (SELECT 1 FROM #InputVariants)
            THROW 50076, N'Sản phẩm phải có ít nhất 1 biến thể / mức giá.', 1;

        IF EXISTS (SELECT 1 FROM #InputVariants WHERE BasePrice < 0)
            THROW 50077, N'Giá bán không được âm.', 1;

        DECLARE @Idx INT = 1, @MaxIdx INT = (SELECT MAX(RowIdx) FROM #InputVariants);
        DECLARE @VId INT, @VSize NVARCHAR(40), @VPrice DECIMAL(18,2), @VLinkedIng INT, @VActive BIT, @VRecipes NVARCHAR(MAX), @VCombos NVARCHAR(MAX);

        WHILE @Idx <= @MaxIdx
        BEGIN
            SELECT
                @VId = VariantId,
                @VSize = SizeName,
                @VPrice = BasePrice,
                @VLinkedIng = CASE WHEN @CleanType = 'STANDARD' THEN LinkedIngredientId ELSE NULL END,
                @VActive = IsActive,
                @VRecipes = RecipesJson,
                @VCombos = ComboItemsJson
            FROM #InputVariants
            WHERE RowIdx = @Idx;

            IF @VId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @VId AND ProductId = @TargetId)
            BEGIN
                UPDATE dbo.ProductVariants
                SET SizeName = @VSize,
                    BasePrice = @VPrice,
                    LinkedIngredientId = @VLinkedIng,
                    IsActive = @VActive
                WHERE VariantId = @VId;
            END
            ELSE
            BEGIN
                INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, LinkedIngredientId, IsActive)
                VALUES (@TargetId, @VSize, @VPrice, @VLinkedIng, @VActive);
                SET @VId = SCOPE_IDENTITY();
            END

            UPDATE #InputVariants SET ResolvedVariantId = @VId WHERE RowIdx = @Idx;

            IF @CleanType = 'STANDARD'
            BEGIN
                DELETE FROM dbo.ProductRecipes WHERE VariantId = @VId AND ISNULL(IsOptional, 0) = 0;
                DELETE FROM dbo.ProductComboItems WHERE ComboVariantId = @VId;
            END
            ELSE IF @CleanType = 'ASSEMBLED'
            BEGIN
                DELETE FROM dbo.ProductComboItems WHERE ComboVariantId = @VId;
                -- Chỉ ghi đè định mức khi caller truyền rõ mảng recipes (giữ nguyên định mức từ Tab 3 nếu không truyền)
                IF @VRecipes IS NOT NULL AND ISJSON(@VRecipes) = 1
                BEGIN
                    DELETE FROM dbo.ProductRecipes WHERE VariantId = @VId AND ISNULL(IsOptional, 0) = 0;
                    INSERT INTO dbo.ProductRecipes (VariantId, IngredientId, Quantity, IsOptional)
                    SELECT @VId, r.ingredientId, SUM(r.quantity), CAST(0 AS BIT)
                    FROM OPENJSON(@VRecipes)
                    WITH (ingredientId INT '$.ingredientId', quantity DECIMAL(12,3) '$.quantity') r
                    INNER JOIN dbo.Ingredients i ON i.IngredientId = r.ingredientId
                    WHERE r.quantity > 0
                    GROUP BY r.ingredientId;
                END
            END
            ELSE IF @CleanType = 'COMBO'
            BEGIN
                DELETE FROM dbo.ProductRecipes WHERE VariantId = @VId AND ISNULL(IsOptional, 0) = 0;
                IF @VCombos IS NOT NULL AND ISJSON(@VCombos) = 1
                BEGIN
                    IF EXISTS (
                        SELECT 1
                        FROM OPENJSON(@VCombos) WITH (childVariantId INT '$.childVariantId', quantity INT '$.quantity') c
                        INNER JOIN dbo.ProductVariants cv ON cv.VariantId = c.childVariantId
                        INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
                        WHERE c.quantity > 0
                          AND (cv.ProductId = @TargetId OR ISNULL(cp.ProductType, 'STANDARD') = 'COMBO')
                    )
                        THROW 50078, N'Combo chỉ được chứa sản phẩm Bán thẳng hoặc Định mức vật tư.', 1;

                    DELETE FROM dbo.ProductComboItems WHERE ComboVariantId = @VId;
                    INSERT INTO dbo.ProductComboItems (ComboVariantId, ChildVariantId, Quantity)
                    SELECT @VId, c.childVariantId, SUM(c.quantity)
                    FROM OPENJSON(@VCombos)
                    WITH (childVariantId INT '$.childVariantId', quantity INT '$.quantity') c
                    INNER JOIN dbo.ProductVariants cv ON cv.VariantId = c.childVariantId
                    WHERE c.quantity > 0
                    GROUP BY c.childVariantId;
                END
            END

            SET @Idx += 1;
        END

        UPDATE pv
        SET pv.IsActive = 0
        FROM dbo.ProductVariants pv
        WHERE pv.ProductId = @TargetId
          AND pv.VariantId NOT IN (SELECT ResolvedVariantId FROM #InputVariants WHERE ResolvedVariantId IS NOT NULL)
          AND (
              EXISTS (SELECT 1 FROM dbo.OrderItems oi WHERE oi.VariantId = pv.VariantId)
              OR EXISTS (SELECT 1 FROM dbo.CartItems ci WHERE ci.VariantId = pv.VariantId)
              OR EXISTS (SELECT 1 FROM dbo.ProductComboItems pc WHERE pc.ChildVariantId = pv.VariantId)
          );

        DELETE pv
        FROM dbo.ProductVariants pv
        WHERE pv.ProductId = @TargetId
          AND pv.VariantId NOT IN (SELECT ResolvedVariantId FROM #InputVariants WHERE ResolvedVariantId IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM dbo.OrderItems oi WHERE oi.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.CartItems ci WHERE ci.VariantId = pv.VariantId)
          AND NOT EXISTS (SELECT 1 FROM dbo.ProductComboItems pc WHERE pc.ChildVariantId = pv.VariantId);

        DROP TABLE #InputVariants;
    END

    COMMIT TRANSACTION;
    SELECT @TargetId AS ProductId;
END;
GO

-- 5. Nâng cấp SP cho Tab 3: Định mức vật tư (sp_ERP_GetProductRecipes & sp_ERP_SaveProductRecipe)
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
        r.IngredientId,
        i.IngredientCode,
        i.IngredientName,
        i.Unit,
        i.AverageCost,
        r.Quantity,
        CAST(r.Quantity * i.AverageCost AS DECIMAL(18,2)) AS LineCost
    FROM dbo.ProductRecipes r
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = r.VariantId
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    INNER JOIN dbo.Ingredients i ON i.IngredientId = r.IngredientId
    WHERE ISNULL(r.IsOptional, 0) = 0
      AND (
          @Search IS NULL
          OR p.ProductCode LIKE '%' + @Search + '%'
          OR p.ProductName LIKE N'%' + @Search + N'%'
          OR i.IngredientCode LIKE '%' + @Search + '%'
          OR i.IngredientName LIKE N'%' + @Search + N'%'
      )
    ORDER BY p.ProductName ASC, pv.VariantId ASC, r.RecipeId ASC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveProductRecipe
    @RecipeId     INT = NULL,
    @VariantId    INT,
    @IngredientId INT,
    @Quantity     DECIMAL(12,3)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @VariantId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @VariantId)
        THROW 50085, N'Vui lòng chọn sản phẩm / kích cỡ hợp lệ.', 1;

    IF @IngredientId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Ingredients WHERE IngredientId = @IngredientId)
        THROW 50086, N'Vui lòng chọn vật tư trong kho.', 1;

    IF @Quantity IS NULL OR @Quantity <= 0
        THROW 50087, N'Định lượng vật tư phải lớn hơn 0.', 1;

    DECLARE @TargetId INT = ISNULL(@RecipeId, 0);

    IF EXISTS (
        SELECT 1 FROM dbo.ProductRecipes
        WHERE VariantId = @VariantId
          AND IngredientId = @IngredientId
          AND ISNULL(IsOptional, 0) = 0
          AND RecipeId <> @TargetId
    )
        THROW 50088, N'Vật tư này đã có trong định mức của sản phẩm/size đang chọn.', 1;

    BEGIN TRANSACTION;

    IF @TargetId <= 0
    BEGIN
        INSERT INTO dbo.ProductRecipes (VariantId, IngredientId, Quantity, IsOptional)
        VALUES (@VariantId, @IngredientId, @Quantity, CAST(0 AS BIT));
        SET @TargetId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.ProductRecipes
        SET VariantId = @VariantId,
            IngredientId = @IngredientId,
            Quantity = @Quantity
        WHERE RecipeId = @TargetId;
    END

    -- Tự đồng bộ sản phẩm sang chế độ ASSEMBLED & gỡ LinkedIngredientId 1-1
    UPDATE p
    SET p.ProductType = 'ASSEMBLED'
    FROM dbo.Products p
    INNER JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
    WHERE pv.VariantId = @VariantId
      AND ISNULL(p.ProductType, 'STANDARD') <> 'COMBO';

    UPDATE dbo.ProductVariants
    SET LinkedIngredientId = NULL
    WHERE VariantId = @VariantId;

    COMMIT TRANSACTION;
    SELECT @TargetId AS RecipeId;
END;
GO
