<div align="center">

# FIIN COFFEE — NỀN TẢNG QUẢN LÝ KINH DOANH & CHUỖI CÀ PHÊ (MODULAR MONOLITH)

### Đề Tài Luận Văn Tốt Nghiệp Đại Học &bull; Niên Khóa 2026 – 2027
**Trường Đại học Công nghệ Sài Gòn (STU — Mã trường: DSG)**<br/>
**Giảng viên hướng dẫn:** ThS. Trần Ngọc Đăng Nguyên &bull; **Sinh viên thực hiện:** Ngô Hoàng Sang *(CNTT)*

<br/>

[![.NET 10](https://img.shields.io/badge/.NET%2010-LTS-512BD4?style=for-the-badge&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![ASP.NET Core](https://img.shields.io/badge/ASP.NET%20Core-Web%20API-512BD4?style=for-the-badge&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/apps/aspnet)
[![Angular 21](https://img.shields.io/badge/Angular-21.2-DD0031?style=for-the-badge&logo=angular&logoColor=white)](https://angular.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.1-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQL Server](https://img.shields.io/badge/SQL_Server-2025-CC292B?style=for-the-badge&logo=microsoftsqlserver&logoColor=white)](https://www.microsoft.com/sql-server)
[![Dapper](https://img.shields.io/badge/Data_Access-Dapper-0078D7?style=for-the-badge&logo=nuget&logoColor=white)](https://github.com/DapperLib/Dapper)
[![Architecture](https://img.shields.io/badge/Architecture-Modular_Monolith-2E7D32?style=for-the-badge)](#2-kiến-trúc-hệ-thống)

<br/>

[Tổng Quan](#1-tổng-quan-dự-án) &bull;
[Kiến Trúc](#2-kiến-trúc-hệ-thống) &bull;
[Công Nghệ](#3-ngăn-xếp-công-nghệ-tech-stack) &bull;
[Phân Hệ](#4-các-phân-hệ-chức-năng-chính) &bull;
[Phân Quyền](#5-bảo-mật--cây-phả-hệ-phân-quyền-5-cấp) &bull;
[Showcase](#6-showcase-giao-diện) &bull;
[Cài Đặt](#7-cấu-trúc-thư-mục--hướng-dẫn-cài-đặt) &bull;
[Tiến Độ](#9-lộ-trình--tiến-độ-luận-văn)

</div>

---

## 1. Tổng Quan Dự Án

**Fiin Coffee** là giải pháp chuyển đổi số toàn diện cho mô hình kinh doanh quán cà phê và chuỗi chi nhánh theo định hướng **O2O (Online-to-Offline)**, được xây dựng trên nền tảng **Kiến trúc Khối Mô-đun Tập Trung 3 Tầng (Lean Modular Monolith)** với **1 cơ sở dữ liệu duy nhất (`CoffeeShopDB`)**.

Thay vì xây dựng một ứng dụng đơn lẻ khó mở rộng, hệ thống được thiết kế thành một **nền tảng Back-Office mô-đun hóa** gồm hạt nhân `SystemCore`, 4 phân hệ nghiệp vụ độc lập (`CMS`, `CRM`, `HRM`, `ERP`) và gói mở rộng ngành F&B (`EXT_FNB`), lấy thương hiệu **Cà phê Fiin (phong cách Sài Gòn Vintage)** làm bản triển khai hoàn chỉnh (Reference Implementation).

### Điểm nổi bật của hệ thống
- **Mô-đun hóa linh hoạt (Runtime Module Toggle):** Từng phân hệ `CMS`, `CRM`, `HRM`, `ERP`, `EXT_FNB` có thể bật/tắt độc lập qua `SystemModules` và `[RequireModule]` mà không phát sinh lỗi khóa ngoại hay gián đoạn UI.
- **Hợp nhất 3 kênh vận hành (Web-first + Desktop POS):**
  - **Website Khách hàng (Responsive Web):** Tối ưu hiển thị cho cả máy tính và thiết bị di động, trải nghiệm đặt món O2O trực quan.
  - **Cổng Quản trị Admin Portal:** Giao diện chuyên sâu chuẩn nghiệp vụ với 4 phân hệ `CMS · CRM · HRM · ERP` trên thanh điều hướng gọn sạch.
  - **Desktop POS Thu ngân (WPF .NET 10 — Phase 3):** Ứng dụng bán hàng tại quầy, nhận đơn online qua HTTP Polling, in hóa đơn PDF và chấm công tại quầy.
- **Đa chi nhánh & Kho tổng (`Multi-Branch + KHO-TONG`):** Hỗ trợ song song mô hình định mức công thức nguyên liệu (`RECIPE_BOM` cho F&B) và quản lý tồn kho trực tiếp theo mã SKU (`DIRECT_SKU`).
- **Dual API Gateways & Swagger tách biệt:**
  - `/swagger/admin` (`/api/v1/*`): Nội bộ Admin Portal & POS — bảo vệ bằng Cookie Authentication + RBAC + `[RequireModule]`.
  - `/swagger/external` (`/api/v1/external/*`): Tích hợp bên ngoài cho Storefront UI (`pk_...`) hoặc Server-to-Server (`sk_...`) — bảo vệ bằng `X-Api-Key` + Dynamic CORS.

> [!NOTE]
> Toàn bộ mã nguồn được tối ưu để biên dịch và vận hành mượt mà trên máy trạm cấu hình phổ thông (**8 GB RAM, đồ họa tích hợp**), tuân thủ quy chuẩn mã sạch (**100% file mã nguồn không tính `.sql` đều `< 500 SLOC`**).

---

## 2. Kiến Trúc Hệ Thống

### 2.1 Kiến trúc Modular Monolith 3 tầng

```mermaid
flowchart TD
    subgraph Clients ["Tầng Ứng Dụng Khách (Client Channels)"]
        WEB["Website Khách Hàng (Responsive Web)\nAngular 21 · Tailwind 4 · FSD"]
        ADMIN["Cổng Quản Trị Admin Portal\nCMS · CRM · HRM · ERP"]
        POS["Desktop POS Thu Ngân (Phase 3)\nWPF .NET 10 · HTTP Polling"]
    end

    subgraph Gateways ["Tầng Cổng API & Bảo Mật (ASP.NET Core .NET 10)"]
        GW_ADMIN["Admin / POS Gateway (/api/v1/*)\nCookie Auth · RBAC · [RequireModule]\n/swagger/admin"]
        GW_EXT["External Gateway (/api/v1/external/*)\nX-Api-Key (pk_/sk_) · Dynamic CORS\n/swagger/external"]
    end

    subgraph Platform ["Tầng Nền Tảng Mô-đun (Modular Monolith Core)"]
        CORE["SystemCore (Always ON)\nUsers · Roles · Branches · SystemModules · ApiClients"]
        MODS["4 Core Modules + EXT_FNB\nCMS | CRM | HRM | ERP | EXT_FNB (BOM/Toppings)"]
        DAL["Data Access Layer\nDapper + Microsoft.Data.SqlClient (No EF Core)"]
    end

    subgraph DB ["Single Source of Truth — Microsoft SQL Server 2025"]
        SQL["[CoffeeShopDB] (77 SQL Scripts)\nStored Procedures · Table-Valued Functions · Triggers · Multi-Branch & KHO-TONG"]
    end

    ADMIN -->|"HTTP / JSON"| GW_ADMIN
    POS -.->|"HTTP Polling / JSON"| GW_ADMIN
    WEB -->|"HTTP / JSON + X-Api-Key"| GW_EXT

    GW_ADMIN --> CORE
    GW_EXT --> CORE
    CORE --> MODS
    MODS --> DAL
    DAL -->|"CommandType.StoredProcedure"| SQL
```

### 2.2 Quy chuẩn luồng xử lý 4 bước tường minh

Mọi nghiệp vụ trong hệ thống đều tuân thủ luồng thẳng 4 bước — **không dùng Entity Framework Core, không dùng `IMemoryCache` ẩn**, đảm bảo dữ liệu luôn nhất quán tức thời và dễ kiểm soát:

```mermaid
flowchart LR
    A["SQL Server\nStored Procedure (sp_...)"] --> B["ASP.NET Core .NET 10\nController / Dapper Repo\nApiResponse<T>.Ok"]
    B --> C["Angular API Service\nHttpClient (*_api.ts)"]
    C --> D["Angular 21 UI\nSignals + @if / @for\nOnPush"]
```

---

## 3. Ngăn Xếp Công Nghệ (Tech Stack)

| Phân tầng | Công nghệ / Thư viện | Phiên bản | Vai trò & Đặc điểm kỹ thuật |
|---|---|:---:|---|
| **Frontend Framework** | Angular (Standalone + Signals) | `21.2.x` | SPA tốc độ cao, Lazy Loading theo phân hệ, `ChangeDetectionStrategy.OnPush` |
| **Ngôn ngữ Frontend** | TypeScript | `5.9.x` | Strict typing, tách lớp helper/data rõ ràng theo chuẩn FSD |
| **CSS & Styling** | Tailwind CSS + PostCSS | `4.1.x` | Hệ biến màu `--color-*` đồng bộ Admin Portal; Storefront chuẩn Sài Gòn Vintage |
| **Icons & Animation** | Lucide Angular & GSAP | `1.70` / `3.15` | Bộ biểu tượng nhất quán và hoạt ảnh cuộn mượt mà cho Landing Page |
| **Backend API** | ASP.NET Core Web API (.NET LTS) | `10.0` | Modular Monolith, Dual Swagger (`/swagger/admin` & `/swagger/external`), RBAC |
| **Data Access** | Dapper + `Microsoft.Data.SqlClient` | `2.1` / `7.x` | Map trực tiếp từ Stored Procedures sang DTOs, tối ưu RAM và độ trễ |
| **Cơ sở dữ liệu** | Microsoft SQL Server | `2025` | 1 CSDL tập trung `CoffeeShopDB`, 77 script SQL, Stored Procedures, TVFs, Triggers |
| **Desktop POS** | WPF (C# / .NET 10) | `Phase 3` | Bán hàng tại quầy, nhận đơn online qua HTTP Polling, VietQR, in PDF, chấm công |

---

## 4. Các Phân Hệ Chức Năng Chính

### 4.1 Website Khách hàng — Fiin Coffee (Responsive Web)
Thiết kế theo nhận diện **Cà phê Sài Gòn Vintage**, tương thích mượt mà cả màn hình máy tính lẫn điện thoại:
- **Landing Page (`/`):** Hero banner nghệ thuật, ký sự thương hiệu dạng cuốn album 3D (`widget_landingAbout`), thực đơn Signature và tin tức ưu đãi.
- **Thực đơn & Tìm kiếm (`/san-pham`, `/tim-kiem`):** Lọc đa tầng theo danh mục, từ khóa, mức giá, trạng thái bán chạy; sắp xếp tức thời.
- **Tùy biến đồ uống (`/san-pham/:id`):** Chọn kích cỡ (Size M/L), mức đường, mức đá, Topping ăn kèm với đơn giá cập nhật thời gian thực.
- **Hồ sơ Khách hàng & Thương mại (`/tai-khoan`):** Quản lý thông tin cá nhân, sổ địa chỉ (Tỉnh/Thành – Phường/Xã), Ví Voucher đổi từ điểm thưởng Fiin Points, Giỏ hàng và Theo dõi/Hủy/Trả đơn hàng trực tuyến (7 trạng thái).
- **Hạng thành viên (`/uu-dai`) & Chính sách (`/chinh-sach`) & Tin tức (`/tin-tuc`):** Hiển thị bài viết giàu định dạng từ CMS, chính sách tích điểm 4 hạng thẻ (`Standard`, `Silver`, `Gold`, `VIP`).

### 4.2 Cổng Quản trị Doanh nghiệp (Admin Portal — `/admin`)

| Phân hệ | Route | Phạm vi nghiệp vụ cốt lõi |
|:---:|---|---|
| **CMS** | `/admin/cms` | Trình soạn thảo bài viết WYSIWYG kiểu Word (đếm từ, gợi ý SEO trực tiếp, chèn ảnh kho Media/co giãn ảnh), Kanban điều phối lịch xuất bản, quản trị Banner động theo `CmsPlacements` và trang tĩnh. |
| **CRM** | `/admin/crm` | Quản lý hồ sơ khách hàng, hạng thẻ thành viên, tích/đổi điểm thưởng, chiến dịch Voucher và đánh giá khách hàng (tách rời được qua `ExternalOrderCode` khi tắt ERP). |
| **ERP** | `/admin/erp` | Quản trị danh mục/sản phẩm/biến thể, tồn kho đa chi nhánh & Kho tổng (`KHO-TONG`), hỗ trợ cả `RECIPE_BOM` (trừ nguyên liệu theo công thức khi bật `EXT_FNB`) và `DIRECT_SKU`, quản lý đơn hàng 7 trạng thái, duyệt hủy đơn sau xuất kho và báo cáo doanh thu. |
| **HRM** | `/admin/hrm` | Cây phả hệ 5 cấp, hồ sơ nhân viên (Lazy Combobox + 5 nhóm Accordion), danh sách nhân sự & cấp tài khoản hàng loạt, phân quyền & cấp duyệt, hợp đồng lao động (sửa inline, xuất Word/Excel, import Excel), lịch phân ca tuần (khóa ca cấp 1), chấm công tổng hợp tháng (khóa công cấp 2), đơn từ, ứng lương và bảng lương (khóa lương cấp 3). |

### 4.3 Ứng dụng Bán hàng tại quầy (Windows Desktop POS — Phase 3)
- Xây dựng bằng **WPF C# (.NET 10)**, tối ưu thao tác nhanh tại quầy thu ngân.
- Tạo đơn tại quầy, áp dụng voucher, thanh toán Tiền mặt / VietQR, xuất/in hóa đơn PDF.
- Đồng bộ đơn hàng đặt từ Website qua cơ chế **HTTP Polling** (nhẹ tài nguyên, ổn định trên máy 8 GB RAM) và hỗ trợ điểm danh ca làm việc tại quầy (`POS_TERMINAL`).

---

## 5. Bảo Mật & Cây Phả Hệ Phân Quyền 5 Cấp

```mermaid
graph TD
    L5["Cấp 5 — Admin / Ban Giám Đốc\nToàn quyền toàn chuỗi chi nhánh, cấu hình SystemModules & ApiClients"]
    L4["Cấp 4 — Trưởng Phòng Nhân Sự (HR Manager)\nQuản lý chuyên môn cấp chuỗi, duyệt hợp đồng & chốt bảng lương"]
    L3["Cấp 3 — Cửa Hàng Trưởng (Store Manager)\nQuản lý vận hành 01 chi nhánh, khóa lịch ca tuần, duyệt đơn chi nhánh"]
    L2["Cấp 2 — Trưởng Ca Vận Hành (Shift Leader)\nĐiều phối ca trực, đối soát chấm công trong ca"]
    L1["Cấp 1 — Nhân Viên Cơ Sở (Barista / Thu Ngân / Phục Vụ)\nXem lịch ca cá nhân, chấm công, gửi đơn từ & xem phiếu lương"]

    L5 --> L4 --> L3 --> L2 --> L1
```

- **Row-Level Security ở tầng SQL:** Hàm `dbo.fn_HRM_GetAccessibleEmployees` và thủ tục `dbo.sp_HRM_GetEmployeesByHierarchy` tự động giới hạn dữ liệu theo chi nhánh và cấp bậc ngay trong SQL Server.
- **Bảo vệ API 2 lớp:** Admin/POS dùng Cookie Authentication + RBAC + `[RequireModule]`; External API dùng `X-Api-Key` (`pk_...` / `sk_...`) kết hợp Dynamic CORS kiểm tra theo `ApiClients`.

---

## 6. Showcase Giao Diện

> [!TIP]
> Khu vực dưới đây đã chuẩn bị sẵn bố cục 2×2. Sau khi chụp ảnh màn hình thực tế lưu vào `docs/images/screenshots/`, chỉ cần thay đường dẫn ảnh tương ứng là hiển thị ngay trên GitHub.

| Website Khách Hàng (Landing & Thực đơn) | Cổng Quản Trị — Trình Soạn Thảo CMS |
|:---:|:---:|
| *Đang cập nhật ảnh chụp thực tế (`storefront_home.png`)* | *Đang cập nhật ảnh chụp thực tế (`admin_cms_editor.png`)* |

| Cổng Quản Trị — Lịch Phân Ca HRM | Cổng Quản Trị — Hợp Đồng & Chấm Công |
|:---:|:---:|
| *Đang cập nhật ảnh chụp thực tế (`admin_hrm_schedule.png`)* | *Đang cập nhật ảnh chụp thực tế (`admin_hrm_attendance.png`)* |

---

## 7. Cấu Trúc Thư Mục & Hướng Dẫn Cài Đặt

<details>
<summary><strong>Xem cấu trúc thư mục dự án (nhấn để mở rộng)</strong></summary>

```text
LUAN_VAN_TOT_NGHIEP_2026/
├── .agents/                        # Quy chuẩn giao diện (adminUiRule, uiRule) & skills
├── docs/
│   ├── images/                     # Sơ đồ Use Case, Sequence, Activity, ERD
│   ├── report/                     # Nội dung báo cáo luận văn tốt nghiệp
│   ├── technical/                  # Đặc tả kỹ thuật (Database, HRM, Modular Refactor Plan)
│   └── template/                   # Biểu mẫu luận văn theo quy định STU
├── src/
│   ├── backend/
│   │   ├── FiinCoffee.slnx         # Solution .NET 10
│   │   ├── FiinCoffee.Api/         # Controllers, Middleware, Dual Swagger, Auth
│   │   ├── FiinCoffee.Core/        # Entities, DTOs, Interfaces
│   │   └── FiinCoffee.Infrastructure/ # Dapper Repositories & SQL Helpers
│   ├── database/
│   │   ├── 01..77_*.sql            # 77 kịch bản schema, seed, SPs, TVFs, triggers
│   │   └── run_sql.ps1             # Script PowerShell ép UTF-8 (65001) cho sqlcmd
│   └── frontend/
│       └── src/app/
│           ├── admin/              # Admin Portal (CMS, CRM, ERP, HRM, shared/)
│           ├── components/         # Shared UI Storefront (FSD)
│           ├── core/               # Cấu hình API, guards, interceptors
│           ├── pages/              # Trang khách hàng (Home, Products, Profile, News...)
│           ├── services/           # API services tầng Storefront
│           └── widgets/            # Khối giao diện kết hợp (Header, Footer, LandingAbout...)
├── tests/                          # Kiểm thử tích hợp
├── AGENTS.md                       # Quy chế làm việc & chuẩn kiến trúc
├── PROJECT_CONTEXT.md              # Bối cảnh dự án & lộ trình triển khai
└── README.md                       # Tài liệu tổng quan repository
```

</details>

### 7.1 Yêu cầu môi trường
- **Hệ điều hành:** Windows 10 / 11 (64-bit)
- **.NET SDK:** `.NET 10.0 SDK`
- **Node.js & npm:** Node.js `v20+` / `v22+`, npm `v10+`
- **CSDL:** Microsoft SQL Server 2022 hoặc 2025 (Local / Express) kèm `sqlcmd`

### 7.2 Các bước khởi chạy cục bộ (Quick Start)

<details open>
<summary><strong>Bước 1 — Khởi tạo CSDL SQL Server (77 scripts với UTF-8)</strong></summary>

1. Tạo cơ sở dữ liệu trống `CoffeeShopDB` trong SSMS hoặc `sqlcmd`:
   ```sql
   CREATE DATABASE CoffeeShopDB;
   GO
   ```
2. Chạy tuần tự toàn bộ script trong `src/database/` bằng `run_sql.ps1` (tự động ép codepage `65001` để không lỗi font tiếng Việt `NVARCHAR`):
   ```powershell
   Get-ChildItem .\src\database\*.sql | Sort-Object Name | ForEach-Object {
     .\src\database\run_sql.ps1 -SqlFile $_.FullName
     if ($LASTEXITCODE -ne 0) { throw "Lỗi tại $($_.Name)" }
   }
   ```

</details>

<details open>
<summary><strong>Bước 2 — Cấu hình & Chạy Backend Web API (.NET 10)</strong></summary>

1. Kiểm tra chuỗi kết nối `ConnectionStrings:DefaultConnection` trong `src/backend/FiinCoffee.Api/appsettings.json`.
2. Khởi chạy API:
   ```powershell
   dotnet restore src/backend/FiinCoffee.slnx
   dotnet run --project src/backend/FiinCoffee.Api
   ```
3. Mở tài liệu API tương tác:
   - **Admin & POS Swagger:** `/swagger/admin`
   - **External Integration Swagger:** `/swagger/external`

</details>

<details open>
<summary><strong>Bước 3 — Cài đặt & Chạy Frontend (Angular 21)</strong></summary>

```powershell
npm --prefix src/frontend install
npm --prefix src/frontend start
```

- **Website Khách hàng:** `http://localhost:4200`
- **Cổng Quản trị Admin:** `http://localhost:4200/admin` *(môi trường phát triển cục bộ hỗ trợ chọn nhanh tài khoản kiểm thử theo vai trò ngay tại `/admin/login`)*

</details>

---

## 8. Kiểm Chứng Kỹ Thuật & Tối Ưu Hiệu Năng

- **Kiểm chứng biên dịch thực tế:**
  - Backend: `dotnet build src/backend/FiinCoffee.slnx` biên dịch sạch, kiến trúc Modular Monolith kết nối SQL Server qua Dapper.
  - Frontend: `npm --prefix src/frontend run build` biên dịch Production thành công (**0 lỗi**).
- **Chuẩn mã nguồn dễ bảo trì (`< 500 SLOC/file`):** Đã hoàn tất tái cấu trúc **26/26 file** lớn (Backend `partial class`, Frontend Angular helpers/sub-components và CSS `styleUrls`), kiểm chứng quét toàn bộ `src/` (không tính `.sql`) còn **0 file `>= 500 SLOC`**.
- **Tối ưu cho máy cấu hình 8 GB RAM:**
  - **Lazy Loading Routes** cho toàn bộ trang Storefront và 4 phân hệ Admin.
  - **OnPush Change Detection + Angular Signals** giảm thiểu chu kỳ render dư thừa.
  - **Server-Side Pagination (`OFFSET ... FETCH NEXT`)** và **Dapper Micro-ORM** giảm tải bộ nhớ và băng thông mạng.

---

## 9. Lộ Trình & Tiến Độ Luận Văn

| Giai đoạn | Mốc thời gian | Hạng mục trọng tâm | Trạng thái |
|:---:|:---:|---|:---:|
| **Khởi động** | 05/10/2026 – 22/10/2026 | Xác định đề tài, khảo sát nghiệp vụ chuỗi cà phê, phê duyệt đề cương | Hoàn thành |
| **Thiết kế** | 23/10/2026 – 10/11/2026 | Phân tích Use Case, kiến trúc hệ thống, mô hình dữ liệu ý niệm/luận lý/vật lý | Hoàn thành |
| **Phát triển Đợt 1** | 11/11/2026 – 28/11/2026 | 77 SQL scripts, Backend .NET 10 + Dapper, Storefront Responsive, Admin Portal (CMS/CRM/HRM/ERP), tái cấu trúc mã nguồn `< 500 SLOC/file` | Hoàn thành |
| **Phát triển Đợt 2** | 29/11/2026 – 20/12/2026 | Hoàn thiện Modular Platform (Phase 1–2) & ứng dụng Desktop POS WPF .NET 10 (Phase 3) | Đang triển khai |
| **Nộp báo cáo đợt 1** | 21/12/2026 – 31/12/2026 | Hoàn thiện toàn văn báo cáo luận văn sơ thảo, vẽ lại ERD chương 3 | Theo kế hoạch |
| **Nộp báo cáo đợt 2** | 08/01/2027 | Hiệu chỉnh báo cáo theo nhận xét của giảng viên hướng dẫn & phản biện | Theo kế hoạch |
| **Bảo vệ luận văn** | 19/01/2027 – 23/01/2027 | Báo cáo và bảo vệ trực tiếp trước Hội đồng chấm Luận văn tốt nghiệp STU | Theo kế hoạch |

---

## 10. Thông Tin Học Thuật & Tác Giả

| Thông tin | Chi tiết |
|---|---|
| **Trường** | Trường Đại học Công nghệ Sài Gòn — **STU** *(Mã trường: DSG)* |
| **Học phần** | Luận văn Tốt nghiệp Đại học — Chuyên ngành Công nghệ Thông tin |
| **Đề tài** | Xây dựng Hệ thống Quản lý Kinh doanh Quán Cà phê (*Fiin Coffee*) |
| **Giảng viên hướng dẫn** | **ThS. Trần Ngọc Đăng Nguyên** |
| **Sinh viên thực hiện** | **Ngô Hoàng Sang** |
| **Niên khóa** | 2026 – 2027 |

---

<div align="center">
<sub>Biên soạn phục vụ nghiên cứu, phát triển và bảo vệ Luận văn Tốt nghiệp tại Trường Đại học Công nghệ Sài Gòn (STU).</sub>
</div>
