using System.Data;
using Dapper;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class CustomerOrderRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), ICustomerOrderRepository
{
    public async Task<object> GetPublicMenuAsync()
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync("dbo.sp_PUBLIC_GetMenu", commandType: CommandType.StoredProcedure);
        var categories = (await multi.ReadAsync()).ToList();
        var products = (await multi.ReadAsync()).ToList();
        var variants = (await multi.ReadAsync()).ToList();
        var toppings = (await multi.ReadAsync()).ToList();
        return new { categories, products, variants, toppings };
    }

    public async Task<object> GetPublicMembershipOverviewAsync()
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync("dbo.sp_PUBLIC_GetMembershipOverview", commandType: CommandType.StoredProcedure);
        var vouchers = (await multi.ReadAsync()).ToList();
        var rules = (await multi.ReadAsync()).ToList();
        var stats = await multi.ReadFirstOrDefaultAsync();
        return new { vouchers, rules, stats };
    }

    public async Task<IReadOnlyList<dynamic>> GetCartAsync(int userId)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_CUST_GetCart", new { UserId = userId }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task AddToCartAsync(int userId, int variantId, int quantity, string? notes)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CUST_AddToCart", new { UserId = userId, VariantId = variantId, Quantity = quantity, Notes = notes }, commandType: CommandType.StoredProcedure);
    }

    public async Task RemoveCartItemAsync(int userId, int cartItemId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CUST_RemoveCartItem", new { UserId = userId, CartItemId = cartItemId }, commandType: CommandType.StoredProcedure);
    }

    public async Task UpdateCartQuantityAsync(int userId, int cartItemId, int quantity)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CUST_UpdateCartItemQuantity", new { UserId = userId, CartItemId = cartItemId, Quantity = quantity }, commandType: CommandType.StoredProcedure);
    }

    public async Task<object> GetVoucherWalletAsync(int userId)
    {
        using var conn = CreateConnection();
        using var multi = await conn.QueryMultipleAsync("dbo.sp_CUST_GetVoucherWallet", new { UserId = userId }, commandType: CommandType.StoredProcedure);
        var myVouchers = (await multi.ReadAsync()).ToList();
        var availableVouchers = (await multi.ReadAsync()).ToList();
        return new { myVouchers, availableVouchers };
    }

    public async Task<int> RedeemVoucherAsync(int userId, int voucherId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<int>("dbo.sp_CUST_RedeemVoucher", new { UserId = userId, VoucherId = voucherId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic?> PlaceOrderAsync(int userId, string orderType, int? customerVoucherId, int? branchId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync("dbo.sp_CUST_PlaceOrder", new { UserId = userId, OrderType = orderType, CustomerVoucherId = customerVoucherId, BranchId = branchId }, commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic?> PayOrderAsync(int userId, int orderId, string paymentMethod, string? referenceCode)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync("dbo.sp_CUST_PayOrder", new { UserId = userId, OrderId = orderId, PaymentMethod = paymentMethod, ReferenceCode = referenceCode }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetMyOrdersAsync(int userId)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_CUST_GetMyOrders", new { UserId = userId }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task CancelOrReturnOrderAsync(int userId, int orderId, string reason)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync("dbo.sp_CUST_CancelOrReturnOrder", new { UserId = userId, OrderId = orderId, Reason = reason }, commandType: CommandType.StoredProcedure);
    }

    public async Task<CustomerOrderPaymentTargetDto?> GetOrderForPaymentAsync(int userId, int orderId)
    {
        using var conn = CreateConnection();
        const string sql = """
            SELECT TOP 1 o.OrderId, o.OrderCode, o.TotalAmount, o.OrderStatus, o.PaymentStatus
            FROM dbo.Orders o
            INNER JOIN dbo.Customers c ON c.CustomerId = o.CustomerId
            WHERE c.UserId = @UserId AND o.OrderId = @OrderId;
            """;
        return await conn.QueryFirstOrDefaultAsync<CustomerOrderPaymentTargetDto>(sql, new { UserId = userId, OrderId = orderId });
    }

    public async Task<VnPayIpnResultDto> ConfirmVnPayIpnAsync(
        string orderCode,
        decimal amountVnd,
        string vnpTransactionNo,
        string? vnpBankCode,
        string? vnpPayDate)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync<VnPayIpnResultDto>(
            "dbo.sp_PAYMENT_ConfirmVnPayIpn",
            new
            {
                OrderCode = orderCode,
                AmountVnd = amountVnd,
                VnpTransactionNo = vnpTransactionNo,
                VnpBankCode = vnpBankCode,
                VnpPayDate = vnpPayDate,
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<dynamic> ConfirmOrderReceivedAsync(int userId, int orderId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_CUST_ConfirmReceivedOrder",
            new { UserId = userId, OrderId = orderId },
            commandType: CommandType.StoredProcedure);
    }
}

public sealed class LocationRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), ILocationRepository
{
    public async Task<IReadOnlyList<dynamic>> GetProvincesAsync()
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ADDR_GetProvinces", commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<IReadOnlyList<dynamic>> GetWardsByProvinceAsync(string provinceId)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync("dbo.sp_ADDR_GetWardsByProvince", new { ProvinceId = provinceId }, commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task SaveDefaultAddressAsync(int userId, string receiverName, string receiverPhone, string provinceId, string wardId, string streetAddress)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_CUST_SaveDefaultAddress",
            new
            {
                UserId = userId,
                ReceiverName = receiverName,
                ReceiverPhone = receiverPhone,
                ProvinceId = provinceId,
                WardId = wardId,
                StreetAddress = streetAddress
            },
            commandType: CommandType.StoredProcedure);
    }
}
