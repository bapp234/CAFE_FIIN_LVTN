using FiinCoffee.Core.DTOs.ERP;

namespace FiinCoffee.Core.Interfaces;

public interface IErpProductsRepository
{
    Task<object> GetDashboardSummaryAsync(int? branchId, int year, int month);
    Task<IReadOnlyList<dynamic>> GetProductsAsync(string? search, int? categoryId, bool? isActive, string? sortOrder, int offset, int limit);
    Task<object?> GetProductDetailAsync(int productId);
    Task<IReadOnlyList<dynamic>> GetComboCandidateVariantsAsync();
    Task<int> SaveProductAsync(SaveProductRequest request);
    Task DeleteProductAsync(int productId);
    Task<IReadOnlyList<dynamic>> GetCategoriesAsync(string? search, bool? isActive);
    Task<int> SaveCategoryAsync(SaveCategoryRequest request);
    Task DeleteCategoryAsync(int categoryId);
    Task<IReadOnlyList<dynamic>> GetProductsPoolAsync();
    Task AssignProductToCategoryAsync(int categoryId, int productId);
    Task UnassignProductAsync(int productId);
}

public interface IErpOperationsRepository
{
    Task<IReadOnlyList<dynamic>> GetCentralInventoryAsync(string? search, string? group, string? itemType = null);
    Task<int> SaveIngredientAsync(SaveIngredientRequest req);
    Task<bool> DeleteIngredientAsync(int ingredientId);
    Task<dynamic> ToggleRetail1to1Async(int variantId, ToggleRetail1to1Request req);
    Task<dynamic> AdjustCentralStockAsync(int variantId, AdjustCentralStockRequest req, int? userId);
    Task<IReadOnlyList<dynamic>> GetTransfersAsync(int? branchId, string? status);
    Task<object?> GetTransferDetailAsync(int transferId);
    Task ApproveTransferAsync(int transferId, int? approvedBy);
    Task RejectTransferAsync(int transferId);
    Task ConfirmTransferReceivedAsync(int transferId, int? userId);
    Task<IReadOnlyList<dynamic>> GetBranchesAsync(string? search, bool? isActive);
    Task<int> SaveBranchAsync(SaveBranchRequest req);
    Task DeleteBranchAsync(int branchId);
    Task<IReadOnlyList<dynamic>> GetBranchInventoryAsync(int branchId, string? search);
    Task SaveBranchReorderLevelAsync(SaveBranchReorderRequest req);
    Task<dynamic> CreateBranchTransferRequestAsync(CreateBranchTransferRequestDto req, int? createdBy);
    Task<dynamic?> GetBranchSettingsAsync(int branchId);
    Task SaveBranchSettingsAsync(SaveBranchSettingsRequest req);
    Task<IReadOnlyList<dynamic>> GetPeriodicRulesAsync();
    Task<int> SavePeriodicRuleAsync(SavePeriodicRuleRequest req);
    Task<IReadOnlyList<dynamic>> GetInventoryTransactionsAsync(int? branchId, string? txType);
    Task<IReadOnlyList<dynamic>> GetVariantsAsync();
    Task<IReadOnlyList<dynamic>> GetRecipesAsync(string? search);
    Task<int> SaveRecipeAsync(SaveRecipeRequest req);
    Task DeleteRecipeAsync(int recipeId);
    Task<IReadOnlyList<dynamic>> GetTaxRatesAsync(DateTime? asOfDate = null);
    Task<IReadOnlyList<dynamic>> GetSuppliersAsync(string? search);
    Task<int> SaveSupplierAsync(SaveSupplierRequest req);
    Task DeleteSupplierAsync(int supplierId);
    Task<IReadOnlyList<dynamic>> GetSupplierItemsAsync(int supplierId, bool includeInactive = true);
    Task<int> SaveSupplierItemAsync(int supplierId, SaveSupplierItemRequest req);
    Task<IReadOnlyList<dynamic>> GetPurchaseOrdersAsync(string? search, string? status);
    Task<object?> GetPurchaseOrderDetailAsync(int poId);
    Task<int> SavePurchaseOrderAsync(SavePoRequest req, int? createdBy);
    Task<dynamic> SendPurchaseRfqAsync(int poId, string quoteToken, int expireHours);
    Task<dynamic> ApprovePurchaseOrderAsync(int poId, ApprovePoRequest req);
    Task<dynamic> ReceivePurchaseOrderAsync(int poId, ReceivePoRequest req, int? userId);
    Task<dynamic> RecordSupplierPaymentAsync(int poId, RecordSupplierPaymentRequest req, int? userId);
    Task<object> GetPublicSupplierQuoteAsync(string quoteToken);
    Task<dynamic> SubmitPublicSupplierQuoteAsync(string quoteToken, SubmitPublicQuoteRequest req);
    Task<IReadOnlyList<dynamic>> GetIncomingStockQueueAsync(string? status);
    Task<dynamic> ClassifyAndStockIncomingItemAsync(int queueId, ClassifyIncomingItemRequest req, int? userId);
    Task<IReadOnlyList<dynamic>> GetLiveOrdersAsync(string? search, string? orderStatus);
    Task AdvanceOrderStatusAsync(int orderId, string nextStatus);
    Task<IReadOnlyList<dynamic>> GetOrderHistoryAsync(string? search, string? orderStatus, string? sortOrder, int offset, int limit);
    Task<IReadOnlyList<dynamic>> GetDisposalReviewsAsync(string? status);
    Task ApproveDisposalReviewAsync(ApproveDisposalRequest req, int? reviewedBy);
    Task<IReadOnlyList<dynamic>> GetRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null, int? cursorYm = null, int pageSize = 12);
    Task<IReadOnlyList<dynamic>> GetProfitLossReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null, int? cursorYm = null, int pageSize = 12);
    Task<IReadOnlyList<dynamic>> GetProductRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null);
    Task<IReadOnlyList<dynamic>> GetBranchRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null);
}
