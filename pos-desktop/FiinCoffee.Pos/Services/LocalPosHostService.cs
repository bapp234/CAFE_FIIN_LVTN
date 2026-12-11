using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace FiinCoffee.Pos.Services;

/// <summary>
/// Mini HTTP Host nội bộ (127.0.0.1) phục vụ gói Angular POS (wwwroot/)
/// đồng thời Reverse Proxy cùng origin cho /api/* và media của Backend.
/// Nhờ vậy POS Desktop không gặp lỗi CORS, Mixed-Content hay mất HttpOnly Cookie.
/// </summary>
public sealed class LocalPosHostService : IDisposable
{
    private static readonly HashSet<string> HopByHopHeaders = new(StringComparer.OrdinalIgnoreCase)
    {
        "Connection",
        "Keep-Alive",
        "Proxy-Authenticate",
        "Proxy-Authorization",
        "TE",
        "Trailers",
        "Transfer-Encoding",
        "Upgrade",
        "Host",
        "Content-Length",
        "Expect",
    };

    private static readonly string[] BackendProxyPrefixes =
    [
        "/api/",
        "/uploads/",
        "/assets/images/articles/",
        "/assets/images/banners/",
        "/assets/images/cms/",
        "/assets/images/products/",
        "/assets/images/about/",
    ];

    private static readonly Dictionary<string, string> MimeTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "application/javascript; charset=utf-8",
        [".mjs"] = "application/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".ico"] = "image/x-icon",
        [".woff"] = "font/woff",
        [".woff2"] = "font/woff2",
        [".ttf"] = "font/ttf",
    };

    private readonly string _wwwrootPath;
    private readonly Func<string> _getBackendBaseUrl;
    private readonly HttpClient _proxyClient;
    private HttpListener? _listener;
    private CancellationTokenSource? _cts;
    private Task? _listenLoopTask;

    public int Port { get; private set; }
    public string BaseUrl => $"http://127.0.0.1:{Port}";

    public LocalPosHostService(string wwwrootPath, Func<string> getBackendBaseUrl)
    {
        _wwwrootPath = Path.GetFullPath(wwwrootPath);
        _getBackendBaseUrl = getBackendBaseUrl;
        _proxyClient = new HttpClient(new HttpClientHandler
        {
            UseCookies = false,
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.All,
        })
        {
            Timeout = TimeSpan.FromSeconds(60),
        };
    }

    public string Start(int preferredPort = 4299)
    {
        Port = FindAvailablePort(preferredPort);
        _listener = new HttpListener();
        _listener.Prefixes.Add($"{BaseUrl}/");
        _listener.Start();

        _cts = new CancellationTokenSource();
        _listenLoopTask = Task.Run(() => ListenLoopAsync(_cts.Token));
        return BaseUrl;
    }

    private async Task ListenLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && _listener is { IsListening: true })
        {
            try
            {
                var context = await _listener.GetContextAsync().WaitAsync(ct);
                _ = Task.Run(() => HandleRequestAsync(context, ct), ct);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (HttpListenerException)
            {
                break;
            }
            catch
            {
                // Giữ vòng lặp ổn định với các lỗi socket đơn lẻ
            }
        }
    }

    private async Task HandleRequestAsync(HttpListenerContext context, CancellationToken ct)
    {
        try
        {
            var rawPath = context.Request.Url?.AbsolutePath ?? "/";

            if (ShouldProxyToBackend(rawPath))
            {
                await ProxyToBackendAsync(context, ct);
                return;
            }

            await ServeStaticOrSpaAsync(context, rawPath, ct);
        }
        catch (Exception ex)
        {
            try
            {
                context.Response.StatusCode = 502;
                context.Response.ContentType = "application/json; charset=utf-8";
                var payload = Encoding.UTF8.GetBytes(
                    $$"""{"success":false,"message":"Lỗi kết nối máy chủ Backend ({{EscapeJson(ex.Message)}})."}""");
                await context.Response.OutputStream.WriteAsync(payload, ct);
            }
            catch
            {
                // Ignore response stream close errors
            }
        }
        finally
        {
            try
            {
                context.Response.Close();
            }
            catch
            {
                // Ignore
            }
        }
    }

    private static bool ShouldProxyToBackend(string path)
    {
        foreach (var prefix in BackendProxyPrefixes)
        {
            if (path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    private async Task ProxyToBackendAsync(HttpListenerContext context, CancellationToken ct)
    {
        var req = context.Request;
        var backendOrigin = _getBackendBaseUrl().TrimEnd('/');
        var targetUrl = $"{backendOrigin}{req.RawUrl}";

        using var forwardReq = new HttpRequestMessage(new HttpMethod(req.HttpMethod), targetUrl);

        if (req.HasEntityBody)
        {
            var bodyStream = new MemoryStream();
            await req.InputStream.CopyToAsync(bodyStream, ct);
            bodyStream.Position = 0;
            forwardReq.Content = new StreamContent(bodyStream);
            if (!string.IsNullOrWhiteSpace(req.ContentType))
            {
                forwardReq.Content.Headers.TryAddWithoutValidation("Content-Type", req.ContentType);
            }
        }

        foreach (string headerName in req.Headers.AllKeys.Where(k => k is not null)!)
        {
            if (HopByHopHeaders.Contains(headerName) ||
                headerName.Equals("Content-Type", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var values = req.Headers.GetValues(headerName);
            if (values is null) continue;

            if (!forwardReq.Headers.TryAddWithoutValidation(headerName, values))
            {
                forwardReq.Content?.Headers.TryAddWithoutValidation(headerName, values);
            }
        }

        using var backendRes = await _proxyClient.SendAsync(forwardReq, HttpCompletionOption.ResponseHeadersRead, ct);
        var res = context.Response;
        res.StatusCode = (int)backendRes.StatusCode;

        foreach (var header in backendRes.Headers)
        {
            if (HopByHopHeaders.Contains(header.Key))
                continue;

            if (header.Key.Equals("Set-Cookie", StringComparison.OrdinalIgnoreCase))
            {
                foreach (var cookie in header.Value)
                {
                    // Local host chạy trên http://127.0.0.1 (cùng origin) nên gỡ cờ Secure và chuyển SameSite=None -> Lax
                    // để Edge WebView2 luôn lưu được Cookie khi kết nối Backend HTTPS (Azure App Service).
                    var normalizedCookie = Regex.Replace(cookie, @";\s*Secure\b", "", RegexOptions.IgnoreCase);
                    normalizedCookie = Regex.Replace(normalizedCookie, @"SameSite\s*=\s*None", "SameSite=Lax", RegexOptions.IgnoreCase);
                    res.Headers.Add("Set-Cookie", normalizedCookie);
                }
                continue;
            }

            foreach (var val in header.Value)
            {
                res.Headers.Add(header.Key, val);
            }
        }

        foreach (var header in backendRes.Content.Headers)
        {
            if (HopByHopHeaders.Contains(header.Key))
                continue;

            if (header.Key.Equals("Content-Type", StringComparison.OrdinalIgnoreCase))
            {
                res.ContentType = string.Join(", ", header.Value);
            }
            else
            {
                foreach (var val in header.Value)
                {
                    res.Headers.Add(header.Key, val);
                }
            }
        }

        await using var responseStream = await backendRes.Content.ReadAsStreamAsync(ct);
        await responseStream.CopyToAsync(res.OutputStream, ct);
    }

    private async Task ServeStaticOrSpaAsync(HttpListenerContext context, string rawPath, CancellationToken ct)
    {
        var relativePath = Uri.UnescapeDataString(rawPath).TrimStart('/');
        var candidate = string.IsNullOrEmpty(relativePath)
            ? Path.Combine(_wwwrootPath, "index.html")
            : Path.GetFullPath(Path.Combine(_wwwrootPath, relativePath));

        // Chống Path Traversal
        if (!candidate.StartsWith(_wwwrootPath, StringComparison.OrdinalIgnoreCase))
        {
            context.Response.StatusCode = 403;
            return;
        }

        // SPA fallback cho các route Angular (/pos/start, /pos/counter, ...)
        if (!File.Exists(candidate))
        {
            var hasFileExtension = Path.HasExtension(relativePath);
            if (hasFileExtension)
            {
                context.Response.StatusCode = 404;
                return;
            }
            candidate = Path.Combine(_wwwrootPath, "index.html");
        }

        if (!File.Exists(candidate))
        {
            context.Response.StatusCode = 200;
            context.Response.ContentType = "text/html; charset=utf-8";
            var missingHtml = Encoding.UTF8.GetBytes("""
                <!doctype html>
                <html lang="vi">
                <head><meta charset="utf-8"><title>FiinCoffee POS Desktop</title></head>
                <body style="font-family:Segoe UI,sans-serif;padding:40px;background:#f8f3eb;color:#2c1f1a;">
                  <h2>Chưa tìm thấy giao diện POS đóng gói (wwwroot/index.html)</h2>
                  <p>Hãy tải bản phát hành từ GitHub Releases hoặc chạy <code>npm --prefix src/frontend run build:pos</code> và sao chép vào thư mục <code>wwwroot/</code>.</p>
                </body>
                </html>
                """);
            await context.Response.OutputStream.WriteAsync(missingHtml, ct);
            return;
        }

        var ext = Path.GetExtension(candidate);
        context.Response.StatusCode = 200;
        context.Response.ContentType = MimeTypes.TryGetValue(ext, out var mime)
            ? mime
            : "application/octet-stream";

        await using var fs = File.OpenRead(candidate);
        context.Response.ContentLength64 = fs.Length;
        await fs.CopyToAsync(context.Response.OutputStream, ct);
    }

    private static int FindAvailablePort(int preferredPort)
    {
        if (IsPortFree(preferredPort))
            return preferredPort;

        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }

    private static bool IsPortFree(int port)
    {
        try
        {
            using var listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start();
            listener.Stop();
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string EscapeJson(string value) =>
        value.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");

    public void Dispose()
    {
        try
        {
            _cts?.Cancel();
            _listener?.Stop();
            _listener?.Close();
            _listenLoopTask?.Wait(TimeSpan.FromSeconds(1));
        }
        catch
        {
            // Ignore shutdown errors
        }
        finally
        {
            _cts?.Dispose();
            _proxyClient.Dispose();
        }
    }
}
