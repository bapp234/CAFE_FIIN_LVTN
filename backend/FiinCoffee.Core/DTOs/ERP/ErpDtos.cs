namespace FiinCoffee.Core.DTOs.ERP;

public sealed record SaveProductRequest(
    int? ProductId,
    string ProductCode,
    string ProductName,
    int? CategoryId,
    decimal BasePrice,
    string? ImageUrl,
    bool IsActive);

public sealed record SaveCategoryRequest(
    int? CategoryId,
    string CategoryName,
    int DisplayOrder,
    bool IsActive);

public sealed record SaveIngredientRequest(
    int? IngredientId,
    string IngredientCode,
    string IngredientName,
    string CategoryGroup,
    string Unit,
    decimal CurrentStock,
    decimal ReorderLevel,
    decimal AverageCost,
    bool IsActive);

public sealed record SavePeriodicRuleRequest(
    int? RuleId,
    int BranchId,
    int IngredientId,
    string SupplyCycle,
    decimal DefaultQty,
    DateTime NextSupplyDate,
    bool IsActive);

public sealed record CreateExtraRequestDto(
    int ToBranchId,
    int IngredientId,
    decimal RequestedQty,
    string? Notes);

public sealed record SaveRecipeRequest(
    int? RecipeId,
    int VariantId,
    int IngredientId,
    decimal Quantity);

public sealed record SaveDeliverySettingsRequest(
    int BranchId,
    bool IsDeliveryEnabled,
    decimal MaxRadiusKm,
    decimal BaseShippingFee,
    decimal FeePerKm,
    decimal FreeShipMinOrder,
    string? SupportedAreas);

public sealed record SaveSupplierRequest(
    int? SupplierId,
    string SupplierCode,
    string SupplierName,
    string? CategoryGroup,
    string? ContactPerson,
    string? Phone,
    string? Email,
    string? Address,
    decimal CurrentDebt,
    bool IsActive);

public sealed record SavePoRequest(
    int? PoId,
    string PoCode,
    int SupplierId,
    string Status,
    string PaymentStatus,
    decimal TotalAmount,
    decimal PaidAmount,
    string? Notes);

public sealed record ApproveDisposalRequest(
    int ReviewId,
    string SituationType,
    string ManagerDecisionNotes);
