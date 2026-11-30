using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.ERP;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class ErpProductsRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), IErpProductsRepository
{
    public async Task<object> GetDashboardSummaryAsync(int? branchId, int year, int month)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_ERP_GetDashboardSummary",
            new { BranchId = branchId, Year = year, Month = month },
            commandType: CommandType.StoredProcedure);

        var stats = await multi.ReadFirstOrDefaultAsync();
        var lowStockItems = (await multi.ReadAsync()).ToList();
        var monthlyReports = (await multi.ReadAsync()).ToList();
        return new { stats, lowStockItems, monthlyReports };
    }

    public async Task<IReadOnlyList<dynamic>> GetProductsAsync(
        string? search, int? categoryId, bool? isActive, string? sortOrder, int offset, int limit)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync(
            "dbo.sp_ERP_GetProductList",
            new
            {
                Search = NormalizeSearch(search),
                CategoryId = categoryId,
                IsActive = isActive,
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<int> SaveProductAsync(SaveProductRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SaveProduct",
            new
            {
                request.ProductId,
                request.ProductCode,
                request.ProductName,
                request.CategoryId,
                request.BasePrice,
                request.ImageUrl,
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteProductAsync(int productId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_DeleteProduct",
            new { ProductId = productId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetCategoriesAsync(string? search, bool? isActive)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync(
            "dbo.sp_ERP_GetCategoryList",
            new { Search = NormalizeSearch(search), IsActive = isActive },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<int> SaveCategoryAsync(SaveCategoryRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_ERP_SaveCategory",
            new
            {
                request.CategoryId,
                request.CategoryName,
                request.DisplayOrder,
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteCategoryAsync(int categoryId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_DeleteCategory",
            new { CategoryId = categoryId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetProductsPoolAsync()
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync(
            "dbo.sp_ERP_GetProductsForCategoryModal",
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task AssignProductToCategoryAsync(int categoryId, int productId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_AssignProductToCategory",
            new { CategoryId = categoryId, ProductId = productId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task UnassignProductAsync(int productId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_ERP_RemoveProductFromCategory",
            new { ProductId = productId },
            commandType: CommandType.StoredProcedure);
    }
}
