-- =============================================================================
-- Migration: 20261215_erp_realism_upgrade.sql
-- Mục đích:
--   1. sp_ERP_GetIncomingStockQueue: trả thêm po.DebitAccount & TargetProductUnit
--      để tab Chờ phân loại tự kế thừa nhóm tài khoản 152/153/156 từ phiếu 01-VT.
--   2. sp_ERP_ClassifyAndStockIncomingItem: hỗ trợ quy đổi đơn vị mua -> đơn vị kho
--      (@StockUnit, @ConversionFactor mặc định 1 — giữ tương thích ngược 100%).
-- =============================================================================

CREATE OR ALTER PROCEDURE dbo.sp_ERP_GetIncomingStockQueue
    @Status VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        q.QueueId,
        q.PoItemId,
        po.PoId,
        po.PoCode,
        po.ReceiptCode,
        po.InvoiceNumber,
        po.ReceivedAt,
        po.DebitAccount AS PoDebitAccount,
        s.SupplierId,
        s.SupplierName,
        poi.ItemName,
        poi.Unit,
        poi.ReceivedQty,
        poi.UnitPrice AS NetUnitCost,
        poi.VatRateSnapshot,
        poi.LineSubTotal,
        q.TargetVariantId,
        p.ProductCode AS TargetProductCode,
        p.ProductName AS TargetProductName,
        p.Unit AS TargetProductUnit,
        q.AssignedKind,
        q.AccountCode,
        q.CategoryId,
        c.CategoryName,
        q.SellPrice,
        q.ReorderLevel,
        q.Status,
        q.ClassifiedBy,
        q.ClassifiedAt,
        q.CreatedAt
    FROM dbo.IncomingStockQueue q
    JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
    JOIN dbo.PurchaseOrders po ON po.PoId = poi.PoId
    JOIN dbo.Suppliers s ON s.SupplierId = po.SupplierId
    LEFT JOIN dbo.ProductVariants pv ON pv.VariantId = q.TargetVariantId
    LEFT JOIN dbo.Products p ON p.ProductId = pv.ProductId
    LEFT JOIN dbo.Categories c ON c.CategoryId = q.CategoryId
    WHERE (@Status IS NULL OR q.Status = @Status)
    ORDER BY CASE WHEN q.Status = 'PendingClassification' THEN 0 ELSE 1 END, q.QueueId DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_ERP_ClassifyAndStockIncomingItem
    @QueueId          INT,
    @AssignedKind     VARCHAR(20),
    @TargetVariantId  INT = NULL,
    @NewProductCode   VARCHAR(20) = NULL,
    @CategoryId       INT = NULL,
    @SellPrice        DECIMAL(18,2) = NULL,
    @ReorderLevel     DECIMAL(18,3) = 10,
    @ClassifiedBy     INT = NULL,
    @StockUnit        NVARCHAR(40) = NULL,
    @ConversionFactor DECIMAL(18,4) = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @AssignedKind NOT IN ('MATERIAL', 'SUPPLY', 'RETAIL_1_1')
        THROW 51080, N'Loại phân loại không hợp lệ (chọn MATERIAL, SUPPLY hoặc RETAIL_1_1).', 1;

    IF @AssignedKind = 'RETAIL_1_1' AND ISNULL(@SellPrice, 0) <= 0
        THROW 51081, N'Hàng bán thẳng 1-1 cần nhập Giá bán lớn hơn 0.', 1;

    IF ISNULL(@ConversionFactor, 1) <= 0
        THROW 51085, N'Hệ số quy đổi đơn vị phải lớn hơn 0.', 1;

    DECLARE @Factor DECIMAL(18,4) = ISNULL(@ConversionFactor, 1);

    BEGIN TRAN;

    DECLARE @Status VARCHAR(30), @PoItemId INT, @PoId INT, @SupplierId INT, @ReceiptCode VARCHAR(30);
    DECLARE @ItemName NVARCHAR(150), @Unit NVARCHAR(40), @ReceivedQty DECIMAL(18,3), @NetUnitCost DECIMAL(18,2);
    DECLARE @ExistingVariantId INT;

    SELECT
        @Status            = q.Status,
        @PoItemId          = q.PoItemId,
        @ExistingVariantId = COALESCE(@TargetVariantId, q.TargetVariantId, poi.VariantId),
        @PoId              = po.PoId,
        @SupplierId        = po.SupplierId,
        @ReceiptCode       = po.ReceiptCode,
        @ItemName          = poi.ItemName,
        @Unit              = poi.Unit,
        @ReceivedQty       = poi.ReceivedQty,
        @NetUnitCost       = poi.UnitPrice
    FROM dbo.IncomingStockQueue q WITH (UPDLOCK, HOLDLOCK)
    JOIN dbo.PurchaseOrderItems poi ON poi.PoItemId = q.PoItemId
    JOIN dbo.PurchaseOrders po ON po.PoId = poi.PoId
    WHERE q.QueueId = @QueueId;

    IF @Status IS NULL
        THROW 51082, N'Không tìm thấy dòng hàng chờ phân loại.', 1;
    IF @Status = 'Stocked'
        THROW 51083, N'Dòng hàng này đã được nhập kho chính thức trước đó.', 1;

    DECLARE @EffectiveStockUnit NVARCHAR(40) = COALESCE(NULLIF(LTRIM(RTRIM(@StockUnit)), N''), @Unit);
    DECLARE @StockInQty DECIMAL(18,3) = ROUND(@ReceivedQty * @Factor, 3);
    DECLARE @StockUnitCost DECIMAL(18,2) = ROUND(@NetUnitCost / @Factor, 2);

    DECLARE @AccountCode VARCHAR(10) = CASE @AssignedKind
        WHEN 'RETAIL_1_1' THEN '156'
        WHEN 'SUPPLY'     THEN '153'
        ELSE '152'
    END;
    DECLARE @CanBeSold BIT = CASE WHEN @AssignedKind = 'RETAIL_1_1' THEN 1 ELSE 0 END;
    DECLARE @InvGroup NVARCHAR(100) = CASE @AssignedKind
        WHEN 'RETAIL_1_1' THEN N'Hàng bán & Kho'
        WHEN 'SUPPLY'     THEN N'Vật tư & Bao bì'
        ELSE N'Nguyên liệu pha chế'
    END;

    DECLARE @FinalVariantId INT = @ExistingVariantId;

    IF @FinalVariantId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.ProductVariants WHERE VariantId = @FinalVariantId)
    BEGIN
        DECLARE @Code VARCHAR(20) = UPPER(LTRIM(RTRIM(ISNULL(@NewProductCode, ''))));
        IF @Code = ''
        BEGIN
            DECLARE @Prefix VARCHAR(6) = CASE @AssignedKind WHEN 'RETAIL_1_1' THEN 'SP' WHEN 'SUPPLY' THEN 'VT' ELSE 'NL' END;
            DECLARE @NextNum INT = (SELECT COUNT(*) + 1 FROM dbo.Products);
            SET @Code = @Prefix + '-' + RIGHT('0000' + CAST(@NextNum AS VARCHAR(10)), 4);
            WHILE EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @Code)
            BEGIN
                SET @NextNum = @NextNum + 1;
                SET @Code = @Prefix + '-' + RIGHT('0000' + CAST(@NextNum AS VARCHAR(10)), 4);
            END
        END
        ELSE IF EXISTS (SELECT 1 FROM dbo.Products WHERE ProductCode = @Code)
            THROW 51084, N'Mã sản phẩm/vật tư đã tồn tại trong hệ thống.', 1;

        INSERT INTO dbo.Products
            (ProductCode, ProductName, CategoryId, IsActive, CanBeSold, CanBePurchased, TrackInventory, Unit, InventoryGroup, ProductType, ShowOnWeb, ShowOnPos)
        VALUES
            (@Code, @ItemName, @CategoryId, 1, @CanBeSold, 1, 1, @EffectiveStockUnit, @InvGroup, 'STANDARD', @CanBeSold, @CanBeSold);

        DECLARE @NewProdId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.ProductVariants
            (ProductId, SizeName, BasePrice, IsActive, CurrentStock, ReorderLevel, AverageCost)
        VALUES
            (@NewProdId, N'Tiêu chuẩn', CASE WHEN @CanBeSold = 1 THEN ISNULL(@SellPrice, 0) ELSE 0 END, 1, 0, ISNULL(@ReorderLevel, 10), @StockUnitCost);

        SET @FinalVariantId = CAST(SCOPE_IDENTITY() AS INT);
    END
    ELSE
    BEGIN
        UPDATE p
        SET p.TrackInventory = 1,
            p.CanBePurchased = 1,
            p.CanBeSold      = CASE WHEN @CanBeSold = 1 THEN 1 ELSE p.CanBeSold END,
            p.CategoryId     = COALESCE(@CategoryId, p.CategoryId),
            p.InventoryGroup = @InvGroup
        FROM dbo.Products p
        JOIN dbo.ProductVariants pv ON pv.ProductId = p.ProductId
        WHERE pv.VariantId = @FinalVariantId;

        IF @CanBeSold = 1
        BEGIN
            UPDATE dbo.ProductVariants
            SET BasePrice = ISNULL(@SellPrice, BasePrice),
                ReorderLevel = COALESCE(@ReorderLevel, ReorderLevel)
            WHERE VariantId = @FinalVariantId;
        END
    END

    DECLARE @OldStock DECIMAL(18,3), @OldCost DECIMAL(18,2);
    SELECT @OldStock = ISNULL(CurrentStock, 0), @OldCost = ISNULL(AverageCost, 0)
    FROM dbo.ProductVariants WITH (UPDLOCK, HOLDLOCK)
    WHERE VariantId = @FinalVariantId;

    DECLARE @NewAvgCost DECIMAL(18,2) = dbo.fn_ERP_CalcWeightedAvgCost(@OldStock, @OldCost, @StockInQty, @StockUnitCost);
    DECLARE @NewStock DECIMAL(18,3) = @OldStock + @StockInQty;

    UPDATE dbo.ProductVariants
    SET CurrentStock = @NewStock,
        AverageCost  = @NewAvgCost,
        ReorderLevel = COALESCE(@ReorderLevel, ReorderLevel)
    WHERE VariantId = @FinalVariantId;

    UPDATE dbo.PurchaseOrderItems
    SET VariantId = @FinalVariantId
    WHERE PoItemId = @PoItemId AND VariantId IS NULL;

    -- Móc ngược VariantId vào Danh mục NCC (ErpSupplierItems) để các lần mua sau tự khớp mã kho
    UPDATE dbo.ErpSupplierItems
    SET VariantId = @FinalVariantId,
        UpdatedAt = SYSUTCDATETIME()
    WHERE SupplierId = @SupplierId
      AND ItemName = @ItemName
      AND Unit = @Unit
      AND VariantId IS NULL;

    DECLARE @ConvNote NVARCHAR(220) = CASE
        WHEN @Factor <> 1 OR @EffectiveStockUnit <> @Unit
            THEN N' · Quy đổi: ' + FORMAT(@ReceivedQty, '0.##') + N' ' + @Unit + N' × ' + FORMAT(@Factor, '0.####') + N' = ' + FORMAT(@StockInQty, '0.##') + N' ' + @EffectiveStockUnit
        ELSE N''
    END;

    INSERT INTO dbo.InventoryTransactions
        (VariantId, TransactionType, Quantity, BalanceAfter, ReferenceOrderId, CreatedBy, Notes, BranchId)
    VALUES
        (@FinalVariantId, 'StockIn', @StockInQty, @NewStock, NULL, ISNULL(@ClassifiedBy, 1),
         N'Nhập kho chính thức từ ' + ISNULL(@ReceiptCode, N'PO #' + CAST(@PoId AS NVARCHAR(10)))
         + N' (TK ' + @AccountCode + N' · Giá vốn chưa VAT: ' + FORMAT(@StockUnitCost, 'N0') + N'đ/' + @EffectiveStockUnit + N')' + @ConvNote,
         NULL);

    UPDATE dbo.IncomingStockQueue
    SET TargetVariantId = @FinalVariantId,
        AssignedKind    = @AssignedKind,
        AccountCode     = @AccountCode,
        CategoryId      = @CategoryId,
        SellPrice       = CASE WHEN @CanBeSold = 1 THEN @SellPrice ELSE NULL END,
        ReorderLevel    = ISNULL(@ReorderLevel, ReorderLevel),
        Status          = 'Stocked',
        ClassifiedBy    = @ClassifiedBy,
        ClassifiedAt    = SYSUTCDATETIME()
    WHERE QueueId = @QueueId;

    COMMIT TRAN;

    SELECT
        @QueueId AS QueueId,
        @FinalVariantId AS VariantId,
        @AssignedKind AS AssignedKind,
        @AccountCode AS AccountCode,
        @EffectiveStockUnit AS StockUnit,
        @StockInQty AS StockedQty,
        @StockUnitCost AS StockUnitCost,
        @NewStock AS CurrentStock,
        @NewAvgCost AS AverageCost;
END;
GO
