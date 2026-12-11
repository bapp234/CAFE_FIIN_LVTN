using System.Data;
using System.Text.Json;
using Dapper;
using FiinCoffee.Core.DTOs.POS;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure.Data;

namespace FiinCoffee.Infrastructure.Repositories;

public sealed class PosRepository(IDbConnectionFactory connectionFactory)
    : BaseRepository(connectionFactory), IPosRepository
{
    private static readonly JsonSerializerOptions CamelJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public async Task<PosBootstrapDto> GetBootstrapAsync(int branchId, string? terminalCode)
    {
        using var conn = CreateConnection();
        using var grid = await conn.QueryMultipleAsync(
            "dbo.sp_POS_GetBootstrap",
            new
            {
                BranchId = branchId,
                TerminalCode = NormalizeFilter(terminalCode)
            },
            commandType: CommandType.StoredProcedure);

        var terminal = await grid.ReadFirstOrDefaultAsync<PosTerminalConfigDto>();
        var activeShift = await grid.ReadFirstOrDefaultAsync<PosShiftSummaryDto>();
        var areas = (await grid.ReadAsync<PosDiningAreaDto>()).AsList();
        var tables = (await grid.ReadAsync<PosTableStatusDto>()).AsList();
        var defaultTaxRate = await grid.ReadFirstOrDefaultAsync<PosTaxRateDto>();
        var categories = (await grid.ReadAsync<PosCategoryDto>()).AsList();
        var products = (await grid.ReadAsync<PosProductDto>()).AsList();
        var variants = (await grid.ReadAsync<PosVariantDto>()).AsList();
        var toppings = (await grid.ReadAsync<PosToppingDto>()).AsList();
        var customers = (await grid.ReadAsync<PosCustomerDto>()).AsList();
        var vouchers = (await grid.ReadAsync<PosVoucherDto>()).AsList();

        var variantsByProduct = variants.GroupBy(v => v.ProductId).ToDictionary(g => g.Key, g => g.ToList());
        foreach (var p in products)
        {
            if (variantsByProduct.TryGetValue(p.ProductId, out var list))
                p.Variants = list;
        }

        return new PosBootstrapDto
        {
            Terminal = terminal,
            ActiveShift = activeShift,
            Areas = areas,
            Tables = tables,
            DefaultTaxRate = defaultTaxRate,
            Categories = categories,
            Products = products,
            Toppings = toppings,
            Customers = customers,
            Vouchers = vouchers
        };
    }

    public async Task<PosTerminalConfigDto?> UpdateStoreConfigAsync(int branchId, PosUpdateStoreConfigRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<PosTerminalConfigDto>(
            "dbo.sp_POS_UpdateStoreConfig",
            new
            {
                BranchId = branchId,
                request.EnableFloorMap,
                request.AllowMultiOrderPerTable,
                request.EnableKds
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosCheckoutResultDto> CheckoutOrderAsync(int branchId, int cashierId, PosCheckoutRequest request)
    {
        using var conn = CreateConnection();
        var itemsJson = JsonSerializer.Serialize(request.Items, CamelJson);

        return await conn.QuerySingleAsync<PosCheckoutResultDto>(
            "dbo.sp_POS_CheckoutOrder",
            new
            {
                BranchId = branchId,
                request.ShiftId,
                CashierId = cashierId,
                request.OrderType,
                request.DiningTableId,
                request.CustomerId,
                VoucherCode = NormalizeSearch(request.VoucherCode),
                request.SubTotal,
                request.DiscountAmount,
                request.RoundingAmount,
                request.TotalAmount,
                request.CashAmount,
                request.VietQrAmount,
                ItemsJson = itemsJson,
                BuyerTaxCode = NormalizeSearch(request.BuyerTaxCode),
                BuyerName = NormalizeSearch(request.BuyerName),
                BuyerAddress = NormalizeSearch(request.BuyerAddress)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosOrderActionResultDto?> CompleteHandoffAsync(int branchId, int orderId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<PosOrderActionResultDto>(
            "dbo.sp_POS_CompleteHandoff",
            new { BranchId = branchId, OrderId = orderId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosOrderActionResultDto?> MoveOrderToTableAsync(int branchId, int orderId, int targetTableId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<PosOrderActionResultDto>(
            "dbo.sp_POS_MoveOrderToTable",
            new { BranchId = branchId, OrderId = orderId, TargetTableId = targetTableId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosCloseShiftResultDto> CloseShiftBlindAsync(int branchId, PosCloseShiftRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosCloseShiftResultDto>(
            "dbo.sp_POS_CloseShiftBlind",
            new
            {
                BranchId = branchId,
                request.ShiftId,
                request.CountedCash,
                Notes = NormalizeSearch(request.Notes)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<List<PosTerminalManageDto>> GetTerminalsAsync(int? branchId)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosTerminalManageDto>(
            "dbo.sp_POS_GetTerminals",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<List<PosTerminalManageDto>> UpsertTerminalAsync(PosUpsertTerminalRequest request)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosTerminalManageDto>(
            "dbo.sp_POS_UpsertTerminal",
            new
            {
                request.TerminalId,
                request.BranchId,
                request.TerminalCode,
                request.TerminalName,
                request.TerminalType,
                request.PrinterMode,
                PrinterAddress = NormalizeSearch(request.PrinterAddress),
                VietQrBankBin = NormalizeSearch(request.VietQrBankBin),
                VietQrAccountNo = NormalizeSearch(request.VietQrAccountNo),
                VietQrAccountName = NormalizeSearch(request.VietQrAccountName),
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<PosActivationCodeResultDto> GenerateActivationCodeAsync(
        int terminalId,
        string activationCode,
        DateTime expiresAt,
        bool revokeExisting)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosActivationCodeResultDto>(
            "dbo.sp_POS_GenerateActivationCode",
            new
            {
                TerminalId = terminalId,
                ActivationCode = activationCode,
                ExpiresAt = expiresAt,
                RevokeExisting = revokeExisting
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task RevokeTerminalDeviceAsync(int terminalId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_RevokeTerminalDevice",
            new { TerminalId = terminalId },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosBoundTerminalDto> ActivateDeviceAsync(
        string activationCode,
        string deviceTokenHash,
        string? deviceLabel)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosBoundTerminalDto>(
            "dbo.sp_POS_ActivateDevice",
            new
            {
                ActivationCode = activationCode,
                DeviceTokenHash = deviceTokenHash,
                DeviceLabel = NormalizeSearch(deviceLabel)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosBoundTerminalDto?> ResolveTerminalByDeviceTokenAsync(string deviceTokenHash)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<PosBoundTerminalDto>(
            "dbo.sp_POS_ResolveTerminalByDeviceToken",
            new { DeviceTokenHash = deviceTokenHash },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<List<PosStoreConfigRowDto>> GetStoreConfigsAsync(int? branchId)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosStoreConfigRowDto>(
            "dbo.sp_POS_GetStoreConfigs",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<List<PosPinCandidateRecord>> GetPinAuthCandidatesAsync(int branchId)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosPinCandidateRecord>(
            "dbo.sp_POS_GetPinAuthCandidates",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task RecordPinAuthAttemptAsync(int userId, bool isSuccess)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_RecordPinAuthAttempt",
            new { UserId = userId, IsSuccess = isSuccess },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<List<PosStaffPinItemDto>> GetStaffPinListAsync(int? branchId, string? search)
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosStaffPinItemDto>(
            "dbo.sp_POS_GetStaffPinList",
            new { BranchId = branchId, Search = NormalizeSearch(search) },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task SetStaffPinAsync(int userId, string? posPinHash)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_SetStaffPin",
            new { UserId = userId, PosPinHash = posPinHash },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<dynamic>> GetOnlineOrdersAsync(int? branchId)
    {
        using var conn = CreateConnection();
        return (await conn.QueryAsync(
            "dbo.sp_Pos_GetOnlineOrders",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure)).AsList();
    }

    public async Task<dynamic> RespondOnlineOrderAsync(int orderId, string action, string? reason, int? performedByUserId)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_POS_RespondOnlineOrder",
            new { OrderId = orderId, Action = action, Reason = reason, PerformedByUserId = performedByUserId ?? 1 },
            commandType: CommandType.StoredProcedure);
    }
}
