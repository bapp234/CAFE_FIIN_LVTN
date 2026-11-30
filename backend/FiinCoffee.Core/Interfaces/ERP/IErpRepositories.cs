using FiinCoffee.Core.DTOs.ERP;

namespace FiinCoffee.Core.Interfaces;

public interface IErpProductsRepository
{
    Task<object> GetDashboardSummaryAsync(int? branchId, int year, int month);
    Task<IReadOnlyList<dynamic>> GetProductsAsync(string? search, int? categoryId, bool? isActive, string? sortOrder, int offset, int limit);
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
    Task<IReadOnlyList<dynamic>> GetCentralInventoryAsync(string? search, string? group);
    Task<int> SaveIngredientAsync(SaveIngredientRequest req);
    Task<IReadOnlyList<dynamic>> GetTransfersAsync(int? branchId, string? status);
    Task ApproveTransferAsync(int transferId, int? approvedBy);
    Task RejectTransferAsync(int transferId);
    Task<IReadOnlyList<dynamic>> GetPeriodicRulesAsync();
    Task<int> SavePeriodicRuleAsync(SavePeriodicRuleRequest req);
    Task<IReadOnlyList<dynamic>> GetInventoryTransactionsAsync(int? branchId, string? txType);
    Task<IReadOnlyList<dynamic>> GetBranchInventoryAsync(int branchId, string? search);
    Task<int> CreateExtraTransferRequestAsync(CreateExtraRequestDto req, int? createdBy);
    Task ConfirmTransferReceivedAsync(int transferId, int? userId);
    Task<IReadOnlyList<dynamic>> GetVariantsAsync();
    Task<IReadOnlyList<dynamic>> GetRecipesAsync(string? search);
    Task<int> SaveRecipeAsync(SaveRecipeRequest req);
    Task DeleteRecipeAsync(int recipeId);
    Task<IReadOnlyList<dynamic>> GetBranchDeliverySettingsAsync(int? branchId);
    Task SaveBranchDeliverySettingsAsync(SaveDeliverySettingsRequest req);
    Task<IReadOnlyList<dynamic>> GetSuppliersAsync(string? search);
    Task<int> SaveSupplierAsync(SaveSupplierRequest req);
    Task DeleteSupplierAsync(int supplierId);
    Task<IReadOnlyList<dynamic>> GetPurchaseOrdersAsync(string? search, string? status);
    Task<int> SavePurchaseOrderAsync(SavePoRequest req, int? createdBy);
    Task<IReadOnlyList<dynamic>> GetLiveOrdersAsync(string? search, string? orderStatus);
    Task AdvanceOrderStatusAsync(int orderId, string nextStatus);
    Task<IReadOnlyList<dynamic>> GetOrderHistoryAsync(string? search, string? orderStatus, string? sortOrder, int offset, int limit);
    Task<IReadOnlyList<dynamic>> GetDisposalReviewsAsync(string? status);
    Task ApproveDisposalReviewAsync(ApproveDisposalRequest req, int? reviewedBy);
    Task<IReadOnlyList<dynamic>> GetRevenueReportAsync(int? year);
    Task<IReadOnlyList<dynamic>> GetProductRevenueReportAsync(int? year);
}
