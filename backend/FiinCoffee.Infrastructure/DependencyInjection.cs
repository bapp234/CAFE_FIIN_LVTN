using FiinCoffee.Core.Interfaces;
using FiinCoffee.Core.Interfaces.CMS;
using FiinCoffee.Core.Interfaces.Common;
using FiinCoffee.Infrastructure.Data;
using FiinCoffee.Infrastructure.Excel;
using FiinCoffee.Infrastructure.Repositories;
using FiinCoffee.Infrastructure.Repositories.CMS;
using FiinCoffee.Infrastructure.Security;
using FiinCoffee.Infrastructure.Storage;
using FiinCoffee.Infrastructure.Word;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FiinCoffee.Infrastructure;

public static class DependencyInjection
{
    /// <summary>
    /// Đăng ký toàn bộ dịch vụ hạ tầng (Database Dapper, Password Hasher, Repositories) vào DI Container
    /// </summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services)
    {
        services.AddSingleton<IDbConnectionFactory, DbConnectionFactory>();
        services.AddSingleton<IPasswordHasher, PasswordHasher>();
        services.AddScoped<IExcelExportEngine, PExcelExportEngine>();
        services.AddScoped<IExcelImportEngine, PExcelImportEngine>();
        services.AddScoped<IContractExcelService, ContractExcelService>();
        services.AddScoped<IWordTemplateEngine, WordTemplateEngine>();
        services.AddScoped<IAuthRepository, AuthRepository>();
        services.AddScoped<ICustomerRepository, CustomerRepository>();
        services.AddScoped<IContractRepository, ContractRepository>();
        services.AddScoped<IEmployeeRepository, EmployeeRepository>();
        services.AddScoped<IAttendanceRepository, AttendanceRepository>();
        services.AddScoped<IShiftRepository, ShiftRepository>();
        services.AddScoped<IPayrollRepository, PayrollRepository>();
        services.AddScoped<IApprovalRepository, ApprovalRepository>();
        services.AddScoped<IHrmRoleSettingsRepository, HrmRoleSettingsRepository>();
        services.AddScoped<IMediaStorageService>(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            var cloudName = config["Storage:Cloudinary:CloudName"];
            var apiKey = config["Storage:Cloudinary:ApiKey"];
            var apiSecret = config["Storage:Cloudinary:ApiSecret"];
            if (!string.IsNullOrWhiteSpace(cloudName) &&
                !string.IsNullOrWhiteSpace(apiKey) &&
                !string.IsNullOrWhiteSpace(apiSecret))
            {
                return new CloudinaryMediaStorageService(config);
            }

            var blobConn = config["Storage:AzureBlobConnectionString"];
            return !string.IsNullOrWhiteSpace(blobConn)
                ? new AzureBlobMediaStorageService(config)
                : new LocalMediaStorageService();
        });
        services.AddScoped<ICmsPublicRepository, CmsPublicRepository>();
        services.AddScoped<ICmsAdminRepository, CmsAdminRepository>();
        services.AddScoped<IErpProductsRepository, ErpProductsRepository>();
        services.AddScoped<IErpOperationsRepository, ErpOperationsRepository>();
        services.AddScoped<ICrmRepository, CrmRepository>();
        services.AddScoped<ICustomerOrderRepository, CustomerOrderRepository>();
        services.AddScoped<ILocationRepository, LocationRepository>();
        services.AddScoped<IPosRepository, PosRepository>();

        return services;
    }
}
