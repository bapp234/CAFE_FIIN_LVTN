using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Windows;
using FiinCoffee.Pos.Services;
using Microsoft.Web.WebView2.Core;

namespace FiinCoffee.Pos;

public partial class MainWindow : Window
{
    private readonly DesktopSettingsService _settingsService = new();
    private readonly GitHubUpdateService _updateService;
    private readonly LocalPosHostService _localHost;
    private readonly CancellationTokenSource _windowCts = new();
    private readonly string _machineName = Environment.MachineName;
    private readonly string _hardwareId = ComputeStableHardwareId();

    private static string ComputeStableHardwareId()
    {
        var raw = $"{Environment.MachineName}|{Environment.UserDomainName}|{Environment.OSVersion.Platform}|{Environment.ProcessorCount}";
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));
        return $"WPF-{hash[..12]}";
    }

    public MainWindow()
    {
        InitializeComponent();
        _updateService = new GitHubUpdateService(_settingsService);

        var wwwrootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        _localHost = new LocalPosHostService(wwwrootPath, () => _settingsService.Current.BackendUrl);

        Title = $"FiinCoffee POS v{_updateService.CurrentVersion}";
        Loaded += OnWindowLoaded;
        Closed += OnWindowClosed;
    }

    private async void OnWindowLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            var localOrigin = _localHost.Start(_settingsService.Current.PreferredLocalPort);

            // Lưu dữ liệu trình duyệt WebView2 (DeviceToken, Cookie, localStorage) tại %LOCALAPPDATA%
            // để KHÔNG bị mất kích hoạt máy POS sau mỗi lần bấm cập nhật.
            var userDataDir = Path.Combine(DesktopSettingsService.DefaultDataDirectory, "WebView2Data");
            Directory.CreateDirectory(userDataDir);

            var env = await CoreWebView2Environment.CreateAsync(userDataFolder: userDataDir);
            await PosWebView.EnsureCoreWebView2Async(env);

            var core = PosWebView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;

            // Tiêm biến runtime trước khi Angular khởi chạy để API đi qua local reverse proxy cùng origin
            var runtimeJson = JsonSerializer.Serialize(new
            {
                isDesktop = true,
                apiOrigin = "",
                version = _updateService.CurrentVersion,
                backendUrl = _settingsService.Current.BackendUrl,
                repo = _settingsService.Current.FullRepoName,
                hardwareId = _hardwareId,
                machineName = _machineName,
            });
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                $"window.__FIIN_POS_DESKTOP__ = {runtimeJson};");

            core.WebMessageReceived += OnWebMessageReceived;
            core.Navigate($"{localOrigin}/pos/start");

            // Tự động kiểm tra bản mới ngầm ngay khi mở app POS (nếu có sẽ bật chấm đỏ ở nút Cập nhật)
            _ = Task.Run(() => CheckUpdateSilentlyAsync(_windowCts.Token));
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"Không thể khởi động FiinCoffee POS WebView2:\n{ex.Message}\n\nHãy bảo đảm máy Windows đã cài Microsoft Edge WebView2 Runtime.",
                "FiinCoffee POS",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
    }

    private async Task CheckUpdateSilentlyAsync(CancellationToken ct)
    {
        try
        {
            await Task.Delay(2500, ct);
            var result = await _updateService.CheckForUpdateAsync(ct);
            if (result.HasUpdate)
            {
                PostToWeb(new
                {
                    type = "update_status",
                    status = "available",
                    latestVersion = result.LatestVersion,
                    releaseTag = result.ReleaseTag,
                    releaseNotes = result.ReleaseNotes,
                    publishedAt = result.PublishedAt,
                    downloadSizeBytes = result.DownloadSizeBytes,
                    message = result.Message,
                });
            }
        }
        catch
        {
            // Bỏ qua âm thầm khi mất mạng lúc khởi động
        }
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            if (!doc.RootElement.TryGetProperty("action", out var actionEl))
                return;

            var action = actionEl.GetString() ?? string.Empty;
            switch (action)
            {
                case "getInfo":
                    PostToWeb(new
                    {
                        type = "info",
                        version = _updateService.CurrentVersion,
                        backendUrl = _settingsService.Current.BackendUrl,
                        repo = _settingsService.Current.FullRepoName,
                        hardwareId = _hardwareId,
                        machineName = _machineName,
                    });
                    break;

                case "checkUpdate":
                    await HandleCheckUpdateAsync();
                    break;

                case "downloadUpdate":
                    await HandleDownloadAndInstallAsync();
                    break;

                case "saveBackendUrl":
                    if (doc.RootElement.TryGetProperty("backendUrl", out var urlEl))
                    {
                        var updated = _settingsService.SaveBackendUrl(urlEl.GetString() ?? "");
                        PostToWeb(new
                        {
                            type = "backend_saved",
                            backendUrl = updated.BackendUrl,
                            message = $"Đã lưu máy chủ Backend: {updated.BackendUrl}. Bấm Tải lại POS để áp dụng ngay.",
                        });
                    }
                    break;
            }
        }
        catch (Exception ex)
        {
            PostToWeb(new
            {
                type = "error",
                message = ex.Message,
            });
        }
    }

    private async Task HandleCheckUpdateAsync()
    {
        try
        {
            var result = await _updateService.CheckForUpdateAsync(_windowCts.Token);
            PostToWeb(new
            {
                type = "update_status",
                status = result.HasUpdate ? "available" : "up_to_date",
                latestVersion = result.LatestVersion,
                releaseTag = result.ReleaseTag,
                releaseNotes = result.ReleaseNotes,
                publishedAt = result.PublishedAt,
                downloadSizeBytes = result.DownloadSizeBytes,
                message = result.Message,
            });
        }
        catch (Exception ex)
        {
            PostToWeb(new
            {
                type = "error",
                message = ex.Message,
            });
        }
    }

    private async Task HandleDownloadAndInstallAsync()
    {
        try
        {
            var progress = new Progress<(int Percent, string Stage, string Message)>(p =>
            {
                PostToWeb(new
                {
                    type = "update_progress",
                    status = p.Stage,
                    progressPercent = p.Percent,
                    message = p.Message,
                });
            });

            await _updateService.DownloadAndScheduleInstallAsync(progress, _windowCts.Token);

            // Chờ 500ms để UI kịp hiện 100% rồi tắt app cho script apply-update.ps1 ghi đè và mở lại
            await Task.Delay(500);
            Dispatcher.Invoke(() => Application.Current.Shutdown());
        }
        catch (Exception ex)
        {
            PostToWeb(new
            {
                type = "error",
                message = ex.Message,
            });
        }
    }

    private void PostToWeb(object payload)
    {
        var json = JsonSerializer.Serialize(payload);
        Dispatcher.InvokeAsync(() =>
        {
            PosWebView.CoreWebView2?.PostWebMessageAsJson(json);
        });
    }

    private void OnWindowClosed(object? sender, EventArgs e)
    {
        _windowCts.Cancel();
        _windowCts.Dispose();
        _localHost.Dispose();
        _updateService.Dispose();
    }
}
