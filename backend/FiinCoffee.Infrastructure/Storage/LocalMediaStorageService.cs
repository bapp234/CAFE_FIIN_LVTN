using FiinCoffee.Core.Interfaces.Common;

namespace FiinCoffee.Infrastructure.Storage;

public class LocalMediaStorageService : IMediaStorageService
{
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

    private readonly string _basePublicAssetsPath;

    public LocalMediaStorageService()
    {
        var currentDir = Directory.GetCurrentDirectory();
        var solutionRoot = Directory.GetParent(currentDir)?.FullName ?? currentDir;
        var frontendAssets = Path.Combine(solutionRoot, "frontend", "public", "assets", "images");

        _basePublicAssetsPath = Directory.Exists(Path.Combine(solutionRoot, "frontend"))
            ? frontendAssets
            : Path.Combine(currentDir, "wwwroot", "assets", "images");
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
        var targetDirectory = Path.GetFullPath(Path.Combine(_basePublicAssetsPath, cleanFolder));
        var rootFullPath = Path.GetFullPath(_basePublicAssetsPath);
        if (!targetDirectory.StartsWith(rootFullPath, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Thư mục lưu trữ không hợp lệ.");
        }

        if (!Directory.Exists(targetDirectory))
        {
            Directory.CreateDirectory(targetDirectory);
        }

        var safeFileName = $"{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var fullFilePath = Path.GetFullPath(Path.Combine(targetDirectory, safeFileName));

        await using var output = new FileStream(fullFilePath, FileMode.Create, FileAccess.Write, FileShare.None);
        await fileStream.CopyToAsync(output, cancellationToken);

        return $"/assets/images/{cleanFolder}/{safeFileName}";
    }

    public Task<IReadOnlyList<MediaFileDto>> ListImagesAsync(
        string? subFolder = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var results = new List<MediaFileDto>();
        if (!Directory.Exists(_basePublicAssetsPath))
        {
            return Task.FromResult<IReadOnlyList<MediaFileDto>>(results);
        }

        var foldersToScan = new List<string>();
        var requested = Path.GetFileName(subFolder?.Trim() ?? string.Empty).ToLowerInvariant();
        if (!string.IsNullOrEmpty(requested) && requested != "all" && CmsManagedFolders.Contains(requested))
        {
            foldersToScan.Add(requested);
        }
        else
        {
            foldersToScan.AddRange(CmsManagedFolders);
        }

        var rootFullPath = Path.GetFullPath(_basePublicAssetsPath);
        var keyword = search?.Trim().ToLowerInvariant();

        foreach (var folder in foldersToScan)
        {
            var dirPath = Path.GetFullPath(Path.Combine(_basePublicAssetsPath, folder));
            if (!dirPath.StartsWith(rootFullPath, StringComparison.OrdinalIgnoreCase) || !Directory.Exists(dirPath))
            {
                continue;
            }

            foreach (var filePath in Directory.EnumerateFiles(dirPath))
            {
                cancellationToken.ThrowIfCancellationRequested();
                var ext = Path.GetExtension(filePath);
                if (!AllowedExtensions.Contains(ext))
                {
                    continue;
                }

                var info = new FileInfo(filePath);
                if (!string.IsNullOrEmpty(keyword) &&
                    !info.Name.Contains(keyword, StringComparison.OrdinalIgnoreCase) &&
                    !folder.Contains(keyword, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                results.Add(new MediaFileDto(
                    info.Name,
                    $"/assets/images/{folder}/{info.Name}",
                    folder,
                    info.Length,
                    info.LastWriteTime
                ));
            }
        }

        var ordered = results
            .OrderByDescending(x => x.UpdatedAt)
            .ThenBy(x => x.FileName, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return Task.FromResult<IReadOnlyList<MediaFileDto>>(ordered);
    }

    public Task<bool> DeleteImageAsync(string relativeUrl, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(relativeUrl))
        {
            return Task.FromResult(false);
        }

        var normalized = relativeUrl.Trim().Replace('\\', '/');
        const string prefix = "/assets/images/";
        if (!normalized.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Đường dẫn ảnh không hợp lệ.");
        }

        var subPath = normalized[prefix.Length..];
        var parts = subPath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length != 2)
        {
            throw new ArgumentException("Đường dẫn tệp ảnh không hợp lệ.");
        }

        var folder = parts[0].ToLowerInvariant();
        var fileName = Path.GetFileName(parts[1]);
        if (!AllowedSubFolders.Contains(folder) || string.IsNullOrWhiteSpace(fileName))
        {
            throw new ArgumentException("Không được phép xóa tệp ngoài thư mục quản lý.");
        }

        var rootFullPath = Path.GetFullPath(_basePublicAssetsPath);
        var fullFilePath = Path.GetFullPath(Path.Combine(_basePublicAssetsPath, folder, fileName));
        if (!fullFilePath.StartsWith(rootFullPath, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Đường dẫn xóa tệp không hợp lệ.");
        }

        if (!File.Exists(fullFilePath))
        {
            return Task.FromResult(false);
        }

        File.Delete(fullFilePath);
        return Task.FromResult(true);
    }
}
