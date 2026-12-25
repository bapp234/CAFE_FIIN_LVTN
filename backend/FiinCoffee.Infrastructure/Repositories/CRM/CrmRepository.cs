using System.Data;
using Dapper;
using FiinCoffee.Core.DTOs.CRM;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class CrmRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), ICrmRepository
{
    public async Task<object> GetCustomerFilterOptionsAsync()
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync("dbo.sp_CRM_GetCustomerFilterOptions", commandType: CommandType.StoredProcedure);
        var tiers = (await multi.ReadAsync()).ToList();
        var segments = (await multi.ReadAsync()).ToList();
        var joinOrders = (await multi.ReadAsync()).ToList();
        var provinces = (await multi.ReadAsync()).ToList();
        return new { tiers, segments, joinOrders, provinces };
    }

    public async Task<IReadOnlyList<dynamic>> GetCustomersAsync(
        string? search, string? tier, string? joinOrder, string? segment, string? provinceId, int offset, int limit)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetCustomers",
            new
            {
                Search = NormalizeSearch(search),
                Tier = NormalizeSearch(tier),
                JoinOrder = string.IsNullOrWhiteSpace(joinOrder) ? "newest" : joinOrder,
                Segment = NormalizeSearch(segment),
                ProvinceId = NormalizeSearch(provinceId),
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetPointTransactionsAsync(
        string? search, string? sortOrder, string? balanceFilter, int offset = 0, int limit = 100)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetPointTransactions",
            new
            {
                Search = NormalizeSearch(search),
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                BalanceFilter = NormalizeSearch(balanceFilter),
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetVoucherHistoryAsync(
        string? search, string? sortOrder, string? statusFilter, int offset = 0, int limit = 100)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetCustomerVouchers",
            new
            {
                Search = NormalizeSearch(search),
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                StatusFilter = NormalizeSearch(statusFilter),
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetAuditLogsAsync(
        string? search, string? sortOrder, string? actionFilter, int offset = 0, int limit = 100)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetCustomerAuditLogs",
            new
            {
                Search = NormalizeSearch(search),
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                ActionFilter = NormalizeSearch(actionFilter),
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<object> GetDashboardSummaryAsync(int year, int month)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync(
            "dbo.sp_CRM_GetDashboardSummary",
            new { Year = year, Month = month },
            commandType: CommandType.StoredProcedure);

        var kpi = await multi.ReadFirstOrDefaultAsync();
        var monthlyTrend = (await multi.ReadAsync()).ToList();
        var tierDistribution = (await multi.ReadAsync()).ToList();
        var channelDistribution = (await multi.ReadAsync()).ToList();
        return new { kpi, monthlyTrend, tierDistribution, channelDistribution };
    }

    public async Task<IReadOnlyList<dynamic>> GetOrdersAsync(
        string? search, string? orderType, string? orderStatus, string? paymentStatus, string? sortOrder, int offset, int limit)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetOrders",
            new
            {
                Search = NormalizeSearch(search),
                OrderType = NormalizeSearch(orderType),
                OrderStatus = NormalizeSearch(orderStatus),
                PaymentStatus = NormalizeSearch(paymentStatus),
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetAbandonedCartsAsync(string? search, string? sortOrder)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetAbandonedCarts",
            new { Search = NormalizeSearch(search), SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetReviewsAsync(
        string? search, int? rating, bool? isVisible, string? sortOrder, int offset, int limit)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_CRM_GetReviews",
            new
            {
                Search = NormalizeSearch(search),
                Rating = rating,
                IsVisible = isVisible,
                SortOrder = string.IsNullOrWhiteSpace(sortOrder) ? "newest" : sortOrder,
                Offset = Math.Max(0, offset),
                FetchCount = Math.Clamp(limit, 1, 200)
            },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task SaveReviewReplyAsync(SaveReviewReplyRequest request, int? userId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_CRM_SaveReviewReply",
            new { request.ReviewId, request.AdminReply, request.IsVisible, RepliedByUserId = userId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetLoyaltyRulesAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_CRM_GetLoyaltyRules", commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveLoyaltyRuleAsync(SaveLoyaltyRuleRequest request, int? userId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>(
            "dbo.sp_CRM_SaveLoyaltyRule",
            new
            {
                request.RuleId,
                request.RuleCode,
                request.RuleName,
                request.RuleType,
                request.EarnAmountPerPoint,
                request.PointsPerStep,
                request.Multiplier,
                request.MinOrderAmount,
                request.RedeemValuePerPoint,
                request.StartDate,
                request.EndDate,
                request.IsActive,
                UpdatedByUserId = userId
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteLoyaltyRuleAsync(int ruleId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CRM_DeleteLoyaltyRule", new { RuleId = ruleId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetVouchersAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_CRM_GetVouchers", commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<int> SaveVoucherAsync(SaveVoucherRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_CRM_SaveVoucher", request, commandType: CommandType.StoredProcedure);
    }

    public async Task DeleteVoucherAsync(int voucherId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CRM_DeleteVoucher", new { VoucherId = voucherId }, commandType: CommandType.StoredProcedure);
    }
}
