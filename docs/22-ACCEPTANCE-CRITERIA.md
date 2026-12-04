# 22. Tiêu Chí Nghiệm Thu Chính Thức (Acceptance Criteria)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (Phase 1.1–1.4 Accepted, Phase 1.5 Verified on Feature Branch)
> **Tham chiếu liên quan:** [19-TESTING-STRATEGY.md](./19-TESTING-STRATEGY.md), [21-DEVELOPMENT-ROADMAP.md](./21-DEVELOPMENT-ROADMAP.md)

---

## 1. Bộ Tiêu Chí Nghiệm Thu Dual-Mode (12 Tiêu Chí Bắt Buộc — Phase 1 Exit)

Hệ thống chỉ đạt chuẩn Dual-Mode khi vượt qua toàn bộ 12 điều kiện sau trong kiểm thử E2E:

1. Người dùng quan sát được toàn bộ tòa nhà tập đoàn ở Mode A (`VIRTUAL_HQ`) với đầy đủ các tầng/khu vực cấu hình.
2. Người dùng chọn và kiểm tra được từng phòng ban đã cấu hình trên tòa nhà.
3. Mỗi phòng ban trên Mode A hiển thị **dữ liệu vận hành thật** từ PostgreSQL (manager, số agent hoạt động, task chạy/chờ duyệt/hoàn thành/lỗi, trạng thái 6 mức chuẩn).
4. Chọn một phòng ban mở đúng bảng thông tin chi tiết (`Department Inspector Drawer`) của chính phòng ban đó.
5. Người dùng bấm nút vào Workspace từ Inspector và được đưa thẳng tới đúng không gian phòng ban tương ứng ở Mode B (`ENTERPRISE_WORKSPACE`).
6. Chuyển qua lại giữa hai chế độ bảo toàn chính xác `selectedDepartmentId`, `selectedProjectId`, `selectedTaskId`, `selectedAgentId`, bộ lọc và dữ liệu form đang nhập dở.
7. Tác vụ tạo từ Mode B xuất hiện ngay trên Mode A và ngược lại.
8. Mọi thay đổi trạng thái tác vụ thực tế (`RUNNING`, `WAITING_FOR_APPROVAL`, `COMPLETED`, `FAILED`) cập nhật đồng bộ ở cả hai chế độ qua kênh thời gian thực.
9. Tùy chọn chế độ khởi động mặc định và chế độ dùng gần nhất được lưu bền vững trong `user_preferences`.
10. Toàn bộ `ENTERPRISE_WORKSPACE` vận hành 100% chức năng nghiệp vụ mà không cần mở 3D.
11. Lỗi WebGL hoặc tắt WebGL không làm sập ứng dụng, tự động chuyển sang 2D Fallback ở Mode A và không ảnh hưởng tới việc chạy AI.
12. Tuyệt đối không sử dụng dữ liệu giả hoặc hoạt ảnh giả làm việc ở bất kỳ chế độ nào.

---

## 2. Tiêu Chí Nghiệm Thu Cốt Lõi Theo Từng Giai Đoạn

### Phase 1 — Platform Foundation (Theo 5 Cột Mốc 1.1–1.5)
- **Phase 1.1 (Infra & DB) — `[PASSED · Gate 1 (19/19)]`:** `docker compose up` chạy sạch `pgvector/pgvector:pg18` và `valkey/valkey:9-alpine`; Drizzle SQL migration kích hoạt `CREATE EXTENSION vector;`; `LocalFilesystemStorageAdapter` hoạt động ngoài source dir; `/api/v1/health/ready` kiểm tra PostgreSQL thật và báo Valkey tách biệt; CI/build/lint/test xanh. Xem [29-PHASE-1-1-IMPLEMENTATION-REPORT.md](./29-PHASE-1-1-IMPLEMENTATION-REPORT.md).
- **Phase 1.2 (Auth, Org & AI Registry) — `[PASSED · Gate 2 & 3]`:** Bootstrap `COMPANY_OWNER` (`owner:bootstrap`), Argon2id + rotating refresh token (reuse detection), RBAC + Dept-scoped ABAC chặn truy cập trái phép, 8 phòng ban + `EXEC-*` agent profiles seed thật với trạng thái `DRAFT`/`CONFIGURED`/`DISABLED` (không fake AI activity), `UserPreference`, `AuditLog` append-only và 9 màn hình Frontend hoạt động qua tích hợp thật & Playwright E2E. Xem [30-PHASE-1-2-IMPLEMENTATION-REPORT.md](./30-PHASE-1-2-IMPLEMENTATION-REPORT.md) & [31-PHASE-1-INTEGRATION-TEST-REPORT.md](./31-PHASE-1-INTEGRATION-TEST-REPORT.md).
- **Phase 1.3 (Workspace) — `[PASSED & ACCEPTED · `ac4eb78`, tag `phase-1.3-accepted`]`:** Toàn bộ Enterprise Workspace CRUD (Dashboard số liệu thật, Department 6-Tab Workspace, AI Workforce Registry đọc danh bạ từ Phase 1.2, Projects & Members, Tasks & Comments với human-only assignment, File Assets/Links, Activity Feed, Private Notifications) chạy độc lập hoàn toàn (`Three.js chunk = 0 KB`); unit, PostgreSQL 18 + Valkey 9 integration, Vitest UI, Playwright Chromium E2E & `@axe-core/playwright` WCAG 2.2 AA (`0` lỗi Critical/Serious) đạt 100%. Xem [32](./32-PHASE-1-3-IMPLEMENTATION-REPORT.md), [33](./33-PHASE-1-3-TEST-REPORT.md) & [34](./34-PHASE-1-3-FINAL-ACCEPTANCE-AUDIT.md).
- **Phase 1.4 (Virtual HQ & Fallback) — `[PASSED & ACCEPTED · `7531ccc`, tag `phase-1.4-accepted`]`:** Quan sát toàn bộ tòa nhà 3D (`three@0.187.0` + `@react-three/fiber@9.8.2` lazy chunk `VirtualHQCanvas`, `0` byte 3D trong entry chunk `index`) đúng dữ liệu PostgreSQL 18 (`F10 Executive`, `F9 Reserved/Active`, `F8–F1` phòng ban động, `B1 Infra` phân quyền admin); chuyển chế độ hai chiều `ModeSwitcher` bảo toàn ngữ cảnh & `defaultStartupMode = VIRTUAL_HQ`; Interactive 2D Fallback tự kích hoạt khi WebGL tắt/lỗi, `prefers-reduced-motion`, hoặc mobile `< 768px`. Xem [35](./35-PHASE-1-4-IMPLEMENTATION-REPORT.md), [36](./36-PHASE-1-4-TEST-REPORT.md) & [37](./37-VIRTUAL-HEADQUARTERS-TECHNICAL-REPORT.md).
- **Phase 1.5 (Shared State, Transactional Outbox & Realtime SSE) — `[COMPLETED ON FEATURE BRANCH — AWAITING OWNER ACCEPTANCE]`:**
  - Hoàn thiện `PostgreSQL Outbox -> Outbox Relay Worker -> Valkey 9 Pub/Sub -> Authenticated SSE + /api/v1/events/since + /metrics` và `RealtimeSyncClient`.
  - **Thẩm định trung thực 12 tiêu chí Dual-Mode ở Phase 1 Exit:** Toàn bộ đồng bộ trạng thái nghiệp vụ thật của Phase 1 (`ORGANIZATION`, `DEPARTMENT`, `PROJECT`, `TASK`, `COMMENT`, `FILE`, `WORKFORCE`, `NOTIFICATION`) giữa Mode A và Mode B (bao gồm catch-up khi mất mạng, retry/degraded polling fallback, phân quyền visibility và bảo toàn ngữ cảnh URL/Zustand) đều **`PASS`**. Riêng các trạng thái thực thi AI và duyệt Temporal (`RUNNING` AI execution, `WAITING_FOR_APPROVAL`, runtime `TaskExecution`) chưa tạo dữ liệu giả và giữ nguyên ranh giới trung thực sang **Phase 2**. Xem [38](./38-PHASE-1-5-IMPLEMENTATION-REPORT.md), [39](./39-PHASE-1-5-TEST-REPORT.md) & [40](./40-REALTIME-EVENT-ARCHITECTURE-REPORT.md).

### Phase 2 — Temporal & AI Runtime
- Tạo một yêu cầu nhiều bước -> khởi chạy **Temporal Parent/Child Workflow** -> chạy bền vững qua restart Worker/đóng trình duyệt.
- Đổi `ModelConfiguration` qua **Vercel AI SDK 7** từ provider A sang provider B -> chạy thành công qua Temporal Activity không sửa code nghiệp vụ.
- Tác vụ chạm ngưỡng `budgetLimitUsd` -> `Budget Guard` chặn gọi thêm AI SDK 7.
- Agent phòng ban A không thể truy xuất `KnowledgeCollection` phạm vi `DEPARTMENT` của phòng ban B (`pgvector 0.8` pre-filter).
- Hành động rủi ro `HIGH`/`CRITICAL` tạm dừng ở `WAITING_FOR_APPROVAL` qua **Temporal Signal** và chỉ chạy tiếp sau khi con người phê duyệt.

### Phase 3 — First Working Departments
- Kịch bản liên phòng ban (`DEPT-RESEARCH` -> `DEPT-MARKETING` + `DEPT-CREATIVE` -> `EXEC-QC`) chạy dưới 1 `rootTaskId`, sản sinh tài liệu nghiên cứu có trích dẫn nguồn thật, kế hoạch marketing và ít nhất 1 tài sản hình ảnh thật qua Image API.
- `Quality Control Agent` phát hiện được một bài test cố tình thiếu mục yêu cầu và trả về `REQUIRES_REVISION` thay vì tự cho `COMPLETED`.

### Phase 4 — Additional Departments
- Code test cố tình đọc `/etc/passwd` hoặc gọi mạng ngoài từ `DEPT-IT` bị cô lập trong Sandbox Container, không ảnh hưởng máy chủ chính và bị từ chối truy cập mạng.
- Cả 8 phòng ban + nhân sự con người đa vai trò vận hành đúng ranh giới quyền ABAC.

### Phase 5 — Enterprise Integrations
- Kết nối thật ít nhất các adapter được cấp phép (`GitHub`, `Email`, `Cloud Storage`...); công cụ chưa nhập key hiển thị đúng `NOT_CONFIGURED`.
- Gửi email/đăng bài/mở PR đều qua `Approval Center` và có dấu vết đầy đủ trong `audit_logs`.

### Phase 6 — Production & Scale
- Đạt ngưỡng tải mục tiêu trong bài kiểm thử `k6` không rò rỉ bộ nhớ / kết nối DB.
- Hoàn tất diễn tập khôi phục dữ liệu (DR Drill) đạt `RPO <= 15m`, `RTO <= 60m`.
- Không còn lỗ hổng bảo mật mức Critical/High chưa xử lý.
