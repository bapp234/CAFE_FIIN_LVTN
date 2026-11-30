using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class ErpOperationsRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), IErpOperationsRepository
{
    public async Task<IReadOnlyList<dynamic>> GetCentralInventoryAsync(string? search, string? group)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetCentralInventory",
            new { Search = NormalizeSearch(search), Group = NormalizeSearch(group) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveIngredientAsync(SaveIngredientRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_ERP_SaveIngredient", req, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetTransfersAsync(int? branchId, string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetStockTransfers",
            new { BranchId = branchId, Status = NormalizeSearch(status) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task ApproveTransferAsync(int transferId, int? approvedBy)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_ApproveTransfer", new { TransferId = transferId, ApprovedBy = approvedBy }, commandType: CommandType.StoredProcedure);
    }

    public async Task RejectTransferAsync(int transferId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_RejectTransfer", new { TransferId = transferId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetPeriodicRulesAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetPeriodicRules", commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SavePeriodicRuleAsync(SavePeriodicRuleRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_ERP_SavePeriodicRule", req, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetInventoryTransactionsAsync(int? branchId, string? txType)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetInventoryTransactions",
            new { BranchId = branchId, TxType = NormalizeSearch(txType) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetBranchInventoryAsync(int branchId, string? search)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetBranchInventory",
            new { BranchId = branchId, Search = NormalizeSearch(search) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> CreateExtraTransferRequestAsync(CreateExtraRequestDto req, int? createdBy)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_CreateExtraTransferRequest",
            new { req.ToBranchId, req.IngredientId, req.RequestedQty, req.Notes, CreatedBy = createdBy },
            commandType: CommandType.StoredProcedure);
    }

    public async Task ConfirmTransferReceivedAsync(int transferId, int? userId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_ConfirmTransferReceived", new { TransferId = transferId, UserId = userId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetVariantsAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            @"SELECT pv.VariantId, p.ProductCode, p.ProductName, pv.SizeName
              FROM dbo.ProductVariants pv
              JOIN dbo.Products p ON p.ProductId = pv.ProductId
              WHERE pv.IsActive = 1 AND p.IsActive = 1
              ORDER BY p.ProductName, pv.SizeName")).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetRecipesAsync(string? search)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetProductRecipes",
            new { Search = NormalizeSearch(search) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveRecipeAsync(SaveRecipeRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_ERP_SaveProductRecipe", req, commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteRecipeAsync(int recipeId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_DeleteProductRecipe", new { RecipeId = recipeId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetBranchDeliverySettingsAsync(int? branchId)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetBranchDeliverySettings", new { BranchId = branchId }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task SaveBranchDeliverySettingsAsync(SaveDeliverySettingsRequest req)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_SaveBranchDeliverySettings", req, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetSuppliersAsync(string? search)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetSuppliers", new { Search = NormalizeSearch(search) }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveSupplierAsync(SaveSupplierRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_ERP_SaveSupplier", req, commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteSupplierAsync(int supplierId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_DeleteSupplier", new { SupplierId = supplierId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetPurchaseOrdersAsync(string? search, string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetPurchaseOrders",
            new { Search = NormalizeSearch(search), Status = NormalizeSearch(status) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SavePurchaseOrderAsync(SavePoRequest req, int? createdBy)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SavePurchaseOrder",
            new { req.PoId, req.PoCode, req.SupplierId, req.Status, req.PaymentStatus, req.TotalAmount, req.PaidAmount, req.Notes, CreatedBy = createdBy },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetLiveOrdersAsync(string? search, string? orderStatus)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetLiveOrders",
            new { Search = NormalizeSearch(search), OrderStatus = NormalizeSearch(orderStatus) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task AdvanceOrderStatusAsync(int orderId, string nextStatus)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_SimulatePosAdvanceStatus", new { OrderId = orderId, NextStatus = nextStatus }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetOrderHistoryAsync(
        string? search, string? orderStatus, string? sortOrder, int offset, int limit)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetOrderHistory",
            new
            {
                Search = NormalizeSearch(search),
                OrderStatus = NormalizeSearch(orderStatus),
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetDisposalReviewsAsync(string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetDisposalReviews", new { Status = NormalizeSearch(status) }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task ApproveDisposalReviewAsync(ApproveDisposalRequest req, int? reviewedBy)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_ApproveDisposalReview",
            new { req.ReviewId, req.SituationType, req.ManagerDecisionNotes, ReviewedBy = reviewedBy },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetRevenueReportAsync(int? year)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetRevenueReport", new { Year = year }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetProductRevenueReportAsync(int? year)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ERP_GetProductRevenueReport", new { Year = year }, commandType: CommandType.StoredProcedure)).AsList();
    }
}
