using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.DTOs.POS;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FiinCoffee.Api.Controllers;

public sealed partial class PosController
{
    /// <summary>
    /// Cấp mã QR động / mã 6 ký tự chấm công cho máy POS đã ghép nối (xoay mỗi 60 giây).
    /// Cho phép gọi từ màn hình khóa PIN mà không cần nhân viên đăng nhập thu ngân.
    /// </summary>
    [HttpGet("attendance-token")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<PosAttendanceTokenDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAttendanceToken()
    {
        var bound = await ResolveBoundTerminalAsync();
        if (bound is null)
            return Unauthorized(ApiResponse.Fail("Thiết bị POS chưa được kích hoạt."));

        if (bound.BranchId <= 0)
            return BadRequest(ApiResponse.Fail("Thiết bị POS chưa gắn chi nhánh hợp lệ."));

        var entry = attendanceTokenStore.IssueToken(
            bound.BranchId,
            bound.BranchName ?? string.Empty,
            string.IsNullOrWhiteSpace(bound.TerminalCode) ? "POS" : bound.TerminalCode);

        var dto = new PosAttendanceTokenDto
        {
            Code = entry.Code,
            QrPayload = entry.QrPayload,
            BranchId = entry.BranchId,
            BranchName = entry.BranchName,
            TerminalCode = entry.TerminalCode,
            ExpiresInSeconds = PosAttendanceTokenStore.TokenTtlSeconds
        };

        return Ok(ApiResponse<PosAttendanceTokenDto>.Ok(dto, "Đã tạo mã QR chấm công."));
    }

    /// <summary>
    /// Xác thực tài khoản Admin / Quản lý để mở khóa cấu hình máy chủ trên POS Desktop.
    /// </summary>
    [HttpPost("verify-admin")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> VerifyPosAdmin([FromBody] PosVerifyAdminRequest request)
    {
        var identifier = request?.Identifier?.Trim();
        var password = request?.Password;
        if (string.IsNullOrWhiteSpace(identifier) || string.IsNullOrWhiteSpace(password))
            return BadRequest(ApiResponse.Fail("Vui lòng nhập đầy đủ tài khoản và mật khẩu quản trị."));

        var user = await authRepo.GetUserForLoginAsync(identifier);
        if (user is null || !user.IsActive || !passwordHasher.VerifyPassword(password, user.PasswordHash))
            return Unauthorized(ApiResponse.Fail("Tài khoản hoặc mật khẩu quản trị không đúng."));

        var hasPrivilege = user.Roles.Any(r =>
                string.Equals(r, "Admin", StringComparison.OrdinalIgnoreCase)
                || string.Equals(r, "StoreManager", StringComparison.OrdinalIgnoreCase)
                || string.Equals(r, "HRManager", StringComparison.OrdinalIgnoreCase))
            || user.Permissions.Any(p => string.Equals(p, "POS_OVERRIDE", StringComparison.OrdinalIgnoreCase))
            || user.HierarchyLevel >= 3;

        if (!hasPrivilege)
            return StatusCode(StatusCodes.Status403Forbidden, ApiResponse.Fail("Tài khoản này không có quyền quản trị hệ thống POS."));

        return Ok(ApiResponse<PosVerifyAdminResponse>.Ok(new PosVerifyAdminResponse
        {
            Verified = true,
            FullName = string.IsNullOrWhiteSpace(user.FullName) ? user.Username : user.FullName,
            RoleName = user.Roles.FirstOrDefault() ?? "Quản trị"
        }, "Xác thực quyền quản trị POS thành công."));
    }
}
