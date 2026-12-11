using FiinCoffee.Core.DTOs.Auth;

namespace FiinCoffee.Core.Interfaces;

public interface IAuthRepository
{
    Task<AuthUserRecord?> GetUserForLoginAsync(string identifier);
    Task<AuthUserRecord?> GetUserByIdAsync(int userId);
    Task UpdateActiveSessionTokenAsync(int userId, string? sessionToken);
    Task<bool> ChangePasswordAsync(int userId, string newPasswordHash);
    Task<(int UserId, int CustomerId)> RegisterCustomerAsync(string username, string passwordHash, string fullName, string phoneNumber, string email);
    Task<AuthTokenIssueResult> CreateAuthTokenAsync(string email, string tokenType, string tokenHash, int expireMinutes);
    Task<bool> VerifyEmailTokenAsync(string tokenHash);
    Task<bool> ResetPasswordByTokenAsync(string tokenHash, string newPasswordHash);
    Task CreatePasswordChangeRequestAsync(int userId, string newPasswordHash, string token);
    Task<int> ConfirmPasswordChangeAsync(string token);

    // Hybrid Internal Password Recovery (Hướng C)
    Task<InternalRecoveryTargetRecord?> VerifyInternalRecoveryTargetAsync(string identifier, string? citizenIdLast6);
    Task<int> CreateInternalRecoveryRequestAsync(int userId, string channel, string? tokenHash, string? reason, int expireMinutes = 15);
    Task<List<PendingRecoveryRequestItemDto>> GetPendingRecoveryRequestsAsync(int? branchId);
    Task<ResolveRecoveryResultRecord> ResolveRecoveryRequestAsync(int recoveryId, int approverUserId, bool isApprove, string? tokenHash, int expireMinutes = 15);
    Task CompleteInternalRecoveryAsync(string tokenHash, string newPasswordHash);
}
