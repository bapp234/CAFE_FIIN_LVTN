namespace FiinCoffee.Core.Interfaces.Common;

public sealed record MediaFileDto(
    string FileName,
    string Url,
    string Folder,
    long SizeBytes,
    DateTime UpdatedAt
);

public interface IMediaStorageService
{
    Task<string> SaveImageAsync(Stream fileStream, string originalFileName, string subFolder, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<MediaFileDto>> ListImagesAsync(string? subFolder = null, string? search = null, CancellationToken cancellationToken = default);
    Task<bool> DeleteImageAsync(string relativeUrl, CancellationToken cancellationToken = default);
}
