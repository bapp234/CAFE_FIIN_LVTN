using System.IO;
using System.Security.Cryptography;

namespace FiinCoffee.Pos.Services;

/// <summary>
/// Bộ kiểm tra phiên bản SemVer, checksum SHA-256 và URL máy chủ Backend cho POS Auto-Updater.
/// </summary>
public static class PosVersionValidator
{
    /// <summary>
    /// Chuẩn hóa chuỗi tag (ví dụ "pos-v1.2.3", "v1.2.3+abc123") về phần số phiên bản "1.2.3".
    /// </summary>
    public static string NormalizeVersion(string? rawVersion)
    {
        if (string.IsNullOrWhiteSpace(rawVersion))
            return "0.0.0";

        var cleaned = rawVersion.Trim();
        if (cleaned.StartsWith("pos-v", StringComparison.OrdinalIgnoreCase))
            cleaned = cleaned[5..];
        else if (cleaned.StartsWith("v", StringComparison.OrdinalIgnoreCase))
            cleaned = cleaned[1..];

        var plusIdx = cleaned.IndexOf('+');
        if (plusIdx >= 0)
            cleaned = cleaned[..plusIdx];

        // TODO [Middle Drill]: Bổ sung hỗ trợ so sánh hậu tố pre-release (-beta.1, -rc.1) nếu muốn triển khai kênh thử nghiệm riêng trước khi release chính thức.
        var dashIdx = cleaned.IndexOf('-');
        if (dashIdx >= 0)
            cleaned = cleaned[..dashIdx];

        return cleaned.Trim();
    }

    /// <summary>
    /// Trả về true nếu candidateTag mới hơn currentVersion theo chuẩn Major.Minor.Patch.
    /// </summary>
    public static bool IsNewerVersion(string? currentVersion, string? candidateTag)
    {
        if (!TryParseThreePartVersion(NormalizeVersion(currentVersion), out var current))
            return false;
        if (!TryParseThreePartVersion(NormalizeVersion(candidateTag), out var candidate))
            return false;

        return candidate > current;
    }

    public static string ComputeFileSha256(string filePath)
    {
        using var stream = File.OpenRead(filePath);
        var hashBytes = SHA256.HashData(stream);
        return Convert.ToHexString(hashBytes).ToLowerInvariant();
    }

    public static bool VerifyFileSha256(string filePath, string? expectedSha256)
    {
        if (string.IsNullOrWhiteSpace(expectedSha256))
            return true;

        var actual = ComputeFileSha256(filePath);
        return string.Equals(actual, expectedSha256.Trim(), StringComparison.OrdinalIgnoreCase);
    }

    public static bool TryNormalizeHttpUrl(string? rawUrl, out string normalized)
    {
        normalized = string.Empty;
        if (string.IsNullOrWhiteSpace(rawUrl))
            return false;

        var trimmed = rawUrl.Trim().TrimEnd('/');
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
            return false;

        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            return false;

        normalized = trimmed;
        return true;
    }

    private static bool TryParseThreePartVersion(string input, out Version version)
    {
        var parts = input.Split('.', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0 || parts.Length > 4)
        {
            version = new Version(0, 0, 0);
            return false;
        }

        var major = 0;
        var minor = 0;
        var patch = 0;

        if (!int.TryParse(parts[0], out major) || major < 0)
        {
            version = new Version(0, 0, 0);
            return false;
        }

        if (parts.Length >= 2 && (!int.TryParse(parts[1], out minor) || minor < 0))
        {
            version = new Version(0, 0, 0);
            return false;
        }

        if (parts.Length >= 3 && (!int.TryParse(parts[2], out patch) || patch < 0))
        {
            version = new Version(0, 0, 0);
            return false;
        }

        version = new Version(major, minor, patch);
        return true;
    }
}
