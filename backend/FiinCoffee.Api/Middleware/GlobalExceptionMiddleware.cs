using System.Net;
using System.Text.Json;
using FiinCoffee.Core.Common;
using Microsoft.Data.SqlClient;

namespace FiinCoffee.Api.Middleware;

public class GlobalExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        if (context.Response.HasStarted)
        {
            _logger.LogWarning(exception, "Response đã bắt đầu gửi trước khi xử lý ngoại lệ.");
            return;
        }

        int statusCode;
        string message;

        switch (exception)
        {
            case UnauthorizedAccessException unauthEx:
                statusCode = (int)HttpStatusCode.Unauthorized;
                message = unauthEx.Message;
                break;

            case ArgumentException argEx:
                statusCode = (int)HttpStatusCode.BadRequest;
                message = argEx.Message;
                break;

            case SqlException sqlEx when sqlEx.Number == 51000:
                statusCode = (int)HttpStatusCode.Forbidden;
                message = sqlEx.Message;
                break;

            case SqlException sqlEx when sqlEx.Number >= 50000:
                statusCode = (int)HttpStatusCode.BadRequest;
                message = sqlEx.Message;
                break;

            default:
                _logger.LogError(exception, "Lỗi hệ thống chưa được xử lý tại {Path}", context.Request.Path);
                statusCode = (int)HttpStatusCode.InternalServerError;
                message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
                break;
        }

        context.Response.ContentType = "application/json; charset=utf-8";
        context.Response.StatusCode = statusCode;

        var payload = ApiResponse.Fail(message);
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
    }
}