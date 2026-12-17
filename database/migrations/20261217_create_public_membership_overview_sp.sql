-- =======================================================================================
-- MIGRATION: Tạo Stored Procedure công khai cho trang Ưu đãi Thành viên (/uu-dai)
-- Trả về 3 tập kết quả thật từ CoffeeShopDB (không dùng dữ liệu giả):
--   1. Danh sách Voucher đang hiệu lực (bao gồm 0 điểm công khai và đổi bằng Điểm Fiin)
--   2. Danh sách Quy tắc tích/đổi Điểm Fiin đang kích hoạt (dbo.LoyaltyRules)
--   3. Thống kê cộng đồng hội viên theo thời gian thực (dbo.Customers & dbo.Vouchers)
-- =======================================================================================
USE CoffeeShopDB;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PUBLIC_GetMembershipOverview
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Now DATETIME2 = GETDATE();
    DECLARE @Today DATE = CAST(@Now AS DATE);

    -- Result Set 1: Active public & point-redeemable vouchers
    SELECT
        v.VoucherId,
        v.VoucherCode,
        v.VoucherName,
        v.Description,
        v.DiscountType,
        v.DiscountValue,
        v.MaxDiscountAmount,
        v.MinOrderAmount,
        v.PointsCost,
        v.UsageLimit,
        v.UsedCount,
        v.StartAt,
        v.EndAt
    FROM dbo.Vouchers v
    WHERE v.IsActive = 1
      AND (v.StartAt IS NULL OR v.StartAt <= @Now)
      AND (v.EndAt   IS NULL OR v.EndAt   >= @Now)
      AND (v.UsageLimit IS NULL OR v.UsedCount < v.UsageLimit)
    ORDER BY
        CASE WHEN ISNULL(v.PointsCost, 0) = 0 THEN 0 ELSE 1 END ASC,
        ISNULL(v.PointsCost, 0) ASC,
        v.VoucherId ASC;

    -- Result Set 2: Active loyalty rules (earn / combo / holiday / redeem)
    SELECT
        r.RuleId,
        r.RuleCode,
        r.RuleName,
        r.RuleType,
        r.EarnAmountPerPoint,
        r.PointsPerStep,
        r.Multiplier,
        r.MinOrderAmount,
        r.RedeemValuePerPoint,
        r.StartDate,
        r.EndDate,
        r.IsDefault
    FROM dbo.LoyaltyRules r
    WHERE r.IsActive = 1
      AND (r.StartDate IS NULL OR r.StartDate <= @Today)
      AND (r.EndDate   IS NULL OR r.EndDate   >= @Today)
    ORDER BY
        CASE r.RuleType
            WHEN 'earn' THEN 1
            WHEN 'holiday' THEN 2
            WHEN 'combo' THEN 3
            WHEN 'redeem' THEN 4
            ELSE 5
        END ASC,
        r.IsDefault DESC,
        r.RuleId ASC;

    -- Result Set 3: Real-time Fiin Club community telemetry
    SELECT
        (SELECT COUNT(*) FROM dbo.Customers) AS TotalMembers,
        (SELECT COUNT(*) FROM dbo.Customers WHERE MembershipTier IN ('Gold', 'VIP')) AS EliteMembers,
        (SELECT COUNT(*)
         FROM dbo.Vouchers
         WHERE IsActive = 1
           AND (StartAt IS NULL OR StartAt <= @Now)
           AND (EndAt   IS NULL OR EndAt   >= @Now)) AS ActiveVouchers,
        (SELECT ISNULL(SUM(UsedCount), 0) FROM dbo.Vouchers) AS TotalVouchersUsed;
END;
GO
