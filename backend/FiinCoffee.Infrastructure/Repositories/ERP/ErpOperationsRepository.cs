using System.Data;
using System.Text.Json;
using Dapper;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class ErpOperationsRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), IErpOperationsRepository
{
    public async Task<IReadOnlyList<dynamic>> GetCentralInventoryAsync(string? search, string? group, string? itemType = null)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetCentralInventory",
            new { Search = NormalizeSearch(search), Group = NormalizeSearch(group), ItemType = NormalizeSearch(itemType) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveIngredientAsync(SaveIngredientRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SaveIngredient",
            new
            {
                req.IngredientId,
                req.IngredientCode,
                req.IngredientName,
                ItemType = string.IsNullOrWhiteSpace(req.ItemType) ? "MATERIAL" : req.ItemType.Trim().ToUpperInvariant(),
                req.CategoryGroup,
                req.Unit,
                req.CurrentStock,
                req.ReorderLevel,
                req.AverageCost,
                req.IsActive,
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<bool> DeleteIngredientAsync(int ingredientId)
    {
        using var conn = CreateConnection();
        var row = await conn.QueryFirstOrDefaultAsync<dynamic>(
            "dbo.sp_ERP_DeleteIngredient",
            new { IngredientId = ingredientId },
            commandType: CommandType.StoredProcedure);
        return row is not null && Convert.ToBoolean(row.SoftDeleted ?? false);
    }

    public async Task<dynamic> ToggleRetail1to1Async(int variantId, ToggleRetail1to1Request req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_ToggleRetail1to1",
            new { VariantId = variantId, req.CanBeSold, req.ProductName, req.CategoryId, req.SellPrice },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> AdjustCentralStockAsync(int variantId, AdjustCentralStockRequest req, int? userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_AdjustCentralStock",
            new { VariantId = variantId, req.ActualStock, req.Reason, CreatedBy = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetTransfersAsync(int? branchId, string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetStockTransfers",
            new { BranchId = branchId, Status = NormalizeSearch(status) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<object?> GetTransferDetailAsync(int transferId)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_ERP_GetStockTransferDetail",
            new { TransferId = transferId },
            commandType: CommandType.StoredProcedure);
        var transfer = await multi.ReadFirstOrDefaultAsync();
        if (transfer is null) return null;
        var items = (await multi.ReadAsync()).AsList();
        return new { transfer, items };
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

    public async Task ConfirmTransferReceivedAsync(int transferId, int? userId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_ERP_ConfirmTransferReceived", new { TransferId = transferId, UserId = userId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetBranchesAsync(string? search, bool? isActive)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetBranches",
            new { Search = NormalizeSearch(search), IsActive = isActive },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveBranchAsync(SaveBranchRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SaveBranch",
            req,
            commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteBranchAsync(int branchId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_DeleteBranch",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetBranchInventoryAsync(int branchId, string? search)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetBranchInventory",
            new { BranchId = branchId, Search = NormalizeSearch(search) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task SaveBranchReorderLevelAsync(SaveBranchReorderRequest req)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_SaveBranchReorderLevel",
            req,
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> CreateBranchTransferRequestAsync(CreateBranchTransferRequestDto req, int? createdBy)
    {
        using var conn = CreateConnection();
        var itemsJson = JsonSerializer.Serialize(
            req.Items.Select(x => new { ingredientId = x.IngredientId, requestedQty = x.RequestedQty }));
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_CreateBranchTransferRequest",
            new { req.ToBranchId, req.Notes, CreatedBy = createdBy, ItemsJson = itemsJson },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic?> GetBranchSettingsAsync(int branchId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync(
            "dbo.sp_ERP_GetBranchSettings",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task SaveBranchSettingsAsync(SaveBranchSettingsRequest req)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_SaveBranchSettings",
            req,
            commandType: CommandType.StoredProcedure);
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

    public async Task<IReadOnlyList<dynamic>> GetVariantsAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            @"SELECT pv.VariantId, p.ProductId, p.ProductCode, p.ProductName, pv.SizeName, p.Unit,
                     p.CanBeSold, p.CanBePurchased, p.TrackInventory, pv.AverageCost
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

    private static readonly JsonSerializerOptions CamelJson = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public async Task<IReadOnlyList<dynamic>> GetTaxRatesAsync(DateTime? asOfDate = null)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetTaxRates",
            new { AsOfDate = asOfDate },
            commandType: CommandType.StoredProcedure)).AsList();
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

    public async Task<IReadOnlyList<dynamic>> GetSupplierItemsAsync(int supplierId, bool includeInactive = true)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetSupplierItems",
            new { SupplierId = supplierId, IncludeInactive = includeInactive },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveSupplierItemAsync(int supplierId, SaveSupplierItemRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SaveSupplierItem",
            new
            {
                req.SupplierItemId,
                SupplierId = supplierId,
                req.ItemName,
                req.Unit,
                req.Notes,
                req.IsActive,
                req.VariantId
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetPurchaseOrdersAsync(string? search, string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetPurchaseOrders",
            new { Search = NormalizeSearch(search), Status = NormalizeSearch(status) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<object?> GetPurchaseOrderDetailAsync(int poId)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_ERP_GetPurchaseOrderDetail",
            new { PoId = poId },
            commandType: CommandType.StoredProcedure);
        var header = await multi.ReadFirstOrDefaultAsync();
        if (header is null) return null;
        var items = (await multi.ReadAsync()).AsList();
        var payments = (await multi.ReadAsync()).AsList();
        return new { header, items, payments };
    }

    public async Task<int> SavePurchaseOrderAsync(SavePoRequest req, int? createdBy)
    {
        using var conn = CreateConnection();
        var itemsJson = req.Items is { Count: > 0 } ? JsonSerializer.Serialize(req.Items, CamelJson) : null;
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SavePurchaseOrder",
            new
            {
                req.PoId,
                req.PoCode,
                req.SupplierId,
                req.BranchId,
                req.Status,
                req.PaymentStatus,
                req.TotalAmount,
                req.PaidAmount,
                req.Notes,
                req.ExpectedDeliveryDate,
                req.DebitAccount,
                req.CreditAccount,
                ItemsJson = itemsJson,
                CreatedBy = createdBy
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> SendPurchaseRfqAsync(int poId, string quoteToken, int expireHours)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_SendPurchaseRfq",
            new { PoId = poId, QuoteToken = quoteToken, ExpireHours = expireHours },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> ApprovePurchaseOrderAsync(int poId, ApprovePoRequest req)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_ApprovePurchaseOrder",
            new { PoId = poId, req.Action, req.Notes },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> ReceivePurchaseOrderAsync(int poId, ReceivePoRequest req, int? userId)
    {
        using var conn = CreateConnection();
        var itemsJson = req.Items is { Count: > 0 } ? JsonSerializer.Serialize(req.Items, CamelJson) : null;
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_ReceivePurchaseOrder",
            new
            {
                PoId = poId,
                req.DeliveryPersonName,
                req.InvoiceSerial,
                req.InvoiceNumber,
                req.InvoiceDate,
                req.InvoiceLookupCode,
                req.DebitAccount,
                req.CreditAccount,
                ItemsJson = itemsJson,
                ReceivedByUserId = userId
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> RecordSupplierPaymentAsync(int poId, RecordSupplierPaymentRequest req, int? userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_RecordSupplierPayment",
            new { PoId = poId, req.Amount, req.PaymentMethod, req.PaymentRefCode, req.ProofUrl, req.Notes, CreatedBy = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<object> GetPublicSupplierQuoteAsync(string quoteToken)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_PUBLIC_GetSupplierQuoteByToken",
            new { QuoteToken = quoteToken },
            commandType: CommandType.StoredProcedure);
        var header = await multi.ReadFirstAsync();
        var items = (await multi.ReadAsync()).AsList();
        var taxRates = (await multi.ReadAsync()).AsList();
        return new { header, items, taxRates };
    }

    public async Task<dynamic> SubmitPublicSupplierQuoteAsync(string quoteToken, SubmitPublicQuoteRequest req)
    {
        using var conn = CreateConnection();
        var itemsJson = JsonSerializer.Serialize(req.Items, CamelJson);
        return await conn.QueryFirstAsync(
            "dbo.sp_PUBLIC_SubmitSupplierQuote",
            new
            {
                QuoteToken = quoteToken,
                req.SupplierQuoteCode,
                req.ExpectedDeliveryDate,
                req.SupplierQuoteNote,
                req.BankName,
                req.BankAccountNo,
                req.BankAccountHolder,
                ItemsJson = itemsJson
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetIncomingStockQueueAsync(string? status)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetIncomingStockQueue",
            new { Status = NormalizeSearch(status) },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<dynamic> ClassifyAndStockIncomingItemAsync(int queueId, ClassifyIncomingItemRequest req, int? userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_ERP_ClassifyAndStockIncomingItem",
            new
            {
                QueueId = queueId,
                req.AssignedKind,
                req.TargetVariantId,
                req.NewProductCode,
                req.CategoryId,
                req.SellPrice,
                req.ReorderLevel,
                ClassifiedBy = userId,
                req.StockUnit,
                ConversionFactor = req.ConversionFactor <= 0 ? 1m : req.ConversionFactor
            },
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

    public async Task<IReadOnlyList<dynamic>> GetRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null, int? cursorYm = null, int pageSize = 12)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetRevenueReport",
            new
            {
                Year = year,
                BranchId = branchId,
                Channel = NormalizeSearch(channel),
                FromDate = fromDate,
                ToDate = toDate,
                CursorYm = cursorYm,
                PageSize = Math.Clamp(pageSize, 1, 120)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetProfitLossReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null, int? cursorYm = null, int pageSize = 12)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetProfitLossReport",
            new
            {
                Year = year,
                BranchId = branchId,
                Channel = NormalizeSearch(channel),
                FromDate = fromDate,
                ToDate = toDate,
                CursorYm = cursorYm,
                PageSize = Math.Clamp(pageSize, 1, 120)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetProductRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetProductRevenueReport",
            new { Year = year, BranchId = branchId, Channel = NormalizeSearch(channel), FromDate = fromDate, ToDate = toDate },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetBranchRevenueReportAsync(int? year, int? branchId = null, string? channel = null, DateTime? fromDate = null, DateTime? toDate = null)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_ERP_GetBranchRevenueReport",
            new { Year = year, BranchId = branchId, Channel = NormalizeSearch(channel), FromDate = fromDate, ToDate = toDate },
            commandType: CommandType.StoredProcedure)).AsList();
    }
}
