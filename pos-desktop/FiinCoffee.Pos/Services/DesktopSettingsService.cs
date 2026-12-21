using System.IO;
using System.Text.Json;
using FiinCoffee.Pos.Models;

namespace FiinCoffee.Pos.Services;

/// <summary>
/// Lưu và nạp cấu hình POS Desktop tại %LOCALAPPDATA%\FiinCoffeePOS\pos-desktop.json
/// để giữ nguyên địa chỉ máy chủ Backend & thiết lập sau mỗi lần bấm cập nhật.
/// </summary>
public sealed class DesktopSettingsService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
    };

    private readonly string _settingsPath;

    public DesktopSettings Current { get; private set; }

    public static string DefaultDataDirectory =>
        Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "FiinCoffeePOS");

    public DesktopSettingsService(string? customSettingsPath = null)
    {
        _settingsPath = customSettingsPath ?? Path.Combine(DefaultDataDirectory, "pos-desktop.json");
        Current = Load();
    }

    public DesktopSettings Load()
    {
        try
        {
            if (File.Exists(_settingsPath))
            {
                var json = File.ReadAllText(_settingsPath);
                var parsed = JsonSerializer.Deserialize<DesktopSettings>(json, JsonOptions);
                if (parsed is not null)
                {
                    if (!PosVersionValidator.TryNormalizeHttpUrl(parsed.BackendUrl, out var normalizedUrl))
                    {
                        normalizedUrl = DesktopSettings.DefaultCloudBackendUrl;
                    }
                    parsed.BackendUrl = normalizedUrl;
                    Current = parsed;
                    return parsed;
                }
            }
        }
        catch
        {
            // Fallback về cấu hình mặc định nếu file hỏng
        }

        Current = new DesktopSettings();
        return Current;
    }

    public DesktopSettings SaveBackendUrl(string rawUrl)
    {
        if (!PosVersionValidator.TryNormalizeHttpUrl(rawUrl, out var normalizedUrl))
        {
            throw new ArgumentException("Địa chỉ máy chủ phải bắt đầu bằng http:// hoặc https://.", nameof(rawUrl));
        }

        Current.BackendUrl = normalizedUrl;
        Save(Current);
        return Current;
    }

    public void Save(DesktopSettings settings)
    {
        var dir = Path.GetDirectoryName(_settingsPath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(settings, JsonOptions);
        File.WriteAllText(_settingsPath, json);
        Current = settings;
    }
}
