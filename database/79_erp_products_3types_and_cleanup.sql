-- ============================================================================
-- MIGRATION 79: QUẢN LÝ SẢN PHẨM 3 KIỂU (STANDARD | ASSEMBLED | COMBO)
--               + GỘP ĐỊNH MỨC VÀO SẢN PHẨM (DỌN QUYỀN TAB BOM RỜI)
-- Database: [CoffeeShopDB] (SQL Server, 3NF, Single Source of Truth)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Dọn quyền tab rời ERP_BRANCH_RECIPES (định mức đã gộp thẳng vào Sản phẩm bán)
DELETE uo
FROM dbo.UserPermissionOverrides uo
INNER JOIN dbo.Permissions p ON p.PermissionId = uo.PermissionId
WHERE p.PermissionCode = 'ERP_BRANCH_RECIPES';

DELETE rp
FROM dbo.RolePermissions rp
INNER JOIN dbo.Permissions p ON p.PermissionId = rp.PermissionId
WHERE p.PermissionCode = 'ERP_BRANCH_RECIPES';

DELETE FROM dbo.Permissions
WHERE PermissionCode = 'ERP_BRANCH_RECIPES';
GO

-- ============================================================================
-- 2. SP: Danh sách Sản phẩm bán (kèm ProductType, ShowOnWeb, ShowOnPos, Giá vốn COGS)
-- ============================================================================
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
    WHERE (@Search IS NULL OR p.ProductCode LIKE '%' + @Search + '%' OR p.ProductName LIKE N'%' + @Search + N'%')
      AND (@CategoryId IS NULL OR p.CategoryId = @CategoryId)
      AND (@IsActive IS NULL OR p.IsActive = @IsActive)
    ORDER BY
        CASE WHEN @SortOrder = 'oldest' THEN p.ProductId END ASC,
        CASE WHEN @SortOrder <> 'oldest' THEN p.ProductId END DESC
    OFFSET @Offset ROWS FETCH NEXT @FetchCount ROWS ONLY;
END;
GO

-- ============================================================================
-- 3. SP: Chi tiết 1 Sản phẩm bán (4 Result Sets: Header, Variants, Recipes, ComboItems)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetProductDetail
    @ProductId INT
AS
BEGIN
    SET NOCOUNT ON;

    -- RS1: Header sản phẩm
    SELECT TOP 1
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.CategoryId,
        ISNULL(p.Description, N'') AS Description,
        p.ImageUrl,
        ISNULL(p.ShowOnWeb, CAST(1 AS BIT)) AS ShowOnWeb,
        ISNULL(p.ShowOnPos, CAST(1 AS BIT)) AS ShowOnPos,
        p.IsActive
    FROM dbo.Products p
    WHERE p.ProductId = @ProductId;

    -- RS2: Danh sách biến thể (Size)
    SELECT
        pv.VariantId,
        pv.ProductId,
        pv.SizeName,
        pv.BasePrice,
        pv.LinkedIngredientId,
        i.IngredientCode AS LinkedIngredientCode,
        i.IngredientName AS LinkedIngredientName,
        i.Unit AS LinkedIngredientUnit,
        pv.IsActive,
        ISNULL(va.EstimatedCost, 0) AS EstimatedCost
    FROM dbo.ProductVariants pv
    LEFT JOIN dbo.Ingredients i ON i.IngredientId = pv.LinkedIngredientId
    OUTER APPLY (
        SELECT TOP 1 EstimatedCost
        FROM dbo.fn_ERP_GetVariantAvailability(NULL) a
        WHERE a.VariantId = pv.VariantId
    ) va
    WHERE pv.ProductId = @ProductId
    ORDER BY pv.VariantId ASC;

    -- RS3: Định mức vật tư (cho ASSEMBLED)
    SELECT
        pr.RecipeId,
        pr.VariantId,
        pr.IngredientId,
        i.IngredientCode,
        i.IngredientName,
        i.Unit,
        i.AverageCost,
        pr.Quantity
    FROM dbo.ProductRecipes pr
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId
    INNER JOIN dbo.Ingredients i ON i.IngredientId = pr.IngredientId
    WHERE pv.ProductId = @ProductId
      AND ISNULL(pr.IsOptional, 0) = 0
    ORDER BY pr.RecipeId ASC;

    -- RS4: Thành phần sản phẩm con (cho COMBO)
    SELECT
        ci.ComboItemId,
        ci.ComboVariantId,
        ci.ChildVariantId,
        cp.ProductId AS ChildProductId,
        cp.ProductCode AS ChildProductCode,
        cp.ProductName AS ChildProductName,
        ISNULL(cp.ProductType, 'STANDARD') AS ChildProductType,
        cv.SizeName AS ChildSizeName,
        cv.BasePrice AS ChildBasePrice,
        ci.Quantity
    FROM dbo.ProductComboItems ci
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = ci.ComboVariantId
    INNER JOIN dbo.ProductVariants cv ON cv.VariantId = ci.ChildVariantId
    INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
    WHERE pv.ProductId = @ProductId
    ORDER BY ci.ComboItemId ASC;
END;
GO

-- ============================================================================
-- 4. SP: Danh sách biến thể hợp lệ có thể đưa vào Combo (chỉ STANDARD & ASSEMBLED)
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetComboCandidateVariants
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH VariantAvail AS
    (
        SELECT VariantId, EstimatedCost
        FROM dbo.fn_ERP_GetVariantAvailability(NULL)
    )
    SELECT
        pv.VariantId,
        p.ProductId,
        p.ProductCode,
        p.ProductName,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        pv.SizeName,
        pv.BasePrice,
        ISNULL(va.EstimatedCost, 0) AS EstimatedCost
    FROM dbo.ProductVariants pv
    INNER JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN VariantAvail va ON va.VariantId = pv.VariantId
    WHERE p.IsActive = 1
      AND pv.IsActive = 1
      AND ISNULL(p.ProductType, 'STANDARD') IN ('STANDARD', 'ASSEMBLED')
    ORDER BY p.ProductName ASC, pv.BasePrice ASC;
END;
GO

-- ============================================================================
-- 5. SP: Tạo mới / Cập nhật Sản phẩm bán 3 kiểu (Atomic TRANSACTION)
-- ============================================================================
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

    DECLARE @CleanCode VARCHAR(20)    = UPPER(LTRIM(RTRIM(ISNULL(@ProductCode, ''))));
    DECLARE @CleanName NVARCHAR(300)  = LTRIM(RTRIM(ISNULL(@ProductName, N'')));
    DECLARE @CleanType VARCHAR(20)    = UPPER(LTRIM(RTRIM(ISNULL(@ProductType, 'STANDARD'))));
    DECLARE @TargetId  INT            = ISNULL(@ProductId, 0);

    IF LEN(@CleanCode) = 0
        THROW 50070, N'Vui lòng nhập mã sản phẩm.', 1;

    IF LEN(@CleanName) = 0
        THROW 50071, N'Vui lòng nhập tên sản phẩm.', 1;

    IF @CleanType NOT IN ('STANDARD', 'ASSEMBLED', 'COMBO')
        THROW 50072, N'Kiểu sản phẩm không hợp lệ (chỉ hỗ trợ STANDARD, ASSEMBLED, COMBO).', 1;

    IF EXISTS (
        SELECT 1 FROM dbo.Products
        WHERE UPPER(ProductCode) = @CleanCode AND ProductId <> @TargetId
    )
        THROW 50073, N'Mã sản phẩm này đã tồn tại.', 1;

    BEGIN TRANSACTION;

    -- 1. Upsert dbo.Products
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

        -- Nếu sản phẩm này đang được dùng làm thành phần trong Combo khác, không được đổi nó thành COMBO (tránh Combo lồng Combo)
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
            Description = NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''),
            ImageUrl    = CASE WHEN @ImageUrl IS NULL THEN ImageUrl ELSE NULLIF(LTRIM(RTRIM(@ImageUrl)), N'') END,
            ShowOnWeb   = @ShowOnWeb,
            ShowOnPos   = @ShowOnPos,
            IsActive    = @IsActive
        WHERE ProductId = @TargetId;
    END

    -- 2. Đồng bộ Variants + Recipes / ComboItems
    IF @VariantsJson IS NULL OR LEN(LTRIM(RTRIM(@VariantsJson))) = 0 OR ISJSON(@VariantsJson) = 0
    BEGIN
        -- Tương thích ngược nếu gọi kiểu đơn giản không truyền JSON variants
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
            THROW 50076, N'Sản phẩm phải có ít nhất 1 biến thể / mức giá bán.', 1;

        IF EXISTS (SELECT 1 FROM #InputVariants WHERE BasePrice < 0)
            THROW 50077, N'Giá bán không được âm.', 1;

        -- Duyệt từng biến thể để upsert (giữ nguyên VariantId cũ để không hỏng FK OrderItems)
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

            -- Xóa liên kết định mức/combo cũ của biến thể trước khi ghi mới theo đúng @CleanType
            DELETE FROM dbo.ProductRecipes WHERE VariantId = @VId AND ISNULL(IsOptional, 0) = 0;
            DELETE FROM dbo.ProductComboItems WHERE ComboVariantId = @VId;

            IF @CleanType = 'ASSEMBLED' AND @VRecipes IS NOT NULL AND ISJSON(@VRecipes) = 1
            BEGIN
                INSERT INTO dbo.ProductRecipes (VariantId, IngredientId, Quantity, IsOptional)
                SELECT
                    @VId,
                    r.ingredientId,
                    SUM(r.quantity),
                    CAST(0 AS BIT)
                FROM OPENJSON(@VRecipes)
                WITH (
                    ingredientId INT           '$.ingredientId',
                    quantity     DECIMAL(12,3) '$.quantity'
                ) r
                INNER JOIN dbo.Ingredients i ON i.IngredientId = r.ingredientId
                WHERE r.quantity > 0
                GROUP BY r.ingredientId;
            END
            ELSE IF @CleanType = 'COMBO' AND @VCombos IS NOT NULL AND ISJSON(@VCombos) = 1
            BEGIN
                -- Chặn tự chứa chính mình hoặc Combo lồng Combo
                IF EXISTS (
                    SELECT 1
                    FROM OPENJSON(@VCombos) WITH (childVariantId INT '$.childVariantId', quantity INT '$.quantity') c
                    INNER JOIN dbo.ProductVariants cv ON cv.VariantId = c.childVariantId
                    INNER JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
                    WHERE c.quantity > 0
                      AND (cv.ProductId = @TargetId OR ISNULL(cp.ProductType, 'STANDARD') = 'COMBO')
                )
                    THROW 50078, N'Combo chỉ được chứa sản phẩm Bán thẳng hoặc Định mức vật tư (không được chứa chính nó hoặc Combo khác).', 1;

                INSERT INTO dbo.ProductComboItems (ComboVariantId, ChildVariantId, Quantity)
                SELECT
                    @VId,
                    c.childVariantId,
                    SUM(c.quantity)
                FROM OPENJSON(@VCombos)
                WITH (
                    childVariantId INT '$.childVariantId',
                    quantity       INT '$.quantity'
                ) c
                INNER JOIN dbo.ProductVariants cv ON cv.VariantId = c.childVariantId
                WHERE c.quantity > 0
                GROUP BY c.childVariantId;
            END

            SET @Idx += 1;
        END

        -- Xử lý các biến thể cũ bị gỡ khỏi form: tắt IsActive nếu đã phát sinh đơn/giỏ/combo, ngược lại xóa sạch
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

-- ============================================================================
-- 6. SP: Xóa Sản phẩm bán (chặn xóa nếu nằm trong đơn hàng, giỏ hàng hoặc Combo khác)
-- ============================================================================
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
        THROW 50080, N'Sản phẩm đã phát sinh đơn hàng hoặc giỏ hàng, chỉ được tắt Đang bán chứ không được xóa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.ProductComboItems pc INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pc.ChildVariantId WHERE pv.ProductId = @ProductId)
        THROW 50081, N'Sản phẩm đang là thành phần trong Combo khác. Vui lòng gỡ khỏi Combo trước khi xóa.', 1;

    BEGIN TRANSACTION;
    DELETE pr
    FROM dbo.ProductRecipes pr
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId
    WHERE pv.ProductId = @ProductId;

    DELETE pc
    FROM dbo.ProductComboItems pc
    INNER JOIN dbo.ProductVariants pv ON pv.VariantId = pc.ComboVariantId
    WHERE pv.ProductId = @ProductId;

    DELETE FROM dbo.ProductVariants WHERE ProductId = @ProductId;
    DELETE FROM dbo.Products WHERE ProductId = @ProductId;
    COMMIT TRANSACTION;
END;
GO
