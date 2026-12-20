using System.Net.Http.Headers;
using System.Net.Mime;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using FiinCoffee.Core.Interfaces.Common;
using Microsoft.Extensions.Configuration;

namespace FiinCoffee.Infrastructure.Storage;

/// <summary>
/// Lưu trữ ảnh lên Azure Blob Storage (Container public đọc ảnh: media).
/// Tự động kích hoạt khi có cấu hình Storage:AzureBlobConnectionString trên Azure App Service.
/// </summary>
public sealed class AzureBlobMediaStorageService : IMediaStorageService
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".webp", ".jpg", ".jpeg", ".png", ".gif", ".pdf"
    };

    private static readonly HashSet<string> AllowedSubFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        "cms", "articles", "banners", "about", "hero", "products", "payments"
    };

    private readonly BlobContainerClient _containerClient;

    public AzureBlobMediaStorageService(IConfiguration configuration)
    {
        var connectionString = configuration["Storage:AzureBlobConnectionString"];
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("Thiếu cấu hình Storage:AzureBlobConnectionString.");
        }

        var containerName = configuration["Storage:AzureBlobContainer"];
        if (string.IsNullOrWhiteSpace(containerName))
        {
            containerName = "media";
        }

        var serviceClient = new BlobServiceClient(connectionString);
        _containerClient = serviceClient.GetBlobContainerClient(containerName.Trim().ToLowerInvariant());
    }

    public async Task<string> SaveImageAsync(
        Stream fileStream,
        string originalFileName,
        string subFolder,
        CancellationToken cancellationToken = default)
    {
        // TODO [Middle Drill]:
        // 1. Validate fileStream != null && fileStream.Length > 0 (ném ArgumentException nếu rỗng).
        // 2. Lấy extension từ originalFileName, kiểm tra AllowedExtensions.Contains(ext).
        // 3. Làm sạch subFolder bằng Path.GetFileName(...) -> nếu không thuộc AllowedSubFolders thì fallback về "cms".
        // 4. Tạo blobName duy nhất: $"{cleanFolder}/{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}{ext.ToLowerInvariant()}".
        // 5. Đảm bảo Reset stream về 0 nếu CanSeek == true, sau đó upload bằng BlobUploadOptions có ContentType (dùng GetContentType(ext)).
        // 6. Trả về URL công khai đầy đủ: blobClient.Uri.ToString().
        if (fileStream == null || fileStream.Length == 0)
        {
            throw new ArgumentException("File stream is null or empty.");
        }

        var ext = Path.GetExtension(originalFileName);
        if (!AllowedExtensions.Contains(ext))
        {
            throw new ArgumentException($"File extension {ext} is not allowed.");
        }

        var cleanFolder = Path.GetFileName(subFolder?.Trim() ?? string.Empty).ToLowerInvariant();
        if (!AllowedSubFolders.Contains(cleanFolder))
        {
            cleanFolder = "cms";
        }

        var blobName = $"{cleanFolder}/{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}{ext.ToLowerInvariant()}";

        if (fileStream.CanSeek)
        {
            fileStream.Position = 0;
        }

        var blobClient = _containerClient.GetBlobClient(blobName);

        var options = new BlobUploadOptions
        {
            HttpHeaders = new BlobHttpHeaders { ContentType = GetContentType(ext) }
        };
        await blobClient.UploadAsync(fileStream, options, cancellationToken);
        return blobClient.Uri.ToString();
    }

    public async Task<IReadOnlyList<MediaFileDto>> ListImagesAsync(
        string? subFolder = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var requested = Path.GetFileName(subFolder?.Trim() ?? string.Empty).ToLowerInvariant();
        var hasSpecificFolder = !string.IsNullOrEmpty(requested)
            && requested != "all"
            && AllowedSubFolders.Contains(requested);
        // Ảnh sản phẩm seed có thể nằm ở root container (không có prefix thư mục),
        // nên khi lọc "products" hoặc "all" sẽ quét toàn bộ container rồi lọc theo folder chuẩn.
        string? prefix = hasSpecificFolder && requested != "products"
            ? $"{requested}/"
            : null;

        var keyword = search?.Trim();
        var results = new List<MediaFileDto>();

        await foreach (var blob in _containerClient.GetBlobsAsync(
            traits: BlobTraits.None,
            states: BlobStates.None,
            prefix: prefix,
            cancellationToken: cancellationToken))
        {
            var parts = blob.Name.Split('/', 2, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0)
            {
                continue;
            }

            var folder = parts.Length == 2 ? parts[0].ToLowerInvariant() : "products";
            var fileName = Path.GetFileName(parts.Length == 2 ? parts[1] : parts[0]);
            var ext = Path.GetExtension(fileName);
            if (!AllowedSubFolders.Contains(folder) || !AllowedExtensions.Contains(ext))
            {
                continue;
            }

            if (hasSpecificFolder && !string.Equals(folder, requested, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (!string.IsNullOrEmpty(keyword)
                && !fileName.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                && !folder.Contains(keyword, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var blobUrl = _containerClient.GetBlobClient(blob.Name).Uri.ToString();
            var sizeBytes = blob.Properties.ContentLength ?? 0L;
            var updatedAt = blob.Properties.LastModified?.UtcDateTime ?? DateTime.UtcNow;

            results.Add(new MediaFileDto(fileName, blobUrl, folder, sizeBytes, updatedAt));
        }

        return [.. results
            .OrderByDescending(x => x.UpdatedAt)
            .ThenBy(x => x.FileName, StringComparer.OrdinalIgnoreCase)];
    }

    public async Task<bool> DeleteImageAsync(string relativeUrl, CancellationToken cancellationToken = default)
    {
        // TODO [Middle Drill] - Hướng dẫn viết từng bước (Input mẫu: "https://stfiincoffee2026.blob.core.windows.net/media/products/20261213_abc.png"):
        //
        // BƯỚC 1: Chặn đầu vào rỗng
        //   - Nếu string.IsNullOrWhiteSpace(relativeUrl) -> return false;
        //
        // BƯỚC 2: Parse URL và kiểm tra đúng Host của Storage Account mình (chống giả mạo URL / SSRF)
        //   - Dùng: if (!Uri.TryCreate(relativeUrl.Trim(), UriKind.Absolute, out var uri))
        //              throw new ArgumentException("Đường dẫn ảnh không hợp lệ.");
        //   - So sánh host (không phân biệt hoa thường):
        //     !string.Equals(uri.Host, _containerClient.Uri.Host, StringComparison.OrdinalIgnoreCase)
        //     -> nếu khác nhau, ném ArgumentException("Đường dẫn ảnh không thuộc kho lưu trữ hệ thống.");
        //
        // BƯỚC 3: Kiểm tra đúng Container và cắt lấy blobName
        //   - uri.AbsolutePath sẽ có dạng: "/media/products/20261213_abc.png"
        //   - Tạo biến: var containerPrefix = $"/{_containerClient.Name}/";  // ví dụ "/media/"
        //   - Kiểm tra !uri.AbsolutePath.StartsWith(containerPrefix, StringComparison.OrdinalIgnoreCase)
        //     -> nếu sai, ném ArgumentException("Đường dẫn không thuộc container media.");
        //   - Cắt bỏ containerPrefix ở đầu bằng range [containerPrefix.Length..] và giải mã %20 nếu có:
        //     var blobName = Uri.UnescapeDataString(uri.AbsolutePath[containerPrefix.Length..]).TrimStart('/');
        //     // Kết quả lúc này là: "products/20261213_abc.png"
        //   - Chặn path traversal & chuỗi rỗng:
        //     if (string.IsNullOrWhiteSpace(blobName) || blobName.Contains("..", StringComparison.Ordinal))
        //         throw new ArgumentException("Tên tệp ảnh không hợp lệ.");
        //
        // BƯỚC 4: Gọi Azure SDK xóa blob (kèm snapshot nếu có) và trả kết quả bool
        //   - var response = await _containerClient.DeleteBlobIfExistsAsync(
        //         blobName,
        //         DeleteSnapshotsOption.IncludeSnapshots,
        //         cancellationToken: cancellationToken);
        //   - return response.Value; // true = đã xóa, false = không tìm thấy blob trên Azure
        if (string.IsNullOrWhiteSpace(relativeUrl))
        {
            return false;
        }
        if (!Uri.TryCreate(relativeUrl.Trim(), UriKind.Absolute, out var uri))
        {
            throw new ArgumentException("Invalid path");
        }
        if (!string.Equals(uri.Host, _containerClient.Uri.Host, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Path is not part of the system repository");
        }
        var containerPrefix = $"/{_containerClient.Name}/";
        if (!uri.AbsolutePath.StartsWith(containerPrefix, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Path is not part of the container media");
        }
        var blobName = Uri.UnescapeDataString(uri.AbsolutePath[containerPrefix.Length..]).TrimStart('/');
        if (string.IsNullOrWhiteSpace(blobName) || blobName.Contains("..", StringComparison.Ordinal))
        {
            throw new ArgumentException("Invalid file name");
        }
        var response = await _containerClient.DeleteBlobIfExistsAsync(
            blobName,
            DeleteSnapshotsOption.IncludeSnapshots,
            cancellationToken: cancellationToken
        );
        return response.Value;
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
