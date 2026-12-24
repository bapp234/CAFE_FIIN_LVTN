-- =======================================================================================
-- Script: 97_seed_branch_go_vap.sql
-- Mục đích:
--   Tạo mới Chi nhánh thứ 6: Cà Phê Fiin Gò Vấp (CNCPFG01)
--   Địa chỉ: 20 Đường Số 1, Cityland Park Hills, Gò Vấp, TP.HCM
--   Tọa độ GPS: 10.836234, 106.667318 (Bán kính cho phép: 200m)
--   Khởi tạo đầy đủ thuộc tính vận hành đồng bộ với 5 chi nhánh trước:
--     1. dbo.Branches
--     2. dbo.BranchDeliverySettings
--     3. dbo.PosStoreConfigs
--     4. dbo.PosTerminals (POS-GV-01)
--     5. dbo.BranchInventory (đủ danh mục tồn kho như CN Thủ Đức)
--     6. dbo.PeriodicSupplyRules (quy tắc cấp hàng định kỳ)
-- =======================================================================================
SET NOCOUNT ON;
GO

DECLARE @BranchCode VARCHAR(30) = 'CNCPFG01';
DECLARE @GoVapBranchId INT = NULL;

-- 1. TẠO HOẶC CẬP NHẬT CHI NHÁNH GÒ VẤP TRONG dbo.Branches
SELECT @GoVapBranchId = BranchId FROM dbo.Branches WHERE BranchCode = @BranchCode;

IF @GoVapBranchId IS NULL
BEGIN
    INSERT INTO dbo.Branches (
        BranchCode,
        BranchName,
        Address,
        PhoneNumber,
        IsActive,
        CreatedAt,
        ParentBranchId,
        Latitude,
        Longitude,
        AllowedRadiusMeters,
        IsMainBranch
    )
    VALUES (
        @BranchCode,
        N'Cà Phê Fiin Gò Vấp',
        N'20 Đường Số 1, Cityland Park Hills, Gò Vấp, TP.HCM',
        '02838940020',
        1,
        SYSDATETIME(),
        NULL,
        10.836234,
        106.667318,
        200,
        0
    );

    SET @GoVapBranchId = SCOPE_IDENTITY();
    PRINT N'-> Đã tạo mới chi nhánh: Cà Phê Fiin Gò Vấp (BranchId = ' + CAST(@GoVapBranchId AS NVARCHAR(10)) + N').';
END
ELSE
BEGIN
    UPDATE dbo.Branches
    SET BranchName          = N'Cà Phê Fiin Gò Vấp',
        Address             = N'20 Đường Số 1, Cityland Park Hills, Gò Vấp, TP.HCM',
        PhoneNumber         = '02838940020',
        IsActive            = 1,
        Latitude            = 10.836234,
        Longitude           = 106.667318,
        AllowedRadiusMeters = 200
    WHERE BranchId = @GoVapBranchId;

    PRINT N'-> Đã cập nhật thông tin chi nhánh: Cà Phê Fiin Gò Vấp (BranchId = ' + CAST(@GoVapBranchId AS NVARCHAR(10)) + N').';
END

-- 2. THIẾT LẬP GIAO HÀNG CHI NHÁNH (dbo.BranchDeliverySettings)
IF NOT EXISTS (SELECT 1 FROM dbo.BranchDeliverySettings WHERE BranchId = @GoVapBranchId)
BEGIN
    INSERT INTO dbo.BranchDeliverySettings (
        BranchId,
        IsDeliveryEnabled,
        MaxRadiusKm,
        BaseShippingFee,
        FeePerKm,
        FreeShipMinOrder,
        SupportedAreas,
        UpdatedAt
    )
    VALUES (
        @GoVapBranchId,
        1,
        5.00,
        15000.00,
        5000.00,
        200000.00,
        N'Khu vực Gò Vấp & Cityland Park Hills',
        SYSDATETIME()
    );
    PRINT N'-> Đã khởi tạo BranchDeliverySettings cho Chi nhánh Gò Vấp.';
END

-- 3. THIẾT LẬP BÁN HÀNG POS CHI NHÁNH (dbo.PosStoreConfigs)
IF NOT EXISTS (SELECT 1 FROM dbo.PosStoreConfigs WHERE BranchId = @GoVapBranchId)
BEGIN
    INSERT INTO dbo.PosStoreConfigs (
        BranchId,
        EnableFloorMap,
        AllowMultiOrderPerTable,
        EnableKds,
        StoreTaxCode,
        InvoiceSeries,
        UpdatedAt,
        EnableAutoKdsSimulation
    )
    VALUES (
        @GoVapBranchId,
        1,
        1,
        1,
        '0316891975',
        '1C26TFC',
        SYSDATETIME(),
        0
    );
    PRINT N'-> Đã khởi tạo PosStoreConfigs cho Chi nhánh Gò Vấp.';
END

-- 4. TẠO TRẠM POS MẶC ĐỊNH (dbo.PosTerminals)
IF NOT EXISTS (SELECT 1 FROM dbo.PosTerminals WHERE BranchId = @GoVapBranchId AND TerminalCode = 'POS-GV-01')
BEGIN
    INSERT INTO dbo.PosTerminals (
        BranchId,
        TerminalCode,
        TerminalName,
        TerminalType,
        IsActive,
        CreatedAt,
        PrinterMode,
        VietQrBankBin,
        VietQrAccountNo,
        VietQrAccountName,
        PaperSize,
        AutoPrintReceipt,
        AutoPrintSticker
    )
    VALUES (
        @GoVapBranchId,
        'POS-GV-01',
        N'Quầy Thu Ngân 01 · Gò Vấp',
        'Counter',
        1,
        SYSDATETIME(),
        'WebView2EscPos',
        '970436',
        '0071009998888',
        N'CONG TY TNHH CA PHE FIIN',
        'K80',
        1,
        0
    );
    PRINT N'-> Đã tạo trạm POS-GV-01 cho Chi nhánh Gò Vấp.';
END

-- 5. KHỞI TẠO TỒN KHO CHI NHÁNH ĐỒNG BỘ DANH MỤC VỚI CHI NHÁNH THỦ ĐỨC (BranchId = 5)
INSERT INTO dbo.BranchInventory (
    BranchId,
    VariantId,
    CurrentStock,
    ReorderLevel,
    AverageCost,
    UpdatedAt
)
SELECT
    @GoVapBranchId,
    bi.VariantId,
    bi.CurrentStock,
    bi.ReorderLevel,
    bi.AverageCost,
    SYSDATETIME()
FROM dbo.BranchInventory bi
WHERE bi.BranchId = 5
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.BranchInventory existing
      WHERE existing.BranchId = @GoVapBranchId
        AND existing.VariantId = bi.VariantId
  );

PRINT N'-> Đã đồng bộ BranchInventory cho Chi nhánh Gò Vấp (' + CAST(@@ROWCOUNT AS NVARCHAR(10)) + N' mặt hàng mới).';

-- 6. KHỞI TẠO QUY TẮC CẤP HÀNG ĐỊNH KỲ (dbo.PeriodicSupplyRules)
INSERT INTO dbo.PeriodicSupplyRules (
    BranchId,
    VariantId,
    SupplyCycle,
    DefaultQty,
    NextSupplyDate,
    IsActive
)
SELECT
    @GoVapBranchId,
    r.VariantId,
    r.SupplyCycle,
    r.DefaultQty,
    r.NextSupplyDate,
    r.IsActive
FROM dbo.PeriodicSupplyRules r
WHERE r.BranchId = 5
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.PeriodicSupplyRules existing
      WHERE existing.BranchId = @GoVapBranchId
        AND existing.VariantId = r.VariantId
  );

PRINT N'-> Đã đồng bộ PeriodicSupplyRules cho Chi nhánh Gò Vấp (' + CAST(@@ROWCOUNT AS NVARCHAR(10)) + N' quy tắc mới).';

-- KIỂM TRA KẾT QUẢ
SELECT BranchId, BranchCode, BranchName, Address, Latitude, Longitude, AllowedRadiusMeters, IsActive
FROM dbo.Branches
WHERE BranchId = @GoVapBranchId;
GO
