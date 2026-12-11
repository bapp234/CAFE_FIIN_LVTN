using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Text;
using System.Text.Json;
using FiinCoffee.Pos.Models;

namespace FiinCoffee.Pos.Services;

/// <summary>
/// Tự kiểm tra bản phát hành POS mới nhất trên GitHub Releases (tag pos-v*),
/// tải gói .zip kèm thanh tiến trình, đối chiếu SHA-256 và thay thế file tự khởi động lại.
/// </summary>
public sealed class GitHubUpdateService : IDisposable
{
    public const string DefaultPackageAssetName = "FiinCoffee-POS-win-x64.zip";
    public const string DefaultManifestAssetName = "pos-manifest.json";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
    };

    private readonly DesktopSettingsService _settingsService;
    private readonly HttpClient _http;
    private UpdateCheckResult? _lastCheckResult;

    public string CurrentVersion { get; }

    public GitHubUpdateService(
        DesktopSettingsService settingsService,
        HttpClient? customHttpClient = null,
        string? overrideCurrentVersion = null)
    {
        _settingsService = settingsService;
        CurrentVersion = PosVersionValidator.NormalizeVersion(
            overrideCurrentVersion ?? ReadAssemblyVersion());

        _http = customHttpClient ?? new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        if (_http.DefaultRequestHeaders.UserAgent.Count == 0)
        {
            _http.DefaultRequestHeaders.UserAgent.Add(
                new ProductInfoHeaderValue("FiinCoffee-POS", CurrentVersion));
        }
        if (!_http.DefaultRequestHeaders.Accept.Any(a => a.MediaType == "application/vnd.github+json"))
        {
            _http.DefaultRequestHeaders.Accept.Add(
                new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        }
    }

    public static GitHubReleaseDto? SelectLatestPosRelease(
        IEnumerable<GitHubReleaseDto> releases,
        string tagPrefix = "pos-v")
    {
        return releases
            .Where(r => !r.Draft && !r.Prerelease)
            .Where(r => !string.IsNullOrWhiteSpace(r.TagName) &&
                        r.TagName.StartsWith(tagPrefix, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(r =>
            {
                var normalized = PosVersionValidator.NormalizeVersion(r.TagName);
                return Version.TryParse(normalized, out var v) ? v : new Version(0, 0, 0);
            })
            .FirstOrDefault();
    }

    public async Task<UpdateCheckResult> CheckForUpdateAsync(CancellationToken ct = default)
    {
        var cfg = _settingsService.Current;
        var apiUrl = $"https://api.github.com/repos/{cfg.GitHubOwner}/{cfg.GitHubRepo}/releases?per_page=15";

        using var response = await _http.GetAsync(apiUrl, ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException(
                $"Không truy cập được GitHub Releases ({(int)response.StatusCode} {response.ReasonPhrase}). Kiểm tra kết nối mạng hoặc trạng thái Public của repo.");
        }

        var json = await response.Content.ReadAsStringAsync(ct);
        var releases = JsonSerializer.Deserialize<List<GitHubReleaseDto>>(json, JsonOptions) ?? [];
        var latestRelease = SelectLatestPosRelease(releases, cfg.ReleaseTagPrefix);

        if (latestRelease is null)
        {
            var emptyResult = new UpdateCheckResult
            {
                HasUpdate = false,
                CurrentVersion = CurrentVersion,
                LatestVersion = CurrentVersion,
                Message = $"Chưa có bản phát hành POS ({cfg.ReleaseTagPrefix}*) nào trên GitHub {cfg.FullRepoName}.",
            };
            _lastCheckResult = emptyResult;
            return emptyResult;
        }

        var zipAsset = latestRelease.Assets.FirstOrDefault(a =>
            a.Name.Equals(DefaultPackageAssetName, StringComparison.OrdinalIgnoreCase))
            ?? latestRelease.Assets.FirstOrDefault(a =>
                a.Name.EndsWith(".zip", StringComparison.OrdinalIgnoreCase));

        if (zipAsset is null)
        {
            throw new InvalidOperationException(
                $"Bản phát hành {latestRelease.TagName} chưa có tệp gói {DefaultPackageAssetName}.");
        }

        PosReleaseManifest? manifest = null;
        var manifestAsset = latestRelease.Assets.FirstOrDefault(a =>
            a.Name.Equals(DefaultManifestAssetName, StringComparison.OrdinalIgnoreCase));

        if (manifestAsset is not null && !string.IsNullOrWhiteSpace(manifestAsset.BrowserDownloadUrl))
        {
            try
            {
                var manifestJson = await _http.GetStringAsync(manifestAsset.BrowserDownloadUrl, ct);
                manifest = JsonSerializer.Deserialize<PosReleaseManifest>(manifestJson, JsonOptions);
            }
            catch
            {
                // Không chặn update nếu tải file manifest phụ thất bại
            }
        }

        var latestVersion = PosVersionValidator.NormalizeVersion(
            !string.IsNullOrWhiteSpace(manifest?.Version) ? manifest.Version : latestRelease.TagName);
        var hasUpdate = PosVersionValidator.IsNewerVersion(CurrentVersion, latestVersion);
        var notes = !string.IsNullOrWhiteSpace(manifest?.ReleaseNotes)
            ? manifest.ReleaseNotes
            : latestRelease.Body;

        var result = new UpdateCheckResult
        {
            HasUpdate = hasUpdate,
            CurrentVersion = CurrentVersion,
            LatestVersion = latestVersion,
            ReleaseTag = latestRelease.TagName,
            ReleaseNotes = notes?.Trim() ?? string.Empty,
            PublishedAt = manifest?.PublishedAt ?? latestRelease.PublishedAt ?? string.Empty,
            DownloadUrl = zipAsset.BrowserDownloadUrl,
            DownloadSizeBytes = zipAsset.Size,
            ExpectedSha256 = manifest?.Sha256 ?? string.Empty,
            Message = hasUpdate
                ? $"Đã tìm thấy phiên bản mới v{latestVersion} (hiện tại v{CurrentVersion})."
                : $"Ứng dụng POS đang ở phiên bản mới nhất (v{CurrentVersion}).",
        };

        _lastCheckResult = result;
        return result;
    }

    public async Task DownloadAndScheduleInstallAsync(
        IProgress<(int Percent, string Stage, string Message)>? progress = null,
        CancellationToken ct = default)
    {
        var info = _lastCheckResult ?? await CheckForUpdateAsync(ct);
        if (!info.HasUpdate || string.IsNullOrWhiteSpace(info.DownloadUrl))
        {
            throw new InvalidOperationException("Không có phiên bản mới để tải xuống.");
        }

        var appDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        VerifyDirectoryWritable(appDir);

        var updatesRoot = Path.Combine(DesktopSettingsService.DefaultDataDirectory, "updates");
        Directory.CreateDirectory(updatesRoot);

        var zipPath = Path.Combine(updatesRoot, $"FiinCoffee-POS-{info.LatestVersion}.zip");
        var stageDir = Path.Combine(updatesRoot, $"stage-{info.LatestVersion}");

        if (File.Exists(zipPath)) File.Delete(zipPath);
        if (Directory.Exists(stageDir)) Directory.Delete(stageDir, recursive: true);

        progress?.Report((2, "downloading", $"Đang tải bản v{info.LatestVersion} từ GitHub..."));

        using (var res = await _http.GetAsync(info.DownloadUrl, HttpCompletionOption.ResponseHeadersRead, ct))
        {
            res.EnsureSuccessStatusCode();
            var totalBytes = res.Content.Headers.ContentLength ?? info.DownloadSizeBytes;
            await using var src = await res.Content.ReadAsStreamAsync(ct);
            await using var dst = File.Create(zipPath);

            var buffer = new byte[81920];
            long received = 0;
            var lastReportedPercent = -1;

            while (true)
            {
                var read = await src.ReadAsync(buffer, ct);
                if (read == 0) break;

                await dst.WriteAsync(buffer.AsMemory(0, read), ct);
                received += read;

                if (totalBytes > 0)
                {
                    var pct = (int)Math.Clamp((received * 85L) / totalBytes, 2, 85);
                    if (pct != lastReportedPercent)
                    {
                        lastReportedPercent = pct;
                        progress?.Report((pct, "downloading", $"Đang tải gói cập nhật ({pct}%)..."));
                    }
                }
            }
        }

        progress?.Report((88, "applying", "Đang kiểm tra toàn vẹn dữ liệu SHA-256..."));
        if (!PosVersionValidator.VerifyFileSha256(zipPath, info.ExpectedSha256))
        {
            File.Delete(zipPath);
            throw new InvalidOperationException(
                "Mã kiểm tra SHA-256 không khớp với bản phát hành trên GitHub. Đã hủy cập nhật để bảo đảm an toàn.");
        }

        progress?.Report((92, "applying", "Đang giải nén phiên bản mới..."));
        ZipFile.ExtractToDirectory(zipPath, stageDir, overwriteFiles: true);

        var exeName = Path.GetFileName(Environment.ProcessPath ?? "FiinCoffee.Pos.exe");
        var currentPid = Environment.ProcessId;
        var scriptPath = Path.Combine(updatesRoot, "apply-update.ps1");

        var script = $$"""
            param(
                [int]$WaitPid,
                [string]$StageDir,
                [string]$AppDir,
                [string]$ExeName,
                [string]$ZipPath
            )
            $ErrorActionPreference = 'Stop'
            for ($i = 0; $i -lt 30; $i++) {
                if (-not (Get-Process -Id $WaitPid -ErrorAction SilentlyContinue)) { break }
                Start-Sleep -Milliseconds 500
            }
            Start-Sleep -Milliseconds 400
            Copy-Item -Path (Join-Path $StageDir '*') -Destination $AppDir -Recurse -Force
            $targetExe = Join-Path $AppDir $ExeName
            if (Test-Path $targetExe) {
                Start-Process -FilePath $targetExe -WorkingDirectory $AppDir
            }
            Remove-Item -Path $StageDir -Recurse -Force -ErrorAction SilentlyContinue
            Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue
            """;

        await File.WriteAllTextAsync(scriptPath, script, Encoding.UTF8, ct);

        progress?.Report((100, "applying", "Đang áp dụng bản cập nhật và khởi động lại FiinCoffee POS..."));

        var psi = new ProcessStartInfo
        {
            FileName = "powershell.exe",
            Arguments =
                $"-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{scriptPath}\" " +
                $"-WaitPid {currentPid} -StageDir \"{stageDir}\" -AppDir \"{appDir}\" -ExeName \"{exeName}\" -ZipPath \"{zipPath}\"",
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        Process.Start(psi);
    }

    private static void VerifyDirectoryWritable(string dirPath)
    {
        var probeFile = Path.Combine(dirPath, $".write-test-{Guid.NewGuid():N}.tmp");
        try
        {
            File.WriteAllText(probeFile, "ok");
            File.Delete(probeFile);
        }
        catch (UnauthorizedAccessException)
        {
            throw new InvalidOperationException(
                "Thư mục cài đặt POS không có quyền ghi. Hãy đặt thư mục POS ở ổ D/Desktop hoặc chạy ứng dụng với quyền Administrator.");
        }
    }

    private static string ReadAssemblyVersion()
    {
        var asm = Assembly.GetEntryAssembly() ?? typeof(GitHubUpdateService).Assembly;
        var infoAttr = asm.GetCustomAttribute<AssemblyInformationalVersionAttribute>();
        if (!string.IsNullOrWhiteSpace(infoAttr?.InformationalVersion))
            return infoAttr.InformationalVersion;

        return asm.GetName().Version?.ToString(3) ?? "1.0.0";
    }

    public void Dispose()
    {
        _http.Dispose();
    }
}
