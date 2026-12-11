using System.ComponentModel.DataAnnotations;

namespace FiinCoffee.Core.DTOs.HRM;

/// <summary>
/// Yêu cầu thêm nhân viên mới.
/// Bắt buộc: FullName, DateOfBirth, Gender, CitizenId (12 chữ số).
/// Toàn bộ các trường còn lại đều cho phép NULL.
/// </summary>
public class CreateEmployeeRequest
{
    [Required(ErrorMessage = "Họ và tên không được để trống")]
    [StringLength(100, MinimumLength = 2, ErrorMessage = "Họ và tên từ 2 đến 100 ký tự")]
    public string FullName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Ngày tháng năm sinh không được để trống")]
    public DateTime? DateOfBirth { get; set; }

    [Required(ErrorMessage = "Giới tính không được để trống")]
    [StringLength(10)]
    public string Gender { get; set; } = string.Empty;

    [Required(ErrorMessage = "Số CCCD không được để trống")]
    [RegularExpression(@"^[0-9]{12}$", ErrorMessage = "Số CCCD phải gồm đúng 12 chữ số")]
    public string CitizenId { get; set; } = string.Empty;

    [RegularExpression(@"^$|^[0-9\s]{9,15}$", ErrorMessage = "Số điện thoại không đúng định dạng")]
    [StringLength(20)]
    public string? PhoneNumber { get; set; }

    [EmailAddress(ErrorMessage = "Email không đúng định dạng")]
    [StringLength(100)]
    public string? Email { get; set; }

    [StringLength(100)]
    public string? Position { get; set; }

    public int? BranchId { get; set; }

    public int? ContractTypeId { get; set; }

    public decimal? HourlyRate { get; set; }

    [StringLength(100)]
    public string? BankName { get; set; }

    [StringLength(30)]
    public string? BankAccountNumber { get; set; }

    [StringLength(100)]
    public string? BankAccountName { get; set; }

    [StringLength(500)]
    public string? Note { get; set; }

    [StringLength(50, MinimumLength = 3, ErrorMessage = "Tên đăng nhập từ 3 đến 50 ký tự")]
    public string? Username { get; set; }

    [StringLength(100, MinimumLength = 6, ErrorMessage = "Mật khẩu tối thiểu 6 ký tự")]
    public string? Password { get; set; }

    public int? RoleId { get; set; }
}
