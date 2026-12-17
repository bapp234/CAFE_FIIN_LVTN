-- =============================================================================
-- Migration: 20261216_bom_constraints_upgrade.sql
-- Mục tiêu: Bổ sung ràng buộc tầng DB cho Định mức vật tư (BOM):
--   1. sp_ERP_DeleteProductRecipe: Chặn xóa dòng nguyên liệu cuối cùng khi món/size đang bán.
--   2. sp_ERP_SaveProductRecipe:
--      - Chỉ cho phép chọn thành phần đang hoạt động (IsActive = 1) và quản lý tồn kho (TrackInventory = 1).
--      - Bắt buộc số nguyên dương cho đơn vị đếm rời (cái, gói, quả, phần, miếng, hũ, lon, chai, hộp, bao, vỉ, cây, bịch, xấp, thùng).
-- Idempotent: Dùng CREATE OR ALTER PROCEDURE, giữ nguyên chữ ký tham số hiện tại.
-- =============================================================================

SET NOCOUNT ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_DeleteProductRecipe
    @RecipeId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @VariantId INT, @ProdActive BIT, @VarActive BIT, @ReqRecipe BIT;

    SELECT
        @VariantId  = pr.VariantId,
        @ProdActive = p.IsActive,
        @VarActive  = pv.IsActive,
        @ReqRecipe  = p.RequiresRecipe
    FROM dbo.ProductRecipes pr
    JOIN dbo.ProductVariants pv ON pv.VariantId = pr.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE pr.RecipeId = @RecipeId;

    IF @VariantId IS NULL
        RETURN;

    -- Ràng buộc 1: Chặn xóa dòng nguyên liệu cuối cùng nếu món/size đang mở bán
    IF ISNULL(@ProdActive, 0) = 1 AND ISNULL(@VarActive, 0) = 1 AND ISNULL(@ReqRecipe, 0) = 1
    BEGIN
        DECLARE @LineCount INT = (SELECT COUNT(*) FROM dbo.ProductRecipes WHERE VariantId = @VariantId);
        IF @LineCount <= 1
            THROW 50091, N'Không thể xóa dòng nguyên liệu cuối cùng khi món đang bán. Hãy tắt Đang bán hoặc thêm nguyên liệu thay thế trước.', 1;
    END;

    DELETE FROM dbo.ProductRecipes WHERE RecipeId = @RecipeId;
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

    DECLARE @CompActive BIT, @CompVarActive BIT, @CompTrackInv BIT, @CompUnit NVARCHAR(40);
    SELECT
        @CompActive    = cp.IsActive,
        @CompVarActive = cv.IsActive,
        @CompTrackInv  = cp.TrackInventory,
        @CompUnit      = LOWER(LTRIM(RTRIM(ISNULL(cp.Unit, N''))))
    FROM dbo.ProductVariants cv
    JOIN dbo.Products cp ON cp.ProductId = cv.ProductId
    WHERE cv.VariantId = @IngredientId;

    IF @CompActive IS NULL
        THROW 50086, N'Vui lòng chọn vật tư / thành phần hợp lệ.', 1;

    -- Ràng buộc 3: Chỉ cho chọn nguyên liệu / vật tư đang hoạt động và có quản lý kho
    IF @CompActive = 0 OR @CompVarActive = 0
        THROW 50092, N'Nguyên liệu hoặc vật tư này đã ngừng sử dụng, không thể đưa vào định mức.', 1;

    IF ISNULL(@CompTrackInv, 0) = 0
        THROW 50093, N'Chỉ được chọn nguyên liệu hoặc vật tư có quản lý tồn kho làm thành phần định mức.', 1;

    IF @VariantId = @IngredientId
        THROW 50089, N'Sản phẩm không thể tự làm thành phần của chính nó.', 1;

    -- Chặn vòng lặp A -> B -> A
    IF EXISTS (SELECT 1 FROM dbo.ProductRecipes WHERE VariantId = @IngredientId AND ComponentVariantId = @VariantId)
        THROW 50090, N'Phát hiện vòng lặp định mức giữa 2 sản phẩm.', 1;

    IF @Quantity IS NULL OR @Quantity <= 0
        THROW 50087, N'Định lượng phải lớn hơn 0.', 1;

    -- Ràng buộc 2: Đơn vị đếm rời bắt buộc là số nguyên dương
    IF @CompUnit IN (N'cái', N'gói', N'quả', N'hũ', N'phần', N'miếng', N'lon', N'chai', N'hộp', N'bao', N'vỉ', N'cây', N'bịch', N'xấp', N'thùng')
       AND @Quantity <> FLOOR(@Quantity)
        THROW 50094, N'Nguyên liệu tính theo đơn vị đếm rời (cái, gói, quả, phần...) phải nhập định lượng là số nguyên.', 1;

    DECLARE @TargetId INT = ISNULL(@RecipeId, 0);

    IF EXISTS (
        SELECT 1
        FROM dbo.ProductRecipes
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
    END;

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

-- TODO [Middle Drill]:
-- Bước 1: Thử test ràng buộc #2 (nhập số lẻ cho đơn vị đếm rời) bằng lệnh SQL trực tiếp:
--   DECLARE @vId INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'CF-DEN');
--   DECLARE @cId INT = (SELECT TOP 1 pv.VariantId FROM dbo.ProductVariants pv JOIN dbo.Products p ON p.ProductId = pv.ProductId WHERE p.ProductCode = 'NL-D-QUE');
--   EXEC dbo.sp_ERP_SaveProductRecipe @RecipeId = NULL, @VariantId = @vId, @IngredientId = @cId, @Quantity = 1.5;
--   --> Kỳ vọng SQL chặn và báo lỗi 50094 ngay ở tầng DB!

PRINT N'=== ĐÃ NÂNG CẤP RÀNG BUỘC BOM CHO sp_ERP_DeleteProductRecipe & sp_ERP_SaveProductRecipe ===';
GO
