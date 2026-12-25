using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FiinCoffee.Core.Interfaces.Common;
using Microsoft.Extensions.Configuration;

namespace FiinCoffee.Infrastructure.Storage;

/// <summary>
/// Lưu trữ ảnh/tệp lên Cloudinary CDN qua REST API thuần (.NET 10 HttpClient + SHA-1 signature, không cần NuGet ngoài).
/// Tự động kích hoạt trong DI khi cấu hình đủ Storage:Cloudinary:{CloudName,ApiKey,ApiSecret} qua user-secrets/env.
/// </summary>
public sealed class CloudinaryMediaStorageService : IMediaStorageService
{
    private static readonly HttpClient SharedHttp = new()
    {
        Timeout = TimeSpan.FromSeconds(30)
    };

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".webp", ".jpg", ".jpeg", ".png", ".gif", ".pdf"
    };

    private static readonly HashSet<string> AllowedSubFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        "cms", "articles", "banners", "about", "hero", "products", "payments"
    };

    private static readonly HashSet<string> CmsManagedFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        "cms", "articles", "banners", "about", "hero"
    };

    private readonly string _cloudName;
    private readonly string _apiKey;
    private readonly string _apiSecret;
    private readonly string _rootFolder;

    public CloudinaryMediaStorageService(IConfiguration configuration)
    {
        _cloudName = (configuration["Storage:Cloudinary:CloudName"] ?? string.Empty).Trim();
        _apiKey = (configuration["Storage:Cloudinary:ApiKey"] ?? string.Empty).Trim();
        _apiSecret = (configuration["Storage:Cloudinary:ApiSecret"] ?? string.Empty).Trim();
        var root = (configuration["Storage:Cloudinary:RootFolder"] ?? "fiin").Trim().Trim('/');
        _rootFolder = string.IsNullOrWhiteSpace(root) ? "fiin" : root.ToLowerInvariant();

        if (string.IsNullOrWhiteSpace(_cloudName) ||
            string.IsNullOrWhiteSpace(_apiKey) ||
            string.IsNullOrWhiteSpace(_apiSecret))
        {
            throw new InvalidOperationException(
                "Thiếu cấu hình Storage:Cloudinary (CloudName, ApiKey, ApiSecret).");
        }
    }

    public async Task<string> SaveImageAsync(
        Stream fileStream,
        string originalFileName,
        string subFolder,
        CancellationToken cancellationToken = default)
    {
        if (fileStream == null || fileStream.Length == 0)
        {
            throw new ArgumentException("File ảnh tải lên không hợp lệ hoặc đang trống.");
        }

        var ext = Path.GetExtension(originalFileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
        {
            throw new ArgumentException("Chỉ hỗ trợ định dạng tệp .webp, .jpg, .jpeg, .png, .gif, .pdf.");
        }

        var rawFolder = Path.GetFileName(subFolder?.Trim() ?? string.Empty).ToLowerInvariant();
        var cleanFolder = AllowedSubFolders.Contains(rawFolder) ? rawFolder : "cms";
        var isRaw = string.Equals(ext, ".pdf", StringComparison.OrdinalIgnoreCase);
        var resourceType = isRaw ? "raw" : "image";

        var assetFolder = $"{_rootFolder}/{cleanFolder}";
        var uniqueId = $"{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}";
        var publicId = isRaw
            ? $"{assetFolder}/{uniqueId}{ext.ToLowerInvariant()}"
            : $"{assetFolder}/{uniqueId}";

        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var signature = ComputeSignature(new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["asset_folder"] = assetFolder,
            ["public_id"] = publicId,
            ["timestamp"] = timestamp
        });

        if (fileStream.CanSeek)
        {
            fileStream.Position = 0;
        }

        using var form = new MultipartFormDataContent();
        var streamContent = new StreamContent(fileStream);
        streamContent.Headers.ContentType = new MediaTypeHeaderValue(GetContentType(ext));
        form.Add(streamContent, "file", Path.GetFileName(originalFileName));
        form.Add(new StringContent(_apiKey), "api_key");
        form.Add(new StringContent(timestamp), "timestamp");
        form.Add(new StringContent(assetFolder), "asset_folder");
        form.Add(new StringContent(publicId), "public_id");
        form.Add(new StringContent(signature), "signature");

        var endpoint = $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(_cloudName)}/{resourceType}/upload";
        using var response = await SharedHttp.PostAsync(endpoint, form, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);

        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"Upload Cloudinary thất bại (HTTP {(int)response.StatusCode}): {body}");
        }

        using var doc = JsonDocument.Parse(body);
        var secureUrl = doc.RootElement.TryGetProperty("secure_url", out var urlProp)
            ? urlProp.GetString()
            : null;

        if (string.IsNullOrWhiteSpace(secureUrl))
        {
            throw new InvalidOperationException("Cloudinary không trả về secure_url hợp lệ.");
        }

        return isRaw ? secureUrl : InjectAutoOptimize(secureUrl);
    }

    public async Task<IReadOnlyList<MediaFileDto>> ListImagesAsync(
        string? subFolder = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var requested = Path.GetFileName(subFolder?.Trim() ?? string.Empty).ToLowerInvariant();
        var hasSpecificFolder = !string.IsNullOrEmpty(requested)
            && requested != "all"
            && CmsManagedFolders.Contains(requested);

        var prefix = hasSpecificFolder
            ? $"{_rootFolder}/{requested}/"
            : $"{_rootFolder}/";

        var endpoint =
            $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(_cloudName)}/resources/image/upload" +
            $"?prefix={Uri.EscapeDataString(prefix)}&max_results=500";

        using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
        var basicAuth = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{_apiKey}:{_apiSecret}"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", basicAuth);

        using var response = await SharedHttp.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"Đọc danh sách ảnh Cloudinary thất bại (HTTP {(int)response.StatusCode}).");
        }

        var keyword = search?.Trim();
        var results = new List<MediaFileDto>();

        using var doc = JsonDocument.Parse(body);
        if (!doc.RootElement.TryGetProperty("resources", out var resources) ||
            resources.ValueKind != JsonValueKind.Array)
        {
            return results;
        }

        var rootPrefix = $"{_rootFolder}/";
        foreach (var item in resources.EnumerateArray())
        {
            var publicId = item.TryGetProperty("public_id", out var pidProp) ? pidProp.GetString() ?? string.Empty : string.Empty;
            if (!publicId.StartsWith(rootPrefix, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var relPath = publicId[rootPrefix.Length..];
            var parts = relPath.Split('/', 2, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length != 2)
            {
                continue;
            }

            var folder = parts[0].ToLowerInvariant();
            if (!CmsManagedFolders.Contains(folder))
            {
                continue;
            }
            if (hasSpecificFolder && !string.Equals(folder, requested, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var format = item.TryGetProperty("format", out var fmtProp) ? fmtProp.GetString() : null;
            var fileName = string.IsNullOrWhiteSpace(format) ? parts[1] : $"{parts[1]}.{format}";
            if (!string.IsNullOrEmpty(keyword)
                && !fileName.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                && !folder.Contains(keyword, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var secureUrl = item.TryGetProperty("secure_url", out var urlProp) ? urlProp.GetString() ?? string.Empty : string.Empty;
            var sizeBytes = item.TryGetProperty("bytes", out var bytesProp) ? bytesProp.GetInt64() : 0L;
            var createdAtStr = item.TryGetProperty("created_at", out var dateProp) ? dateProp.GetString() : null;
            var updatedAt = DateTime.TryParse(createdAtStr, out var parsedDate) ? parsedDate.ToUniversalTime() : DateTime.UtcNow;

            results.Add(new MediaFileDto(fileName, InjectAutoOptimize(secureUrl), folder, sizeBytes, updatedAt));
        }

        return [.. results
            .OrderByDescending(x => x.UpdatedAt)
            .ThenBy(x => x.FileName, StringComparer.OrdinalIgnoreCase)];
    }

    public async Task<bool> DeleteImageAsync(string relativeUrl, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(relativeUrl))
        {
            return false;
        }

        if (!Uri.TryCreate(relativeUrl.Trim(), UriKind.Absolute, out var uri))
        {
            throw new ArgumentException("Đường dẫn ảnh Cloudinary không hợp lệ.");
        }

        if (!string.Equals(uri.Host, "res.cloudinary.com", StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Đường dẫn ảnh không thuộc Cloudinary hệ thống.");
        }

        var expectedCloudPrefix = $"/{_cloudName}/";
        if (!uri.AbsolutePath.StartsWith(expectedCloudPrefix, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Đường dẫn ảnh không thuộc tài khoản Cloudinary của hệ thống.");
        }

        var isRaw = uri.AbsolutePath.Contains("/raw/upload/", StringComparison.OrdinalIgnoreCase);
        var resourceType = isRaw ? "raw" : "image";

        var rootSegment = $"/{_rootFolder}/";
        var rootIdx = uri.AbsolutePath.IndexOf(rootSegment, StringComparison.OrdinalIgnoreCase);
        if (rootIdx < 0)
        {
            throw new ArgumentException("Không xác định được public_id hợp lệ từ đường dẫn ảnh.");
        }

        var pathWithExt = Uri.UnescapeDataString(uri.AbsolutePath[(rootIdx + 1)..]).Trim('/');
        if (string.IsNullOrWhiteSpace(pathWithExt) || pathWithExt.Contains("..", StringComparison.Ordinal))
        {
            throw new ArgumentException("Tên tệp ảnh không hợp lệ.");
        }

        var publicId = isRaw
            ? pathWithExt
            : StripExtension(pathWithExt);

        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        var signature = ComputeSignature(new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["public_id"] = publicId,
            ["timestamp"] = timestamp
        });

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["public_id"] = publicId,
            ["api_key"] = _apiKey,
            ["timestamp"] = timestamp,
            ["signature"] = signature
        });

        var endpoint = $"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(_cloudName)}/{resourceType}/destroy";
        using var response = await SharedHttp.PostAsync(endpoint, form, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"Xóa ảnh Cloudinary thất bại (HTTP {(int)response.StatusCode}).");
        }

        using var doc = JsonDocument.Parse(body);
        var result = doc.RootElement.TryGetProperty("result", out var resProp) ? resProp.GetString() : null;
        return string.Equals(result, "ok", StringComparison.OrdinalIgnoreCase);
    }

    private string ComputeSignature(SortedDictionary<string, string> parameters)
    {
        var toSign = string.Join("&", parameters.Select(kv => $"{kv.Key}={kv.Value}")) + _apiSecret;
        var hash = SHA1.HashData(Encoding.UTF8.GetBytes(toSign));
        return Convert.ToHexStringLower(hash);
    }

    private static string InjectAutoOptimize(string secureUrl)
    {
        const string marker = "/image/upload/";
        if (string.IsNullOrWhiteSpace(secureUrl) ||
            secureUrl.Contains("/image/upload/f_auto", StringComparison.OrdinalIgnoreCase))
        {
            return secureUrl;
        }

        var idx = secureUrl.IndexOf(marker, StringComparison.OrdinalIgnoreCase);
        return idx < 0
            ? secureUrl
            : secureUrl.Insert(idx + marker.Length, "f_auto,q_auto/");
    }

    private static string StripExtension(string publicPath)
    {
        var lastSlash = publicPath.LastIndexOf('/');
        var lastDot = publicPath.LastIndexOf('.');
        return lastDot > lastSlash ? publicPath[..lastDot] : publicPath;
    }

    private static string GetContentType(string ext) => ext.ToLowerInvariant() switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".pdf" => "application/pdf",
        _ => "application/octet-stream"
    };
}
