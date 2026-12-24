-- =======================================================================================
-- Script: 98_hrm_unique_face_check.sql
-- Mục đích:
--   Tạo SP dbo.sp_HRM_GetOtherEmployeeFaceDescriptors để Backend kiểm tra chéo
--   khi đăng ký khuôn mặt: đảm bảo 1 khuôn mặt chỉ gắn với duy nhất 1 tài khoản nhân viên.
-- =======================================================================================
SET NOCOUNT ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetOtherEmployeeFaceDescriptors
    @ExcludeEmployeeId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        EmployeeId,
        EmployeeCode,
        FullName,
        FaceDescriptorJson
    FROM dbo.Employees
    WHERE EmployeeId <> @ExcludeEmployeeId
      AND NULLIF(LTRIM(RTRIM(FaceDescriptorJson)), '') IS NOT NULL;
END;
GO
PRINT N'-> Đã tạo SP: dbo.sp_HRM_GetOtherEmployeeFaceDescriptors.';
GO
