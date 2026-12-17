-- =============================================================================
-- Migration: 20261216_rename_unit_g_to_gam.sql
-- Mục tiêu: Đổi toàn bộ đơn vị tính 'g' sang 'gam' trong kho & danh mục NCC
--           để hiển thị rõ ràng, nhất quán trên toàn bộ ERP.
-- =============================================================================

SET NOCOUNT ON;

UPDATE dbo.Products
SET Unit = N'gam'
WHERE LOWER(LTRIM(RTRIM(Unit))) = N'g';

UPDATE dbo.ErpSupplierItems
SET Unit = N'gam',
    UpdatedAt = SYSUTCDATETIME()
WHERE LOWER(LTRIM(RTRIM(Unit))) = N'g';

PRINT N'=== ĐÃ ĐỔI TOÀN BỘ ĐƠN VỊ g -> gam ===';
