# CMS Header: đối soát production và phương án sửa

Ngày kiểm tra: 2026-12-20. Nhánh: `fix/cms-header-override-scope`.

## Bằng chứng production (chỉ GET)

Đã đọc cấu hình runtime tại
<https://fiincoffee-storefront.pages.dev/app-config.js>, xác nhận Storefront dùng API Azure:
<https://fiin-gnfahebwetave4bg.eastasia-01.azurewebsites.net>.

Đã GET `/api/v1/cms/public/pages/CMS_OVERRIDES_<GROUP>` cho 8 nhóm:
`GLOBAL`, `LANDING`, `HOME`, `SAN_PHAM`, `TIN_TUC`, `UU_DAI`,
`CHINH_SACH_DOI_TRA`, `LANDING_CMS`.

| Kết quả | Giá trị |
| --- | --- |
| Tổng entry đã xuất bản | 1 |
| Property JSON lặp trong cùng trang | 0 |
| Key trùng giữa GLOBAL và PAGE đã kiểm tra | 0 |
| Trang chứa entry gây lỗi | `CMS_OVERRIDES_GLOBAL` |
| Key | `GLOBAL_HEADER::a:1` |
| Giá trị | `"Trang chủ"` |
| `updatedAt` từ API (giữ nguyên định dạng, không suy diễn múi giờ) | `2026-12-20T03:02:14` |

Đây là **va chạm định danh giữa hai DOM Header**, không phải property JSON lặp.
Selector cũ ánh xạ `a:1` vào menu Trang chủ của Landing và liên kết hotline của Storefront.
Entry production chỉ chứa text; không có override `href`. Liên kết gọi điện gốc vẫn là `tel:19001755`.

Phạm vi đối soát là các trang CMS đã xuất bản qua API công khai nêu trên.
Không kết nối trực tiếp Azure SQL; chưa kiểm kê bản ghi ẩn/inactive hoặc PageCode ngoài 8 nhóm này.

## Tái hiện và xác minh local

Snapshot JSON nguyên văn được lưu trong thư mục tạm hệ điều hành, không đưa dữ liệu production vào Git.
Replay chỉ dùng phản hồi giả lập trên localhost, không gọi API production để lưu nội dung.

1. Đọc nguyên các hàm DOM trước sửa từ revision cố định `fcb4867179aa2d3ee5ed94f8b2ea3dd256683154`
   (`frontend/src/app/core/cms_inline_editor.ts`). Replay vẫn dùng đúng mã cũ sau khi commit bản sửa.
2. Áp dụng đúng snapshot production trên DOM Storefront local: hotline trở thành **Trang chủ**;
   `href` vẫn là **tel:19001755**. Đã chụp và xem ảnh lỗi.
3. Reload bản build đã sửa với cùng snapshot: hotline là **19001755**, liên kết là **tel:19001755**.
4. Kiểm tra chuyển Landing/Storefront, F5, đồng bộ menu desktop/mobile đúng chức năng,
   và chỉnh hotline độc lập: đạt, không có ngoại lệ JavaScript chưa xử lý.
5. Kiểm tra mobile ở 390px với reduced motion; desktop ở 1280px.
   Lỗi animation mobile mặc định đã phát hiện ở lượt trước vẫn nằm ngoài phạm vi thay đổi này.
6. Xác nhận entry gốc cùng toàn bộ map override PAGE vẫn giữ nguyên trong replay.
   Đọc lại production sau kiểm thử: nội dung và metadata của cả 8 trang bằng snapshot trước kiểm thử.

Lệnh đã chạy trong lượt đối soát:

```powershell
node src/frontend/tests/cms_production_snapshot.mjs
node src/frontend/tests/cms_header_localhost.mjs --snapshot=C:/Users/NGHONG~1/AppData/Local/Temp/fiin-cms-production-readonly-9kaFFN/published-overrides.json
node src/frontend/tests/cms_header_localhost.mjs --build=storefront --snapshot=C:/Users/NGHONG~1/AppData/Local/Temp/fiin-cms-production-readonly-9kaFFN/published-overrides.json
node src/frontend/tests/cms_production_snapshot.mjs --compare=C:/Users/NGHONG~1/AppData/Local/Temp/fiin-cms-production-readonly-9kaFFN/published-overrides.json
git -C src diff --check
```

Các lệnh trên đạt. Regression CMS đã mở rộng lên **32/32 test đạt**, gồm chèn/đổi thứ tự menu,
đổi text/href hotline, khôi phục sau sửa inline, và bỏ phản hồi CMS đến chậm khi chuyển trang.

```powershell
npm --prefix src/frontend run test:ci -- --ts-config=tsconfig.cms.spec.json --include=src/app/core/cms_inline_editor.spec.ts
```

Suite CMS dùng tsconfig riêng để không kéo các fixture test Admin/HRM cũ đang lỗi kiểu dữ liệu
vào lần biên dịch này; không tuyên bố toàn bộ test của repository đã đạt.

Cả ba lệnh build sau đã đạt; replay snapshot cũng đạt trên cả combined và Storefront độc lập:

```powershell
npm --prefix src/frontend run build
npm --prefix src/frontend run build:admin
npm --prefix src/frontend run build:storefront
```

Cảnh báo build: initial bundle combined khoảng 1.69 MB vượt mức warning 1 MB;
`landingV2.css` khoảng 49.34 kB vượt warning 25 kB ở cả ba target. Không vượt ngưỡng error.

## Phương án frontend đã được xác nhận

- Giữ nguyên `GLOBAL_HEADER::a:1` trong dữ liệu production, chỉ cho phép tương thích trên Landing.
- Storefront không nhận key Header cũ mơ hồ; dùng số và liên kết gốc trong `widget_header/header.html`.
- Tách namespace `LANDING_HEADER` và `STOREFRONT_HEADER`, dùng key chức năng rõ ràng
  (`nav.home`, `contact.phone`, `contact.call`). Chỉ đồng bộ các phần tử cùng key trong cùng Header.
- Header chỉ tạo override mới cho phần tử có key khai báo rõ; không tự sinh key theo thứ tự DOM.
  Danh mục Storefront dùng định danh tuyến điều hướng, độc lập với text/href bị sửa qua CMS.
- Các alias Header Landing cũ được ánh xạ qua bảng cố định sang chức năng tương ứng, thay vì
  đếm lại anchor/span theo DOM hiện tại. Key cũ chưa nhận diện được vẫn giữ nguyên trong map,
  không đoán phần tử thay thế. Key mới có ưu tiên cao hơn alias cũ.
- Không reset map CMS, không xóa entry, không di chuyển nội dung vào DB production.
  Các override khác và nội dung section/page không cần thay đổi.
- Khi triển khai frontend được cho phép sau báo cáo này, kiểm tra lại hai trang với API production.
  Hiện production chưa được triển khai bản sửa nên chưa thể tuyên bố hotline production đã phục hồi.

Đối soát production chỉ dùng GET, không UPDATE, DELETE, reset CMS hoặc POST lưu CMS.
Sau khi xem báo cáo, người dùng đã cho phép commit/push nhánh và tạo PR vào main khi kiểm thử đạt.
Merge và deploy vẫn chờ xác nhận tiếp theo sau khi GitHub Actions đạt.

Workflow `CMS Header Regression` chạy suite CMS và build combined trên PR. Hai workflow hiện có
build Admin và Storefront; các job deploy của chúng được điều kiện hóa để bỏ qua sự kiện PR.

## Luồng chạy 4 bước

[HTML Header](../src/app/widgets/widget_header/header.html)
→ [Component/service TypeScript](../src/app/core/cms_inline_editor.ts)
→ [CMS Controller](../../backend/FiinCoffee.Api/Controllers/CMS/CmsAdminController.cs)
→ [Stored Procedure `sp_CMS_Admin_SaveStaticPage`](../../database/67_cms_schema_and_procs.sql).

Luồng lưu trên là mô tả mã nguồn hiện có; không được gọi trên production trong lượt kiểm tra.
