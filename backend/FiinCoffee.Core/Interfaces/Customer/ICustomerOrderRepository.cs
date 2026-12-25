namespace FiinCoffee.Core.Interfaces;

public interface ICustomerOrderRepository
{
    Task<object> GetPublicMenuAsync();
    Task<object> GetPublicMembershipOverviewAsync();
    Task<IReadOnlyList<dynamic>> GetCartAsync(int userId);
    Task AddToCartAsync(int userId, int variantId, int quantity, string? notes);
    Task RemoveCartItemAsync(int userId, int cartItemId);
    Task UpdateCartQuantityAsync(int userId, int cartItemId, int quantity);
    Task<object> GetVoucherWalletAsync(int userId);
    Task<int> RedeemVoucherAsync(int userId, int voucherId);
    Task<dynamic?> PlaceOrderAsync(int userId, string orderType, int? customerVoucherId, int? branchId);
    Task<dynamic?> PayOrderAsync(int userId, int orderId, string paymentMethod, string? referenceCode);
    Task<IReadOnlyList<dynamic>> GetMyOrdersAsync(int userId);
    Task CancelOrReturnOrderAsync(int userId, int orderId, string reason);
    Task<CustomerOrderPaymentTargetDto?> GetOrderForPaymentAsync(int userId, int orderId);
    Task<VnPayIpnResultDto> ConfirmVnPayIpnAsync(string orderCode, decimal amountVnd, string vnpTransactionNo, string? vnpBankCode, string? vnpPayDate);
    Task<dynamic> ConfirmOrderReceivedAsync(int userId, int orderId);
}

public sealed record CustomerOrderPaymentTargetDto(
    int OrderId,
    string OrderCode,
    decimal TotalAmount,
    string OrderStatus,
    string PaymentStatus);

public sealed record VnPayIpnResultDto(string RspCode, string Message);

public interface ILocationRepository
{
    Task<IReadOnlyList<dynamic>> GetProvincesAsync();
    Task<IReadOnlyList<dynamic>> GetWardsByProvinceAsync(string provinceId);
    Task SaveDefaultAddressAsync(int userId, string receiverName, string receiverPhone, string provinceId, string wardId, string streetAddress);
}
