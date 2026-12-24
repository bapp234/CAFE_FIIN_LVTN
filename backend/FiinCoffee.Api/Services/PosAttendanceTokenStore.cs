using System.Collections.Concurrent;
using System.Security.Cryptography;

namespace FiinCoffee.Api.Services;

public sealed record PosAttendanceTokenEntry(
    string Code,
    string QrPayload,
    int BranchId,
    string BranchName,
    string TerminalCode,
    DateTime IssuedAtUtc,
    DateTime ExpiresAtUtc,
    DateTime AcceptUntilUtc);

/// <summary>
/// Kho lưu trữ mã QR động / mã 6 ký tự chấm công tại quầy POS (xoay mỗi 60 giây + 10s đệm).
/// Thread-safe, tự dọn các token đã hết hạn để tránh rò rỉ bộ nhớ.
/// </summary>
public sealed class PosAttendanceTokenStore
{
    public const int TokenTtlSeconds = 60;
    public const int GraceSeconds = 10;
    public const string QrPrefix = "FIIN-POS-ATT:";

    private const string Alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private readonly ConcurrentDictionary<string, PosAttendanceTokenEntry> _tokens = new(StringComparer.OrdinalIgnoreCase);

    public PosAttendanceTokenEntry IssueToken(int branchId, string branchName, string terminalCode)
    {
        PruneExpired();

        var now = DateTime.UtcNow;
        var code = GenerateCode();
        var entry = new PosAttendanceTokenEntry(
            Code: code,
            QrPayload: $"{QrPrefix}{code}",
            BranchId: branchId,
            BranchName: branchName,
            TerminalCode: terminalCode,
            IssuedAtUtc: now,
            ExpiresAtUtc: now.AddSeconds(TokenTtlSeconds),
            AcceptUntilUtc: now.AddSeconds(TokenTtlSeconds + GraceSeconds));

        _tokens[code] = entry;
        return entry;
    }

    public bool TryValidateCode(string? rawInput, out PosAttendanceTokenEntry? entry)
    {
        entry = null;
        if (string.IsNullOrWhiteSpace(rawInput)) return false;

        var normalized = rawInput.Trim();
        if (normalized.StartsWith(QrPrefix, StringComparison.OrdinalIgnoreCase))
        {
            normalized = normalized[QrPrefix.Length..].Trim();
        }
        normalized = normalized.ToUpperInvariant();

        if (!_tokens.TryGetValue(normalized, out var found))
            return false;

        if (found.AcceptUntilUtc < DateTime.UtcNow)
        {
            _tokens.TryRemove(normalized, out _);
            return false;
        }

        entry = found;
        return true;
    }

    private void PruneExpired()
    {
        var now = DateTime.UtcNow;
        foreach (var kv in _tokens)
        {
            if (kv.Value.AcceptUntilUtc < now)
            {
                _tokens.TryRemove(kv.Key, out _);
            }
        }
    }

    private static string GenerateCode()
    {
        var bytes = RandomNumberGenerator.GetBytes(6);
        var chars = new char[6];
        for (var i = 0; i < 6; i++)
        {
            chars[i] = Alphabet[bytes[i] % Alphabet.Length];
        }
        return new string(chars);
    }
}
