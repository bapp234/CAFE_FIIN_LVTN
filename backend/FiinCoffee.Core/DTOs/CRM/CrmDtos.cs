namespace FiinCoffee.Core.DTOs.CRM;

public sealed record SaveReviewReplyRequest(
    int ReviewId,
    string? AdminReply,
    bool IsVisible);

public sealed record SaveLoyaltyRuleRequest(
    int? RuleId,
    string RuleCode,
    string RuleName,
    string RuleType,
    decimal EarnAmountPerPoint,
    int PointsPerStep,
    decimal Multiplier,
    decimal MinOrderAmount,
    decimal RedeemValuePerPoint,
    DateTime? StartDate,
    DateTime? EndDate,
    bool IsActive);

public sealed record SaveVoucherRequest(
    int? VoucherId,
    string VoucherCode,
    string VoucherName,
    string DiscountType,
    decimal DiscountValue,
    decimal? MaxDiscountAmount,
    decimal MinOrderAmount,
    int PointsCost,
    int? UsageLimit,
    DateTime StartAt,
    DateTime EndAt,
    bool IsActive);
