-- =============================================================================
-- Migration: 20261216_seed_breakfast_combos_and_pair_discount.sql
-- Mục tiêu (Hướng B — Ponytail Lite):
--   1. Tạo danh mục "Combo Ưu Đãi" và 4 Combo Bữa Sáng cố định (ProductType='COMBO')
--      gắn ProductRecipes trỏ đúng món thành phần để tự tính giá vốn BOM & trừ kho.
--   2. Nâng cấp sp_CUST_GetCart trả thêm CategoryId & ProductType cho giỏ hàng.
--   3. Nâng cấp sp_CUST_PlaceOrder tự động giảm 10.000đ cho mỗi cặp Nước lẻ + Bánh lẻ
--      tự chọn trong giỏ (Mix & Match — không cần thêm bảng mới, kho & bếp trừ chuẩn 100%).
-- =============================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Tạo danh mục "Combo Ưu Đãi" nếu chưa có
DECLARE @ComboCatId INT = (SELECT TOP 1 CategoryId FROM dbo.Categories WHERE CategoryName = N'Combo Ưu Đãi');
IF @ComboCatId IS NULL
BEGIN
    INSERT INTO dbo.Categories (ParentCategoryId, CategoryName, DisplayOrder, IsActive)
    VALUES (NULL, N'Combo Ưu Đãi', 6, 1);
    SET @ComboCatId = SCOPE_IDENTITY();
END;

-- 2. Bảng định nghĩa 4 Combo Bữa Sáng cố định
DECLARE @Combos TABLE (
    ProductCode   VARCHAR(30)   NOT NULL,
    ProductName   NVARCHAR(200) NOT NULL,
    [Description] NVARCHAR(500) NOT NULL,
    ImageUrl      NVARCHAR(300) NOT NULL,
    ComboPrice    DECIMAL(18,2) NOT NULL,
    DrinkVarId    INT           NOT NULL,
    PastryVarId   INT           NOT NULL
);

INSERT INTO @Combos (ProductCode, ProductName, [Description], ImageUrl, ComboPrice, DrinkVarId, PastryVarId)
VALUES
    ('CB-SANG-SG',  N'Combo Sáng Sài Gòn',   N'1 Cà Phê Sữa Size M (Đá) + 1 Bánh Mì Que Pate nóng giòn. Tiết kiệm 8.000đ so với gọi lẻ.',       '/assets/images/products/cb-sang-sg.png',  52000, 86, 73),
    ('CB-SANG-DEN', N'Combo Sáng Tỉnh Táo',  N'1 Cà Phê Đen Size M (Đá) + 1 Bánh Croissant Bơ Pháp nướng thơm. Tiết kiệm 10.000đ so với gọi lẻ.', '/assets/images/products/cb-sang-den.png', 56000, 82, 77),
    ('CB-SANG-BX',  N'Combo Sáng Ngọt Ngào', N'1 Bạc Xỉu Size M (Đá) + 1 Bánh Bò Nướng Lá Dứa mềm xốp. Tiết kiệm 10.000đ so với gọi lẻ.',         '/assets/images/products/cb-sang-bx.png',  56000, 90, 74),
    ('CB-SANG-KM',  N'Combo Sáng Đậm Đà',    N'1 Cà Phê Kem Muối Size M + 1 Bánh Chuối Nướng cốt dừa. Tiết kiệm 12.000đ so với gọi lẻ.',          '/assets/images/products/cb-sang-km.png',  62000, 95, 75);

DECLARE @Code VARCHAR(30), @Name NVARCHAR(200), @Desc NVARCHAR(500), @Img NVARCHAR(300),
        @Price DECIMAL(18,2), @DrinkVar INT, @PastryVar INT, @Pid INT, @ComboVarId INT;

DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT ProductCode, ProductName, [Description], ImageUrl, ComboPrice, DrinkVarId, PastryVarId FROM @Combos;
OPEN cur;
FETCH NEXT FROM cur INTO @Code, @Name, @Desc, @Img, @Price, @DrinkVar, @PastryVar;

WHILE @@FETCH_STATUS = 0
BEGIN
    SET @Pid = NULL;
    SET @ComboVarId = NULL;
    SELECT @Pid = ProductId FROM dbo.Products WHERE ProductCode = @Code;

    IF @Pid IS NULL
    BEGIN
        INSERT INTO dbo.Products (
            CategoryId, ProductCode, ProductName, [Description], ImageUrl,
            IsActive, IsPerishable, ProductType, ShowOnWeb, ShowOnPos,
            CanBeSold, CanBePurchased, TrackInventory, Unit, InventoryGroup, RequiresRecipe
        )
        VALUES (
            @ComboCatId, @Code, @Name, @Desc, @Img,
            1, 0, 'COMBO', 1, 1,
            1, 0, 0, N'Combo', N'Combo', 1
        );
        SET @Pid = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.Products
        SET CategoryId     = @ComboCatId,
            ProductName    = @Name,
            [Description]  = @Desc,
            ImageUrl       = @Img,
            ProductType    = 'COMBO',
            IsActive       = 1,
            ShowOnWeb      = 1,
            ShowOnPos      = 1,
            CanBeSold      = 1,
            TrackInventory = 0,
            RequiresRecipe = 1
        WHERE ProductId = @Pid;
    END;

    -- Tính giá vốn ước tính từ 2 món thành phần (BOM của đồ uống + giá vốn của bánh)
    DECLARE @DrinkCost DECIMAL(18,2) = ISNULL((
        SELECT SUM(pr.Quantity * ISNULL(iv.AverageCost, 0))
        FROM dbo.ProductRecipes pr
        INNER JOIN dbo.ProductVariants iv ON iv.VariantId = pr.ComponentVariantId
        WHERE pr.VariantId = @DrinkVar AND ISNULL(pr.IsOptional, 0) = 0
    ), (SELECT ISNULL(AverageCost, 0) FROM dbo.ProductVariants WHERE VariantId = @DrinkVar));

    DECLARE @PastryCost DECIMAL(18,2) = ISNULL((
        SELECT CASE WHEN ISNULL(SUM(pr.Quantity * ISNULL(iv.AverageCost, 0)), 0) > 0
                    THEN SUM(pr.Quantity * ISNULL(iv.AverageCost, 0))
                    ELSE ISNULL(pv.AverageCost, 0) END
        FROM dbo.ProductVariants pv
        LEFT JOIN dbo.ProductRecipes pr ON pr.VariantId = pv.VariantId AND ISNULL(pr.IsOptional, 0) = 0
        LEFT JOIN dbo.ProductVariants iv ON iv.VariantId = pr.ComponentVariantId
        WHERE pv.VariantId = @PastryVar
        GROUP BY pv.AverageCost
    ), 0);

    DECLARE @ComboCost DECIMAL(18,2) = ROUND(ISNULL(@DrinkCost, 0) + ISNULL(@PastryCost, 0), 2);

    SELECT TOP 1 @ComboVarId = VariantId FROM dbo.ProductVariants WHERE ProductId = @Pid ORDER BY VariantId ASC;
    IF @ComboVarId IS NULL
    BEGIN
        INSERT INTO dbo.ProductVariants (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES (@Pid, N'Combo Tiêu Chuẩn', @Price, 1, 0, 0, @ComboCost);
        SET @ComboVarId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.ProductVariants
        SET SizeName    = N'Combo Tiêu Chuẩn',
            BasePrice   = @Price,
            IsActive    = 1,
            AverageCost = @ComboCost
        WHERE VariantId = @ComboVarId;
    END;

    -- Gắn định mức Combo -> 2 món thành phần (để BOM & trừ kho tự động xử lý)
    DELETE FROM dbo.ProductRecipes WHERE VariantId = @ComboVarId;
    INSERT INTO dbo.ProductRecipes (VariantId, ComponentVariantId, Quantity, IsOptional)
    VALUES (@ComboVarId, @DrinkVar, 1, 0),
           (@ComboVarId, @PastryVar, 1, 0);

    FETCH NEXT FROM cur INTO @Code, @Name, @Desc, @Img, @Price, @DrinkVar, @PastryVar;
END;

CLOSE cur;
DEALLOCATE cur;
GO

-- 3. Cập nhật sp_CUST_GetCart: bổ sung CategoryId & ProductType để FE tính ưu đãi ghép cặp chính xác
CREATE OR ALTER PROCEDURE dbo.sp_CUST_GetCart
    @UserId INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);

    SELECT
        ci.CartItemId,
        ci.VariantId,
        p.ProductId,
        p.CategoryId,
        ISNULL(p.ProductType, 'STANDARD') AS ProductType,
        p.ProductName,
        p.ImageUrl,
        pv.SizeName,
        pv.BasePrice AS UnitPrice,
        ci.Quantity,
        (pv.BasePrice * ci.Quantity) AS LineTotal,
        ci.Notes
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId
    ORDER BY ci.CartItemId DESC;
END;
GO

-- 4. Cập nhật sp_CUST_PlaceOrder: tự động giảm 10.000đ/cặp khi giỏ có (Nước lẻ + Bánh lẻ)
CREATE OR ALTER PROCEDURE dbo.sp_CUST_PlaceOrder
    @UserId            INT,
    @OrderType         VARCHAR(20) = 'OnlineDelivery',
    @CustomerVoucherId INT         = NULL,
    @BranchId          INT         = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRAN;

    DECLARE @CustomerId INT = (SELECT TOP 1 CustomerId FROM dbo.Customers WHERE UserId = @UserId);
    IF @CustomerId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.CartItems WHERE CustomerId = @CustomerId)
    BEGIN
        ROLLBACK TRAN;
        RAISERROR(N'Giỏ hàng đang trống.', 16, 1);
        RETURN;
    END

    DECLARE @SubTotal DECIMAL(18,2) = (
        SELECT ISNULL(SUM(pv.BasePrice * ci.Quantity), 0)
        FROM dbo.CartItems ci
        JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
        WHERE ci.CustomerId = @CustomerId
    );

    -- Tự động tính ưu đãi Combo Tự Chọn (ghép cặp 1 Đồ uống lẻ + 1 Bánh ngọt lẻ = giảm 10.000đ/cặp)
    DECLARE @DrinkQty INT = 0, @PastryQty INT = 0;
    SELECT
        @DrinkQty  = ISNULL(SUM(CASE WHEN p.CategoryId IN (1, 2, 3, 4) AND ISNULL(p.ProductType, '') <> 'COMBO' THEN ci.Quantity ELSE 0 END), 0),
        @PastryQty = ISNULL(SUM(CASE WHEN p.CategoryId = 5 AND ISNULL(p.ProductType, '') <> 'COMBO' THEN ci.Quantity ELSE 0 END), 0)
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId;

    DECLARE @PairCount INT = CASE WHEN @DrinkQty < @PastryQty THEN @DrinkQty ELSE @PastryQty END;
    DECLARE @PairDiscount DECIMAL(18,2) = CAST(@PairCount * 10000 AS DECIMAL(18,2));

    DECLARE @VoucherDiscount DECIMAL(18,2) = 0;
    DECLARE @VoucherId INT = NULL;
    IF @CustomerVoucherId IS NOT NULL
    BEGIN
        SELECT @VoucherId = cv.VoucherId
        FROM dbo.CustomerVouchers cv
        WHERE cv.CustomerVoucherId = @CustomerVoucherId AND cv.CustomerId = @CustomerId AND cv.[Status] = 'Available';

        IF @VoucherId IS NOT NULL
            SET @VoucherDiscount = dbo.fn_CUST_CalculateVoucherDiscount(@VoucherId, @SubTotal);
    END

    DECLARE @Discount DECIMAL(18,2) = @PairDiscount + @VoucherDiscount;
    IF @Discount > @SubTotal SET @Discount = @SubTotal;

    DECLARE @ShipFee DECIMAL(18,2) = 0;
    IF @OrderType = 'OnlineDelivery'
    BEGIN
        SELECT TOP 1
            @ShipFee = CASE WHEN @SubTotal >= FreeShipMinOrder THEN 0 ELSE BaseShippingFee END
        FROM dbo.BranchDeliverySettings
        WHERE (@BranchId IS NULL OR BranchId = @BranchId) AND IsDeliveryEnabled = 1;
        IF @ShipFee IS NULL SET @ShipFee = 15000;
    END

    DECLARE @Total DECIMAL(18,2) = CASE WHEN @SubTotal - @Discount + @ShipFee < 0 THEN 0 ELSE @SubTotal - @Discount + @ShipFee END;
    DECLARE @OrderCode VARCHAR(30) = 'ORD-' + FORMAT(SYSDATETIME(), 'yyMMddHHmmss');

    INSERT INTO dbo.Orders (OrderCode, OrderType, CustomerId, BranchId, OrderStatus, PaymentStatus, SubTotal, DiscountAmount, ShippingFee, TotalAmount)
    VALUES (@OrderCode, @OrderType, @CustomerId, @BranchId, 'Pending', 'Unpaid', @SubTotal, @Discount, @ShipFee, @Total);

    DECLARE @OrderId INT = SCOPE_IDENTITY();

    INSERT INTO dbo.OrderItems (OrderId, VariantId, ProductName, SizeName, UnitPrice, Quantity, TotalPrice, Notes)
    SELECT @OrderId, ci.VariantId, p.ProductName, pv.SizeName, pv.BasePrice, ci.Quantity, pv.BasePrice * ci.Quantity, ci.Notes
    FROM dbo.CartItems ci
    JOIN dbo.ProductVariants pv ON pv.VariantId = ci.VariantId
    JOIN dbo.Products p ON p.ProductId = pv.ProductId
    WHERE ci.CustomerId = @CustomerId;

    -- Tự động trừ kho 3 kiểu sản phẩm (STANDARD | ASSEMBLED | COMBO)
    EXEC dbo.sp_ERP_ApplyOrderInventoryDelta
        @OrderId = @OrderId,
        @BranchId = @BranchId,
        @Direction = -1,
        @PerformedByUserId = @UserId,
        @Reason = N'Xuất kho đơn hàng Web';

    IF @VoucherId IS NOT NULL AND @VoucherDiscount > 0
    BEGIN
        UPDATE dbo.CustomerVouchers SET [Status] = 'Used', UsedAt = SYSDATETIME(), UsedOrderId = @OrderId
        WHERE CustomerVoucherId = @CustomerVoucherId;
        UPDATE dbo.Vouchers SET UsedCount = UsedCount + 1 WHERE VoucherId = @VoucherId;
    END

    DELETE FROM dbo.CartItems WHERE CustomerId = @CustomerId;

    COMMIT TRAN;
    SELECT @OrderId AS OrderId, @OrderCode AS OrderCode, @Total AS TotalAmount;
END;
GO

PRINT N'=== ĐÃ TẠO 4 COMBO BỮA SÁNG + TỰ ĐỘNG GIẢM 10.000đ/CẶP NƯỚC & BÁNH ===';
GO
