# 03. Chân Dung Người Dùng & Mô Hình Vai Trò (User Personas & Roles)

> **Trạng thái tài liệu:** Architecture Design  
> **Tham chiếu liên quan:** [05-CORPORATE-ORGANIZATION.md](./05-CORPORATE-ORGANIZATION.md), [15-SECURITY-ARCHITECTURE.md](./15-SECURITY-ARCHITECTURE.md), [permission-model.mmd](./diagrams/permission-model.mmd)

---

## 1. Nguyên Tắc Thiết Kế Vai Trò

Hệ thống không đóng khung là ứng dụng một người dùng vĩnh viễn. Giai đoạn đầu có thể do một **Chủ sở hữu (`COMPANY_OWNER`)** vận hành toàn bộ, nhưng mô hình phân quyền phải hỗ trợ mở rộng tự nhiên cho đội ngũ nhân sự thật, cộng tác viên ngoài và chuẩn bị sẵn nền tảng đa tổ chức (**Tenant-Ready**).

Điểm tách bạch quan trọng:
- **Human Principals (Bảng `users`):** Các tài khoản con người có xác thực (email/SSO, mật khẩu/OIDC, MFA, phiên đăng nhập).
- **AI Employees (Bảng `ai_agents`):** Các thực thể tác nhân AI vận hành dưới sự ủy quyền (delegated context) của một yêu cầu công việc hoặc người giao việc; **không** tự đăng nhập như người dùng và **không** được vượt quyền của chính sách phê duyệt.

---

## 2. Danh Mục Vai Trò Con Người (Human Roles)

| Mã vai trò (`UserRole`) | Mô tả & Trách nhiệm chính | Chế độ sử dụng chính | Quyền hạn đặc trưng |
|---|---|---|---|
| `COMPANY_OWNER` | Chủ sở hữu tập đoàn, nắm quyền tối cao về chiến lược, tài chính và phê duyệt rủi ro `CRITICAL`. | Cả Mode A (`VIRTUAL_HQ`) và Mode B (`ENTERPRISE_WORKSPACE`) | Toàn quyền trên `Organization`, phê duyệt mọi cổng `Approval`, quản lý ngân sách tối đa, bổ nhiệm `SUPER_ADMIN`. |
| `SUPER_ADMIN` | Quản trị viên kỹ thuật cấp cao phụ trách cấu hình hạ tầng, model, integration, bảo mật và người dùng. | Chủ yếu Mode B (`ENTERPRISE_WORKSPACE`) | Quản trị `ModelProvider`, `ToolConnection`, `Security/Audit`, tạo phòng ban, gán vai trò (trừ việc xóa `COMPANY_OWNER`). |
| `DEPARTMENT_MANAGER` | Trưởng phòng ban (con người), điều phối công việc, nhân sự AI và kho tri thức trong phạm vi phòng ban được giao. | Cả Mode A (theo tầng/phòng ban) và Mode B | Tạo/sửa task trong phòng ban, cấu hình agent phòng ban (trong giới hạn cho phép), phê duyệt rủi ro `LOW`/`MEDIUM` nội bộ, quản lý `DEPARTMENT` knowledge. |
| `PROJECT_MANAGER` | Quản lý dự án chịu trách nhiệm tiến độ, chất lượng và bàn giao của một hoặc nhiều `Project` (kể cả liên phòng ban). | Chủ yếu Mode B + theo dõi tiến độ ở Mode A | Tạo/quản lý `Project`, phân công task thuộc dự án, theo dõi `Deliverable`, xem `PROJECT` knowledge và chi phí dự án. |
| `HUMAN_EMPLOYEE` | Nhân sự vận hành trực tiếp giao việc cho AI, kiểm tra bản nháp, chỉnh sửa và hoàn thiện sản phẩm đầu ra. | Chủ yếu Mode B | Tạo `Task` trong phòng ban/dự án được phân công, chat với agent được phép, tải tài liệu, gửi yêu cầu phê duyệt. |
| `VIEWER` | Người xem (lãnh đạo xem báo cáo, kiểm toán nội bộ) chỉ có quyền quan sát. | Cả Mode A và Mode B (chỉ đọc) | Xem trạng thái tòa nhà, dashboard, tiến độ task, báo cáo chi phí/hiệu suất được chia sẻ; không chỉnh sửa hay kích hoạt AI. |
| `EXTERNAL_COLLABORATOR` | Đối tác/khách hàng bên ngoài chỉ được cấp quyền truy cập tối thiểu vào một `Project` hoặc `Deliverable` cụ thể. | Mode B (chế độ tối giản, không truy cập nội bộ toàn công ty) | Chỉ xem/bình luận/tải về các `Deliverable` thuộc dự án được mời; bị chặn hoàn toàn khỏi dữ liệu phòng ban và hạ tầng AI khác. |

---

## 3. Vai Trò Nhân Sự AI (`AI_EMPLOYEE` — Thực thể `AIAgent`)

Nhân sự AI được phân làm 3 cấp bậc vận hành trong tập đoàn:

1. **Executive AI (`EXECUTIVE`):** `AI CEO`, `AI COO`, `AI CTO`, `Quality Control Lead`. Có quyền phân tích yêu cầu tổng thể, lập kế hoạch liên phòng ban (`Workflow`), giám sát SLA, nhưng **không** có quyền tự phê duyệt các cổng `Human Approval` hay tự nới rộng ngân sách/quyền bảo mật.
2. **Department Manager AI (`MANAGER`):** Đứng đầu mỗi phòng ban (VD: `Creative Manager`, `Marketing Manager`). Có quyền phân rã nhiệm vụ phòng ban thành các subtask cho chuyên viên AI trong cùng phòng ban và tổng hợp kết quả gửi lên `AI CEO` / `QC`.
3. **Specialist AI (`SPECIALIST`):** Chuyên viên thực thi nhiệm vụ hẹp (VD: `SEO Agent`, `Image Editing Agent`, `Backend Developer Agent`). Chỉ được truy cập đúng `ToolDefinition` và `KnowledgeCollection` đã gắn cho agent đó.

---

## 4. Chân Dung Người Dùng Điển Hình (Key Personas)

### Persona 1: Minh Anh — Chủ sở hữu & Nhà sáng lập (`COMPANY_OWNER`)
- **Bối cảnh:** Điều hành doanh nghiệp công nghệ tinh gọn, cần triển khai đồng thời nghiên cứu thị trường, marketing, thiết kế và sản phẩm phần mềm.
- **Nhu cầu:**
  - Mở **Virtual HQ** mỗi sáng để nắm ngay tầng/phòng ban nào đang chạy, phòng ban nào có cảnh báo lỗi hoặc chờ duyệt.
  - Chỉ cần nhập mục tiêu kinh doanh tổng quát, để `AI CEO` điều phối các phòng ban, nhưng phải kiểm soát chặt chi phí và duyệt trước khi gửi ra khách hàng.
- **Điểm đau cần giải quyết:** Không muốn phải mở 10 công cụ AI khác nhau và mất kiểm soát chi phí API.

### Persona 2: Hoàng Nam — Quản lý Dự án / Trưởng nhóm (`PROJECT_MANAGER` / `DEPARTMENT_MANAGER`)
- **Bối cảnh:** Phụ trách dự án ra mắt sản phẩm hoặc vận hành phòng Marketing/Creative trong mô hình công ty nhiều người dùng (Phase 4–5).
- **Nhu cầu:**
  - Làm việc liên tục trong **Enterprise Workspace**: chia milestone dự án, tùy chỉnh prompt/cấu hình cho nhân sự AI trong phòng ban, kiểm tra lịch sử từng bước chạy khi có subtask bị lỗi.
- **Điểm đau cần giải quyết:** Khi AI trả kết quả chưa đạt, cần gửi phản hồi `REQUIRES_REVISION` đúng bước đó thay vì chạy lại từ đầu tốn chi phí.

### Persona 3: Tuấn Kiệt — Quản trị Kỹ thuật & Bảo mật (`SUPER_ADMIN`)
- **Bối cảnh:** Chịu trách nhiệm độ tin cậy, kết nối AI Gateway, bảo mật dữ liệu và sandbox thực thi mã.
- **Nhu cầu:**
  - Theo dõi trạng thái kết nối thật của OpenAI/Gemini/Claude/Object Storage, cấu hình fallback khi một provider sự cố, rà soát `AuditLog` để phát hiện truy cập trái phép hoặc prompt injection.

---

## 5. Lộ Trình Tiến Hóa Mô Hình Tổ Chức & Thương Mại

| Mô hình triển khai | Giai đoạn | Đặc điểm kỹ thuật | Đánh đổi (Trade-offs) |
|---|---|---|---|
| **1. Private Owner-Operated** (Khởi đầu bắt buộc) | Phase 1–3 | Một `Organization` mặc định; một `COMPANY_OWNER` vận hành chính (có thể tạo thêm tài khoản test nội bộ). | Đơn giản hóa luồng đăng ký, tập trung 100% vào lõi điều phối AI và Dual-Mode UX; chi phí vận hành thấp. |
| **2. Multi-User Business Platform** | Phase 4–5 | Nhiều nhân sự con người (`DEPARTMENT_MANAGER`, `HUMAN_EMPLOYEE`, `EXTERNAL_COLLABORATOR`) cộng tác cùng lực lượng AI trong cùng một tổ chức. | Yêu cầu hoàn thiện mời thành viên, phân quyền theo Project/Department, thông báo đa người dùng và nhật ký kiểm toán chi tiết. |
| **3. Commercial Multi-Tenant SaaS** | Tương lai (Chưa khóa ngày) | Nhiều khách hàng (`Organization`) độc lập dùng chung hạ tầng; cô lập dữ liệu qua `organization_id` + PostgreSQL RLS + hạn mức gói dịch vụ. | Đòi hỏi thêm Billing, Subscription, Tenant Onboarding, cô lập vector index & sandbox nghiêm ngặt hơn. Kiến trúc hiện tại chỉ giữ sẵn `organization_id` (**Tenant-Ready**), không code sẵn hệ thống thanh toán SaaS gây cồng kềnh. |
