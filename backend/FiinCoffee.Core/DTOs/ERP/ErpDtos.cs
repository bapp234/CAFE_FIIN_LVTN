namespace FiinCoffee.Core.DTOs.ERP;

public sealed record SaveVariantRecipeDto(
    int IngredientId,
    decimal Quantity);

public sealed record SaveProductVariantDto(
    int? VariantId,
    string SizeName,
    decimal BasePrice,
    decimal CurrentStock = 0,
    decimal ReorderLevel = 0,
    decimal AverageCost = 0,
    bool IsActive = true,
    List<SaveVariantRecipeDto>? Recipes = null);

public sealed record SaveProductRequest(
    int? ProductId,
    string ProductCode,
    string ProductName,
    int? CategoryId,
    decimal BasePrice,
    string? ImageUrl,
    bool IsActive,
    string Unit = "Ly",
    string? InventoryGroup = null,
    bool CanBeSold = true,
    bool CanBePurchased = false,
    bool TrackInventory = false,
    bool RequiresRecipe = true,
    string? ProductType = null,
    string? Description = null,
    bool ShowOnWeb = true,
    bool ShowOnPos = true,
    List<SaveProductVariantDto>? Variants = null);

public sealed record SaveCategoryRequest(
    int? CategoryId,
    string CategoryName,
    int DisplayOrder,
    bool IsActive);

public sealed record SaveIngredientRequest(
    int? IngredientId,
    string IngredientCode,
    string IngredientName,
    string ItemType,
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

public sealed record SaveRecipeRequest(
    int? RecipeId,
    int VariantId,
    int IngredientId,
    decimal Quantity);

public sealed record SaveBranchRequest(
    int? BranchId,
    string BranchCode,
    string BranchName,
    string Address,
    string? PhoneNumber,
    bool IsMainBranch,
    decimal? Latitude,
    decimal? Longitude,
    int AllowedRadiusMeters,
    bool IsActive);

public sealed record SaveBranchReorderRequest(
    int BranchId,
    int VariantId,
    decimal ReorderLevel);

public sealed record BranchTransferLineDto(
    int IngredientId,
    decimal RequestedQty);

public sealed record CreateBranchTransferRequestDto(
    int ToBranchId,
    string? Notes,
    List<BranchTransferLineDto> Items);

public sealed record SaveBranchSettingsRequest(
    int BranchId,
    bool IsDeliveryEnabled,
    decimal MaxRadiusKm,
    decimal BaseShippingFee,
    decimal FeePerKm,
    decimal FreeShipMinOrder,
    string? SupportedAreas,
    decimal? Latitude,
    decimal? Longitude,
    int AllowedRadiusMeters,
    bool IsActive);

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
    bool IsActive,
    string? TaxCode = null,
    string? BankName = null,
    string? BankAccountNo = null,
    string? BankAccountHolder = null);

public sealed record SaveSupplierItemRequest(
    int? SupplierItemId,
    string ItemName,
    string Unit,
    string? Notes = null,
    bool IsActive = true,
    int? VariantId = null);

public sealed record SavePoItemDto(
    int? VariantId,
    string? ItemName,
    string? Unit,
    decimal OrderedQty,
    decimal UnitPrice = 0,
    int? TaxRateId = null,
    string? Notes = null);

public sealed record SavePoRequest(
    int? PoId,
    string? PoCode,
    int SupplierId,
    string Status = "Draft",
    string PaymentStatus = "Unpaid",
    decimal TotalAmount = 0,
    decimal PaidAmount = 0,
    string? Notes = null,
    int? BranchId = null,
    DateTime? ExpectedDeliveryDate = null,
    string? DebitAccount = "152",
    string? CreditAccount = "331",
    List<SavePoItemDto>? Items = null);

public sealed record SendRfqRequest(int ExpireHours = 72);

public sealed record ApprovePoRequest(string Action = "Approve", string? Notes = null);

public sealed record ReceivePoItemDto(
    int PoItemId,
    decimal ReceivedQty,
    decimal? UnitPrice = null,
    int? TaxRateId = null);

public sealed record ReceivePoRequest(
    string? DeliveryPersonName,
    string? InvoiceSerial,
    string? InvoiceNumber,
    DateTime? InvoiceDate,
    string? InvoiceLookupCode,
    string? DebitAccount = "152",
    string? CreditAccount = "331",
    List<ReceivePoItemDto>? Items = null);

public sealed record RecordSupplierPaymentRequest(
    decimal Amount,
    string PaymentMethod,
    string? PaymentRefCode = null,
    string? ProofUrl = null,
    string? Notes = null);

public sealed record SubmitPublicQuoteItemDto(
    int PoItemId,
    decimal UnitPrice,
    int? TaxRateId = null,
    string? Notes = null,
    bool IsUnavailable = false,
    string? UnavailableReason = null);

public sealed record SubmitPublicQuoteRequest(
    string? SupplierQuoteCode,
    DateTime? ExpectedDeliveryDate,
    string? SupplierQuoteNote,
    string? BankName,
    string? BankAccountNo,
    string? BankAccountHolder,
    List<SubmitPublicQuoteItemDto> Items);

public sealed record ClassifyIncomingItemRequest(
    string AssignedKind,
    int? TargetVariantId = null,
    string? NewProductCode = null,
    int? CategoryId = null,
    decimal? SellPrice = null,
    decimal ReorderLevel = 10,
    string? StockUnit = null,
    decimal ConversionFactor = 1m);

public sealed record ToggleRetail1to1Request(
    bool CanBeSold,
    string? ProductName = null,
    int? CategoryId = null,
    decimal? SellPrice = null);

public sealed record AdjustCentralStockRequest(
    decimal ActualStock,
    string Reason);

public sealed record ApproveDisposalRequest(
    int ReviewId,
    string SituationType,
    string ManagerDecisionNotes);
