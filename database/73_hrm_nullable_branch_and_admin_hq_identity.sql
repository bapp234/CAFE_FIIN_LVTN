/* ============================================================================
   73_hrm_nullable_branch_and_admin_hq_identity.sql
   Mục tiêu chuẩn 3NF:
     1) Không tạo chi nhánh ảo '00' trong dbo.Branches.
        Cấp Toàn hệ thống (Admin / Ban Giám đốc / HR Tổng) dùng BranchId = NULL.
     2) Chuyển INNER JOIN dbo.Branches -> LEFT JOIN dbo.Branches trong các hàm/view
        nền tảng HRM (fn_vtblEmployeeList_ByDate_Full, fn_vtblEmployeeList_ByDate_Basic,
        v_EmployeeDetails, v_ApprovalPendingQueue) để hồ sơ BranchId = NULL hiển thị
        'Toàn hệ thống' mà không bị rớt bản ghi.
     3) Tạo hồ sơ nhân sự gốc ADGD0050 (BranchId = NULL) + Cấp duyệt 5 (BranchId = NULL)
        cho tài khoản admin gốc.
   ============================================================================ */
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Cập nhật fn_vtblEmployeeList_ByDate_Full -> LEFT JOIN dbo.Branches
CREATE OR ALTER FUNCTION dbo.fn_vtblEmployeeList_ByDate_Full
(
    @ViewDate    DATE            = NULL,
    @EmployeeID  NVARCHAR(4000)  = '-1',
    @LoginID     INT             = -1
)
RETURNS TABLE
AS
RETURN
(
    WITH DateParam AS (
        SELECT ISNULL(@ViewDate, CAST(SYSDATETIME() AS DATE)) AS TargetDate
    ),
    CallerScope AS (
        SELECT
            u.UserId,
            caller_emp.EmployeeId AS CallerEmployeeId,
            caller_emp.BranchId AS CallerBranchId,
            ISNULL(max_r.HierarchyLevel,
                CASE
                    WHEN caller_emp.Position LIKE N'%Giám đốc%' OR caller_emp.Position LIKE N'%Admin%' THEN 5
                    WHEN caller_emp.Position LIKE N'%Nhân sự%' OR caller_emp.Position LIKE N'%HRM%' OR caller_emp.Position LIKE N'%Kế toán%' THEN 4
                    WHEN caller_emp.Position LIKE N'%Quản lý Cửa hàng%' OR caller_emp.Position LIKE N'%Cửa hàng trưởng%' THEN 3
                    WHEN caller_emp.Position LIKE N'%Trưởng ca%' THEN 2
                    ELSE 1
                END
            ) AS CallerLevel
        FROM dbo.Users u
        LEFT JOIN dbo.Employees caller_emp ON u.UserId = caller_emp.UserId
        OUTER APPLY (
            SELECT MAX(
                CASE
                    WHEN r.RoleName = 'Admin' OR r.RoleId = 1 THEN 5
                    WHEN r.RoleName IN ('HRManager', 'Accountant') OR r.RoleId IN (2, 7) THEN 4
                    WHEN r.RoleName = 'StoreManager' OR r.RoleId = 3 THEN 3
                    WHEN r.RoleName = 'ShiftLeader' OR r.RoleId = 6 THEN 2
                    ELSE 1
                END
            ) AS HierarchyLevel
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = u.UserId
        ) max_r
        WHERE u.UserId = @LoginID
    )
    SELECT
        -- [NHÓM 1: THÔNG TIN LÝ LỊCH & ĐỊNH DANH NHÂN SỰ]
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, ISNULL(u.FullName, e.BankAccountName)) AS FullName,
        ISNULL(e.PhoneNumber, u.PhoneNumber) AS PhoneNumber,
        u.Email,
        e.CitizenId,
        e.DateOfBirth,
        e.Gender,
        e.HireDate,
        e.Status AS EmployeeStatus,
        e.Note AS EmployeeNote,
        e.UpdatedAt AS EmployeeUpdatedAt,

        -- [NHÓM 2: CHI NHÁNH LÀM VIỆC (NULL = Toàn hệ thống)]
        e.BranchId,
        ISNULL(b.BranchCode, 'HQ') AS BranchCode,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        b.Address AS BranchAddress,
        b.PhoneNumber AS BranchPhoneNumber,

        -- [NHÓM 3: TÀI KHOẢN NGƯỜI DÙNG & PHÂN QUYỀN VAI TRÒ]
        u.UserId,
        u.Username,
        CASE WHEN u.UserId IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS HasAccount,
        ISNULL(u.IsActive, CAST(0 AS BIT)) AS IsUserActive,
        ISNULL(u.MustChangePassword, CAST(0 AS BIT)) AS MustChangePassword,
        u.CreatedAt AS UserCreatedAt,
        r.RoleId,
        r.RoleName,
        r.RoleDescription,
        e_level.HierarchyLevel,

        -- [NHÓM 4: HỢP ĐỒNG LAO ĐỘNG & CHẾ ĐỘ ĐÃI NGỘ TÍNH ĐẾN @ViewDate]
        ISNULL(tc.ContractId, 0) AS ContractId,
        ISNULL(tc.ContractCode, ct.ContractCode) AS ContractCode,
        ISNULL(ct.ContractName, N'Hợp đồng Lao động') AS ContractName,
        resolved_ct.ContractTypeId,
        ISNULL(tc.Position, e.Position) AS Position,
        ISNULL(tc.HourlyRate, ISNULL(e.HourlyRate, ct.StandardHourlyRate)) AS HourlyRate,
        ISNULL(tc.Allowance, ISNULL(ct.Allowance, 0)) AS Allowance,
        ISNULL(ct.SalaryPercentage, 100.00) AS SalaryPercentage,
        ct.BenefitsDescription,
        tc.ContractStartDate,
        tc.ContractEndDate,
        tc.ContractSignDate,
        ISNULL(tc.ContractStatus, 'active') AS ContractStatus,
        tc.ContractNote,

        -- [NHÓM 5: TÀI KHOẢN NGÂN HÀNG CHI TRẢ LƯƠNG]
        e.BankName,
        e.BankAccountNumber,
        e.BankAccountName,

        -- [NHÓM 6: CẤP DUYỆT & QUẢN LÝ DUYỆT TRỰC TIẾP]
        app.ApproverId,
        app.ApprovalLevel,
        app.ParentApproverId,
        app.ParentApproverName,
        app.ApproverWorkflowCode,
        ISNULL(app.IsApproverActive, CAST(0 AS BIT)) AS IsApproverActive

    FROM dbo.Employees e
    CROSS JOIN DateParam dp
    LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
    LEFT JOIN dbo.Users u ON e.UserId = u.UserId
    LEFT JOIN CallerScope cs ON 1 = 1 AND @LoginID > 0

    OUTER APPLY (
        SELECT TOP 1
            r_inner.RoleId,
            r_inner.RoleName,
            r_inner.Description AS RoleDescription
        FROM dbo.UserRoles ur
        INNER JOIN dbo.Roles r_inner ON ur.RoleId = r_inner.RoleId
        WHERE ur.UserId = u.UserId
        ORDER BY r_inner.RoleId ASC
    ) r

    OUTER APPLY (
        SELECT ISNULL(
            (
                SELECT MAX(
                    CASE
                        WHEN r_sub.RoleName = 'Admin' OR r_sub.RoleId = 1 THEN 5
                        WHEN r_sub.RoleName IN ('HRManager', 'Accountant') OR r_sub.RoleId IN (2, 7) THEN 4
                        WHEN r_sub.RoleName = 'StoreManager' OR r_sub.RoleId = 3 THEN 3
                        WHEN r_sub.RoleName = 'ShiftLeader' OR r_sub.RoleId = 6 THEN 2
                        ELSE 1
                    END
                )
                FROM dbo.UserRoles ur_sub
                INNER JOIN dbo.Roles r_sub ON ur_sub.RoleId = r_sub.RoleId
                WHERE ur_sub.UserId = e.UserId
            ),
            CASE
                WHEN e.Position LIKE N'%Giám đốc%' OR e.Position LIKE N'%Admin%' THEN 5
                WHEN e.Position LIKE N'%Nhân sự%' OR e.Position LIKE N'%HRM%' OR e.Position LIKE N'%Kế toán%' THEN 4
                WHEN e.Position LIKE N'%Quản lý Cửa hàng%' OR e.Position LIKE N'%Cửa hàng trưởng%' THEN 3
                WHEN e.Position LIKE N'%Trưởng ca%' THEN 2
                ELSE 1
            END
        ) AS HierarchyLevel
    ) e_level

    OUTER APPLY (
        SELECT TOP 1
            c.ContractId,
            c.ContractCode,
            c.ContractTypeId,
            c.Position,
            c.HourlyRate,
            c.Allowance,
            c.StartDate AS ContractStartDate,
            c.EndDate AS ContractEndDate,
            c.SignDate AS ContractSignDate,
            c.Status AS ContractStatus,
            c.Note AS ContractNote
        FROM dbo.EmployeeContracts c
        WHERE c.EmployeeId = e.EmployeeId
          AND c.StartDate <= dp.TargetDate
        ORDER BY c.StartDate DESC, c.ContractId DESC
    ) tc

    CROSS APPLY (
        SELECT ISNULL(tc.ContractTypeId,
            ISNULL(e.ContractTypeId,
                CASE
                    WHEN e.ContractType = 'full_time' THEN 3
                    WHEN e.ContractType = 'part_time' THEN 4
                    ELSE 3
                END
            )
        ) AS ContractTypeId
    ) resolved_ct

    LEFT JOIN dbo.ContractTypes ct ON resolved_ct.ContractTypeId = ct.ContractTypeId

    OUTER APPLY (
        SELECT TOP 1
            a.ApproverId,
            a.ApprovalLevel,
            a.ParentApproverId,
            parent_e.FullName AS ParentApproverName,
            a.WorkflowCode AS ApproverWorkflowCode,
            a.IsActive AS IsApproverActive
        FROM dbo.Approvers a
        LEFT JOIN dbo.Approvers parent_a ON a.ParentApproverId = parent_a.ApproverId
        LEFT JOIN dbo.Employees parent_e ON parent_a.EmployeeId = parent_e.EmployeeId
        WHERE a.EmployeeId = e.EmployeeId
        ORDER BY a.IsActive DESC, a.ApproverId DESC
    ) app

    WHERE
        (e.HireDate <= dp.TargetDate)
        AND (
            @EmployeeID IS NULL
            OR @EmployeeID = '-1'
            OR @EmployeeID = 'ALL'
            OR EXISTS (
                SELECT 1
                FROM STRING_SPLIT(@EmployeeID, ',') s
                WHERE LTRIM(RTRIM(s.value)) IN (CAST(e.EmployeeId AS NVARCHAR(50)), e.EmployeeCode)
            )
        )
        AND (
            @LoginID IS NULL
            OR @LoginID = -1
            OR cs.CallerLevel >= 5
            OR (cs.CallerLevel = 4 AND e_level.HierarchyLevel <= 4)
            OR (cs.CallerLevel = 3 AND (e.BranchId = cs.CallerBranchId OR cs.CallerBranchId IS NULL))
            OR (cs.CallerLevel = 2 AND (e.BranchId = cs.CallerBranchId OR cs.CallerBranchId IS NULL) AND e_level.HierarchyLevel <= 2)
            OR (cs.CallerLevel <= 1 AND (e.UserId = @LoginID OR e.EmployeeId = cs.CallerEmployeeId))
        )
);
GO

-- 2. Cập nhật fn_vtblEmployeeList_ByDate_Basic -> LEFT JOIN dbo.Branches
CREATE OR ALTER FUNCTION dbo.fn_vtblEmployeeList_ByDate_Basic
(
    @ViewDate    DATE            = NULL,
    @EmployeeID  NVARCHAR(4000)  = '-1',
    @LoginID     INT             = -1
)
RETURNS TABLE
AS
RETURN
(
    WITH DateParam AS (
        SELECT ISNULL(@ViewDate, CAST(SYSDATETIME() AS DATE)) AS TargetDate
    ),
    CallerScope AS (
        SELECT
            u.UserId,
            caller_emp.EmployeeId AS CallerEmployeeId,
            caller_emp.BranchId AS CallerBranchId,
            ISNULL(max_r.HierarchyLevel,
                CASE
                    WHEN caller_emp.Position LIKE N'%Giám đốc%' OR caller_emp.Position LIKE N'%Admin%' THEN 5
                    WHEN caller_emp.Position LIKE N'%Nhân sự%' OR caller_emp.Position LIKE N'%HRM%' OR caller_emp.Position LIKE N'%Kế toán%' THEN 4
                    WHEN caller_emp.Position LIKE N'%Quản lý Cửa hàng%' OR caller_emp.Position LIKE N'%Cửa hàng trưởng%' THEN 3
                    WHEN caller_emp.Position LIKE N'%Trưởng ca%' THEN 2
                    ELSE 1
                END
            ) AS CallerLevel
        FROM dbo.Users u
        LEFT JOIN dbo.Employees caller_emp ON u.UserId = caller_emp.UserId
        OUTER APPLY (
            SELECT MAX(
                CASE
                    WHEN r.RoleName = 'Admin' OR r.RoleId = 1 THEN 5
                    WHEN r.RoleName IN ('HRManager', 'Accountant') OR r.RoleId IN (2, 7) THEN 4
                    WHEN r.RoleName = 'StoreManager' OR r.RoleId = 3 THEN 3
                    WHEN r.RoleName = 'ShiftLeader' OR r.RoleId = 6 THEN 2
                    ELSE 1
                END
            ) AS HierarchyLevel
            FROM dbo.UserRoles ur
            INNER JOIN dbo.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = u.UserId
        ) max_r
        WHERE u.UserId = @LoginID
    )
    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        ISNULL(e.FullName, ISNULL(u.FullName, e.BankAccountName)) AS FullName,
        ISNULL(e.PhoneNumber, u.PhoneNumber) AS PhoneNumber,
        u.Email,
        e.CitizenId,
        ISNULL(tc.Position, e.Position) AS Position,
        e.BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        ISNULL(ct.ContractName, N'Hợp đồng Lao động') AS ContractName,
        e.Status AS EmployeeStatus,
        e.HireDate,
        ISNULL(tc.HourlyRate, ISNULL(e.HourlyRate, ct.StandardHourlyRate)) AS HourlyRate,
        CASE WHEN u.UserId IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS HasAccount,
        u.UserId,
        u.Username,
        r.RoleName,
        e_level.HierarchyLevel
    FROM dbo.Employees e
    CROSS JOIN DateParam dp
    LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
    LEFT JOIN dbo.Users u ON e.UserId = u.UserId
    LEFT JOIN CallerScope cs ON 1 = 1 AND @LoginID > 0

    OUTER APPLY (
        SELECT TOP 1 r_inner.RoleName
        FROM dbo.UserRoles ur
        INNER JOIN dbo.Roles r_inner ON ur.RoleId = r_inner.RoleId
        WHERE ur.UserId = u.UserId
        ORDER BY r_inner.RoleId ASC
    ) r

    OUTER APPLY (
        SELECT ISNULL(
            (
                SELECT MAX(
                    CASE
                        WHEN r_sub.RoleName = 'Admin' OR r_sub.RoleId = 1 THEN 5
                        WHEN r_sub.RoleName IN ('HRManager', 'Accountant') OR r_sub.RoleId IN (2, 7) THEN 4
                        WHEN r_sub.RoleName = 'StoreManager' OR r_sub.RoleId = 3 THEN 3
                        WHEN r_sub.RoleName = 'ShiftLeader' OR r_sub.RoleId = 6 THEN 2
                        ELSE 1
                    END
                )
                FROM dbo.UserRoles ur_sub
                INNER JOIN dbo.Roles r_sub ON ur_sub.RoleId = r_sub.RoleId
                WHERE ur_sub.UserId = e.UserId
            ),
            CASE
                WHEN e.Position LIKE N'%Giám đốc%' OR e.Position LIKE N'%Admin%' THEN 5
                WHEN e.Position LIKE N'%Nhân sự%' OR e.Position LIKE N'%HRM%' OR e.Position LIKE N'%Kế toán%' THEN 4
                WHEN e.Position LIKE N'%Quản lý Cửa hàng%' OR e.Position LIKE N'%Cửa hàng trưởng%' THEN 3
                WHEN e.Position LIKE N'%Trưởng ca%' THEN 2
                ELSE 1
            END
        ) AS HierarchyLevel
    ) e_level

    OUTER APPLY (
        SELECT TOP 1
            c.Position,
            c.HourlyRate,
            c.ContractTypeId
        FROM dbo.EmployeeContracts c
        WHERE c.EmployeeId = e.EmployeeId
          AND c.StartDate <= dp.TargetDate
        ORDER BY c.StartDate DESC, c.ContractId DESC
    ) tc

    CROSS APPLY (
        SELECT ISNULL(tc.ContractTypeId,
            ISNULL(e.ContractTypeId,
                CASE
                    WHEN e.ContractType = 'full_time' THEN 3
                    WHEN e.ContractType = 'part_time' THEN 4
                    ELSE 3
                END
            )
        ) AS ContractTypeId
    ) resolved_ct

    LEFT JOIN dbo.ContractTypes ct ON resolved_ct.ContractTypeId = ct.ContractTypeId

    WHERE
        (e.HireDate <= dp.TargetDate)
        AND (
            @EmployeeID IS NULL
            OR @EmployeeID = '-1'
            OR @EmployeeID = 'ALL'
            OR EXISTS (
                SELECT 1
                FROM STRING_SPLIT(@EmployeeID, ',') s
                WHERE LTRIM(RTRIM(s.value)) IN (CAST(e.EmployeeId AS NVARCHAR(50)), e.EmployeeCode)
            )
        )
        AND (
            @LoginID IS NULL
            OR @LoginID = -1
            OR cs.CallerLevel >= 5
            OR (cs.CallerLevel = 4 AND e_level.HierarchyLevel <= 4)
            OR (cs.CallerLevel = 3 AND (e.BranchId = cs.CallerBranchId OR cs.CallerBranchId IS NULL))
            OR (cs.CallerLevel = 2 AND (e.BranchId = cs.CallerBranchId OR cs.CallerBranchId IS NULL) AND e_level.HierarchyLevel <= 2)
            OR (cs.CallerLevel <= 1 AND (e.UserId = @LoginID OR e.EmployeeId = cs.CallerEmployeeId))
        )
);
GO

-- 3. Cập nhật View v_EmployeeDetails -> LEFT JOIN dbo.Branches
CREATE OR ALTER VIEW dbo.v_EmployeeDetails
AS
SELECT
    e.EmployeeId,
    e.EmployeeCode,
    u.UserId,
    u.Username,
    u.FullName,
    u.PhoneNumber,
    u.Email,
    e.CitizenId,
    e.BankName,
    e.BankAccountNumber,
    e.BankAccountName,
    e.BranchId,
    ISNULL(b.BranchCode, 'HQ') AS BranchCode,
    ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
    ISNULL(cur.Position, e.Position) AS Position,
    ISNULL(cur.ContractTypeId, e.ContractTypeId) AS ContractTypeId,
    ct.ContractCode,
    ct.ContractName,
    ISNULL(cur.HourlyRate, e.HourlyRate) AS HourlyRate,
    ISNULL(cur.Allowance, 0) AS Allowance,
    ct.BenefitsDescription,
    e.Status,
    e.HireDate,
    e.DateOfBirth,
    e.Gender,
    e.Note,
    e.UpdatedAt
FROM dbo.Employees e
INNER JOIN dbo.Users u ON e.UserId = u.UserId
LEFT JOIN dbo.Branches b ON e.BranchId = b.BranchId
OUTER APPLY (
    SELECT TOP 1 c.ContractTypeId, c.Position, c.HourlyRate, c.Allowance
    FROM dbo.EmployeeContracts c
    WHERE c.EmployeeId = e.EmployeeId
      AND CAST(SYSDATETIME() AS DATE) >= c.StartDate
      AND (c.EndDate IS NULL OR CAST(SYSDATETIME() AS DATE) <= c.EndDate)
    ORDER BY c.StartDate DESC, c.ContractId DESC
) cur
LEFT JOIN dbo.ContractTypes ct ON ISNULL(cur.ContractTypeId, e.ContractTypeId) = ct.ContractTypeId;
GO

-- 4. Cập nhật View v_ApprovalPendingQueue -> LEFT JOIN dbo.Branches
CREATE OR ALTER VIEW dbo.v_ApprovalPendingQueue
AS
SELECT
    ar.RequestId,
    ar.RequestCode,
    ar.WorkflowCode,
    ad.WorkflowName,
    ar.BranchId,
    ISNULL(b.BranchCode, 'HQ') AS BranchCode,
    ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
    ar.RequesterId,
    req.EmployeeCode AS RequesterCode,
    u.FullName AS RequesterName,
    req.Position AS RequesterPosition,
    ar.Title,
    ar.Reason,
    ar.TotalLevels,
    ar.CurrentLevel,
    ar.Status AS RequestStatus,
    ar.CreatedAt,
    DATEDIFF(HOUR, ar.CreatedAt, SYSDATETIME()) AS WaitingHours
FROM dbo.ApprovalRequests ar
INNER JOIN dbo.ApprovalDefinitions ad ON ar.WorkflowCode = ad.WorkflowCode
LEFT JOIN dbo.Branches b ON ar.BranchId = b.BranchId
INNER JOIN dbo.Employees req ON ar.RequesterId = req.EmployeeId
INNER JOIN dbo.Users u ON req.UserId = u.UserId
WHERE ar.Status IN ('pending', 'in_progress');
GO

-- 5. Tạo hồ sơ nhân sự gốc ADGD0050 cho admin với BranchId = NULL (KHÔNG tạo chi nhánh ảo)
BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @AdminUserId INT = (SELECT TOP 1 UserId FROM dbo.Users WHERE Username = 'admin' ORDER BY UserId ASC);
    IF @AdminUserId IS NULL
        THROW 54001, N'Không tìm thấy tài khoản admin trong dbo.Users.', 1;

    DECLARE @AdminEmpId INT = (SELECT TOP 1 EmployeeId FROM dbo.Employees WHERE UserId = @AdminUserId OR EmployeeCode = 'ADGD0050');
    IF @AdminEmpId IS NULL
    BEGIN
        INSERT INTO dbo.Employees (
            UserId, EmployeeCode, FullName, PhoneNumber,
            Position, HireDate, HourlyRate, BranchId,
            Status, ContractType, Note, UpdatedAt
        )
        VALUES (
            @AdminUserId, 'ADGD0050', N'Quản trị viên Hệ thống', '0901234567',
            N'Giám đốc điều hành (Admin)', CAST(SYSDATETIME() AS DATE), 0, NULL,
            'active', 'full_time', N'Cấp quản trị toàn hệ thống (BranchId = NULL, quản lý mọi chi nhánh)', SYSDATETIME()
        );
        SET @AdminEmpId = SCOPE_IDENTITY();
    END
    ELSE
    BEGIN
        UPDATE dbo.Employees
        SET BranchId = NULL,
            Status   = 'active',
            UpdatedAt = SYSDATETIME()
        WHERE EmployeeId = @AdminEmpId;
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.Approvers WHERE EmployeeId = @AdminEmpId)
    BEGIN
        INSERT INTO dbo.Approvers (EmployeeId, ApprovalLevel, BranchId, IsActive)
        VALUES (@AdminEmpId, 5, NULL, 1);
    END

    COMMIT TRANSACTION;

    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        e.FullName,
        e.BranchId,
        ISNULL(b.BranchName, N'Toàn hệ thống') AS BranchName,
        (SELECT COUNT(*) FROM dbo.Branches) AS TotalBranches
    FROM dbo.Employees e
    LEFT JOIN dbo.Branches b ON b.BranchId = e.BranchId
    WHERE e.EmployeeId = @AdminEmpId;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
