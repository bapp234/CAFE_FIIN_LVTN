-- =============================================================================
-- Migration : 20261217_enforce_contract_termination_workflow.sql
-- Purpose   : Hướng 2 — Tách trách nhiệm tuyệt đối quy trình thôi việc / thanh lý HĐ:
--             1. sp_HRM_UpdateEmployeeProfile: Chặn đổi Status = 'resigned' ngang tắt
--                nếu nhân sự vẫn đang có hợp đồng 'active'.
--             2. sp_HRM_SubmitContractChange & sp_HRM_ProcessContractApproval:
--                Khi thanh lý (ActionType = 'terminate') có hiệu lực:
--                - Chặn tự thanh lý tài khoản đang đăng nhập
--                - Đóng HĐ active -> 'terminated', sinh 'HD-THANH-LY'
--                - Chuyển Employees.Status = 'resigned', HourlyRate = 0
--                - Khóa tài khoản đăng nhập (Users.IsActive = 0, ActiveSessionToken = NULL)
--                - Hủy các ca làm tương lai (ShiftAssignments.WorkDate > @TermDate)
-- Idempotent: YES (CREATE OR ALTER PROCEDURE)
-- =============================================================================
SET NOCOUNT ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_UpdateEmployeeProfile
    @EmployeeId             INT,
    @FullName               NVARCHAR(100)   = NULL,
    @PhoneNumber            VARCHAR(20)     = NULL,
    @Email                  VARCHAR(100)    = NULL,
    @DateOfBirth            DATE            = NULL,
    @Gender                 VARCHAR(10)     = NULL,
    @CitizenId              VARCHAR(20)     = NULL,
    @BankName               NVARCHAR(100)   = NULL,
    @BankAccountNumber      VARCHAR(50)     = NULL,
    @BankAccountName        NVARCHAR(100)   = NULL,
    @ContractTypeId         INT             = NULL,
    @HourlyRate             DECIMAL(18,2)   = NULL,
    @Allowance              DECIMAL(18,2)   = NULL,
    @Note                   NVARCHAR(500)   = NULL,
    @Status                 VARCHAR(20)     = NULL,
    @Position               NVARCHAR(50)    = NULL,
    @BranchId               INT             = NULL,
    @UpdatedByUsername      VARCHAR(50)     = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @EmployeeId)
        BEGIN
            THROW 50003, N'Không tìm thấy nhân viên trong hệ thống.', 1;
        END

        -- Bắt buộc đi qua quy trình Thanh lý hợp đồng nếu nhân sự đang còn HĐ hiệu lực
        IF @Status = 'resigned'
           AND EXISTS (SELECT 1 FROM dbo.EmployeeContracts WHERE EmployeeId = @EmployeeId AND [Status] = 'active')
        BEGIN
            THROW 52010, N'Nhân sự vẫn còn hợp đồng đang hiệu lực. Vui lòng thực hiện Thanh lý hợp đồng tại phân hệ HRM → Hợp đồng.', 1;
        END

        DECLARE @UserId INT;
        SELECT @UserId = UserId FROM dbo.Employees WHERE EmployeeId = @EmployeeId;

        DECLARE @SafeContractTypeId INT = NULL;
        IF @ContractTypeId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.ContractTypes WHERE ContractTypeId = @ContractTypeId)
            SET @SafeContractTypeId = @ContractTypeId;

        DECLARE @SafeBranchId INT = NULL;
        IF @BranchId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Branches WHERE BranchId = @BranchId)
            SET @SafeBranchId = @BranchId;

        -- 1. Cập nhật bảng dbo.Employees
        UPDATE dbo.Employees
        SET
            FullName          = ISNULL(@FullName, FullName),
            PhoneNumber       = ISNULL(@PhoneNumber, PhoneNumber),
            DateOfBirth       = ISNULL(@DateOfBirth, DateOfBirth),
            Gender            = ISNULL(@Gender, Gender),
            CitizenId         = ISNULL(@CitizenId, CitizenId),
            BankName          = ISNULL(@BankName, BankName),
            BankAccountNumber = ISNULL(@BankAccountNumber, BankAccountNumber),
            BankAccountName   = ISNULL(@BankAccountName, BankAccountName),
            ContractTypeId    = ISNULL(@SafeContractTypeId, ContractTypeId),
            HourlyRate        = ISNULL(@HourlyRate, HourlyRate),
            Note              = ISNULL(@Note, Note),
            [Status]          = ISNULL(@Status, [Status]),
            Position          = ISNULL(@Position, Position),
            BranchId          = ISNULL(@SafeBranchId, BranchId),
            UpdatedAt         = SYSDATETIME()
        WHERE EmployeeId = @EmployeeId;

        -- 2. Đồng bộ bảng Users nếu nhân viên này đã có tài khoản
        IF @UserId IS NOT NULL
        BEGIN
            UPDATE dbo.Users
            SET
                FullName    = ISNULL(@FullName, FullName),
                PhoneNumber = ISNULL(@PhoneNumber, PhoneNumber),
                Email       = ISNULL(@Email, Email)
            WHERE UserId = @UserId;
        END

        -- 3. Cập nhật hợp đồng mới nhất nếu có thay đổi chức vụ, đơn giá hoặc phụ cấp
        IF @Position IS NOT NULL OR @HourlyRate IS NOT NULL OR @Allowance IS NOT NULL OR @SafeContractTypeId IS NOT NULL
        BEGIN
            DECLARE @LatestContractId INT;
            SELECT TOP 1 @LatestContractId = ContractId
            FROM dbo.EmployeeContracts
            WHERE EmployeeId = @EmployeeId
            ORDER BY StartDate DESC, ContractId DESC;

            IF @LatestContractId IS NOT NULL
            BEGIN
                UPDATE dbo.EmployeeContracts
                SET
                    Position       = ISNULL(@Position, Position),
                    HourlyRate     = ISNULL(@HourlyRate, HourlyRate),
                    Allowance      = ISNULL(@Allowance, Allowance),
                    ContractTypeId = ISNULL(@SafeContractTypeId, ContractTypeId),
                    UpdatedAt      = SYSDATETIME()
                WHERE ContractId = @LatestContractId;
            END
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_SubmitContractChange
    @ActionType            VARCHAR(20)   = 'renew', -- 'new' | 'renew' | 'adjust' | 'terminate'
    @TargetContractId      INT           = NULL,
    @EmployeeId            INT,
    @ContractTypeId        INT,
    @Position              NVARCHAR(100),
    @HourlyRate            DECIMAL(12,0),
    @Allowance             DECIMAL(12,0) = 0,
    @StartDate             DATE,
    @EndDate               DATE          = NULL,
    @Note                  NVARCHAR(500) = NULL,
    @ActorEmployeeId       INT           = NULL,
    @ActorHierarchyLevel   TINYINT       = 1,
    @AutoApproveIfAllowed  BIT           = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @EmpBranchId INT, @EmpCode VARCHAR(20), @EmpUserId INT;
        SELECT @EmpBranchId = BranchId, @EmpCode = EmployeeCode, @EmpUserId = UserId
        FROM dbo.Employees
        WHERE EmployeeId = @EmployeeId;

        IF @EmpCode IS NULL
            THROW 52001, N'Không tìm thấy nhân viên trong hệ thống.', 1;

        IF @ActionType = 'terminate' AND @ActorEmployeeId IS NOT NULL AND @ActorEmployeeId = @EmployeeId
            THROW 52009, N'Không thể tự thanh lý hợp đồng của chính tài khoản đang đăng nhập.', 1;

        IF EXISTS (SELECT 1 FROM dbo.EmployeeContracts WHERE EmployeeId = @EmployeeId AND [Status] = 'pending')
            THROW 52002, N'Nhân sự này đang có một đề xuất hợp đồng chờ duyệt. Vui lòng duyệt hoặc từ chối đề xuất cũ trước.', 1;

        -- Nếu là thanh lý, tự động dùng loại hợp đồng HD-THANH-LY
        DECLARE @EffectiveContractTypeId INT = @ContractTypeId;
        IF @ActionType = 'terminate'
        BEGIN
            DECLARE @TermTypeId INT = (SELECT TOP 1 ContractTypeId FROM dbo.ContractTypes WHERE ContractCode = 'HD-THANH-LY');
            IF @TermTypeId IS NOT NULL
                SET @EffectiveContractTypeId = @TermTypeId;
            SET @HourlyRate = 0;
            SET @Allowance = 0;
            IF @EndDate IS NULL SET @EndDate = @StartDate;
        END
        ELSE IF @EndDate IS NULL
        BEGIN
            DECLARE @Months INT = (SELECT DurationMonths FROM dbo.ContractTypes WHERE ContractTypeId = @EffectiveContractTypeId);
            IF @Months IS NOT NULL AND @Months > 0
                SET @EndDate = DATEADD(MONTH, @Months, @StartDate);
        END

        IF @EndDate IS NOT NULL AND @EndDate < @StartDate
            SET @EndDate = @StartDate;

        DECLARE @CanDirectApply BIT = CASE WHEN @ActorHierarchyLevel >= 4 AND @AutoApproveIfAllowed = 1 THEN 1 ELSE 0 END;

        DECLARE @NextNum INT = (SELECT COUNT(*) + 1 FROM dbo.EmployeeContracts WHERE EmployeeId = @EmployeeId);
        DECLARE @NewCode VARCHAR(30) =
            CASE WHEN @ActionType = 'terminate'
                THEN 'TL-' + @EmpCode + '-' + RIGHT('00' + CAST(@NextNum AS VARCHAR(5)), 2)
                ELSE 'HD-' + @EmpCode + '-' + RIGHT('00' + CAST(@NextNum AS VARCHAR(5)), 2)
            END;

        DECLARE @ApprovalReqId BIGINT = NULL;
        DECLARE @ReqCode VARCHAR(30) = NULL;
        IF @ActorEmployeeId IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Employees WHERE EmployeeId = @ActorEmployeeId)
        BEGIN
            EXEC dbo.sp_Sys_GenerateDocumentCode @Prefix = 'REQ', @GeneratedCode = @ReqCode OUTPUT;
            INSERT INTO dbo.ApprovalRequests (
                RequestCode, WorkflowCode, RequesterId, BranchId,
                ReferenceTable, ReferenceId, Title, Reason,
                TotalLevels, CurrentLevel, [Status], CompletedAt
            )
            VALUES (
                @ReqCode, 'CONTRACT_CHANGE', @ActorEmployeeId, ISNULL(@EmpBranchId, 1),
                'EmployeeContracts', @NewCode,
                N'Đề xuất ' + CASE @ActionType WHEN 'terminate' THEN N'thanh lý' WHEN 'adjust' THEN N'điều chỉnh' WHEN 'new' THEN N'ký mới' ELSE N'gia hạn' END + N' HĐ: ' + @EmpCode,
                ISNULL(@Note, N'Đề xuất thay đổi hợp đồng lao động'),
                1, 1,
                CASE WHEN @CanDirectApply = 1 THEN 'approved' ELSE 'pending' END,
                CASE WHEN @CanDirectApply = 1 THEN SYSDATETIME() ELSE NULL END
            );
            SET @ApprovalReqId = SCOPE_IDENTITY();
        END

        IF @CanDirectApply = 1
        BEGIN
            IF @ActionType = 'terminate'
            BEGIN
                DECLARE @TermDate DATE = ISNULL(@EndDate, CAST(GETDATE() AS DATE));

                -- 1. Đóng các hợp đồng active cũ
                UPDATE dbo.EmployeeContracts
                SET [Status] = 'terminated',
                    EndDate = CASE WHEN @TermDate >= StartDate THEN @TermDate ELSE StartDate END,
                    ApprovedByEmployeeId = @ActorEmployeeId,
                    ApprovedAt = SYSDATETIME(),
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmployeeId AND [Status] = 'active';

                -- 2. Tự động tạo hợp đồng Thanh lý / Thôi việc (HD-THANH-LY)
                INSERT INTO dbo.EmployeeContracts (
                    ContractCode, EmployeeId, ContractTypeId, Position,
                    HourlyRate, Allowance, StartDate, EndDate, [Status], SignDate, Note,
                    RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ApprovalRequestId, ActionType, TargetContractId,
                    CreatedAt, UpdatedAt
                )
                VALUES (
                    @NewCode, @EmployeeId, @EffectiveContractTypeId, @Position,
                    0, 0, @TermDate, @TermDate, 'terminated', @TermDate,
                    ISNULL(@Note, N'Thanh lý hợp đồng / Thôi việc'),
                    @ActorEmployeeId, @ActorEmployeeId, SYSDATETIME(), @ApprovalReqId, 'terminate', @TargetContractId,
                    SYSDATETIME(), SYSDATETIME()
                );

                DECLARE @InsertedTermId INT = SCOPE_IDENTITY();

                -- 3. Đồng bộ nhân viên sang trạng thái nghỉ việc + loại HĐ Thanh lý
                UPDATE dbo.Employees
                SET [Status] = 'resigned',
                    ContractTypeId = @EffectiveContractTypeId,
                    HourlyRate = 0,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmployeeId;

                -- 4. Khóa tài khoản đăng nhập & hủy phiên hiện tại
                IF @EmpUserId IS NOT NULL
                BEGIN
                    UPDATE dbo.Users
                    SET IsActive = 0,
                        ActiveSessionToken = NULL
                    WHERE UserId = @EmpUserId;
                END

                -- 5. Hủy các ca làm tương lai chưa diễn ra sau ngày thanh lý
                UPDATE dbo.ShiftAssignments
                SET [Status] = 'cancelled',
                    Note = CASE WHEN Note IS NULL OR Note = '' THEN N'Tự động hủy do thanh lý hợp đồng' ELSE Note + N' | Hủy do thanh lý HĐ' END
                WHERE EmployeeId = @EmployeeId
                  AND WorkDate > @TermDate
                  AND [Status] = 'scheduled';

                SELECT @InsertedTermId AS ContractId, @NewCode AS ContractCode, 'terminated' AS [Status];
            END
            ELSE
            BEGIN
                UPDATE dbo.EmployeeContracts
                SET [Status] = 'expired',
                    EndDate = CASE
                        WHEN EndDate IS NULL OR EndDate >= @StartDate
                            THEN CASE WHEN DATEADD(DAY, -1, @StartDate) >= StartDate THEN DATEADD(DAY, -1, @StartDate) ELSE StartDate END
                        ELSE EndDate
                    END,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmployeeId AND [Status] = 'active';

                INSERT INTO dbo.EmployeeContracts (
                    ContractCode, EmployeeId, ContractTypeId, Position,
                    HourlyRate, Allowance, StartDate, EndDate, [Status], SignDate, Note,
                    RequestedByEmployeeId, ApprovedByEmployeeId, ApprovedAt, ApprovalRequestId, ActionType, TargetContractId,
                    CreatedAt, UpdatedAt
                )
                VALUES (
                    @NewCode, @EmployeeId, @EffectiveContractTypeId, @Position,
                    @HourlyRate, @Allowance, @StartDate, @EndDate, 'active', @StartDate, @Note,
                    @ActorEmployeeId, @ActorEmployeeId, SYSDATETIME(), @ApprovalReqId, @ActionType, @TargetContractId,
                    SYSDATETIME(), SYSDATETIME()
                );

                DECLARE @InsertedId INT = SCOPE_IDENTITY();

                UPDATE dbo.Employees
                SET Position = @Position,
                    ContractTypeId = @EffectiveContractTypeId,
                    HourlyRate = @HourlyRate,
                    [Status] = CASE WHEN @ActionType = 'new' THEN 'active' ELSE [Status] END,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmployeeId;

                SELECT @InsertedId AS ContractId, @NewCode AS ContractCode, 'active' AS [Status];
            END
        END
        ELSE
        BEGIN
            INSERT INTO dbo.EmployeeContracts (
                ContractCode, EmployeeId, ContractTypeId, Position,
                HourlyRate, Allowance, StartDate, EndDate, [Status], SignDate, Note,
                RequestedByEmployeeId, ApprovalRequestId, ActionType, TargetContractId,
                CreatedAt, UpdatedAt
            )
            VALUES (
                @NewCode, @EmployeeId, @EffectiveContractTypeId, @Position,
                @HourlyRate, @Allowance, @StartDate, @EndDate, 'pending', @StartDate, @Note,
                @ActorEmployeeId, @ApprovalReqId, @ActionType, @TargetContractId,
                SYSDATETIME(), SYSDATETIME()
            );

            SELECT SCOPE_IDENTITY() AS ContractId, @NewCode AS ContractCode, 'pending' AS [Status];
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HRM_ProcessContractApproval
    @ContractId          INT,
    @Decision            VARCHAR(20), -- 'approved' | 'rejected'
    @ApproverEmployeeId  INT           = NULL,
    @Note                NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @EmpId INT, @TypeId INT, @Pos NVARCHAR(100), @Rate DECIMAL(12,0),
                @StartDate DATE, @EndDate DATE, @Status VARCHAR(20), @ActionType VARCHAR(20),
                @TargetId INT, @ReqId BIGINT;

        SELECT
            @EmpId = EmployeeId,
            @TypeId = ContractTypeId,
            @Pos = Position,
            @Rate = HourlyRate,
            @StartDate = StartDate,
            @EndDate = EndDate,
            @Status = [Status],
            @ActionType = ISNULL(ActionType, 'renew'),
            @TargetId = TargetContractId,
            @ReqId = ApprovalRequestId
        FROM dbo.EmployeeContracts
        WHERE ContractId = @ContractId;

        IF @EmpId IS NULL
            THROW 52004, N'Không tìm thấy đề xuất hợp đồng.', 1;

        IF @Status <> 'pending'
            THROW 52005, N'Hợp đồng này không ở trạng thái chờ duyệt.', 1;

        IF @Decision = 'rejected'
        BEGIN
            UPDATE dbo.EmployeeContracts
            SET [Status] = 'rejected',
                ApprovedByEmployeeId = @ApproverEmployeeId,
                ApprovedAt = SYSDATETIME(),
                Note = CASE WHEN @Note IS NOT NULL THEN ISNULL(Note + N' | Từ chối: ', N'') + @Note ELSE Note END,
                UpdatedAt = SYSDATETIME()
            WHERE ContractId = @ContractId;

            IF @ReqId IS NOT NULL
                UPDATE dbo.ApprovalRequests SET [Status] = 'rejected', CompletedAt = SYSDATETIME() WHERE RequestId = @ReqId;
        END
        ELSE
        BEGIN
            IF @ActionType = 'terminate'
            BEGIN
                DECLARE @TermDate DATE = ISNULL(@EndDate, CAST(GETDATE() AS DATE));
                DECLARE @TermTypeId INT = ISNULL(
                    (SELECT TOP 1 ContractTypeId FROM dbo.ContractTypes WHERE ContractCode = 'HD-THANH-LY'),
                    @TypeId
                );

                UPDATE dbo.EmployeeContracts
                SET [Status] = 'terminated',
                    EndDate = CASE WHEN @TermDate >= StartDate THEN @TermDate ELSE StartDate END,
                    ApprovedByEmployeeId = @ApproverEmployeeId,
                    ApprovedAt = SYSDATETIME(),
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmpId AND [Status] = 'active'
                  AND (@TargetId IS NULL OR ContractId = @TargetId);

                UPDATE dbo.EmployeeContracts
                SET [Status] = 'terminated',
                    ContractTypeId = @TermTypeId,
                    HourlyRate = 0,
                    Allowance = 0,
                    ApprovedByEmployeeId = @ApproverEmployeeId,
                    ApprovedAt = SYSDATETIME(),
                    UpdatedAt = SYSDATETIME()
                WHERE ContractId = @ContractId;

                UPDATE dbo.Employees
                SET [Status] = 'resigned',
                    ContractTypeId = @TermTypeId,
                    HourlyRate = 0,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmpId;

                -- Khóa tài khoản đăng nhập & hủy phiên hiện tại
                UPDATE u
                SET u.IsActive = 0,
                    u.ActiveSessionToken = NULL
                FROM dbo.Users u
                JOIN dbo.Employees e ON e.UserId = u.UserId
                WHERE e.EmployeeId = @EmpId;

                -- Hủy các ca làm tương lai chưa diễn ra sau ngày thanh lý
                UPDATE dbo.ShiftAssignments
                SET [Status] = 'cancelled',
                    Note = CASE WHEN Note IS NULL OR Note = '' THEN N'Tự động hủy do thanh lý hợp đồng' ELSE Note + N' | Hủy do thanh lý HĐ' END
                WHERE EmployeeId = @EmpId
                  AND WorkDate > @TermDate
                  AND [Status] = 'scheduled';
            END
            ELSE
            BEGIN
                UPDATE dbo.EmployeeContracts
                SET [Status] = 'expired',
                    EndDate = CASE
                        WHEN EndDate IS NULL OR EndDate >= @StartDate
                            THEN CASE WHEN DATEADD(DAY, -1, @StartDate) >= StartDate THEN DATEADD(DAY, -1, @StartDate) ELSE StartDate END
                        ELSE EndDate
                    END,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmpId AND [Status] = 'active' AND ContractId <> @ContractId;

                UPDATE dbo.EmployeeContracts
                SET [Status] = 'active',
                    ApprovedByEmployeeId = @ApproverEmployeeId,
                    ApprovedAt = SYSDATETIME(),
                    UpdatedAt = SYSDATETIME()
                WHERE ContractId = @ContractId;

                UPDATE dbo.Employees
                SET Position = @Pos,
                    ContractTypeId = @TypeId,
                    HourlyRate = @Rate,
                    [Status] = CASE WHEN @ActionType = 'new' THEN 'active' ELSE [Status] END,
                    UpdatedAt = SYSDATETIME()
                WHERE EmployeeId = @EmpId;
            END

            IF @ReqId IS NOT NULL
                UPDATE dbo.ApprovalRequests SET [Status] = 'approved', CompletedAt = SYSDATETIME() WHERE RequestId = @ReqId;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
