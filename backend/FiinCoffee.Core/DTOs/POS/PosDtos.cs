namespace FiinCoffee.Core.DTOs.POS;

public sealed class PosTerminalConfigDto
{
    public int BranchId { get; set; }
    public string BranchCode { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string BranchAddress { get; set; } = string.Empty;
    public int? TerminalId { get; set; }
    public string? TerminalCode { get; set; }
    public string? TerminalName { get; set; }
    public bool EnableFloorMap { get; set; }
    public bool AllowMultiOrderPerTable { get; set; }
    public bool EnableKds { get; set; }
    public bool EnableAutoKdsSimulation { get; set; }
    public string StoreTaxCode { get; set; } = string.Empty;
    public string InvoiceSeries { get; set; } = string.Empty;
}

public sealed class PosShiftSummaryDto
{
    public int ShiftId { get; set; }
    public int BranchId { get; set; }
    public int? TerminalId { get; set; }
    public int CashierId { get; set; }
    public string CashierName { get; set; } = string.Empty;
    public DateTime StartTime { get; set; }
    public DateTime? EndTime { get; set; }
    public string ShiftStatus { get; set; } = string.Empty;
    public decimal StartingCash { get; set; }
    public decimal CashSales { get; set; }
    public decimal VietQrSales { get; set; }
    public decimal TotalCashIn { get; set; }
    public decimal TotalCashOut { get; set; }
    public decimal ExpectedCash { get; set; }
}

public sealed class PosDiningAreaDto
{
    public int AreaId { get; set; }
    public string AreaName { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
}

public sealed class PosTableStatusDto
{
    public int TableId { get; set; }
    public int AreaId { get; set; }
    public string AreaName { get; set; } = string.Empty;
    public string TableCode { get; set; } = string.Empty;
    public string TableName { get; set; } = string.Empty;
    public int ActiveOrderCount { get; set; }
    public int WaitingHandoffCount { get; set; }
    public decimal ActiveTotalAmount { get; set; }
    public DateTime? EarliestOpenedAt { get; set; }
    public string LiveStatus { get; set; } = "Available";
}

public sealed class PosTaxRateDto
{
    public int TaxRateId { get; set; }
    public string TaxCode { get; set; } = string.Empty;
    public string TaxName { get; set; } = string.Empty;
    public decimal RatePercent { get; set; }
    public bool IsTaxInclusive { get; set; }
}

public sealed class PosCategoryDto
{
    public int CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
}

public sealed class PosVariantDto
{
    public int VariantId { get; set; }
    public int ProductId { get; set; }
    public string SizeName { get; set; } = string.Empty;
    public decimal BasePrice { get; set; }
    public int? MaxSellableQty { get; set; }
}

public sealed class PosProductDto
{
    public int ProductId { get; set; }
    public int CategoryId { get; set; }
    public string ProductCode { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;
    public string ProductType { get; set; } = "STANDARD";
    public string? ImageUrl { get; set; }
    public bool IsPerishable { get; set; }
    public List<PosVariantDto> Variants { get; set; } = [];
}

public sealed class PosToppingDto
{
    public int ToppingId { get; set; }
    public string ToppingName { get; set; } = string.Empty;
    public decimal Price { get; set; }
}

public sealed class PosCustomerDto
{
    public int CustomerId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string PhoneNumber { get; set; } = string.Empty;
    public int LoyaltyPoints { get; set; }
}

public sealed class PosVoucherDto
{
    public string VoucherCode { get; set; } = string.Empty;
    public string VoucherName { get; set; } = string.Empty;
    public string DiscountType { get; set; } = string.Empty;
    public decimal DiscountValue { get; set; }
    public decimal MinOrderAmount { get; set; }
}

public sealed class PosBootstrapDto
{
    public PosTerminalConfigDto? Terminal { get; set; }
    public PosShiftSummaryDto? ActiveShift { get; set; }
    public List<PosDiningAreaDto> Areas { get; set; } = [];
    public List<PosTableStatusDto> Tables { get; set; } = [];
    public PosTaxRateDto? DefaultTaxRate { get; set; }
    public List<PosCategoryDto> Categories { get; set; } = [];
    public List<PosProductDto> Products { get; set; } = [];
    public List<PosToppingDto> Toppings { get; set; } = [];
    public List<PosCustomerDto> Customers { get; set; } = [];
    public List<PosVoucherDto> Vouchers { get; set; } = [];
}

public sealed class PosUpdateStoreConfigRequest
{
    public bool EnableFloorMap { get; set; }
    public bool AllowMultiOrderPerTable { get; set; }
    public bool EnableKds { get; set; }
    public bool EnableAutoKdsSimulation { get; set; }
}

public sealed class PosCheckoutItemDto
{
    public int VariantId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string SizeName { get; set; } = string.Empty;
    public decimal UnitPrice { get; set; }
    public int Quantity { get; set; }
    public decimal TotalPrice { get; set; }
    public byte? IcePercent { get; set; }
    public byte? SugarPercent { get; set; }
    public string? Notes { get; set; }
}

public sealed class PosCheckoutRequest
{
    public int ShiftId { get; set; }
    public string OrderType { get; set; } = "TakeAway";
    public int? DiningTableId { get; set; }
    public int? CustomerId { get; set; }
    public string? VoucherCode { get; set; }
    public decimal SubTotal { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal RoundingAmount { get; set; }
    public decimal TotalAmount { get; set; }
    public decimal CashAmount { get; set; }
    public decimal VietQrAmount { get; set; }
    public List<PosCheckoutItemDto> Items { get; set; } = [];
    public string? BuyerTaxCode { get; set; }
    public string? BuyerName { get; set; }
    public string? BuyerAddress { get; set; }
    public Guid? ClientOrderId { get; set; }
}

public sealed class PosCheckoutResultDto
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public string InvoiceNumber { get; set; } = string.Empty;
    public string LookupCode { get; set; } = string.Empty;
    public decimal NetAmount { get; set; }
    public decimal VatAmount { get; set; }
    public decimal GrandTotal { get; set; }
    public decimal VatRate { get; set; }
}

public sealed class PosMoveTableRequest
{
    public int TargetTableId { get; set; }
}

public sealed class PosOrderActionResultDto
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public int? DiningTableId { get; set; }
    public string? OrderStatus { get; set; }
    public string? OrderType { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class PosOpenShiftRequest
{
    public decimal StartingCash { get; set; }
    public string? Notes { get; set; }
}

public sealed class PosAddCashDrawerTxRequest
{
    public int ShiftId { get; set; }
    public string TxType { get; set; } = "CASH_OUT";
    public decimal Amount { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid? ClientTxId { get; set; }
}

public sealed class PosCashDrawerTxResultDto
{
    public int CashTxId { get; set; }
    public int ShiftId { get; set; }
    public string TxType { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Reason { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public sealed class PosRecordWasteRequest
{
    public int? ShiftId { get; set; }
    public int? ProductId { get; set; }
    public int? VariantId { get; set; }
    public decimal Quantity { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid? ClientWasteId { get; set; }
}

public sealed class PosWasteLogResultDto
{
    public int WasteId { get; set; }
    public int? ShiftId { get; set; }
    public int? ProductId { get; set; }
    public int? VariantId { get; set; }
    public decimal Quantity { get; set; }
    public string Reason { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public sealed class PosCloseShiftRequest
{
    public int ShiftId { get; set; }
    public decimal CountedCash { get; set; }
    public string? Notes { get; set; }
}

public sealed class PosCloseShiftResultDto
{
    public int ShiftId { get; set; }
    public decimal ExpectedCash { get; set; }
    public decimal CountedCash { get; set; }
    public decimal Difference { get; set; }
    public int HandoverTables { get; set; }
}

// ============================================================================
// ERP: Quản lý Máy POS, Kích hoạt thiết bị (Web + WPF) & Đăng nhập PIN
// ============================================================================

public sealed class PosTerminalManageDto
{
    public int TerminalId { get; set; }
    public int BranchId { get; set; }
    public string BranchCode { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string TerminalCode { get; set; } = string.Empty;
    public string TerminalName { get; set; } = string.Empty;
    public string TerminalType { get; set; } = "Counter";
    public bool IsActive { get; set; }
    public bool IsActivated { get; set; }
    public string? DeviceLabel { get; set; }
    public DateTime? ActivatedAt { get; set; }
    public string? ActivationCode { get; set; }
    public DateTime? ActivationExpiresAt { get; set; }
    public string PrinterMode { get; set; } = "Browser";
    public string? PrinterAddress { get; set; }
    public string PaperSize { get; set; } = "K80";
    public bool AutoPrintReceipt { get; set; } = true;
    public bool AutoPrintSticker { get; set; }
    public string? ReceiptWifiName { get; set; }
    public string? ReceiptWifiPassword { get; set; }
    public string? ReceiptFooterNote { get; set; }
    public string? VietQrBankBin { get; set; }
    public string? VietQrAccountNo { get; set; }
    public string? VietQrAccountName { get; set; }
    public string? HardwareId { get; set; }
    public string? MachineName { get; set; }
    public string? AppVersion { get; set; }
    public string? LastIpAddress { get; set; }
    public DateTime? LastSyncedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class PosUpsertTerminalRequest
{
    public int? TerminalId { get; set; }
    public int BranchId { get; set; }
    public string TerminalCode { get; set; } = string.Empty;
    public string TerminalName { get; set; } = string.Empty;
    public string TerminalType { get; set; } = "Counter";
    public string PrinterMode { get; set; } = "Browser";
    public string? PrinterAddress { get; set; }
    public string PaperSize { get; set; } = "K80";
    public bool AutoPrintReceipt { get; set; } = true;
    public bool AutoPrintSticker { get; set; }
    public string? ReceiptWifiName { get; set; }
    public string? ReceiptWifiPassword { get; set; }
    public string? ReceiptFooterNote { get; set; }
    public string? VietQrBankBin { get; set; }
    public string? VietQrAccountNo { get; set; }
    public string? VietQrAccountName { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class PosPairingRequestDto
{
    public int PairingRequestId { get; set; }
    public string PairingCode { get; set; } = string.Empty;
    public string HardwareId { get; set; } = string.Empty;
    public string MachineName { get; set; } = string.Empty;
    public string? AppVersion { get; set; }
    public string? IpAddress { get; set; }
    public string Status { get; set; } = "Pending";
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public int ExpiresInSeconds { get; set; }
}

public sealed class PosVerifyAdminRequest
{
    public string Identifier { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public sealed class PosVerifyAdminResponse
{
    public bool Verified { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
}

public sealed class PosCreatePairingRequestDto
{
    public string HardwareId { get; set; } = string.Empty;
    public string MachineName { get; set; } = string.Empty;
    public string? AppVersion { get; set; }
}

public sealed class PosApprovePairingRequestDto
{
    public int TerminalId { get; set; }
}

public sealed class PosPairingClaimResultDto
{
    public string Status { get; set; } = "Pending";
    public string? DeviceToken { get; set; }
    public int? TerminalId { get; set; }
    public int? BranchId { get; set; }
    public string? BranchCode { get; set; }
    public string? BranchName { get; set; }
    public string? TerminalCode { get; set; }
    public string? TerminalName { get; set; }
    public string? TerminalType { get; set; }
    public string? PrinterMode { get; set; }
    public string? PrinterAddress { get; set; }
    public string? PaperSize { get; set; }
    public bool AutoPrintReceipt { get; set; } = true;
    public bool AutoPrintSticker { get; set; }
    public string? ReceiptWifiName { get; set; }
    public string? ReceiptWifiPassword { get; set; }
    public string? ReceiptFooterNote { get; set; }
    public string? VietQrBankBin { get; set; }
    public string? VietQrAccountNo { get; set; }
    public string? VietQrAccountName { get; set; }
}

public sealed class PosActivationCodeResultDto
{
    public int TerminalId { get; set; }
    public string TerminalCode { get; set; } = string.Empty;
    public string TerminalName { get; set; } = string.Empty;
    public string ActivationCode { get; set; } = string.Empty;
    public DateTime ActivationExpiresAt { get; set; }
}

public sealed class PosActivateDeviceRequest
{
    public string ActivationCode { get; set; } = string.Empty;
    public string? DeviceLabel { get; set; }
}

public sealed class PosBoundTerminalDto
{
    public int TerminalId { get; set; }
    public int BranchId { get; set; }
    public string BranchCode { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string TerminalCode { get; set; } = string.Empty;
    public string TerminalName { get; set; } = string.Empty;
    public string TerminalType { get; set; } = "Counter";
    public string? DeviceLabel { get; set; }
    public string PrinterMode { get; set; } = "Browser";
    public string? PrinterAddress { get; set; }
    public string PaperSize { get; set; } = "K80";
    public bool AutoPrintReceipt { get; set; } = true;
    public bool AutoPrintSticker { get; set; }
    public string? ReceiptWifiName { get; set; }
    public string? ReceiptWifiPassword { get; set; }
    public string? ReceiptFooterNote { get; set; }
    public string? VietQrBankBin { get; set; }
    public string? VietQrAccountNo { get; set; }
    public string? VietQrAccountName { get; set; }
    public string? HardwareId { get; set; }
    public string? MachineName { get; set; }
    public DateTime? LastSyncedAt { get; set; }
    public DateTime? ActivatedAt { get; set; }
}

public sealed class PosActivateDeviceResponseDto
{
    public PosBoundTerminalDto Terminal { get; set; } = new();
    /// <summary>
    /// Token gốc trả 1 lần duy nhất cho ứng dụng WPF Native lưu cục bộ (gửi qua header X-Pos-Device-Token).
    /// Trên Web/WebView2, Backend đồng thời gán HttpOnly Cookie 'FiinPosDevice'.
    /// </summary>
    public string DeviceToken { get; set; } = string.Empty;
}

public sealed class PosDeviceStatusDto
{
    public bool IsActivated { get; set; }
    public PosBoundTerminalDto? Terminal { get; set; }
}

public sealed class PosPinCandidateRecord
{
    public int UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string PosPinHash { get; set; } = string.Empty;
    public int PosPinFailedAttempts { get; set; }
    public DateTime? PosPinLockedUntil { get; set; }
    public int EmployeeBranchId { get; set; }
    public string? RoleNames { get; set; }
    public string? PosPermissions { get; set; }
}

public sealed class PosPinLoginRequest
{
    public string Pin { get; set; } = string.Empty;
}

public sealed class PosPinLoginResponseDto
{
    public int UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public int BranchId { get; set; }
    public string BranchName { get; set; } = string.Empty;
    public int TerminalId { get; set; }
    public string TerminalCode { get; set; } = string.Empty;
    public string TerminalName { get; set; } = string.Empty;
    public List<string> Roles { get; set; } = [];
    public List<string> Permissions { get; set; } = [];
    public string DefaultRoute { get; set; } = "/pos/counter";
}

public sealed class PosSetStaffPinRequest
{
    /// <summary>Mã PIN 4–6 chữ số. Gửi chuỗi rỗng để thu hồi PIN POS của nhân viên.</summary>
    public string? Pin { get; set; }
}

public sealed class PosStaffPinItemDto
{
    public int UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public int? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public int? BranchId { get; set; }
    public string BranchName { get; set; } = string.Empty;
    public string EmployeeStatus { get; set; } = "Active";
    public bool HasPosPin { get; set; }
    public DateTime? PosPinLockedUntil { get; set; }
    public string RoleNames { get; set; } = string.Empty;
    public string PosPermissions { get; set; } = string.Empty;
}

public sealed class PosStoreConfigRowDto
{
    public int BranchId { get; set; }
    public string BranchCode { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string BranchAddress { get; set; } = string.Empty;
    public bool EnableFloorMap { get; set; }
    public bool AllowMultiOrderPerTable { get; set; }
    public bool EnableKds { get; set; }
    public bool EnableAutoKdsSimulation { get; set; }
    public string StoreTaxCode { get; set; } = string.Empty;
    public string InvoiceSeries { get; set; } = string.Empty;
}

public sealed class PosKdsQueueItemDto
{
    public int OrderItemId { get; set; }
    public int OrderId { get; set; }
    public int VariantId { get; set; }
    public int ProductId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string SizeName { get; set; } = "M";
    public decimal UnitPrice { get; set; }
    public int Quantity { get; set; }
    public decimal TotalPrice { get; set; }
    public byte IcePercent { get; set; } = 100;
    public byte SugarPercent { get; set; } = 100;
    public string Notes { get; set; } = string.Empty;
    public string KdsStatus { get; set; } = "Sent";
    public bool IsStickerPrinted { get; set; } = true;
    public string? VoidReason { get; set; }
}

public sealed class PosKdsQueueOrderDto
{
    public int OrderId { get; set; }
    public string OrderCode { get; set; } = string.Empty;
    public string OrderType { get; set; } = "TakeAway";
    public string OrderStatus { get; set; } = "Preparing";
    public string PaymentStatus { get; set; } = "Paid";
    public int? DiningTableId { get; set; }
    public string? TableName { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerPhone { get; set; }
    public string? VoucherCode { get; set; }
    public decimal SubTotal { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal RoundingAmount { get; set; }
    public decimal TotalAmount { get; set; }
    public decimal CashAmount { get; set; }
    public decimal VietQrAmount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public List<PosKdsQueueItemDto> Items { get; set; } = [];
}

public sealed class PosUpdateKdsStatusRequest
{
    public int? OrderItemId { get; set; }
    public string NextStatus { get; set; } = "Ready";
}

public sealed class PosKdsStatusResultDto
{
    public int OrderId { get; set; }
    public string OrderStatus { get; set; } = "Preparing";
    public int ActiveItemCount { get; set; }
    public int ReadyItemCount { get; set; }
}
