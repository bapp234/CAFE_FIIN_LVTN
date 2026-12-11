-- ============================================================================
-- MIGRATION 77: NHÓM QUYỀN "TỰ THIẾT LẬP" + ĐIỀU KIỆN ĐỦ HỒ SƠ & TÀI KHOẢN KHI PHÂN QUYỀN
-- Database: [CoffeeShopDB] (SQL Server, 3NF)
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- 1. Thêm nhóm quyền hệ thống "Tự thiết lập" (0 quyền chung — toàn bộ quyền lấy từ UserPermissionOverrides)
IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleName = N'Custom')
BEGIN
    INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
    VALUES (
        N'Custom',
        N'Tự thiết lập',
        N'Tự chọn quyền sử dụng riêng lẻ cho từng tài khoản (không áp dụng bộ quyền chung)',
        1,
        1,
        NULL
    );
END
ELSE
BEGIN
    UPDATE dbo.Roles
    SET DisplayName = N'Tự thiết lập',
        Description = N'Tự chọn quyền sử dụng riêng lẻ cho từng tài khoản (không áp dụng bộ quyền chung)',
        IsSystem = 1,
        DefaultHierarchyLevel = 1,
        ParentRoleId = NULL
    WHERE RoleName = N'Custom';

    -- Bảo đảm nhóm "Tự thiết lập" luôn có 0 quyền chung
    DELETE rp
    FROM dbo.RolePermissions rp
    INNER JOIN dbo.Roles r ON r.RoleId = rp.RoleId
    WHERE r.RoleName = N'Custom';
END;
GO

-- 2. Cập nhật sp_HRM_GetPermissionGroups (sắp xếp 4 nhóm chuẩn -> Tự thiết lập -> nhóm tự tạo)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetPermissionGroups
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        r.RoleId,
        r.RoleName,
        ISNULL(r.DisplayName, r.RoleName) AS DisplayName,
        ISNULL(r.Description, N'') AS Description,
        ISNULL(r.IsSystem, CAST(0 AS BIT)) AS IsSystem,
        CAST(ISNULL(r.DefaultHierarchyLevel, 1) AS INT) AS HierarchyLevel,
        (
            SELECT COUNT(DISTINCT ur.UserId)
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Users u ON u.UserId = ur.UserId
            WHERE ur.RoleId = r.RoleId
        ) AS MemberCount,
        (
            SELECT COUNT(1)
            FROM dbo.RolePermissions rp
            WHERE rp.RoleId = r.RoleId
        ) AS PermissionCount,
        (
            SELECT STRING_AGG(CAST(rp.PermissionId AS VARCHAR(10)), ',')
            FROM dbo.RolePermissions rp
            WHERE rp.RoleId = r.RoleId
        ) AS PermissionIds
    FROM dbo.Roles r
    WHERE r.RoleName <> N'Customer'
    ORDER BY
        CASE WHEN r.RoleName = N'Custom' THEN 1 WHEN r.IsSystem = 1 THEN 0 ELSE 2 END ASC,
        r.DefaultHierarchyLevel DESC,
        r.RoleId ASC;
END;
GO

-- 3. Cập nhật sp_HRM_SavePermissionGroup: khóa không cho gán quyền chung vào nhóm "Tự thiết lập"
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SavePermissionGroup
    @RoleId                INT = NULL,
    @DisplayName           NVARCHAR(120),
    @Description           NVARCHAR(510) = NULL,
    @DefaultHierarchyLevel TINYINT = 2,
    @PermissionIds         NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CleanName NVARCHAR(120) = LTRIM(RTRIM(ISNULL(@DisplayName, N'')));
    IF LEN(@CleanName) = 0
        THROW 50040, N'Vui lòng nhập tên nhóm quyền.', 1;

    DECLARE @TargetRoleId INT = ISNULL(@RoleId, 0);

    IF @TargetRoleId > 0 AND EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @TargetRoleId AND RoleName = N'Custom')
        THROW 50046, N'Nhóm "Tự thiết lập" không dùng bộ quyền chung. Vui lòng thiết lập quyền riêng ở tab Phân quyền nhân sự.', 1;

    IF EXISTS (
        SELECT 1
        FROM dbo.Roles
        WHERE (LOWER(ISNULL(DisplayName, RoleName)) = LOWER(@CleanName) OR LOWER(RoleName) = LOWER(@CleanName))
          AND RoleId <> @TargetRoleId
    )
        THROW 50041, N'Tên nhóm quyền này đã tồn tại.', 1;

    BEGIN TRANSACTION;

    IF @TargetRoleId <= 0
    BEGIN
        DECLARE @GeneratedCode NVARCHAR(100) = N'GRP_' + REPLACE(CONVERT(VARCHAR(36), NEWID()), '-', '');
        INSERT INTO dbo.Roles (RoleName, DisplayName, Description, IsSystem, DefaultHierarchyLevel, ParentRoleId)
        VALUES (@GeneratedCode, @CleanName, NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''), 0, ISNULL(@DefaultHierarchyLevel, 2), 1);

        SET @TargetRoleId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @TargetRoleId AND RoleName <> N'Customer')
            THROW 50042, N'Không tìm thấy nhóm quyền cần cập nhật.', 1;

        UPDATE dbo.Roles
        SET DisplayName = @CleanName,
            Description = NULLIF(LTRIM(RTRIM(ISNULL(@Description, N''))), N''),
            DefaultHierarchyLevel = CASE WHEN RoleName = N'Admin' THEN 5 ELSE ISNULL(@DefaultHierarchyLevel, DefaultHierarchyLevel) END
        WHERE RoleId = @TargetRoleId;
    END

    CREATE TABLE #NewPerms (PermissionId INT PRIMARY KEY);

    IF @PermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@PermissionIds))) > 0
    BEGIN
        INSERT INTO #NewPerms (PermissionId)
        SELECT DISTINCT p.PermissionId
        FROM STRING_SPLIT(@PermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId;
    END

    IF EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @TargetRoleId AND RoleName = N'Admin')
    BEGIN
        INSERT INTO #NewPerms (PermissionId)
        SELECT p.PermissionId
        FROM dbo.Permissions p
        WHERE p.PermissionCode IN ('HRM_RBAC_GROUPS', 'HRM_RBAC_ASSIGN', 'HRM_RBAC_RECOVERY')
          AND NOT EXISTS (SELECT 1 FROM #NewPerms np WHERE np.PermissionId = p.PermissionId);
    END

    DELETE FROM dbo.RolePermissions WHERE RoleId = @TargetRoleId;

    INSERT INTO dbo.RolePermissions (RoleId, PermissionId)
    SELECT @TargetRoleId, PermissionId FROM #NewPerms;

    DROP TABLE #NewPerms;

    COMMIT TRANSACTION;

    SELECT @TargetRoleId AS RoleId;
END;
GO

-- 4. Cập nhật sp_HRM_GetEmployeePermissionSettings:
--    CHỈ load nhân sự đủ điều kiện cấp quyền:
--    (a) Đang làm việc (không resigned/terminated)
--    (b) Đã có tài khoản đăng nhập hoạt động (UserId, Username, PasswordHash hợp lệ khác INIT_HASH)
--    (c) Đủ các trường hồ sơ bắt buộc: FullName, DateOfBirth, Gender, CitizenId (riêng tài khoản gốc Admin luôn hiển thị)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetEmployeePermissionSettings
    @BranchId      INT = NULL,
    @SearchText    NVARCHAR(100) = NULL,
    @ApprovalLevel TINYINT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, u.FullName) AS FullName,
        ISNULL(e.Position, N'') AS Position,
        ISNULL(e.BranchId, 0) AS BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        e.Status AS EmployeeStatus,
        e.UserId,
        u.Username,
        ISNULL(u.IsActive, CAST(0 AS BIT)) AS IsUserActive,
        CAST(ISNULL(app.ApprovalLevel, 0) AS TINYINT) AS ApprovalLevel,
        ISNULL(al.LevelName, CASE WHEN ISNULL(app.ApprovalLevel, 0) = 0 THEN N'Không có quyền duyệt' ELSE N'Cấp ' + CAST(app.ApprovalLevel AS NVARCHAR(5)) END) AS ApprovalLevelName,
        (
            SELECT TOP 1 r.RoleId
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleId,
        (
            SELECT TOP 1 ISNULL(r.DisplayName, r.RoleName)
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleName,
        (
            SELECT STRING_AGG(ISNULL(r.DisplayName, r.RoleName), N', ')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
        ) AS RoleNames,
        (
            SELECT STRING_AGG(CAST(r.RoleId AS VARCHAR(10)), ',')
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
        ) AS RoleIds,
        ISNULL((
            SELECT COUNT(1)
            FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = e.UserId AND uo.IsGranted = 1
        ), 0) AS GrantedOverrideCount,
        ISNULL((
            SELECT COUNT(1)
            FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = e.UserId AND uo.IsGranted = 0
        ), 0) AS RevokedOverrideCount
    FROM dbo.Employees e
    INNER JOIN dbo.Users u ON e.UserId = u.UserId
    LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
    LEFT JOIN dbo.Approvers app ON e.EmployeeId = app.EmployeeId AND app.IsActive = 1
    LEFT JOIN dbo.ApprovalLevels al ON app.ApprovalLevel = al.LevelNumber
    WHERE LOWER(ISNULL(e.Status, 'active')) NOT IN ('resigned', 'terminated')
      AND u.IsActive = 1
      AND NULLIF(LTRIM(RTRIM(u.Username)), '') IS NOT NULL
      AND NULLIF(LTRIM(RTRIM(u.PasswordHash)), '') IS NOT NULL
      AND u.PasswordHash <> 'INIT_HASH'
      AND NULLIF(LTRIM(RTRIM(ISNULL(e.FullName, u.FullName))), N'') IS NOT NULL
      AND (
          EXISTS (
              SELECT 1
              FROM dbo.UserRoles ur
              INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
              WHERE ur.UserId = u.UserId AND r.RoleName = N'Admin'
          )
          OR (
              e.DateOfBirth IS NOT NULL
              AND NULLIF(LTRIM(RTRIM(e.Gender)), '') IS NOT NULL
              AND NULLIF(LTRIM(RTRIM(e.CitizenId)), '') IS NOT NULL
          )
      )
      AND (@BranchId IS NULL OR @BranchId <= 0 OR e.BranchId = @BranchId)
      AND (
          @SearchText IS NULL
          OR @SearchText = ''
          OR e.EmployeeCode LIKE '%' + @SearchText + '%'
          OR ISNULL(e.FullName, u.FullName) LIKE '%' + @SearchText + '%'
          OR e.Position LIKE '%' + @SearchText + '%'
          OR u.Username LIKE '%' + @SearchText + '%'
      )
      AND (
          @ApprovalLevel IS NULL
          OR (@ApprovalLevel = 0 AND (app.ApprovalLevel IS NULL OR app.ApprovalLevel = 0))
          OR app.ApprovalLevel = @ApprovalLevel
      )
    ORDER BY ISNULL(app.ApprovalLevel, 0) DESC, e.EmployeeId ASC;
END;
GO

-- 5. Cập nhật sp_HRM_GetEmployeeAccessDetail (sắp xếp nhóm đồng bộ với Tab 1)
CREATE OR ALTER PROCEDURE dbo.sp_HRM_GetEmployeeAccessDetail
    @EmployeeId INT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @UserId INT;
    SELECT @UserId = UserId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;

    SELECT TOP 1
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, u.FullName) AS FullName,
        ISNULL(e.Position, N'') AS Position,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        e.UserId,
        u.Username,
        (
            SELECT TOP 1 r.RoleId
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = e.UserId AND r.RoleName <> N'Customer'
            ORDER BY r.DefaultHierarchyLevel DESC, r.RoleId ASC
        ) AS PrimaryRoleId
    FROM dbo.Employees e
    LEFT JOIN dbo.Users u ON u.UserId = e.UserId
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE e.EmployeeId = @EmployeeId;

    SELECT
        r.RoleId,
        r.RoleName,
        ISNULL(r.DisplayName, r.RoleName) AS DisplayName,
        ISNULL(r.Description, N'') AS Description,
        ISNULL(r.IsSystem, CAST(0 AS BIT)) AS IsSystem,
        CAST(ISNULL(r.DefaultHierarchyLevel, 1) AS INT) AS HierarchyLevel
    FROM dbo.Roles r
    WHERE r.RoleName <> N'Customer'
    ORDER BY
        CASE WHEN r.RoleName = N'Custom' THEN 1 WHEN r.IsSystem = 1 THEN 0 ELSE 2 END ASC,
        r.DefaultHierarchyLevel DESC,
        r.RoleId ASC;

    SELECT
        uo.PermissionId,
        p.PermissionCode,
        uo.IsGranted
    FROM dbo.UserPermissionOverrides uo
    INNER JOIN dbo.Permissions p ON p.PermissionId = uo.PermissionId
    WHERE @UserId IS NOT NULL AND uo.UserId = @UserId;
END;
GO

-- 6. Cập nhật sp_HRM_SaveEmployeeAccess: kiểm tra đủ hồ sơ & tài khoản/mật khẩu trước khi lưu phân quyền
CREATE OR ALTER PROCEDURE dbo.sp_HRM_SaveEmployeeAccess
    @EmployeeId          INT,
    @PrimaryRoleId       INT,
    @GrantPermissionIds  NVARCHAR(MAX) = NULL,
    @RevokePermissionIds NVARCHAR(MAX) = NULL,
    @UpdatedBy           NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @UserId INT;
    DECLARE @IsAdmin BIT = 0;

    SELECT @UserId = e.UserId
    FROM dbo.Employees e
    WHERE e.EmployeeId = @EmployeeId;

    IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @EmployeeId)
        THROW 50050, N'Không tìm thấy nhân sự trong hệ thống.', 1;

    IF @UserId IS NULL OR NOT EXISTS (
        SELECT 1
        FROM dbo.Users u
        WHERE u.UserId = @UserId
          AND u.IsActive = 1
          AND NULLIF(LTRIM(RTRIM(u.Username)), '') IS NOT NULL
          AND NULLIF(LTRIM(RTRIM(u.PasswordHash)), '') IS NOT NULL
          AND u.PasswordHash <> 'INIT_HASH'
    )
        THROW 50051, N'Nhân sự chưa có tài khoản đăng nhập và mật khẩu hợp lệ.', 1;

    IF EXISTS (
        SELECT 1
        FROM dbo.UserRoles ur
        INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
        WHERE ur.UserId = @UserId AND r.RoleName = N'Admin'
    )
        SET @IsAdmin = 1;

    IF @IsAdmin = 0 AND NOT EXISTS (
        SELECT 1
        FROM dbo.Employees e
        WHERE e.EmployeeId = @EmployeeId
          AND NULLIF(LTRIM(RTRIM(e.FullName)), N'') IS NOT NULL
          AND e.DateOfBirth IS NOT NULL
          AND NULLIF(LTRIM(RTRIM(e.Gender)), '') IS NOT NULL
          AND NULLIF(LTRIM(RTRIM(e.CitizenId)), '') IS NOT NULL
    )
        THROW 50053, N'Hồ sơ nhân sự chưa điền đủ thông tin bắt buộc (Họ tên, Ngày sinh, Giới tính, CCCD).', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleId = @PrimaryRoleId AND RoleName <> N'Customer')
        THROW 50052, N'Nhóm quyền được chọn không hợp lệ.', 1;

    BEGIN TRANSACTION;

    DELETE ur
    FROM dbo.UserRoles ur
    INNER JOIN dbo.Roles r ON r.RoleId = ur.RoleId
    WHERE ur.UserId = @UserId AND r.RoleName <> N'Customer';

    INSERT INTO dbo.UserRoles (UserId, RoleId)
    VALUES (@UserId, @PrimaryRoleId);

    DELETE FROM dbo.UserPermissionOverrides WHERE UserId = @UserId;

    IF @GrantPermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@GrantPermissionIds))) > 0
    BEGIN
        INSERT INTO dbo.UserPermissionOverrides (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy)
        SELECT DISTINCT @UserId, p.PermissionId, CAST(1 AS BIT), SYSDATETIME(), @UpdatedBy
        FROM STRING_SPLIT(@GrantPermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.RolePermissions rp
            WHERE rp.RoleId = @PrimaryRoleId AND rp.PermissionId = p.PermissionId
        );
    END

    IF @RevokePermissionIds IS NOT NULL AND LEN(LTRIM(RTRIM(@RevokePermissionIds))) > 0
    BEGIN
        INSERT INTO dbo.UserPermissionOverrides (UserId, PermissionId, IsGranted, UpdatedAt, UpdatedBy)
        SELECT DISTINCT @UserId, p.PermissionId, CAST(0 AS BIT), SYSDATETIME(), @UpdatedBy
        FROM STRING_SPLIT(@RevokePermissionIds, ',') s
        INNER JOIN dbo.Permissions p ON TRY_CAST(LTRIM(RTRIM(s.value)) AS INT) = p.PermissionId
        WHERE EXISTS (
            SELECT 1 FROM dbo.RolePermissions rp
            WHERE rp.RoleId = @PrimaryRoleId AND rp.PermissionId = p.PermissionId
        )
        AND NOT EXISTS (
            SELECT 1 FROM dbo.UserPermissionOverrides uo
            WHERE uo.UserId = @UserId AND uo.PermissionId = p.PermissionId
        );
    END

    COMMIT TRANSACTION;

    SELECT @EmployeeId AS EmployeeId, @UserId AS UserId, @PrimaryRoleId AS PrimaryRoleId;
END;
GO
