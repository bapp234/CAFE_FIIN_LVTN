using System.Security.Claims;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Interfaces;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FiinCoffee.Api.Controllers;

[ApiController]
public sealed class LocationsController(ILocationRepository repo) : ControllerBase
{
    [HttpGet("api/locations/provinces")]
    public async Task<IActionResult> GetProvinces() => Ok(await repo.GetProvincesAsync());

    [HttpGet("api/locations/wards")]
    public async Task<IActionResult> GetWards([FromQuery] string provinceId)
    {
        if (string.IsNullOrWhiteSpace(provinceId))
            return BadRequest(new { message = "Thiếu provinceId." });

        return Ok(await repo.GetWardsByProvinceAsync(provinceId));
    }

    [Authorize(AuthenticationSchemes = CookieAuthenticationDefaults.AuthenticationScheme, Roles = "Admin,HRManager,StoreManager")]
    [HttpPost("api/admin/locations/sync")]
    public IActionResult SyncLocationsNow([FromServices] LocationSyncWorker worker)
    {
        worker.TriggerSyncNow();
        return Accepted(new { message = "Đã kích hoạt đồng bộ khu vực ngay lập tức." });
    }

    [Authorize(AuthenticationSchemes = "CustomerCookie")]
    [HttpPut("api/v1/customer/default-address")]
    public async Task<IActionResult> SaveDefaultAddress([FromBody] SaveDefaultAddressRequest request)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized(new { message = "Phiên đăng nhập không hợp lệ." });

        await repo.SaveDefaultAddressAsync(
            userId, request.ReceiverName, request.ReceiverPhone,
            request.ProvinceId, request.WardId, request.StreetAddress);

        return Ok(new { message = "Đã lưu địa chỉ mặc định." });
    }
}

public sealed record SaveDefaultAddressRequest(
    string ReceiverName,
    string ReceiverPhone,
    string ProvinceId,
    string WardId,
    string StreetAddress);
