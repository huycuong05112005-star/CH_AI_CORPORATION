# 10. Động Cơ Điều Phối Bền Vững & Quy Trình (Temporal Orchestration & Workflow)

> **Trạng thái tài liệu:** Architecture Rebaseline (**Temporal TypeScript SDK** là bộ điều phối bền vững duy nhất — thay thế hoàn toàn Custom Java DAG Engine)  
> **Tham chiếu liên quan:** [ai-orchestration.mmd](./diagrams/ai-orchestration.mmd), [task-lifecycle.mmd](./diagrams/task-lifecycle.mmd), [cross-department-workflow.mmd](./diagrams/cross-department-workflow.mmd)

---

## 1. Nguyên Tắc Điều Phối Duy Nhất: Temporal TypeScript SDK (Phase 2)

- **Temporal** là nền tảng điều phối quy trình bền vững **duy nhất** của `CH AI CORPORATION`.
- **Cấm** kết hợp Temporal với LangGraph hoặc một custom DAG engine cạnh tranh cùng xử lý một luồng thực thi.
- **Tách tiến trình, chung logic:** API Process (`NestJS 12`) và Temporal Worker Process (`@temporalio/worker` trên **Node.js 24 LTS**) chạy và scale độc lập, nhưng cùng chia sẻ tầng `domain` & `application` trong `apps/server`.

Xem sơ đồ trình tự tại [ai-orchestration.mmd](./diagrams/ai-orchestration.mmd).

---

## 2. Quy Tắc Tất Định (Temporal Determinism) — Bắt Buộc Tuyệt Đối

Mã nguồn trong `apps/server/src/workflows/` chạy trong sandbox V8 tất định của Temporal để phục vụ replay lịch sử sự kiện. Vì vậy, bên trong **Temporal Workflow code**:
- **TUYỆT ĐỐI KHÔNG** gọi trực tiếp nhà cung cấp AI (Vercel AI SDK 7).
- **TUYỆT ĐỐI KHÔNG** gọi HTTP ngoài, truy vấn PostgreSQL/Drizzle trực tiếp, đọc biến môi trường thay đổi theo thời gian, hay dùng `Math.random()` / `Date.now()` không kiểm soát.
- **MỌI** tác vụ I/O (gọi AI SDK 7, truy xuất `pgvector`, cập nhật `tasks` / `deliverables` trên PostgreSQL, ghi `OutboxEvent`, gọi `ObjectStoragePort`, gọi `workers/python`) **bắt buộc** đặt trong **Temporal Activities** (`apps/server/src/activities/`).

---

## 3. Phân Cấp Workflow, Phê Duyệt & Giới Hạn An Toàn

### 3.1 Cấu trúc Parent / Child Workflows
1. **Parent Workflow (`CorporateTaskWorkflow`):** Nhận `taskId`, `organizationId`, `correlationId`, gọi Activity lập kế hoạch (`AI CEO` phân rã execution plan có giới hạn).
2. **Child Workflows (`DepartmentExecutionWorkflow`):** Chạy tuần tự hoặc song song theo đồ thị phụ thuộc (`Promise.all` có kiểm soát cho các nhánh độc lập), mỗi phòng ban có timeout và ngân sách riêng.
3. **Quality Control Activity (`evaluateDeliverablesActivity`):** Chạy `EXEC-QC`; nếu không đạt và còn lượt chỉnh sửa (`maxRevisionCycles`), quay vòng chỉnh sửa đúng node lỗi.
4. **Durable Approval Waiting (`Workflow Signals`):** Khi `Permission Guard` phát hiện thao tác `HIGH`/`CRITICAL` hoặc kế hoạch cần duyệt:
   - Activity tạo bản ghi `approvals` (`PENDING`) và cập nhật `tasks.status = WAITING_FOR_APPROVAL` + `OutboxEvent`.
   - Workflow gọi `condition(() => approvalDecision !== null, approvalTimeout)` để ngủ **bền vững 0 tốn CPU/token** (có thể chờ hàng giờ hoặc nhiều ngày qua server restart).
   - Khi con người duyệt qua API `POST /api/v1/approvals/:id/resolve`, backend cập nhật DB và gửi **Temporal Signal** (`approvalResolvedSignal`) đánh thức đúng Workflow đó.

### 3.2 Giới Hạn An Toàn Bắt Buộc (Anti-Runaway Guardrails)
| Tham số kiểm soát | Giá trị mặc định | Cơ chế cưỡng chế |
|---|---|---|
| `maxDelegationDepth` | `3` (CEO -> Dept Manager -> Specialist) | Từ chối tạo Child Workflow vượt độ sâu |
| `maxSubtasksPerParent` | `25` | Chặn planner tạo vượt số lượng nhánh |
| `maxStepsPerAgentExecution` | `40` | Giới hạn số vòng gọi tool của AI SDK 7 trong Activity |
| `activityStartToCloseTimeout` | `180s` (LLM) / `600s` (Media/Python) | Temporal tự hủy Activity quá hạn và retry theo RetryPolicy |
| `activityHeartbeatTimeout` | `30s` | Activity dài báo `Context.current().heartbeat()` mỗi 10s |
| `maxRevisionCycles` | `2` | Ngăn vòng lặp vô tận giữa Specialist và `EXEC-QC` |
| `taskBudgetLimitUsd` | Theo Task / Dept / Org | `Budget Guard` kiểm tra trước mỗi lời gọi AI SDK 7 |

---

## 4. Tách Bạch Dữ Liệu Kinh Doanh & Trạng Thái Temporal

| Lớp dữ liệu | Nơi lưu trữ | Vai trò |
|---|---|---|
| **Business State** | **PostgreSQL (`ch_ai_corp` — Drizzle ORM)** | Lưu `tasks` (11 trạng thái chuẩn), `task_dependencies`, `approvals`, `deliverables`, `usage_records`, `cost_records`, `audit_logs`. |
| **Workflow Execution History** | **Temporal Persistence (`temporal` DB riêng)** | Lưu lịch sử event sourcing của Workflow, timers, signals, retries, activity heartbeats. |
| **File & Media Lớn** | **Object Storage (`ObjectStoragePort`)** | Lưu tệp nhị phân; Temporal Payload **chỉ** mang `fileAssetId` / `storageKey` và metadata gọn nhẹ. |
| **Liên kết hai hệ thống** | `taskId` (UUIDv7) + `correlationId` + `temporalWorkflowId` | Mọi Activity đều gắn `idempotencyKey = taskId:stepKey:attempt` để đảm bảo retry không tạo trùng dữ liệu nghiệp vụ. |

---

## 5. Máy Trạng Thái Tác Vụ (Task Lifecycle — 11 Trạng Thái Chuẩn)

Giữ nguyên 11 trạng thái nghiệp vụ chuẩn trong [task-lifecycle.mmd](./diagrams/task-lifecycle.mmd):
`DRAFT`, `PENDING`, `PLANNING`, `WAITING_FOR_APPROVAL`, `QUEUED`, `RUNNING`, `PAUSED`, `COMPLETED`, `FAILED`, `CANCELLED`, `REQUIRES_REVISION`.

- **Hủy tác vụ (`Cancellation`):** API `POST /api/v1/tasks/:id/cancel` gửi tín hiệu hủy (`workflowHandle.cancel()`) tới Temporal và cập nhật trạng thái nghiệp vụ; Activity bắt `CancelledFailure` để dừng lời gọi AI SDK 7, ghi chi phí đã phát sinh và giải phóng trạng thái.
- **Tạm dừng / Phục hồi:** Hỗ trợ Temporal Signal `pauseSignal` / `resumeSignal` tại ranh giới an toàn giữa các bước.
- **Lỗi & Phục hồi (`Failed Task Handling`):** Khi Activity hết retry của Temporal hoặc chạm giới hạn ngân sách, Workflow chuyển task sang `FAILED` kèm mã lỗi; người dùng có thể kích hoạt chạy lại từ bước lỗi hoặc tạo phiên mới dựa trên checkpoint đã lưu trong PostgreSQL.
