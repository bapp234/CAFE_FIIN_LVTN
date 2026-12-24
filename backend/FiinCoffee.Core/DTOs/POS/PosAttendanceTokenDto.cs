namespace FiinCoffee.Core.DTOs.POS;

/// <summary>
/// Mã QR động / mã 6 ký tự chấm công hiển thị trên máy POS tại quầy (xoay mỗi 60 giây)
/// </summary>
public sealed class PosAttendanceTokenDto
{
    public string Code { get; set; } = string.Empty;
    public string QrPayload { get; set; } = string.Empty;
    public int BranchId { get; set; }
    public string BranchName { get; set; } = string.Empty;
    public string TerminalCode { get; set; } = string.Empty;
    public int ExpiresInSeconds { get; set; } = 60;
}
