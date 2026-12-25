using FiinCoffee.Core.DTOs.POS;

namespace FiinCoffee.Core.Interfaces;

public interface IPosRepository
{
    Task<PosBootstrapDto> GetBootstrapAsync(int branchId, string? terminalCode);
    Task<PosTerminalConfigDto?> UpdateStoreConfigAsync(int branchId, PosUpdateStoreConfigRequest request);
    Task<PosCheckoutResultDto> CheckoutOrderAsync(int branchId, int cashierId, PosCheckoutRequest request);
    Task<PosOrderActionResultDto?> CompleteHandoffAsync(int branchId, int orderId);
    Task<PosOrderActionResultDto?> MoveOrderToTableAsync(int branchId, int orderId, int targetTableId);
    Task<PosShiftSummaryDto> OpenShiftAsync(int branchId, int? terminalId, string? terminalCode, int cashierId, PosOpenShiftRequest request);
    Task<PosCashDrawerTxResultDto> AddCashDrawerTxAsync(int branchId, int createdByUserId, PosAddCashDrawerTxRequest request);
    Task<PosWasteLogResultDto> RecordWasteAsync(int branchId, int recordedByUserId, PosRecordWasteRequest request);
    Task<PosCloseShiftResultDto> CloseShiftBlindAsync(int branchId, PosCloseShiftRequest request);

    // ERP: Quản lý Máy POS, Cấu hình quầy & Kích hoạt thiết bị (Web + WPF)
    Task<List<PosTerminalManageDto>> GetTerminalsAsync(int? branchId);
    Task<List<PosTerminalManageDto>> UpsertTerminalAsync(PosUpsertTerminalRequest request);
    Task DeleteTerminalAsync(int terminalId);
    Task<PosActivationCodeResultDto> GenerateActivationCodeAsync(int terminalId, string activationCode, DateTime expiresAt, bool revokeExisting);
    Task RevokeTerminalDeviceAsync(int terminalId);
    Task<PosBoundTerminalDto> ActivateDeviceAsync(string activationCode, string deviceTokenHash, string? deviceLabel);
    Task<PosBoundTerminalDto?> ResolveTerminalByDeviceTokenAsync(string deviceTokenHash, string? hardwareId = null);
    Task TouchLastSyncedAsync(int terminalId, string? lastIpAddress, string? appVersion);
    Task<List<PosPairingRequestDto>> GetPendingPairingRequestsAsync();
    Task<PosPairingRequestDto> CreatePairingRequestAsync(string pairingCode, string hardwareId, string machineName, string? appVersion, string? ipAddress, DateTime expiresAt);
    Task ApprovePairingRequestAsync(int pairingRequestId, int terminalId, string deviceTokenHash, string issuedDeviceToken, int? approvedBy);
    Task RejectPairingRequestAsync(int pairingRequestId, int? rejectedBy);
    Task<PosPairingClaimResultDto> ClaimPairingResultAsync(string pairingCode, string hardwareId);
    Task<List<PosStoreConfigRowDto>> GetStoreConfigsAsync(int? branchId);

    // POS PIN Auth & HRM Staff PIN
    Task<List<PosPinCandidateRecord>> GetPinAuthCandidatesAsync(int branchId);
    Task RecordPinAuthAttemptAsync(int userId, bool isSuccess);
    Task<List<PosStaffPinItemDto>> GetStaffPinListAsync(int? branchId, string? search);
    Task SetStaffPinAsync(int userId, string? posPinHash);

    // POS Online Orders (đồng bộ đơn đặt hàng từ Website)
    Task<IReadOnlyList<dynamic>> GetOnlineOrdersAsync(int? branchId);
    Task<dynamic> RespondOnlineOrderAsync(int orderId, string action, string? reason, int? performedByUserId, decimal? distanceKm = null);

    // POS KDS (hàng chờ pha chế đồng bộ thật qua SQL Server)
    Task<List<PosKdsQueueOrderDto>> GetKdsQueueAsync(int branchId);
    Task<PosKdsStatusResultDto> UpdateKdsStatusAsync(int branchId, int orderId, int? orderItemId, string nextStatus);
}
