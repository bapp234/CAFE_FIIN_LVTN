using FiinCoffee.Core.Interfaces;

namespace FiinCoffee.Api.Services;

/// <summary>
/// Worker chạy nền tự động kế thừa lịch ca tuần trước sang tuần mới lúc 00:00 Thứ 2 (giờ Việt Nam UTC+7)
/// cho nhân viên ca xoay chi nhánh quên đăng ký. Kế thừa trực tiếp sang trạng thái 'scheduled' (không cần duyệt).
/// </summary>
public sealed class ShiftAutoCarryoverWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ShiftAutoCarryoverWorker> _logger;

    public ShiftAutoCarryoverWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<ShiftAutoCarryoverWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public static DateTime GetVietnamNow()
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time");
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        }
        catch
        {
            try
            {
                var tz = TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh");
                return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
            }
            catch
            {
                return DateTime.UtcNow.AddHours(7);
            }
        }
    }

    public static DateTime GetCurrentVietnamMonday()
    {
        var vnNow = GetVietnamNow().Date;
        int diff = ((int)vnNow.DayOfWeek - (int)DayOfWeek.Monday + 7) % 7;
        return vnNow.AddDays(-diff);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Chờ ngắn sau khi app khởi động ổn định
        await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // Bắt bù 1 lần cho tuần hiện tại nếu server vừa khởi động qua mốc 00:00 Thứ 2 (idempotent trong SQL)
                var currentMonday = GetCurrentVietnamMonday();
                await RunCarryoverForWeekAsync(currentMonday, "worker", stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Lỗi khi chạy ShiftAutoCarryoverWorker (sẽ thử lại ở chu kỳ tiếp theo).");
            }

            // Tính chính xác thời gian chờ tới 00:00:05 Thứ 2 tuần kế tiếp (giờ Việt Nam UTC+7)
            var vnNow = GetVietnamNow();
            var nextMonday = GetCurrentVietnamMonday().AddDays(7).AddSeconds(5);
            var waitTime = nextMonday - vnNow;
            if (waitTime < TimeSpan.FromMinutes(1))
            {
                waitTime = TimeSpan.FromMinutes(5);
            }

            // Ngủ theo từng chặng tối đa 12 giờ để đảm bảo phản hồi shutdown nhanh & không trôi đồng hồ
            var maxChunk = TimeSpan.FromHours(12);
            while (waitTime > TimeSpan.Zero && !stoppingToken.IsCancellationRequested)
            {
                var delay = waitTime > maxChunk ? maxChunk : waitTime;
                await Task.Delay(delay, stoppingToken);
                waitTime -= delay;
            }
        }
    }

    private async Task RunCarryoverForWeekAsync(DateTime monday, string source, CancellationToken ct)
    {
        if (ct.IsCancellationRequested) return;
        using var scope = _scopeFactory.CreateScope();
        var shiftRepo = scope.ServiceProvider.GetRequiredService<IShiftRepository>();
        var result = await shiftRepo.AutoCarryoverWeeklyShiftsAsync(monday, source, force: false);
        if (!result.AlreadyRan)
        {
            _logger.LogInformation(
                "ShiftAutoCarryoverWorker đã tự động kế thừa {Copied} ca cho {Emps} nhân sự cho tuần {WeekStart} (không cần duyệt).",
                result.CopiedAssignments,
                result.AffectedEmployees,
                result.TargetWeekStart);
        }
    }
}
