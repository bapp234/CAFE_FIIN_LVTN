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
        var method = context.Request.Method;
        var path = context.Request.Path;

        switch (exception)
        {
            // 401 - Chưa đăng nhập / phiên hết hạn (vd: GetUserId() không đọc được cookie)
            case UnauthorizedAccessException unauthEx:
                statusCode = (int)HttpStatusCode.Unauthorized;
                message = unauthEx.Message;
                _logger.LogWarning("Người dùng chưa đăng nhập hoặc phiên đã hết hạn khi gọi {Method} {Path}", method, path);
                break;

            // 400 - Dữ liệu đầu vào sai (code C# ném ArgumentException)
            case ArgumentException argEx:
                statusCode = (int)HttpStatusCode.BadRequest;
                message = argEx.Message;
                _logger.LogWarning("Dữ liệu gửi lên không hợp lệ khi gọi {Method} {Path}", method, path);
                break;

            // 404 - Không tìm thấy dữ liệu (code C# ném KeyNotFoundException)
            case KeyNotFoundException:
                statusCode = (int)HttpStatusCode.NotFound;
                message = "Không tìm thấy dữ liệu yêu cầu.";
                _logger.LogWarning("Không tìm thấy dữ liệu khi gọi {Method} {Path}", method, path);
                break;

            // 403 - Không đủ quyền (SP: THROW 51000, N'...')
            case SqlException sqlEx when sqlEx.Number == 51000:
                statusCode = (int)HttpStatusCode.Forbidden;
                message = sqlEx.Message;
                _logger.LogWarning("Thao tác bị từ chối do không đủ quyền khi gọi {Method} {Path}", method, path);
                break;

            // 409 - Xung đột dữ liệu: 2627/2601 = trùng khóa/unique, 1205 = deadlock
            case SqlException sqlEx when sqlEx.Number is 2627 or 2601 or 1205:
                statusCode = (int)HttpStatusCode.Conflict;
                message = "Dữ liệu đã tồn tại hoặc đang được người khác chỉnh sửa. Vui lòng thử lại.";
                _logger.LogWarning("Cơ sở dữ liệu báo xung đột (trùng mã hoặc deadlock) khi gọi {Method} {Path}", method, path);
                break;

            // 400 - Lỗi nghiệp vụ do SP tự ném (SP: THROW 50001..50999, N'...')
            case SqlException sqlEx when sqlEx.Number >= 50000:
                statusCode = (int)HttpStatusCode.BadRequest;
                message = sqlEx.Message;
                _logger.LogWarning("Quy tắc nghiệp vụ trong cơ sở dữ liệu từ chối thao tác khi gọi {Method} {Path}", method, path);
                break;

            // 503 - DB không kết nối được: -2 = timeout, 53 = không thấy server, 4060 = không mở được database
            case SqlException sqlEx when sqlEx.Number is -2 or 53 or 4060:
                statusCode = (int)HttpStatusCode.ServiceUnavailable;
                message = "Hệ thống tạm thời không kết nối được dữ liệu. Vui lòng thử lại sau.";
                _logger.LogError(exception, "Không kết nối được SQL Server hoặc truy vấn quá thời gian khi gọi {Method} {Path}", method, path);
                break;

            // 499 - Client đóng tab / huỷ request giữa chừng (không phải lỗi hệ thống)
            case OperationCanceledException:
                statusCode = 499;
                message = "Yêu cầu đã bị huỷ.";
                _logger.LogInformation("Người dùng đã huỷ yêu cầu {Method} {Path} giữa chừng", method, path);
                break;
            // 547 - Lỗi nghiệp vụ vi phạm khóa ngoại
            case SqlException sqlEx when sqlEx.Number is 547:
                statusCode = (int)HttpStatusCode.Conflict;
                message = "Ràng buộc toàn vẹn dữ liệu bị vi phạm.";
                _logger.LogWarning("Ràng buộc nghiệp vụ trong cơ sở dữ liệu từ chối thao tác {Method} {Path}",method,path);
                break;
            // 500 - Mọi lỗi còn lại (bug code, lỗi SQL lạ...) -> chỉ log chi tiết, không lộ cho người dùng
            default:
                statusCode = (int)HttpStatusCode.InternalServerError;
                message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
                _logger.LogError(exception, "Lỗi hệ thống chưa được xử lý khi gọi {Method} {Path}", method, path);
                break;
        }

        context.Response.ContentType = "application/json; charset=utf-8";
        context.Response.StatusCode = statusCode;

        var payload = ApiResponse.Fail(message);
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
    }
}