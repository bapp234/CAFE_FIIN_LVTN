using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace FiinCoffee.Api.Services;

public sealed class VnPayOptions
{
    public string TmnCode { get; set; } = string.Empty;
    public string HashSecret { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    public string ReturnUrl { get; set; } = "http://localhost:5107/api/v1/payments/vnpay-return";
    public string FrontendReturnUrl { get; set; } = "http://localhost:4200/tai-khoan";
    public string Version { get; set; } = "2.1.0";
    public string Command { get; set; } = "pay";
    public string CurrCode { get; set; } = "VND";
    public string Locale { get; set; } = "vn";
}

/// <summary>
/// Dịch vụ ký và xác thực chữ ký HMAC-SHA512 chuẩn VNPay Sandbox v2.1.0 (0 thư viện ngoài).
/// </summary>
public sealed class VnPayService(IOptions<VnPayOptions> optionsAccessor)
{
    private readonly VnPayOptions _opt = optionsAccessor.Value;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_opt.TmnCode) && !string.IsNullOrWhiteSpace(_opt.HashSecret);

    public string FrontendReturnUrl => _opt.FrontendReturnUrl;

    public string BuildPaymentUrl(string orderCode, decimal amountVnd, string orderInfo, string clientIp)
    {
        if (!IsConfigured)
            throw new InvalidOperationException("Chưa cấu hình VnPay:TmnCode và VnPay:HashSecret trong appsettings / User Secrets.");

        var vnNow = DateTime.UtcNow.AddHours(7);
        var amountMinor = Convert.ToInt64(Math.Round(amountVnd, 0, MidpointRounding.AwayFromZero)) * 100L;

        var fields = new SortedList<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Version"]    = _opt.Version,
            ["vnp_Command"]    = _opt.Command,
            ["vnp_TmnCode"]    = _opt.TmnCode,
            ["vnp_Amount"]     = amountMinor.ToString(),
            ["vnp_CurrCode"]   = _opt.CurrCode,
            ["vnp_TxnRef"]     = orderCode,
            ["vnp_OrderInfo"]  = orderInfo,
            ["vnp_OrderType"]  = "other",
            ["vnp_Locale"]     = _opt.Locale,
            ["vnp_ReturnUrl"]  = _opt.ReturnUrl,
            ["vnp_IpAddr"]     = string.IsNullOrWhiteSpace(clientIp) ? "127.0.0.1" : clientIp,
            ["vnp_CreateDate"] = vnNow.ToString("yyyyMMddHHmmss"),
            ["vnp_ExpireDate"] = vnNow.AddMinutes(15).ToString("yyyyMMddHHmmss"),
        };

        var queryString = BuildEncodedQuery(fields);
        var signature = ComputeHmacSha512(_opt.HashSecret, queryString);
        return $"{_opt.BaseUrl}?{queryString}&vnp_SecureHash={signature}";
    }

    public bool VerifySignature(IQueryCollection query)
    {
        if (!IsConfigured) return false;

        var receivedHash = query["vnp_SecureHash"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(receivedHash)) return false;

        var fields = new SortedList<string, string>(StringComparer.Ordinal);
        foreach (var (key, value) in query)
        {
            if (string.IsNullOrWhiteSpace(key) || !key.StartsWith("vnp_", StringComparison.Ordinal))
                continue;
            if (key.Equals("vnp_SecureHash", StringComparison.Ordinal) ||
                key.Equals("vnp_SecureHashType", StringComparison.Ordinal))
                continue;

            var strVal = value.FirstOrDefault();
            if (!string.IsNullOrEmpty(strVal))
                fields[key] = strVal;
        }

        var rawData = BuildEncodedQuery(fields);
        var expectedHash = ComputeHmacSha512(_opt.HashSecret, rawData);

        var left = Encoding.UTF8.GetBytes(expectedHash.ToLowerInvariant());
        var right = Encoding.UTF8.GetBytes(receivedHash.Trim().ToLowerInvariant());
        return left.Length == right.Length && CryptographicOperations.FixedTimeEquals(left, right);
    }

    private static string BuildEncodedQuery(SortedList<string, string> fields)
    {
        var sb = new StringBuilder();
        foreach (var (key, val) in fields)
        {
            if (string.IsNullOrEmpty(val)) continue;
            if (sb.Length > 0) sb.Append('&');
            sb.Append(WebUtility.UrlEncode(key));
            sb.Append('=');
            sb.Append(WebUtility.UrlEncode(val));
        }
        return sb.ToString();
    }

    private static string ComputeHmacSha512(string secret, string data)
    {
        var keyBytes = Encoding.UTF8.GetBytes(secret);
        var dataBytes = Encoding.UTF8.GetBytes(data);
        using var hmac = new HMACSHA512(keyBytes);
        var hash = hmac.ComputeHash(dataBytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}
