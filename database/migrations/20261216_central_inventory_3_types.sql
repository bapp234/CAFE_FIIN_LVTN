-- =============================================================================
-- Migration: 20261216_central_inventory_3_types.sql
-- Mục tiêu:
--   Tách chuẩn 3 loại hàng tồn kho ngay từ tầng DB (khớp TK 152 / 153 / 156):
--     - GOODS    (CanBeSold = 1 · TK 156): Hàng bán thẳng
--     - SUPPLY   (CanBeSold = 0, InventoryGroup là Vật tư/Bao bì · TK 153): Vật tư & Bao bì
--     - MATERIAL (CanBeSold = 0, còn lại · TK 152): Nguyên liệu pha chế
--   Áp dụng đồng bộ cho dbo.sp_ERP_GetCentralInventory và dbo.sp_ERP_SaveIngredient.
-- =============================================================================

SET NOCOUNT ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetCentralInventory
    @Search   NVARCHAR(100) = NULL,
    @Group    NVARCHAR(50)  = NULL,
    @ItemType VARCHAR(20)   = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CentralId INT = (SELECT TOP 1 BranchId FROM dbo.Branches WHERE IsCentralWarehouse = 1);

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
    )
    SELECT *
    FROM InvBase
    WHERE @ItemType IS NULL OR ItemType = UPPER(LTRIM(RTRIM(@ItemType)))
    ORDER BY VariantId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_SaveIngredient
    @IngredientId   INT = NULL,
    @IngredientCode VARCHAR(20),
    @IngredientName NVARCHAR(200),
    @ItemType       VARCHAR(20)   = 'MATERIAL', -- GOODS (156) | MATERIAL (152) | SUPPLY (153)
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

    -- Đồng bộ InventoryGroup chuẩn theo 3 loại kế toán khi không nhập hoặc khi đổi loại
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
    END;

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
    END;

    COMMIT TRANSACTION;
    SELECT @TargetVariantId AS IngredientId;
END;
GO

PRINT N'=== ĐÃ TÁCH CHUẨN 3 LOẠI HÀNG KHO TỔNG (MATERIAL / SUPPLY / GOODS) ===';
GO
