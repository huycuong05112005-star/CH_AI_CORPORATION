# 04. Luồng Người Dùng Trọng Tâm (Core User Flows)

> **Trạng thái tài liệu:** Architecture Design  
> **Tham chiếu liên quan:** [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md), [10-ORCHESTRATION-AND-WORKFLOW.md](./10-ORCHESTRATION-AND-WORKFLOW.md), [dual-mode-navigation.mmd](./diagrams/dual-mode-navigation.mmd)

---

## 1. Luồng 1: Đăng Nhập & Khởi Tạo Ngữ Cảnh Hai Chế Độ

1. Người dùng truy cập ứng dụng và xác thực qua JWT (hoặc OIDC khi cấu hình SSO).
2. Backend trả về hồ sơ `User`, danh sách `Permissions` hiệu lực và `UserPreference` (`defaultStartupMode`, `lastSelectedMode`, `theme`, `reducedMotion`).
3. Ứng dụng điều hướng đến chế độ ưu tiên (`VIRTUAL_HQ` hoặc `ENTERPRISE_WORKSPACE`) mà không tải trước bundle 3D nếu người dùng khởi động ở `ENTERPRISE_WORKSPACE`.
4. Kết nối kênh thời gian thực WebSocket (kèm fallback SSE/polling) và đồng bộ trạng thái hiện thời của các phòng ban, tác vụ đang chạy và phê duyệt đang chờ.

---

## 2. Luồng 2: Điều Hướng Từ Trụ Sở Ảo 3D Sang Không Gian Làm Việc Chi Tiết

1. Ở chế độ **Virtual Headquarters (`VIRTUAL_HQ`)**, người dùng quan sát toàn cảnh tòa nhà: nhận thấy Tầng 7 (`DEPT-MARKETING`) có huy hiệu trạng thái `WAITING_FOR_APPROVAL` và 2 tác vụ đang `WORKING`.
2. Người dùng nhấp vào Tầng 7 -> Camera chuyển mượt sang chế độ `FLOOR_VIEW` / `DEPARTMENT_FOCUS` và làm nổi bật vùng phòng Marketing.
3. Bảng **Department Inspector Drawer** mở ra bên phải, hiển thị dữ liệu thật:
   - Tên phòng ban, `Marketing Manager`, số agent đang hoạt động.
   - Số task đang chạy, chờ duyệt, hoàn thành, thất bại và hoạt động mới nhất.
4. Người dùng nhấn nút **"Vào Không Gian Phòng Ban" (`Enter Department Workspace`)**.
5. Hệ thống cập nhật trạng thái chia sẻ (`uiMode = ENTERPRISE_WORKSPACE`, `selectedDepartmentId = DEPT-MARKETING`) và chuyển thẳng sang `/workspace/departments/DEPT-MARKETING` **không qua trang chủ Dashboard**, không reload trang.

---

## 3. Luồng 3: Giao Yêu Cầu Kinh Doanh Phức Hợp Liên Phòng Ban

1. Từ **Central Task Center** hoặc thanh giao việc nhanh tại **Virtual HQ**, người dùng chọn Dự án (`PRJ-COSMETICS-2026`), nhập yêu cầu: *"Tạo chiến dịch ra mắt thương hiệu mỹ phẩm mới"*, đính kèm tài liệu brief thương hiệu, đặt mức ưu tiên `HIGH` và giới hạn ngân sách tùy chọn.
2. Backend kiểm tra quyền, quét tệp đính kèm, lưu `Task` (trạng thái `PENDING`), phát sự kiện `TASK_CREATED` -> cả Workspace và Virtual HQ cập nhật bộ đếm phòng ban ngay lập tức.
3. **AI CEO Orchestrator** tiếp nhận task (`PLANNING`), phân tích mục tiêu, xây dựng đồ thị thực thi liên phòng ban (`Research` -> `Marketing` + `Business` -> `Creative` -> `QC`) và chuyển trạng thái `WAITING_FOR_APPROVAL` nếu cấu hình yêu cầu duyệt kế hoạch trước khi chạy, hoặc `QUEUED` -> `RUNNING`.
4. Người dùng có thể **đóng trình duyệt**; toàn bộ `TaskExecution` tiếp tục chạy bền vững trên backend.
5. Khi gặp điểm dừng phê duyệt (ví dụ: duyệt định vị thương hiệu & ngân sách hoặc duyệt xuất bản tài sản quảng cáo), hệ thống gửi thông báo thời gian thực và đổi trạng thái phòng ban liên quan sang `WAITING_FOR_APPROVAL`.
6. Người dùng mở **Approval Center**, xem chi tiết sản phẩm trung gian và nhấn **Approve**. Tác vụ tự động tiếp tục các bước còn lại, qua cổng kiểm định của `Quality Control Agent` và bàn giao bộ `Deliverable` hoàn chỉnh.

---

## 4. Luồng 4: Xử Lý Khi Chuyển Chế Độ Giữa Chừng Với Dữ Liệu Đang Soạn

1. Người dùng đang mở form tạo Task mới tại `ENTERPRISE_WORKSPACE` (đã chọn `selectedProjectId`, nhập dở tiêu đề và mô tả).
2. Người dùng chuyển nhanh sang `VIRTUAL_HQ` để kiểm tra xem phòng `Creative & Media` hiện có đang quá tải không.
3. `Zustand Draft Store` lưu giữ toàn bộ nội dung đang soạn thảo trong bộ nhớ phiên làm việc client; ngữ cảnh `selectedProjectId` vẫn được giữ.
4. Sau khi kiểm tra tầng 8 thấy trạng thái `IDLE`, người dùng nhấn chuyển lại `ENTERPRISE_WORKSPACE` -> hệ thống khôi phục đúng màn hình và dữ liệu form đang nhập dở, không mất công nhập lại.

---

## 5. Luồng 5: Xử Lý Sự Cố Thực Thi, Hủy Tác Vụ & Phục Hồi

1. **Trường hợp lỗi giữa chừng hoặc nhà cung cấp AI gián đoạn:**
   - Agent gọi LLM gặp lỗi `503` / timeout. `AI Gateway` thử chuyển sang model dự phòng (fallback) nếu chính sách cho phép và tự thử lại trong giới hạn `retryPolicy`.
   - Nếu vẫn thất bại, bước `TaskExecutionStep` ghi nhận mã lỗi cụ thể, trạng thái tác vụ chuyển sang `FAILED` (hoặc `PAUSED`), hiển thị cảnh báo đỏ tại phòng ban tương ứng trên Virtual HQ và chi tiết log trong Workspace.
   - Người dùng có quyền xem nguyên nhân, sửa cấu hình/chọn provider khác và nhấn **Retry From Failed Step** (không chạy lại các bước trước đã thành công).
2. **Trường hợp người dùng hủy tác vụ đang chạy:**
   - Người dùng nhấn **Cancel Task** trên Workspace hoặc Inspector Drawer.
   - Backend phát tín hiệu hủy có kiểm soát (`CancellationToken` + cập nhật trạng thái `CANCELLED`), dừng gọi LLM/tool ở ranh giới bước an toàn, hoàn tất ghi nhận `UsageRecord`/`CostRecord` đã tiêu thụ và giải phóng trạng thái agent về `IDLE`.

---

## 6. Luồng 6: Cấu Hình Phòng Ban & Nhân Sự AI Mới (Extensibility Flow)

1. Quản trị viên (`COMPANY_OWNER` / `SUPER_ADMIN`) mở **Department Management**, tạo phòng ban mới (ví dụ: `DEPT-LEGAL` — Pháp chế & Tuân thủ), gán tầng hiển thị trên Virtual HQ (tầng động tiếp theo hoặc phân khu mở rộng).
2. Mở **AI Workforce Management**, tạo `Legal Compliance Agent`, gắn `ModelConfiguration`, chọn danh sách `ToolDefinition` cho phép (chỉ đọc tài liệu, không được gửi email ra ngoài), gắn `KnowledgeCollection` thuộc phạm vi pháp chế.
3. Ngay khi lưu, phòng ban mới xuất hiện trong cây điều hướng Workspace và cấu trúc tòa nhà Virtual HQ ở trạng thái `IDLE`, sẵn sàng nhận `Task` mà không cần triển khai lại mã nguồn.
