# 05. Cơ Cấu Tổ Chức Tập Đoàn (Corporate Organization)

> **Trạng thái tài liệu:** Architecture Design  
> **Tham chiếu liên quan:** [corporate-organization.mmd](./diagrams/corporate-organization.mmd), [09-AI-AGENT-ARCHITECTURE.md](./09-AI-AGENT-ARCHITECTURE.md), [16-TOOLS-AND-INTEGRATIONS.md](./16-TOOLS-AND-INTEGRATIONS.md)

---

## 1. Kiến Trúc Phân Cấp Tổ Chức

`CH AI CORPORATION` được tổ chức theo mô hình tập đoàn đa tầng gồm **Chủ sở hữu Con người**, **Ban Điều hành AI (Executive Management)**, **8 Phòng ban nghiệp vụ khởi đầu** và **Khu vực Hạ tầng Kỹ thuật**. Toàn bộ danh mục phòng ban và nhân sự được lưu trữ bằng dữ liệu cấu hình (`Department`, `AIAgent`), cho phép tạo mới, chỉnh sửa, kích hoạt/vô hiệu hóa mà không phải sửa mã nguồn.

Xem sơ đồ tổ chức tại [corporate-organization.mmd](./diagrams/corporate-organization.mmd).

---

## 2. Tầng Lãnh Đạo & Điều Hành (Floor 10 — Executive Management)

| Vai trò | Định danh chuẩn | Trách nhiệm cốt lõi | Ràng buộc quyền hạn |
|---|---|---|---|
| **Human Owner** | `UserRole.COMPANY_OWNER` | Quyết định chiến lược, thiết lập ngân sách, phê duyệt các hành động rủi ro `HIGH`/`CRITICAL`, sở hữu toàn quyền cấu hình. | Quyền tối cao không thể bị AI ghi đè. |
| **AI CEO** | `EXEC-CEO` | Tiếp nhận yêu cầu kinh doanh, phân tích mục tiêu, xác định phòng ban tham gia, lập kế hoạch DAG, điều phối liên phòng ban, tổng hợp bàn giao. | Không được vượt chính sách bảo mật hoặc bỏ qua cổng `Approval`. |
| **AI COO** | `EXEC-COO` | Giám sát tiến độ vận hành, theo dõi SLA, phát hiện task chậm/nghẽn (`PAUSED`/`FAILED`), cân bằng tải và báo cáo hiệu suất phòng ban. | Chỉ điều phối vận hành, không tự sửa cấu hình tài chính/quyền. |
| **AI CTO** | `EXEC-CTO` | Giám sát các agent kỹ thuật (`DEPT-IT`), thẩm định giải pháp kiến trúc, bảo mật, quy trình DevOps và đánh giá rủi ro công nghệ. | Mọi lệnh triển khai hạ tầng/code thực tế phải qua `Human Approval`. |
| **Quality Control Lead** | `EXEC-QC` | Kiểm định chéo chất lượng đầu ra trước khi đóng task: độ đầy đủ, nhất quán, tuân thủ yêu cầu, định dạng và bằng chứng kiểm chứng. | Có quyền chuyển trạng thái sang `REQUIRES_REVISION`, không tự ý phát hành ra ngoài. |
| **AI Department Supervisors** | `* - MANAGER` | Đứng đầu từng phòng ban; xác thực nhiệm vụ giao xuống, phân rã subtask cho chuyên viên AI trong phòng ban và báo cáo vấn đề lên `AI COO`/`AI CEO`. | Phạm vi giới hạn trong `departmentId` sở hữu. |

---

## 3. Danh Mục 8 Phòng Ban Khởi Tạo (Floors 1–8)

### Phòng ban 01: `DEPT-CREATIVE` — Creative & Media (Tầng 8)
- **Mục đích:** Sản xuất và xử lý tài sản sáng tạo đa phương tiện (hình ảnh, thiết kế thương hiệu, video, âm thanh).
- **Nhân sự AI chuyên trách:**
  - `Creative Manager` (Quản lý & điều phối sáng tạo)
  - `Graphic Designer Agent` (Bố cục, banner, poster, ấn phẩm)
  - `Image Editing Agent` (Xóa nền, tách vật thể, nâng cấp ảnh, chụp ảnh sản phẩm AI)
  - `Video Editor Agent` (Biên tập video, tóm tắt video, tạo phụ đề)
  - `Brand Identity Agent` (Logo, bộ nhận diện, hướng dẫn thương hiệu)
  - `Audio Agent` (Xử lý âm thanh, chuyển văn bản thành giọng nói / lồng tiếng)
- **Ràng buộc kỹ thuật bắt buộc:** Các tác vụ ảnh/video/audio **phải** thực thi qua Provider chuyên biệt (Image Generation/Editing API, FFmpeg worker, STT/TTS adapter) đăng ký trong `Tool Registry`, không để LLM văn bản tự nhận đã xử lý ảnh/video.
- **Lộ trình ưu tiên:** **Phase 3**.

### Phòng ban 02: `DEPT-MARKETING` — Marketing (Tầng 7)
- **Mục đích:** Nghiên cứu thị trường, chiến lược thương hiệu, nội dung, SEO và hoạch định chiến dịch truyền thông.
- **Nhân sự AI chuyên trách:**
  - `Marketing Manager`, `Market Research Agent`, `SEO Agent`, `Content Writer Agent`, `Social Media Agent`, `Advertising Strategy Agent`, `Marketing Analyst`.
- **Ràng buộc kỹ thuật & bảo mật:** Đăng bài mạng xã hội hoặc chạy chiến dịch quảng cáo có chi phí thật bắt buộc qua cổng `Human Approval`.
- **Lộ trình ưu tiên:** **Phase 3**.

### Phòng ban 03: `DEPT-IT` — Software & IT (Tầng 6)
- **Mục đích:** Phân tích yêu cầu, thiết kế hệ thống, phát triển frontend/backend/CSDL, kiểm thử, tài liệu kỹ thuật, hỗ trợ DevOps và rà soát bảo mật.
- **Nhân sự AI chuyên trách:**
  - `IT Manager`, `System Architect Agent`, `Frontend Developer Agent`, `Backend Developer Agent`, `Database Agent`, `QA Agent`, `DevOps Agent`, `Security Reviewer Agent`.
- **Ràng buộc kỹ thuật & bảo mật:** **Tuyệt đối không** thực thi mã nguồn do AI sinh ra trực tiếp trên máy chủ production. Mọi lệnh chạy thử/build/test phải nằm trong **Isolated Execution Sandbox** (container không quyền root, giới hạn CPU/RAM/thời gian, mặc định khóa mạng). Merge PR hoặc deploy production bắt buộc có `Human Approval`.
- **Lộ trình ưu tiên:** **Phase 4**.

### Phòng ban 04: `DEPT-EDUCATION` — Education (Tầng 5)
- **Mục đích:** Thiết kế chương trình đào tạo, giáo án, học liệu, ngân hàng câu hỏi, đề kiểm tra, giải thích đáp án và phân tích học tập.
- **Nhân sự AI chuyên trách:**
  - `Education Manager`, `Curriculum Designer Agent`, `Subject Teacher Agents`, `Teaching Assistant Agent`, `Assessment Agent`, `Learning Analyst Agent`.
- **Lộ trình ưu tiên:** **Phase 4**.

### Phòng ban 05: `DEPT-LOGISTICS` — Logistics (Tầng 4)
- **Mục đích:** Phân tích đơn hàng, tồn kho, hỗ trợ kho vận, tối ưu tuyến đường, lập kế hoạch giao nhận, phân tích chi phí logistics và dự báo nhu cầu.
- **Nhân sự AI chuyên trách:**
  - `Logistics Manager`, `Route Optimization Agent`, `Inventory Agent`, `Demand Forecasting Agent`, `Operations Analyst Agent`.
- **Ràng buộc trung thực:** Chỉ thực hiện tính toán tối ưu thực tế khi kết nối với Maps/Routing/ERP/WMS API hợp lệ; không tuyên bố vận hành dịch vụ vận tải vật lý khi chưa tích hợp hạ tầng ngoài.
- **Lộ trình ưu tiên:** **Phase 4**.

### Phòng ban 06: `DEPT-BUSINESS` — Business & Administration (Tầng 3)
- **Mục đích:** Hoạch định kinh doanh, phân tích tài chính, lập ngân sách, soạn thảo văn bản hành chính, hỗ trợ nhân sự/tuyển dụng, tài liệu quy trình và rà soát hợp đồng.
- **Nhân sự AI chuyên trách:**
  - `Business Manager`, `Finance Analyst Agent`, `HR Agent`, `Administrative Agent`, `Business Strategy Agent`.
- **Ràng buộc bảo mật & pháp lý:** Đầu ra liên quan tài chính, hợp đồng pháp lý, tuyển dụng/nhân sự đều mang nhãn `HIGH`/`CRITICAL` và bắt buộc có **con người rà soát phê duyệt** trước khi sử dụng chính thức.
- **Lộ trình ưu tiên:** **Phase 4**.

### Phòng ban 07: `DEPT-RESEARCH` — Research & Data (Tầng 2)
- **Mục đích:** Nghiên cứu tài liệu, truy xuất thông tin, tổng hợp học thuật, làm sạch dữ liệu, phân tích thống kê, trực quan hóa, BI và báo cáo nghiên cứu.
- **Nhân sự AI chuyên trách:**
  - `Research Manager`, `Research Agent`, `Data Analyst Agent`, `Data Engineer Agent`, `Visualization Agent`, `BI Analyst Agent`.
- **Ràng buộc chất lượng:** Báo cáo nghiên cứu bắt buộc tách rõ 3 phần: **(1) Sự kiện đã kiểm chứng kèm nguồn trích dẫn**, **(2) Giả định phân tích**, và **(3) Khuyến nghị do AI đề xuất**.
- **Lộ trình ưu tiên:** **Phase 3**.

### Phòng ban 08: `DEPT-CS` — Customer Service (Tầng 1)
- **Mục đích:** Tiếp nhận yêu cầu khách hàng, quản lý FAQ, tư vấn sản phẩm, phân tích phản hồi, phân loại ticket, đo lường mức độ hài lòng và xử lý leo thang (escalation).
- **Nhân sự AI chuyên trách:**
  - `Customer Service Manager`, `Customer Support Agent`, `Customer Feedback Agent`, `Ticket Classification Agent`.
- **Ràng buộc bảo mật:** Mọi phản hồi gửi trực tiếp ra khách hàng bên ngoài phải tuân theo chính sách phê duyệt và giới hạn kênh tích hợp đã được cấp phép.
- **Lộ trình ưu tiên:** **Phase 4**.

---

## 4. Khu Vực Mở Rộng & Hạ Tầng Số (Floor 9 & Basement B1)

- **Floor 9 — Reserved Expansion Floor:** Tầng dự phòng cho các phòng ban mới được Chủ sở hữu tạo thêm qua cấu hình động (`departments.floor_number = 9` hoặc `11+`), bảo đảm cấu trúc tòa nhà từ `F1` đến `F10` liên tục và minh bạch.
- **Basement B1 — Infrastructure & Data Center Zone:** Trong tòa nhà Virtual HQ, khu vực B1 đại diện trực quan cho trạng thái thật của hạ tầng công nghệ lõi (lấy dữ liệu từ `ModelProvider`, `ToolConnection`, `KnowledgeCollection`, `Sandbox Runner`):
  - **AI Gateway Rack:** Trạng thái kết nối các LLM/Media providers (`NOT_CONFIGURED` ở Phase 1).
  - **Knowledge Vault:** Số lượng tài liệu đã lập chỉ mục trong `pgvector` và trạng thái quét bảo mật.
  - **Execution Sandbox:** Số phiên thực thi cô lập đang chạy và tải hàng đợi.

> **Ranh giới trưởng thành tính năng (Feature Maturity Notice):** Ở **Phase 1**, Ban Điều hành (`EXEC-*`) và nhân sự AI của 8 phòng ban tồn tại dưới dạng **hồ sơ đăng ký cấu hình sẵn (`AI Employee Registry`)** ở trạng thái `IDLE` hoặc `OFFLINE` (chưa kết nối LLM/Orchestrator). Hệ thống **không** giả lập trạng thái trực tuyến đang chạy tác vụ hay sinh số liệu hiệu suất giả cho tới khi động cơ thực thi được kích hoạt ở **Phase 2**.

---

## 5. Cơ Chế Mở Rộng Phòng Ban Không Cần Sửa Mã Nguồn

Để đáp ứng yêu cầu mở rộng lâu dài:
- Phòng ban được lưu trong bảng `departments` với các trường cấu hình: `code`, `name`, `description`, `floor_number`, `spatial_slot_config` (JSONB tọa độ/màu sắc trong Virtual HQ), `default_workflow_id`, `monthly_budget_limit`, `is_active`.
- Giao diện `Department Workspace` dùng chung một khung bố cục chuẩn (Overview, Manager, AI Employees, Tasks, Workflows, Knowledge, Deliverables, Activity, Performance), chỉ cắm thêm **Capability Panels** theo danh sách `capability_tags` của phòng ban.
- Nếu số phòng ban vượt quá 8 tầng mặc định, tòa nhà Virtual HQ tự động sinh thêm tầng mở rộng (`Floor 9`, `Floor 11+` hoặc khu vực `Annex Wing`) dựa trên `floor_number` và `spatial_slot_config`.
