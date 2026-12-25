using System.Security.Claims;
using System.Text.Json;
using System.Threading.RateLimiting;
using FiinCoffee.Api.Authorization;
using FiinCoffee.Api.Services;
using FiinCoffee.Core.Common;
using FiinCoffee.Core.Interfaces;
using FiinCoffee.Infrastructure;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.OpenApi;
using FiinCoffee.Api.Middleware;

var builder = WebApplication.CreateBuilder(args);

// 1. Cấu hình Controllers và JSON Serializer đồng bộ với Angular (camelCase)
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.DictionaryKeyPolicy = JsonNamingPolicy.CamelCase;
    });

builder.Services.AddHttpClient();
builder.Services.AddSingleton<LocationSyncWorker>();
builder.Services.AddSingleton<PosAttendanceTokenStore>();
builder.Services.Configure<VnPayOptions>(builder.Configuration.GetSection("VnPay"));
builder.Services.AddSingleton<VnPayService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<LocationSyncWorker>());
builder.Services.AddHostedService<ShiftAutoCarryoverWorker>();

// 2. Cấu hình Swagger / OpenAPI
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Fiin Coffee Management API",
        Version = "v1",
        Description = "Hệ sinh thái Backend Web API Quản lý Kinh doanh Quán Cà Phê Fiin (Admin CMS, CRM, HRM, ERP & Customer App)."
    });
});

// 3. Cấu hình CORS cho phép Angular Client (Local Dev, Admin Portal & Storefront trên Cloudflare Pages) với Cookie Credentials
var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
var csvOrigins = (builder.Configuration["Cors:AllowedOriginsCsv"] ?? string.Empty)
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
var allowedOrigins = configuredOrigins
    .Concat(csvOrigins)
    .Select(o => o.TrimEnd('/'))
    .Where(o => !string.IsNullOrWhiteSpace(o))
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();
if (allowedOrigins.Length == 0)
{
    allowedOrigins = ["http://localhost:4200"];
}

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAngularClient", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials(); // Bắt buộc để truyền tải HttpOnly Cookie
    });
});

// Hỗ trợ Azure App Service / Reverse Proxy chuyển tiếp HTTPS (X-Forwarded-Proto)
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// Production tách domain (Cloudflare Pages *.pages.dev -> Azure *.azurewebsites.net) bắt buộc SameSite=None + Secure
var useCrossSiteCookies = builder.Configuration.GetValue<bool?>("Auth:CrossSiteCookies")
    ?? !builder.Environment.IsDevelopment();
var cookieSameSite = useCrossSiteCookies ? SameSiteMode.None : SameSiteMode.Lax;
var cookieSecurePolicy = useCrossSiteCookies ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;

// 4. Cấu hình xác thực phiên HttpOnly Cookie (Tách riêng Admin/Staff và Customer)
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "fiin_auth_session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = cookieSameSite;
        options.Cookie.SecurePolicy = cookieSecurePolicy;
        options.ExpireTimeSpan = TimeSpan.FromHours(12);
        options.SlidingExpiration = true;

        options.Events = new CookieAuthenticationEvents
        {
            OnValidatePrincipal = async ctx =>
            {
                var userIdStr = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!int.TryParse(userIdStr, out var userId))
                {
                    ctx.RejectPrincipal();
                    return;
                }

                var repo = ctx.HttpContext.RequestServices.GetRequiredService<IAuthRepository>();
                var record = await repo.GetUserByIdAsync(userId);
                if (record == null || !record.IsActive || string.Equals(record.EmployeeStatus, "resigned", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.RejectPrincipal();
                    return;
                }

                var tabToken = ctx.HttpContext.Request.Headers["X-Tab-Session-Id"].FirstOrDefault();
                var cookieToken = ctx.Principal?.FindFirstValue("session_token");
                var presented = !string.IsNullOrWhiteSpace(tabToken) ? tabToken : cookieToken;

                if (string.IsNullOrWhiteSpace(record.ActiveSessionToken) ||
                    !string.Equals(record.ActiveSessionToken, presented, StringComparison.Ordinal))
                {
                    ctx.HttpContext.Items["SessionReplaced"] = true;
                    ctx.RejectPrincipal();
                }
            },
            OnRedirectToLogin = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                if (ctx.HttpContext.Items.ContainsKey("SessionReplaced"))
                {
                    await ctx.Response.WriteAsJsonAsync(new
                    {
                        success = false,
                        code = "SESSION_REPLACED",
                        message = "Tài khoản đã được đăng nhập ở một cửa sổ khác hoặc phiên đã kết thúc."
                    });
                    return;
                }
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Phiên đăng nhập chưa được xác thực hoặc đã hết hạn."));
            },
            OnRedirectToAccessDenied = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Bạn không có quyền thực hiện thao tác này."));
            },
        };
    })
    .AddCookie("CustomerCookie", options =>
    {
        options.Cookie.Name = "fiin_customer_session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = cookieSameSite;
        options.Cookie.SecurePolicy = cookieSecurePolicy;
        options.ExpireTimeSpan = TimeSpan.FromHours(12);
        options.SlidingExpiration = true;

        options.Events = new CookieAuthenticationEvents
        {
            OnValidatePrincipal = async ctx =>
            {
                var userIdStr = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!int.TryParse(userIdStr, out var userId))
                {
                    ctx.RejectPrincipal();
                    return;
                }

                var repo = ctx.HttpContext.RequestServices.GetRequiredService<IAuthRepository>();
                var record = await repo.GetUserByIdAsync(userId);
                if (record == null || !record.IsActive)
                {
                    ctx.RejectPrincipal();
                }
            },
            OnRedirectToLogin = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Phiên đăng nhập khách hàng chưa được xác thực hoặc đã hết hạn."));
            },
            OnRedirectToAccessDenied = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Bạn không có quyền thực hiện thao tác này."));
            },
        };
    })
    .AddCookie("PosCookie", options =>
    {
        // Tách riêng Cookie POS (/pos) khỏi Cookie Admin (fiin_auth_session) để mở song song không ghi đè quyền Admin
        options.Cookie.Name = "fiin_pos_session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = cookieSameSite;
        options.Cookie.SecurePolicy = cookieSecurePolicy;
        options.ExpireTimeSpan = TimeSpan.FromHours(12);
        options.SlidingExpiration = true;

        options.Events = new CookieAuthenticationEvents
        {
            OnValidatePrincipal = async ctx =>
            {
                var userIdStr = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!int.TryParse(userIdStr, out var userId))
                {
                    ctx.RejectPrincipal();
                    return;
                }

                var repo = ctx.HttpContext.RequestServices.GetRequiredService<IAuthRepository>();
                var record = await repo.GetUserByIdAsync(userId);
                if (record == null || !record.IsActive || string.Equals(record.EmployeeStatus, "resigned", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.RejectPrincipal();
                    return;
                }

                var cookieToken = ctx.Principal?.FindFirstValue("session_token");
                if (string.IsNullOrWhiteSpace(record.ActiveSessionToken) ||
                    !string.Equals(record.ActiveSessionToken, cookieToken, StringComparison.Ordinal))
                {
                    ctx.RejectPrincipal();
                }
            },
            OnRedirectToLogin = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Phiên POS chưa được đăng nhập PIN hoặc đã hết hạn."));
            },
            OnRedirectToAccessDenied = async ctx =>
            {
                if (ctx.Response.HasStarted) return;
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsJsonAsync(ApiResponse.Fail("Bạn không có quyền thao tác quầy POS này."));
            },
        };
    })
    .AddPolicyScheme("PosOrStaffCookie", "POS hoặc Admin Cookie", options =>
    {
        options.ForwardDefaultSelector = ctx =>
            ctx.Request.Cookies.ContainsKey("fiin_pos_session")
                ? "PosCookie"
                : CookieAuthenticationDefaults.AuthenticationScheme;
    });

// Chỉ dùng Cookie Nhân viên làm DefaultPolicy để chặn tuyệt đối CustomerCookie gọi vào API nội bộ (ERP/CRM/HRM)
// Và tách riêng Policy "CustomerOnly" để tránh ASP.NET Core ghép Cookies (Admin) đứng trước CustomerCookie khi mở 2 tab song song
builder.Services.AddAuthorization(options =>
{
    options.DefaultPolicy = new AuthorizationPolicyBuilder(
            CookieAuthenticationDefaults.AuthenticationScheme)
        .RequireAuthenticatedUser()
        .Build();

    options.AddPolicy("CustomerOnly", policy =>
        policy.AddAuthenticationSchemes("CustomerCookie")
              .RequireAuthenticatedUser());
});
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();

// Giới hạn tốc độ gọi các endpoint xác thực (chống brute-force mật khẩu / PIN)
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
});

// 5. Đăng ký Hạ tầng dữ liệu Dapper & Bảo mật
builder.Services.AddInfrastructure();
builder.Services.AddScoped<ILockPasswordVerifier, LockPasswordVerifier>();
builder.Services.AddScoped<IEmailSender, SmtpEmailSender>();

var app = builder.Build();

// 6. Cấu hình HTTP Pipeline
app.UseForwardedHeaders();

var enableSwagger = app.Environment.IsDevelopment() || builder.Configuration.GetValue<bool>("Swagger:Enabled");
if (enableSwagger)
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "Fiin Coffee API v1");
        c.RoutePrefix = "swagger";
    });
}
if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
    app.UseHsts();
}
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    await next();
});
app.UseMiddleware<GlobalExceptionMiddleware>();
app.UseStaticFiles();
app.UseCors("AllowAngularClient");
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/v1/health", async (IConfiguration cfg, CancellationToken ct) =>
{
    var connStr = cfg.GetConnectionString("DefaultConnection");
    if (string.IsNullOrWhiteSpace(connStr))
    {
        return Results.Json(new { status = "unhealthy", database = "unconfigured", utcTime = DateTime.UtcNow }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    try
    {
        var csb = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(connStr) { ConnectTimeout = 3 };
        await using var conn = new Microsoft.Data.SqlClient.SqlConnection(csb.ConnectionString);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT 1";
        cmd.CommandTimeout = 3;
        await cmd.ExecuteScalarAsync(ct);

        return Results.Ok(new
        {
            status = "ok",
            database = "connected",
            service = "FiinCoffee.Api",
            utcTime = DateTime.UtcNow,
        });
    }
    catch
    {
        return Results.Json(new
        {
            status = "unhealthy",
            database = "disconnected",
            service = "FiinCoffee.Api",
            utcTime = DateTime.UtcNow,
        }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).AllowAnonymous();

app.MapControllers();

// Chuyển hướng trang chủ sang Swagger UI trong môi trường Dev
app.MapGet("/", () => Results.Redirect("/swagger"));

app.Run();
