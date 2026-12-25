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
                request.EnableKds,
                request.EnableAutoKdsSimulation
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
                BuyerAddress = NormalizeSearch(request.BuyerAddress),
                request.ClientOrderId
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

    public async Task<PosShiftSummaryDto> OpenShiftAsync(
        int branchId,
        int? terminalId,
        string? terminalCode,
        int cashierId,
        PosOpenShiftRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosShiftSummaryDto>(
            "dbo.sp_POS_OpenShift",
            new
            {
                BranchId = branchId,
                TerminalId = terminalId,
                TerminalCode = NormalizeFilter(terminalCode),
                CashierId = cashierId,
                request.StartingCash,
                Notes = NormalizeSearch(request.Notes)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosCashDrawerTxResultDto> AddCashDrawerTxAsync(
        int branchId,
        int createdByUserId,
        PosAddCashDrawerTxRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosCashDrawerTxResultDto>(
            "dbo.sp_POS_AddCashDrawerTx",
            new
            {
                BranchId = branchId,
                request.ShiftId,
                TxType = (request.TxType ?? string.Empty).Trim().ToUpperInvariant(),
                request.Amount,
                Reason = NormalizeSearch(request.Reason),
                CreatedByUserId = createdByUserId,
                ApprovedByManagerId = (int?)null,
                request.ClientTxId
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosWasteLogResultDto> RecordWasteAsync(
        int branchId,
        int recordedByUserId,
        PosRecordWasteRequest request)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosWasteLogResultDto>(
            "dbo.sp_POS_RecordWaste",
            new
            {
                BranchId = branchId,
                request.ShiftId,
                request.ProductId,
                request.VariantId,
                request.Quantity,
                Reason = NormalizeSearch(request.Reason),
                RecordedByUserId = recordedByUserId,
                request.ClientWasteId
            },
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
                PaperSize = string.IsNullOrWhiteSpace(request.PaperSize) ? "K80" : request.PaperSize.Trim().ToUpperInvariant(),
                request.AutoPrintReceipt,
                request.AutoPrintSticker,
                ReceiptWifiName = NormalizeSearch(request.ReceiptWifiName),
                ReceiptWifiPassword = NormalizeSearch(request.ReceiptWifiPassword),
                ReceiptFooterNote = NormalizeSearch(request.ReceiptFooterNote),
                VietQrBankBin = NormalizeSearch(request.VietQrBankBin),
                VietQrAccountNo = NormalizeSearch(request.VietQrAccountNo),
                VietQrAccountName = NormalizeSearch(request.VietQrAccountName),
                request.IsActive
            },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task DeleteTerminalAsync(int terminalId)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_DeleteTerminal",
            new { TerminalId = terminalId },
            commandType: CommandType.StoredProcedure);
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

    public async Task<PosBoundTerminalDto?> ResolveTerminalByDeviceTokenAsync(string deviceTokenHash, string? hardwareId = null)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstOrDefaultAsync<PosBoundTerminalDto>(
            "dbo.sp_POS_ResolveTerminalByDeviceToken",
            new { DeviceTokenHash = deviceTokenHash, HardwareId = NormalizeSearch(hardwareId) },
            commandType: CommandType.StoredProcedure);
    }

    public async Task TouchLastSyncedAsync(int terminalId, string? lastIpAddress, string? appVersion)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_TouchLastSynced",
            new
            {
                TerminalId = terminalId,
                LastIpAddress = NormalizeSearch(lastIpAddress),
                AppVersion = NormalizeSearch(appVersion)
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<List<PosPairingRequestDto>> GetPendingPairingRequestsAsync()
    {
        using var conn = CreateConnection();
        var rows = await conn.QueryAsync<PosPairingRequestDto>(
            "dbo.sp_POS_GetPendingPairingRequests",
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<PosPairingRequestDto> CreatePairingRequestAsync(
        string pairingCode,
        string hardwareId,
        string machineName,
        string? appVersion,
        string? ipAddress,
        DateTime expiresAt)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosPairingRequestDto>(
            "dbo.sp_POS_CreatePairingRequest",
            new
            {
                PairingCode = pairingCode,
                HardwareId = hardwareId,
                MachineName = machineName,
                AppVersion = NormalizeSearch(appVersion),
                IpAddress = NormalizeSearch(ipAddress),
                ExpiresAt = expiresAt
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task ApprovePairingRequestAsync(
        int pairingRequestId,
        int terminalId,
        string deviceTokenHash,
        string issuedDeviceToken,
        int? approvedBy)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_ApprovePairingRequest",
            new
            {
                PairingRequestId = pairingRequestId,
                TerminalId = terminalId,
                DeviceTokenHash = deviceTokenHash,
                IssuedDeviceToken = issuedDeviceToken,
                ApprovedBy = approvedBy
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task RejectPairingRequestAsync(int pairingRequestId, int? rejectedBy)
    {
        using var conn = CreateConnection();
        await conn.ExecuteAsync(
            "dbo.sp_POS_RejectPairingRequest",
            new { PairingRequestId = pairingRequestId, RejectedBy = rejectedBy },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<PosPairingClaimResultDto> ClaimPairingResultAsync(string pairingCode, string hardwareId)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosPairingClaimResultDto>(
            "dbo.sp_POS_ClaimPairingResult",
            new { PairingCode = pairingCode, HardwareId = hardwareId },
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

    public async Task<dynamic> RespondOnlineOrderAsync(int orderId, string action, string? reason, int? performedByUserId, decimal? distanceKm = null)
    {
        using var conn = CreateConnection();
        return await conn.QueryFirstAsync(
            "dbo.sp_POS_RespondOnlineOrder",
            new
            {
                OrderId = orderId,
                Action = action,
                Reason = reason,
                PerformedByUserId = performedByUserId ?? 1,
                DistanceKm = distanceKm ?? 2.5m,
            },
            commandType: CommandType.StoredProcedure);
    }

    public async Task<List<PosKdsQueueOrderDto>> GetKdsQueueAsync(int branchId)
    {
        using var conn = CreateConnection();
        using var grid = await conn.QueryMultipleAsync(
            "dbo.sp_POS_GetKdsQueue",
            new { BranchId = branchId },
            commandType: CommandType.StoredProcedure);

        var orders = (await grid.ReadAsync<PosKdsQueueOrderDto>()).AsList();
        var items = (await grid.ReadAsync<PosKdsQueueItemDto>()).AsList();

        var itemsByOrder = items.GroupBy(i => i.OrderId).ToDictionary(g => g.Key, g => g.ToList());
        foreach (var o in orders)
        {
            if (itemsByOrder.TryGetValue(o.OrderId, out var list))
                o.Items = list;
        }

        return orders;
    }

    public async Task<PosKdsStatusResultDto> UpdateKdsStatusAsync(int branchId, int orderId, int? orderItemId, string nextStatus)
    {
        using var conn = CreateConnection();
        return await conn.QuerySingleAsync<PosKdsStatusResultDto>(
            "dbo.sp_POS_UpdateKdsStatus",
            new
            {
                BranchId = branchId,
                OrderId = orderId,
                OrderItemId = orderItemId,
                NextStatus = nextStatus
            },
            commandType: CommandType.StoredProcedure);
    }
}
