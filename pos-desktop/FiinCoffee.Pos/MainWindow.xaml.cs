using System.Diagnostics;
using System.IO;
using System.Printing;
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

                case "printReceipt":
                    {
                        var orderCode = doc.RootElement.TryGetProperty("orderCode", out var ocEl)
                            ? (ocEl.GetString() ?? "POS")
                            : "POS";
                        var paperSize = doc.RootElement.TryGetProperty("paperSize", out var psEl)
                            ? (psEl.GetString() ?? "K80")
                            : "K80";
                        await HandlePrintReceiptAsync(orderCode, paperSize);
                    }
                    break;

                case "openReceiptFile":
                    if (doc.RootElement.TryGetProperty("filePath", out var fpEl))
                    {
                        OpenSavedReceiptPdf(fpEl.GetString());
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

    private static string ReceiptsDirectory =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "FiinCoffeePOS", "Receipts");

    /// <summary>
    /// In hóa đơn nhiệt K80/K58 hoặc tem ly trực tiếp từ WebView2 không hiện hộp thoại Windows:
    /// - Luôn xuất bản lưu PDF chuẩn khổ giấy vào Documents\FiinCoffeePOS\Receipts\*.pdf
    /// - Nếu Windows có máy in vật lý mặc định (không phải máy in ảo PDF/XPS/OneNote/Fax),
    ///   gửi thêm lệnh in im lặng CoreWebView2.PrintAsync thẳng ra máy in đó.
    /// </summary>
    private async Task HandlePrintReceiptAsync(string orderCode, string paperSize)
    {
        try
        {
            var core = PosWebView.CoreWebView2;
            if (core is null)
            {
                PostToWeb(new
                {
                    type = "print_result",
                    success = false,
                    orderCode,
                    paperSize,
                    message = "WebView2 chưa sẵn sàng để thực hiện lệnh in.",
                });
                return;
            }

            var normalizedSize = (paperSize ?? "K80").Trim().ToUpperInvariant();
            var settings = core.Environment.CreatePrintSettings();
            settings.Orientation = CoreWebView2PrintOrientation.Portrait;
            settings.ShouldPrintBackgrounds = true;
            settings.ShouldPrintHeaderAndFooter = false;
            settings.ScaleFactor = 1.0;

            if (normalizedSize == "K58")
            {
                settings.PageWidth = 2.28;   // 58mm
                settings.PageHeight = 11.0;
                settings.MarginTop = 0.06;
                settings.MarginBottom = 0.06;
                settings.MarginLeft = 0.06;
                settings.MarginRight = 0.06;
            }
            else if (normalizedSize == "STICKER")
            {
                settings.PageWidth = 1.97;   // 50mm
                settings.PageHeight = 1.18;  // 30mm
                settings.MarginTop = 0.04;
                settings.MarginBottom = 0.04;
                settings.MarginLeft = 0.04;
                settings.MarginRight = 0.04;
            }
            else
            {
                normalizedSize = "K80";
                settings.PageWidth = 3.15;   // 80mm
                settings.PageHeight = 11.0;
                settings.MarginTop = 0.08;
                settings.MarginBottom = 0.08;
                settings.MarginLeft = 0.08;
                settings.MarginRight = 0.08;
            }

            Directory.CreateDirectory(ReceiptsDirectory);
            var safeOrderCode = string.Concat((orderCode ?? "POS").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_'));
            if (string.IsNullOrWhiteSpace(safeOrderCode)) safeOrderCode = "POS";
            var fileName = $"Fiin_{safeOrderCode}_{DateTime.Now:yyyyMMdd_HHmmss}.pdf";
            var pdfPath = Path.Combine(ReceiptsDirectory, fileName);

            var pdfSaved = await core.PrintToPdfAsync(pdfPath, settings);

            var physicalPrinter = TryGetPhysicalDefaultPrinterName();
            var printedToHardware = false;
            if (!string.IsNullOrWhiteSpace(physicalPrinter))
            {
                try
                {
                    settings.PrinterName = physicalPrinter;
                    var printStatus = await core.PrintAsync(settings);
                    printedToHardware = printStatus == CoreWebView2PrintStatus.Succeeded;
                }
                catch
                {
                    // Nếu máy in vật lý offline, vẫn coi bản PDF đã xuất là thành công
                    printedToHardware = false;
                }
            }

            var mode = printedToHardware ? "printer" : "pdf";
            var msg = printedToHardware
                ? $"Đã gửi lệnh in trực tiếp khổ {normalizedSize} tới máy in mặc định ({physicalPrinter}) và lưu bản sao PDF."
                : $"Đã xuất hóa đơn khổ {normalizedSize} trực tiếp ra tệp PDF (không cần mở hộp thoại in).";

            PostToWeb(new
            {
                type = "print_result",
                success = pdfSaved || printedToHardware,
                mode,
                printerName = physicalPrinter ?? "PrintToPdf (WebView2)",
                pdfPath = pdfSaved ? pdfPath : string.Empty,
                orderCode,
                paperSize = normalizedSize,
                message = msg,
            });
        }
        catch (Exception ex)
        {
            PostToWeb(new
            {
                type = "print_result",
                success = false,
                orderCode,
                paperSize,
                message = $"Không thể in hóa đơn: {ex.Message}",
            });
        }
    }

    private static string? TryGetPhysicalDefaultPrinterName()
    {
        try
        {
            using var printServer = new LocalPrintServer();
            using var defaultQueue = printServer.DefaultPrintQueue;
            var name = defaultQueue?.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name)) return null;

            // Loại bỏ các máy in ảo Windows hay bật hộp thoại Save As
            string[] virtualMarkers = ["print to pdf", "xps", "onenote", "fax", "send to"];
            if (virtualMarkers.Any(m => name.Contains(m, StringComparison.OrdinalIgnoreCase)))
            {
                return null;
            }
            return name;
        }
        catch
        {
            return null;
        }
    }

    private void OpenSavedReceiptPdf(string? filePath)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(filePath)) return;
            var fullPath = Path.GetFullPath(filePath);
            var allowedRoot = Path.GetFullPath(ReceiptsDirectory);
            if (!fullPath.StartsWith(allowedRoot, StringComparison.OrdinalIgnoreCase)) return;
            if (!fullPath.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) return;
            if (!File.Exists(fullPath)) return;

            Process.Start(new ProcessStartInfo(fullPath) { UseShellExecute = true });
        }
        catch
        {
            // Bỏ qua lỗi mở trình đọc PDF mặc định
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
