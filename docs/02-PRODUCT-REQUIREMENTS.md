# 02. Yêu Cầu Sản Phẩm Chi Tiết (Product Requirements Document — PRD)

> **Trạng thái tài liệu:** Architecture Design  
> **Tham chiếu liên quan:** [01-PRODUCT-VISION.md](./01-PRODUCT-VISION.md), [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md), [18-NON-FUNCTIONAL-REQUIREMENTS.md](./18-NON-FUNCTIONAL-REQUIREMENTS.md), [22-ACCEPTANCE-CRITERIA.md](./22-ACCEPTANCE-CRITERIA.md)

---

## 1. Quy Ước Mức Độ Ưu Tiên & Định Danh Yêu Cầu

- `MUST` (Bắt buộc — P0): Không thể thiếu trong phiên bản mục tiêu theo từng Phase.
- `SHOULD` (Nên có — P1): Quan trọng cho trải nghiệm doanh nghiệp hoàn chỉnh.
- `COULD` (Mở rộng — P2): Tích hợp hoặc nâng cao khi nền tảng đã ổn định.

Mỗi module chức năng dưới đây được đặc tả đầy đủ: **Mục đích, Trách nhiệm, Đầu vào, Đầu ra, Quy tắc nghiệp vụ, Dữ liệu, API, Bảo mật, Phụ thuộc, Kịch bản lỗi và Tiêu chí nghiệm thu**.

---

## 2. Yêu Cầu Trải Nghiệm Hai Chế Độ (FR-DUAL: Dual-Mode UX)

### 2.1 Yêu cầu chức năng cốt lõi
- **FR-DUAL-01 (`MUST`):** Cung cấp thanh chuyển đổi chế độ (`VIRTUAL_HQ` <-> `ENTERPRISE_WORKSPACE`) cố định trên thanh điều hướng toàn cục; chuyển đổi phía client không tải lại toàn bộ trang (no full reload).
- **FR-DUAL-02 (`MUST`):** Hai chế độ đọc/ghi trên cùng một bộ thực thể backend (`Department`, `Project`, `Task`, `AIAgent`, `Approval`). Cấm tách cơ sở dữ liệu hoặc dữ liệu mô phỏng riêng cho bản 3D.
- **FR-DUAL-03 (`MUST`):** Đồng bộ ngữ cảnh điều hướng (`selectedDepartmentId`, `selectedProjectId`, `selectedTaskId`, `selectedAgentId`, `searchQuery`, `filters`) và giữ nguyên dữ liệu form chưa lưu (draft state) khi chuyển chế độ.
- **FR-DUAL-04 (`MUST`):** Lưu tùy chọn chế độ mặc định khi khởi động và chế độ sử dụng gần nhất vào `UserPreference` (tách biệt hoàn toàn khỏi dữ liệu nghiệp vụ).
- **FR-DUAL-05 (`MUST`):** Đẩy cập nhật thời gian thực qua WebSocket/SSE cho cả hai chế độ khi có sự kiện `TASK_*`, `APPROVAL_*`, `AGENT_STATUS_CHANGED`, `DEPARTMENT_STATUS_CHANGED`, `WORKFLOW_UPDATED`.
- **FR-DUAL-06 (`MUST`):** Tách bundle 3D (Three.js / R3F) bằng lazy-loading; cung cấp chế độ dự phòng 2D/Isometric hoặc danh sách cấu trúc khi trình duyệt không hỗ trợ WebGL, GPU lỗi hoặc người dùng bật `prefers-reduced-motion`. Lỗi WebGL tuyệt đối không làm gián đoạn `ENTERPRISE_WORKSPACE` hay tiến trình thực thi AI.

### 2.2 Quy tắc nghiệp vụ Mode A (`VIRTUAL_HQ`)
- Hiển thị tòa nhà tập đoàn gồm: Khối Hạ tầng (B1), 8 Tầng Phòng ban (F1–F8), Tầng Ban Điều hành (F10) và mở rộng động khi thêm phòng ban mới.
- Trạng thái hiển thị phòng ban (`DepartmentStatus`): chỉ sử dụng 6 giá trị chuẩn `IDLE`, `WORKING`, `WAITING_FOR_APPROVAL`, `COMPLETED`, `ERROR`, `OFFLINE`, tính toán 100% từ dữ liệu thực của `Task` và `AIAgent`. Nghiêm cấm hiệu ứng giả vờ đang làm việc khi không có `TaskExecution` ở trạng thái `RUNNING`.
- Cung cấp 4 mức điều khiển camera mượt mà, tiết chế: Toàn cảnh tòa nhà (`BUILDING_OVERVIEW`), Cấp tầng (`FLOOR_VIEW`), Tập trung phòng ban (`DEPARTMENT_FOCUS`), Cấp phòng làm việc (`ROOM_FOCUS`).

---

## 3. Đặc Tả 16 Phân Khu Nghiệp Vụ Trong Enterprise Workspace (12 Nhóm Đặc Tả)

Để đảm bảo nhất quán tuyệt đối giữa Product Requirements, Mode B Workspace và kiến trúc các module Backend NestJS (`apps/server/src/modules/*`), toàn bộ **16 phân khu chức năng Workspace (`MOD-*`)** được nhóm gọn thành **12 mục đặc tả nghiệp vụ** dưới đây theo bảng ánh xạ chuẩn:

| # | Mã Phân Khu Workspace | Nhóm Đặc Tả trong PRD | Module Backend (`modules/*`) | Lộ trình kích hoạt chính |
|---|---|---|---|---|
| 1 | `MOD-EXEC` | Nhóm 1: Executive Dashboard | `tasks`, `approvals`, `usage-billing`, `audit` | Phase 1.2–1.3 (Dữ liệu thật từ DB) |
| 2 | `MOD-DEPT` | Nhóm 2: Department Management & Workspace | `organization`, `departments` | Phase 1.2 (CRUD) / 1.3 (Workspace) |
| 3 | `MOD-WORKFORCE` | Nhóm 3: AI Workforce Management | `workforce` | Phase 1.2 (Registry) / Phase 2 (Runtime) |
| 4 | `MOD-TASK` | Nhóm 4: Central Task Center | `tasks` | Phase 1.3 (CRUD) / Phase 2 (Temporal) |
| 5 | `MOD-PROJECT` | Nhóm 4: Project Management | `projects` | Phase 1.3 |
| 6 | `MOD-WORKFLOW` | Nhóm 5: Workflow Management | `workflows` | Phase 2 |
| 7 | `MOD-APPROVAL` | Nhóm 6: Approval Center | `approvals` | Phase 2 |
| 8 | `MOD-CHAT` | Nhóm 7: AI Conversation Center | `ai-runtime`, `workflows` | Phase 2–3 |
| 9 | `MOD-KNOWLEDGE` | Nhóm 8: Knowledge Management | `knowledge` | Phase 2 |
| 10 | `MOD-FILES` | Nhóm 9: File & Deliverables Management | `files`, `tasks` (`ObjectStoragePort`) | Phase 1.3 (Files) / Phase 2 (Deliverables) |
| 11 | `MOD-MODELS` | Nhóm 10: AI Model Management | `ai-runtime` | Phase 2 |
| 12 | `MOD-TOOLS` | Nhóm 10: Tool & Integration Management | `integrations` | Phase 2 (Registry) / Phase 5 (External) |
| 13 | `MOD-FINANCE` | Nhóm 11: Cost & Usage Analytics | `usage-billing` | Phase 2 |
| 14 | `MOD-PERF` | Nhóm 11: Performance Analytics | `audit`, `tasks`, `usage-billing` | Phase 2–3 |
| 15 | `MOD-AUDIT` | Nhóm 12: Security & Audit Logs | `audit`, `identity-access` | Phase 1.2 (Auth/Org Logs) / Phase 2 (Full) |
| 16 | `MOD-SETTINGS` | Nhóm 12: System Settings | `organization`, `preferences` | Phase 1.2–1.3 |

### Module 1: Executive Dashboard (`MOD-EXEC`)
- **Mục đích:** Cung cấp bức tranh điều hành tổng thể cho Chủ sở hữu, AI CEO/COO/CTO và Quản lý.
- **Trách nhiệm:** Tổng hợp KPI thực thi, danh sách phê duyệt chờ xử lý, cảnh báo tắc nghẽn/lỗi, chi phí tiêu thụ theo ngày/tháng, lối vào nhanh tạo yêu cầu kinh doanh mới cho AI CEO.
- **Inputs:** Bộ lọc thời gian, `organizationId`, `projectId` (tùy chọn).
- **Outputs:** Thẻ chỉ số thực (không fake chart), hàng đợi phê duyệt ưu tiên, danh sách tác vụ đang chạy/thất bại, luồng sự kiện mới nhất.
- **Quy tắc nghiệp vụ:** Mọi tỷ lệ phần trăm phải có công thức tính minh bạch từ `Task`, `CostRecord`, `UsageRecord`.
- **Dữ liệu & API:** `GET /api/v1/analytics/executive-summary`, `GET /api/v1/approvals?status=PENDING`.
- **Bảo mật:** Lọc dữ liệu theo quyền `RBAC/ABAC` của người dùng hiện tại.
- **Lỗi & Dự phòng:** Nếu một widget thống kê timeout, chỉ hiển thị trạng thái lỗi cục bộ ở widget đó, không sập toàn trang.
- **Tiêu chí nghiệm thu:** Số liệu khớp 100% với truy vấn tại Central Task Center và Finance & Usage.

### Module 2: Organization & Department Management (`MOD-DEPT`)
- **Mục đích:** Quản lý cấu trúc công ty, cấu hình thương hiệu và vòng đời các phòng ban.
- **Trách nhiệm:** CRUD phòng ban, gán `Department Manager` (AI hoặc Human), cấu hình tầng/vị trí trong tòa nhà 3D, kích hoạt/vô hiệu hóa phòng ban, thiết lập giới hạn ngân sách và công cụ mặc định.
- **Inputs:** Thông tin phòng ban (`code`, `name`, `floorNumber`, `managerAgentId`, `budgetLimit`, `status`).
- **Outputs:** Hồ sơ phòng ban chuẩn hóa, cập nhật tự động trên cả cây điều hướng Workspace và bản đồ tòa nhà Virtual HQ.
- **Quy tắc nghiệp vụ:** Không được xóa cứng phòng ban đang có `Task` lịch sử (chỉ `deactivate` / `soft delete`). Phòng ban mới tạo phải xuất hiện ngay trong cả Mode A và Mode B.
- **Dữ liệu & API:** `Organization`, `Department`, `DepartmentMember`; `/api/v1/departments/**`.
- **Bảo mật:** Chỉ `COMPANY_OWNER` / `SUPER_ADMIN` được tạo/vô hiệu hóa phòng ban; `DEPARTMENT_MANAGER` chỉ được sửa cấu hình nội bộ phòng ban được giao.
- **Lỗi & Dự phòng:** Ngăn vô hiệu hóa phòng ban đang có tác vụ `RUNNING` nếu chưa hủy hoặc chuyển giao.
- **Tiêu chí nghiệm thu:** Tạo một phòng ban mới hoàn toàn qua cấu hình (không sửa code) -> hiển thị tầng/phòng hợp lệ ở Mode A và Workspace ở Mode B.

### Module 3: AI Workforce Management (`MOD-WORKFORCE`)
- **Mục đích:** Quản trị vòng đời và cấu hình kỹ thuật của từng nhân sự AI (`AIAgent`).
- **Trách nhiệm:** Tạo mới, nhân bản, chỉnh sửa, phát hành phiên bản (`AgentVersion`), gán `ModelConfiguration`, cấp quyền `AgentTool` và `AgentKnowledgeAccess`, xem lịch sử thực thi và chỉ số hiệu suất.
- **Inputs:** Hồ sơ agent (`name`, `roleTitle`, `departmentId`, `systemInstruction`, `inputSchema`, `outputSchema`, `maxSteps`, `timeoutSeconds`, `retryPolicy`, `tokenBudget`, `evaluationCriteria`).
- **Outputs:** Bản ghi `AIAgent` và snapshot `AgentVersion` bất biến cho kiểm toán.
- **Quy tắc nghiệp vụ:** Mọi thay đổi lên agent đang chạy `PRODUCTION` phải tạo `AgentVersion` mới; `TaskExecution` đang chạy giữ nguyên phiên bản đã khởi tạo để đảm bảo tái lập (reproducibility).
- **Dữ liệu & API:** `AIAgent`, `AgentVersion`, `AgentTool`, `AgentKnowledgeAccess`; `/api/v1/agents/**`.
- **Bảo mật:** Không cho phép agent tự nâng cấp quyền hoặc tự sửa `systemInstruction` / `toolPermissions` của chính mình.
- **Tiêu chí nghiệm thu:** Hai agent dùng chung một model nhưng khác `systemInstruction`, `toolPermissions` và `knowledgeAccess` hoạt động độc lập theo đúng phạm vi.

### Module 4: Central Task Center & Project Management (`MOD-TASK`, `MOD-PROJECT`)
- **Mục đích:** Trung tâm điều phối mọi công việc, dự án, tác vụ cha–con, phụ thuộc và sản phẩm bàn giao (`Deliverable`).
- **Trách nhiệm:** Tạo `Project`, gửi yêu cầu nghiệp vụ tạo `Task`, theo dõi trạng thái theo máy trạng thái 11 bước, phân trang/lọc/sắp xếp, xem cây `Parent Task -> Subtasks`, tạm dừng/hủy/thử lại có kiểm soát, xem trước và xuất file đầu ra.
- **Inputs:** `title`, `userRequest`, `projectId`, `departmentId` (hoặc giao cho `AI CEO` tự phân tuyến), `priority`, `inputFiles`, `dueDate`.
- **Outputs:** Cây `Task`, `TaskExecution`, `TaskExecutionStep`, `Deliverable`, `FileAsset`, nhật ký chi phí/token.
- **Quy tắc nghiệp vụ:** Chỉ chuyển trạng thái theo chuyển tiếp hợp lệ của State Machine (`TaskStatus`). Tác vụ con hoàn tất chưa đủ để đóng tác vụ cha nếu chưa qua bước kiểm định `Quality Control Agent`.
- **Dữ liệu & API:** `Project`, `ProjectMember`, `Task`, `TaskDependency`, `TaskAssignment`, `Deliverable`; `/api/v1/projects/**`, `/api/v1/tasks/**`.
- **Bảo mật:** Người dùng chỉ xem/tác động lên Project/Task nằm trong phạm vi thành viên hoặc phòng ban được cấp quyền.
- **Tiêu chí nghiệm thu:** Tạo task từ Workspace hoặc qua hộp thoại tại Virtual HQ đều tạo cùng bản ghi `Task` và phản chiếu tức thì ở cả hai chế độ.

### Module 5: Workflow Management & Orchestration (`MOD-WORKFLOW`)
- **Mục đích:** Thiết kế, phiên bản hóa, thực thi và giám sát quy trình nhiều bước / liên phòng ban.
- **Trách nhiệm:** Định nghĩa mẫu quy trình (`Workflow`, `WorkflowNode`, `WorkflowEdge`) hỗ trợ tuần tự, song song, điều kiện, rẽ nhánh phụ thuộc và điểm chặn phê duyệt.
- **Inputs:** Đồ thị node/edge, tham số giới hạn (`maxDepth`, `maxSteps`, `maxCostUsd`), biểu thức điều kiện.
- **Outputs:** Trạng thái từng node trong phiên chạy thực tế, nhật ký truyền dữ liệu giữa các node.
- **Quy tắc nghiệp vụ:** Phát hiện chu trình (cycle detection) trước khi lưu workflow; từ chối thực thi nếu vượt `maxDepth` hoặc phát hiện vòng lặp vô hạn.
- **Dữ liệu & API:** `Workflow`, `WorkflowNode`, `WorkflowEdge`, `TaskExecution`; `/api/v1/workflows/**`.
- **Tiêu chí nghiệm thu:** Chạy thành công kịch bản liên phòng ban (Research -> Marketing + Business -> Creative -> QC -> Human Approval) dưới một `parentTaskId` duy nhất.

### Module 6: Approval Center (`MOD-APPROVAL`)
- **Mục đích:** Thực thi cơ chế **Human-in-the-Loop** cho mọi thao tác nhạy cảm hoặc vượt ngưỡng rủi ro.
- **Trách nhiệm:** Tiếp nhận yêu cầu phê duyệt từ Orchestrator/Tool Gate, hiển thị ngữ cảnh đầy đủ (ai yêu cầu, hành động gì, tài nguyên đích, mức rủi ro, chi phí dự kiến, bằng chứng đầu ra), cho phép Phê duyệt / Từ chối / Yêu cầu chỉnh sửa kèm lý do.
- **Inputs:** Quyết định của người có thẩm quyền (`APPROVED`, `REJECTED`, `REVISION_REQUESTED`), ghi chú lý do.
- **Outputs:** Bản ghi `Approval` đã khóa trạng thái, `AuditLog`, và tín hiệu đánh thức `TaskExecution` đang ở `WAITING_FOR_APPROVAL`.
- **Quy tắc nghiệp vụ:** Tác vụ ở trạng thái `WAITING_FOR_APPROVAL` không được tiêu thụ token AI cho bước tiếp theo cho tới khi có chữ ký phê duyệt hợp lệ hoặc hết hạn (`EXPIRED`).
- **Tiêu chí nghiệm thu:** Một thao tác rủi ro cao (`HIGH` / `CRITICAL`) bị chặn tự động, hiển thị cảnh báo ở cả Virtual HQ và Approval Center, và chỉ tiếp tục khi con người phê duyệt.

### Module 7: AI Conversation Center (`MOD-CHAT`)
- **Mục đích:** Giao tiếp trực tiếp theo ngữ cảnh với `AI CEO`, `Department Manager` hoặc `AIAgent` cụ thể để làm rõ yêu cầu, trao đổi về `Task`/`Project` hoặc kích hoạt lệnh công việc.
- **Trách nhiệm:** Quản lý phiên hội thoại gắn với `projectId` / `taskId` / `agentId`, stream phản hồi theo thời gian thực, hỗ trợ đính kèm tệp và chuyển đổi nội dung trao đổi thành `Task` chính thức.
- **Quy tắc nghiệp vụ:** Hội thoại trực tiếp vẫn chịu ràng buộc bởi `AgentKnowledgeAccess`, `AgentTool`, bộ lọc prompt injection và giới hạn chi phí. Không biến cả hệ thống thành chatbot tự do không có luồng quản trị.

### Module 8: Knowledge Management (`MOD-KNOWLEDGE`)
- **Mục đích:** Quản trị tri thức và trí nhớ doanh nghiệp theo 4 tầng cô lập quyền hạn.
- **Trách nhiệm:** Tạo `KnowledgeCollection`, tải lên tài liệu (PDF, DOCX, XLSX, PPTX, TXT, CSV, ảnh OCR), quét mã độc, trích xuất văn bản, chia đoạn (chunking), tạo vector embedding, tái lập chỉ mục, kiểm soát truy cập và nhật ký truy xuất.
- **Quy tắc nghiệp vụ:** Mọi nội dung truy xuất từ tài liệu luôn được gắn nhãn là **dữ liệu tham khảo không tin cậy (untrusted data)** trong prompt để chống Prompt Injection. Cấm truy xuất chéo phòng ban khi không được cấp quyền.

### Module 9: File & Deliverables Management (`MOD-FILES`)
- **Mục đích:** Kho lưu trữ tập trung tệp đầu vào và sản phẩm bàn giao đa phương tiện của toàn tập đoàn.
- **Trách nhiệm:** Kiểm tra MIME/kích thước/checksum, quét mã độc trước khi cho vào hệ thống, lưu trữ qua `ObjectStoragePort` (`LocalFilesystemStorageAdapter` ở dev / S3-compatible ở prod), cấp signed URL ngắn hạn, xem trước (preview) ảnh/PDF/markdown/code/audio/video và đóng gói xuất kết quả.

### Module 10: AI Model Management & Tool/Integration Management (`MOD-MODELS`, `MOD-TOOLS`)
- **Mục đích:** Quản lý tập trung nhà cung cấp AI (`ModelProvider`, `ModelConfiguration`) và hệ sinh thái công cụ/tích hợp (`ToolDefinition`, `ToolConnection`, `IntegrationCredentialReference`).
- **Trách nhiệm:** Khai báo model, định tuyến fallback khi provider lỗi, kiểm thử kết nối, quản lý trạng thái rõ ràng (`AVAILABLE`, `CONNECTED`, `DISCONNECTED`, `NOT_CONFIGURED`, `FAILED`, `DISABLED`).
- **Bảo mật:** Mã hóa thông tin xác thực bằng envelope encryption tại backend; tuyệt đối không trả API key / secret về frontend.

### Module 11: Cost & Usage Analytics + Performance Analytics (`MOD-FINANCE`, `MOD-PERF`)
- **Mục đích:** Kiểm soát tài chính AI và hiệu suất vận hành định lượng.
- **Trách nhiệm:** Ghi nhận `UsageRecord` và `CostRecord` theo task, agent, phòng ban, loại dịch vụ (LLM token, ảnh, video, audio, API ngoài); phân biệt rõ `ACTUAL` và `ESTIMATED`; cảnh báo vượt ngưỡng ngân sách; tính toán tỷ lệ hoàn thành, tỷ lệ lỗi, thời gian xử lý trung bình, tỷ lệ chỉnh sửa lại, điểm QC.

### Module 12: Security, Audit Logs & System Settings (`MOD-AUDIT`, `MOD-SETTINGS`)
- **Mục đích:** Đảm bảo khả năng kiểm toán bất biến và cấu hình hệ thống tập trung.
- **Trách nhiệm:** Ghi nhật ký bất biến (`AuditLog`) cho đăng nhập, thay đổi quyền, thay đổi cấu hình agent, phê duyệt, truy xuất tri thức nhạy cảm, gọi tool ngoài; quản lý chính sách lưu trữ dữ liệu, cấu hình thương hiệu công ty (`Organization`), tùy chọn giao diện người dùng (`UserPreference`).
