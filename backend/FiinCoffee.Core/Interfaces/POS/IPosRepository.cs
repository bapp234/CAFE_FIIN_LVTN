using FiinCoffee.Core.DTOs.POS;

namespace FiinCoffee.Core.Interfaces;

public interface IPosRepository
{
    Task<PosBootstrapDto> GetBootstrapAsync(int branchId, string? terminalCode);
    Task<PosTerminalConfigDto?> UpdateStoreConfigAsync(int branchId, PosUpdateStoreConfigRequest request);
    Task<PosCheckoutResultDto> CheckoutOrderAsync(int branchId, int cashierId, PosCheckoutRequest request);
    Task<PosOrderActionResultDto?> CompleteHandoffAsync(int branchId, int orderId);
    Task<PosOrderActionResultDto?> MoveOrderToTableAsync(int branchId, int orderId, int targetTableId);
    Task<PosCloseShiftResultDto> CloseShiftBlindAsync(int branchId, PosCloseShiftRequest request);

    // ERP: Quản lý Máy POS, Cấu hình quầy & Kích hoạt thiết bị (Web + WPF)
    Task<List<PosTerminalManageDto>> GetTerminalsAsync(int? branchId);
    Task<List<PosTerminalManageDto>> UpsertTerminalAsync(PosUpsertTerminalRequest request);
    Task<PosActivationCodeResultDto> GenerateActivationCodeAsync(int terminalId, string activationCode, DateTime expiresAt, bool revokeExisting);
    Task RevokeTerminalDeviceAsync(int terminalId);
    Task<PosBoundTerminalDto> ActivateDeviceAsync(string activationCode, string deviceTokenHash, string? deviceLabel);
    Task<PosBoundTerminalDto?> ResolveTerminalByDeviceTokenAsync(string deviceTokenHash);
    Task<List<PosStoreConfigRowDto>> GetStoreConfigsAsync(int? branchId);

    // POS PIN Auth & HRM Staff PIN
    Task<List<PosPinCandidateRecord>> GetPinAuthCandidatesAsync(int branchId);
    Task RecordPinAuthAttemptAsync(int userId, bool isSuccess);
    Task<List<PosStaffPinItemDto>> GetStaffPinListAsync(int? branchId, string? search);
    Task SetStaffPinAsync(int userId, string? posPinHash);

    // POS Online Orders (đồng bộ đơn đặt hàng từ Website)
    Task<IReadOnlyList<dynamic>> GetOnlineOrdersAsync(int? branchId);
    Task<dynamic> RespondOnlineOrderAsync(int orderId, string action, string? reason, int? performedByUserId);
}
