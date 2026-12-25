using FiinCoffee.Core.DTOs.CRM;

namespace FiinCoffee.Core.Interfaces;

public interface ICrmRepository
{
    Task<object> GetCustomerFilterOptionsAsync();
    Task<IReadOnlyList<dynamic>> GetCustomersAsync(string? search, string? tier, string? joinOrder, string? segment, string? provinceId, int offset, int limit);
    Task<IReadOnlyList<dynamic>> GetPointTransactionsAsync(string? search, string? sortOrder, string? balanceFilter, int offset = 0, int limit = 100);
    Task<IReadOnlyList<dynamic>> GetVoucherHistoryAsync(string? search, string? sortOrder, string? statusFilter, int offset = 0, int limit = 100);
    Task<IReadOnlyList<dynamic>> GetAuditLogsAsync(string? search, string? sortOrder, string? actionFilter, int offset = 0, int limit = 100);
    Task<object> GetDashboardSummaryAsync(int year, int month);
    Task<IReadOnlyList<dynamic>> GetOrdersAsync(string? search, string? orderType, string? orderStatus, string? paymentStatus, string? sortOrder, int offset, int limit);
    Task<IReadOnlyList<dynamic>> GetAbandonedCartsAsync(string? search, string? sortOrder);
    Task<IReadOnlyList<dynamic>> GetReviewsAsync(string? search, int? rating, bool? isVisible, string? sortOrder, int offset, int limit);
    Task SaveReviewReplyAsync(SaveReviewReplyRequest request, int? userId);
    Task<IReadOnlyList<dynamic>> GetLoyaltyRulesAsync();
    Task<int> SaveLoyaltyRuleAsync(SaveLoyaltyRuleRequest request, int? userId);
    Task DeleteLoyaltyRuleAsync(int ruleId);
    Task<IReadOnlyList<dynamic>> GetVouchersAsync();
    Task<int> SaveVoucherAsync(SaveVoucherRequest request);
    Task DeleteVoucherAsync(int voucherId);
}
