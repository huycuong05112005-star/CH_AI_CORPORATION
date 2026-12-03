# 24. Báo Cáo Kiểm Toán Kiến Trúc & Hiệu Đính Kỹ Thuật (Architecture Audit Report)

> [!NOTE]
> **Thông báo Rebaseline:** Các khuyến nghị về ngăn xếp Java/Spring Boot 4.2, Spring AI 2.1, Custom Java DAG Engine và JUG UUIDv7 trên PG16 trong báo cáo kiểm toán ban đầu dưới đây đã được **thay thế có chủ đích (`SUPERSEDED`)** bởi bản **Architecture Rebaseline** sang **Node.js 24 LTS + NestJS 12 + React 19.3 + Vite 8 + PostgreSQL 18 (`pgvector 0.8` + `uuidv7()`) + Drizzle ORM + Valkey 9 + Vercel AI SDK 7 + Temporal TypeScript SDK**. Xem chi tiết tại [28-ARCHITECTURE-REBASELINE-REPORT.md](./28-ARCHITECTURE-REBASELINE-REPORT.md) và [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md).

> **Ngày kiểm toán:** 2026-12-02  
> **Phạm vi kiểm toán:** Toàn bộ 37 tài liệu Blueprint ban đầu (`README.md`, 3 tài liệu gốc, 23 tài liệu `docs/`, 10 sơ đồ `docs/diagrams/*.mmd`)  
> **Trạng thái:** Documentation Audit Completed — Chưa viết mã nguồn ứng dụng  
> **Tham chiếu liên quan:** [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md), [PROJECT-STATUS.md](../PROJECT-STATUS.md), [IMPLEMENTATION-BACKLOG.md](../IMPLEMENTATION-BACKLOG.md)

---

## 1. Các Vấn Đề Đã Phát Hiện (Issues Identified)

Qua rà soát kỹ thuật toàn diện trên toàn bộ 37 tệp tài liệu, đội kiến trúc ghi nhận 8 nhóm vấn đề cần hiệu đính trước khi bước vào Phase 1:

1. **Phiên bản hệ sinh thái Spring cũ so với thực tế phát hành:** Blueprint ban đầu ghi `Spring Boot 3.4` và không khóa phiên bản `Spring AI`, trong khi `Spring Boot 4.2.x` (phát hành 11/2026) và `Spring AI 2.1.x GA` (phát hành 11/2026) đã ra mắt ổn định, kèm thay đổi lớn (Jackson 3 `tools.jackson.*`, Hibernate 7, Spring Security 7.2, Spring AI Session API thay `ChatMemory`, `requiresConfirmation` tool gates).
2. **Thiếu đặc tả cài đặt UUIDv7 trên PostgreSQL 16:** Tài liệu `11-DATABASE-DESIGN.md` nêu sử dụng `UUIDv7` ở tầng ứng dụng nhưng chưa chỉ rõ thư viện Java, cách tích hợp Hibernate 7, cách seed Flyway và tránh nhầm lẫn với hàm `uuidv7()` của PostgreSQL 18.
3. **Sai lệch số đếm Module & Miền nghiệp vụ giữa các tài liệu:**
   - `ARCHITECTURE-DECISION-RECORDS.md` (ADR-001) ghi "14 miền nghiệp vụ" nhưng trong ngoặc liệt kê thiếu `Project` (chỉ có 13 tên).
   - `02-PRODUCT-REQUIREMENTS.md` và `README.md` gọi là "12 nhóm module" trong khi `06-DUAL-MODE-UX-ARCHITECTURE.md` liệt kê **16 phân khu Workspace** và `08-ENTERPRISE-ARCHITECTURE.md` tách **14 package Backend**, chưa có bảng ánh xạ tường minh 16-to-12-to-14.
4. **Sai lệch đường dẫn API Catch-Up & Quyền truy cập:**
   - `event-architecture.mmd` ghi `GET /api/v1/events?sinceCursor=...` trong khi `13-EVENT-ARCHITECTURE.md` ghi `GET /api/v1/events/since?cursor=...`, còn `12-API-SPECIFICATION.md` lại thiếu endpoint catch-up, `/api/v1/events/stream` và `/api/v1/conversations`.
   - `12-API-SPECIFICATION.md` dùng vai trò `AUDITOR` ở mục `/api/v1/audit-logs` dù `03-USER-PERSONAS-AND-ROLES.md` chỉ định nghĩa 7 vai trò con người và không có `AUDITOR`.
   - `12-API-SPECIFICATION.md` truyền `budgetLimitUsd`, `requirePlanApproval`, `orchestratorMode` và `REVISION_REQUESTED` nhưng bảng `tasks` và `approvals` trong `11-DATABASE-DESIGN.md` thiếu các cột tương ứng.
5. **Thiếu độ sâu tách bạch cho Durable Task Execution:** `08` và `10` chưa phân tích rõ đánh đổi giữa PostgreSQL `FOR UPDATE SKIP LOCKED` và Redis Streams, cũng như thiếu đặc tả chi tiết heartbeat, lease fencing, crash recovery reaper và partial indexes.
6. **Khoảng trống Floor 9 trong Virtual HQ:** `05` và `06` nhảy từ `Floor 8` (`DEPT-CREATIVE`) lên `Floor 10` (`Executive Suite`) mà chưa giải thích vai trò của `Floor 9`.
7. **Phạm vi Phase 1 quá lớn cho một lần triển khai:** Phase 1 gộp chung Hạ tầng, DB, Auth, toàn bộ Workspace, toàn bộ 3D, Outbox/WebSocket và E2E vào một khối duy nhất, thiếu cột mốc kiểm thử trung gian.
8. **Ranh giới Feature Maturity Phase 1:** Cần nhấn mạnh rõ hơn việc AI Employee ở Phase 1 chỉ là **Registry cấu hình tĩnh**, không giả lập chạy AI hay trạng thái online giả.

---

## 2. Các Vấn Đề Đã Khắc Phục (Issues Corrected)

1. Nâng cấp có kiểm chứng lên **Java 21 LTS + Spring Boot 4.2.x + Spring AI 2.1.x GA + Spring Modulith 2.x** và ghi nhận ảnh hưởng di trú (Jackson 3 `tools.jackson.*`, `RestClient`, `spring-boot-starter-flyway`, Session API).
2. Bổ sung **ADR-010** và mục `11-DATABASE-DESIGN.md` quy định chuẩn **UUIDv7** tại tầng Java bằng **`com.fasterxml.uuid:java-uuid-generator` (JUG 5.1.x)** + Hibernate 7 `@UuidGenerator(style = VERSION_7)` trên cột `UUID` PostgreSQL 16 (cấm gọi hàm PG18 `uuidv7()`).
3. Sửa danh sách 14 miền backend trong `ADR-001` (bổ sung `Project`); bổ sung bảng ánh xạ đầy đủ **16 Phân Khu Workspace (`MOD-*`) <-> 12 Nhóm Đặc Tả PRD <-> 14 Package Backend** vào `02-PRODUCT-REQUIREMENTS.md` và cập nhật `README.md`.
4. Thống nhất đường dẫn **`GET /api/v1/events/since?cursor=...`** và **`GET /api/v1/events/stream`** trên cả `12-API-SPECIFICATION.md`, `13-EVENT-ARCHITECTURE.md` và `event-architecture.mmd`; thêm `/api/v1/conversations`; bỏ vai trò `AUDITOR` thay bằng `COMPANY_OWNER` & `SUPER_ADMIN`; đồng bộ các cột `tasks`, `task_executions`, `task_execution_steps`, `approvals` trong `11-DATABASE-DESIGN.md` với hợp đồng API.
5. Bổ sung **ADR-009** và Mục 6 trong `10-ORCHESTRATION-AND-WORKFLOW.md` tách bạch hoàn toàn **Durable Task Execution (PostgreSQL Authoritative)** với **Realtime Notification (Redis Pub/Sub non-authoritative)** cùng 11 cơ chế lease/heartbeat/recovery.
6. Định nghĩa chính thức **Floor 9 — Reserved Expansion Floor** trong `05-CORPORATE-ORGANIZATION.md`, `06-DUAL-MODE-UX-ARCHITECTURE.md` và `IMPLEMENTATION-BACKLOG.md`.
7. Phân rã Phase 1 thành **5 cột mốc thực thi độc lập (`Phase 1.1` – `Phase 1.5`)** kèm Dependencies, Expected Files, Test Scenarios, Acceptance Criteria và DoD.
8. Khẳng định rõ **Feature Maturity Matrix** tại `05`, `PROJECT-STATUS.md`, `21`, `22` và `IMPLEMENTATION-BACKLOG.md`.

---

## 3. Quyết Định Công Nghệ Đã Kiểm Chứng (Technology Decisions)

| Công nghệ | Phiên bản chốt | Kiểm chứng tương thích | Lưu ý triển khai |
|---|---|---|---|
| **Java** | **21 LTS** | Tương thích đầy đủ Spring Boot 4.2.x (baseline Java 17+) | Dùng Virtual Threads cho AI Gateway I/O & Worker Pool |
| **Spring Boot** | **4.2.x** (4.2.0 GA) | Spring Framework 7.1, Spring Security 7.2, Spring Data 2026.1, Jakarta EE 11, Hibernate ORM 7 | Dùng `tools.jackson.*` (**Jackson 3**), `RestClient`/`RestTestClient`, `spring-boot-starter-flyway` |
| **Spring AI** | **2.1.x GA** (2.1.0+) | Chạy chính thức trên Spring Boot 4.2 / Framework 7.1 | Dùng `MessagePart`, Session API (không dùng `ChatMemory` cũ), `requiresConfirmation`, `VectorStore.upsert` |
| **Spring Modulith** | **2.x** (+ ArchUnit) | Tương thích Spring Boot 4.x | Cưỡng chế ranh giới 14 module trong Modular Monolith |
| **UUIDv7 Lib** | **JUG 5.1.x** (`java-uuid-generator`) | Chuẩn RFC 9562 + Hibernate 7 `@UuidGenerator(VERSION_7)` | Sinh tại Java app layer; lưu cột `UUID` PostgreSQL 16 |
| **Database & Cache** | **PostgreSQL 16 + `pgvector`, Redis 7, MinIO** | Ổn định, hỗ trợ HNSW & `FOR UPDATE SKIP LOCKED` | Redis Pub/Sub chỉ cho fan-out UI, không làm queue tác vụ |
| **Frontend** | **React 19 + TypeScript 5.x + Vite + Tailwind + shadcn/ui + R3F** | Lazy-load chunk 3D tách biệt hoàn toàn Workspace | WebGL Guard + 2D Architectural Fallback bắt buộc |

---

## 4. Hiệu Đính Cơ Sở Dữ Liệu (Database Corrections)

- **Giữ nguyên PostgreSQL 16:** Không cần nâng lên PG18 vì ứng dụng Java sinh UUIDv7 chuẩn RFC 9562 mang lại cả tính sắp xếp thời gian B-tree lẫn quyền kiểm soát ID trước khi `INSERT` (hữu ích cho Outbox & Idempotency).
- **Chống gọi nhầm hàm PG18:** Cấm dùng `DEFAULT uuidv7()` trong DDL Flyway; seed SQL dùng literal UUIDv7 hợp lệ hoặc `BaseJavaMigration` gọi `UuidV7IdGenerator`.
- **Bổ sung cột & chỉ mục bị thiếu:**
  - `tasks`: bổ sung `orchestrator_mode`, `require_plan_approval`, `budget_limit_usd`.
  - `task_executions`: bổ sung `heartbeat_at`, `next_run_at`, `cancel_requested`, `failed_step_index`, kèm 2 partial index tối ưu polling (`WHERE status = 'QUEUED'`) và quét lease hết hạn (`WHERE status = 'RUNNING'`).
  - `task_execution_steps`: bổ sung `idempotency_key (UNIQUE)` và `is_idempotent`.
  - `approvals`: tách `status (ApprovalStatus)` với `resolution_decision (APPROVED|REJECTED|REVISION_REQUESTED)`.

---

## 5. Kiến Trúc Độ Bền Vững Thực Thi Tác Vụ (Task Durability Design)

- **Lựa chọn cơ chế hàng đợi:** Chọn **PostgreSQL-backed Worker Polling (`SELECT ... FOR UPDATE SKIP LOCKED`)** thay cho Redis Streams ([ADR-009](../ARCHITECTURE-DECISION-RECORDS.md)).
- **Chu trình bền vững 11 điểm (Doc 10 Mục 6):**
  1. Gán việc nguyên tử bằng `FOR UPDATE SKIP LOCKED`.
  2. Quyền sở hữu qua `worker_id` + `version` (Optimistic Fencing).
  3. Heartbeat mỗi `15s` gia hạn `lease_expires_at` (`TTL 60s`).
  4. Kiểm tra lease + version trước mọi commit `TaskExecutionStep`.
  5. Checkpoint bước + chi phí + outbox trong cùng 1 transaction PostgreSQL.
  6. Idempotency key cho từng step & retry backoff lũy tiến cho lỗi `429/503/timeout`.
  7. Timeout cứng từng step qua Virtual Thread / HTTP client deadline.
  8. `ExecutionLeaseReaper` quét mỗi `15s` thu hồi lease quá hạn khi worker crash.
  9. Graceful shutdown (`SIGTERM`) drain 30s hoặc nhả lease sạch về `QUEUED`.
  10. Hủy tác vụ qua `cancel_requested = true` + `CancellationToken`, vẫn ghi nhận chi phí đã chạy.
  11. Phục hồi từ `failed_step_index` qua `POST /api/v1/tasks/{id}/retry`.
- **Tách bạch Realtime UI:** `OutboxRelayWorker` đẩy sự kiện đã commit lên Redis Pub/Sub -> WebSocket/SSE; client rớt mạng phục hồi toàn bộ sự kiện lỡ qua `GET /api/v1/events/since?cursor=...`.

---

## 6. Kết Quả Kiểm Toán Nhất Quán Tài Liệu (Documentation Consistency Results)

| Hạng mục kiểm tra | Kết quả sau hiệu đính |
|---|---|
| Tên file & đường dẫn Markdown / Mermaid | **38/38 tệp** hợp lệ (không có dấu `\` lỗi, không sai phần mở rộng; 100% liên kết tương đối đã kiểm chứng tồn tại). |
| Số lượng phân khu & module | Thống nhất: **16 phân khu Workspace (`MOD-*`)** <-> **12 nhóm đặc tả PRD** <-> **14 miền Backend (`com.chai.corp.*`)**. |
| Phòng ban, tầng & mã định danh | Khớp 100%: `B1` (Infra) + `F1–F8` (8 Phòng ban `DEPT-*`) + `F9` (Reserved Expansion) + `F10` (Executive `EXEC-*`). |
| Trạng thái & Enum | Khớp 100% xuyên suốt DB/API/Events/UI: `TaskStatus` (11), `DepartmentStatus` (6), `AgentStatus` (6), `ApprovalStatus` (5), `IntegrationStatus` (6), `MemoryScope` (4). |
| Vai trò & Quyền hạn | Khớp 7 vai trò con người + `AI_EMPLOYEE` (loại bỏ `AUDITOR` không tồn tại). |
| Đường dẫn API & Event | Thống nhất `/api/v1/events/stream`, `/api/v1/events/since?cursor=...`, `/api/v1/conversations` trên Doc 12, 13 và `event-architecture.mmd`. |

---

## 7. Cấu Trúc Phase 1 Đã Chia Nhỏ (Revised Phase 1 Milestones)

Chi tiết Tasks, Expected Files, Test Scenarios, Acceptance Criteria và Definition of Done xem tại [IMPLEMENTATION-BACKLOG.md](../IMPLEMENTATION-BACKLOG.md) và [21-DEVELOPMENT-ROADMAP.md](./21-DEVELOPMENT-ROADMAP.md):
- **Phase 1.1:** Project Infrastructure & Database Foundation (Docker Compose, Spring Boot 4.2 + Java 21 + JUG UUIDv7 + Flyway `V1–V3`, React 19 + CI).
- **Phase 1.2:** Authentication, Organization & Permissions (JWT/Refresh, RBAC+ABAC, Seed tĩnh 8 phòng ban & AI Employee Registry, `UserPreference`).
- **Phase 1.3:** Enterprise Workspace & Business Modules (Design System, 100% độc lập không tải Three.js, Dashboard số liệu thật, Department Workspace, Task/Project CRUD).
- **Phase 1.4:** Virtual Headquarters & 3D Navigation (Lazy-loaded R3F 3D, 4 camera levels, `DepartmentInspectorDrawer`, WebGL Guard + 2D Architectural Fallback).
- **Phase 1.5:** Shared State, Realtime Synchronization & QA (`SharedContextStore` + `DraftStore`, Outbox + WS/SSE + `/api/v1/events/since`, Playwright E2E đạt 12/12 Dual-Mode Acceptance Criteria).

---

## 8. Rủi Ro Còn Tồn Tại (Remaining Risks)

- **Ảnh hưởng của Jackson 3 (`tools.jackson.*`) & Spring Boot 4.2 trên thư viện bên thứ ba:** Một số thư viện phụ trợ (như OpenAPI generator hoặc thư viện PDF/OCR ở Phase 2) có thể kéo Jackson 2 transitive — Spring Boot 4.2 hỗ trợ đồng tồn tại Jackson 2 & 3, nhưng cần kiểm tra xung đột cấu hình ngay từ Phase 1.1 `pom.xml`.
- **Khối lượng đồ họa 3D trên thiết bị yếu:** Đã giảm nhẹ bằng lazy-loading + `InstancedMesh` + 2D Fallback, vẫn cần đo FPS thực tế ở Phase 1.4.
- **Chi phí AI & độ tin cậy đầu ra (Phase 2–3):** Phụ thuộc chính sách `FinanceGuard` và chất lượng cấu hình `EXEC-QC`.

---

## 9. Các Quyết Định Còn Chờ Chủ Sở Hữu (Outstanding Owner Decisions)

1. `DEC-01`: Xác nhận tên thương hiệu tạm thời `CH AI CORPORATION` cho seed Phase 1.2 (có thể đổi bất kỳ lúc nào qua API `/api/v1/organization`).
2. `DEC-02`: Xác nhận môi trường chạy ưu tiên cho Phase 1.1 (Local Docker Compose trước, sau đó triển khai VPS Docker hay Cloud Managed).
3. `DEC-03` & `DEC-04`: Chốt trước khi bước vào Phase 2–3 (lựa chọn 2 LLM providers + Media provider).

---

## 10. Khuyến Nghị Phê Duyệt Phase 1 (Final Recommendation)

Kiến trúc hệ thống đã **đạt trạng thái nhất quán, tương thích phiên bản đã kiểm chứng và sẵn sàng triển khai an toàn theo từng cột mốc**.

**Khuyến nghị:** Chủ sở hữu có thể **phê duyệt bắt đầu Phase 1.1 (Project Infrastructure & Database Foundation)** ngay sau khi xác nhận `DEC-01` và `DEC-02`. Mỗi cột mốc `1.1 -> 1.5` sẽ được bàn giao và kiểm thử độc lập trước khi chuyển sang bước tiếp theo.

---

## Danh Sách Tệp Đã Tạo & Hiệu Đính Trong Đợt Audit 01.1

### Tệp mới tạo
- [docs/24-ARCHITECTURE-AUDIT-REPORT.md](./24-ARCHITECTURE-AUDIT-REPORT.md)

### Tệp đã cập nhật
- [README.md](../README.md)
- [PROJECT-STATUS.md](../PROJECT-STATUS.md)
- [IMPLEMENTATION-BACKLOG.md](../IMPLEMENTATION-BACKLOG.md)
- [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md)
- [docs/02-PRODUCT-REQUIREMENTS.md](./02-PRODUCT-REQUIREMENTS.md)
- [docs/05-CORPORATE-ORGANIZATION.md](./05-CORPORATE-ORGANIZATION.md)
- [docs/06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md)
- [docs/08-ENTERPRISE-ARCHITECTURE.md](./08-ENTERPRISE-ARCHITECTURE.md)
- [docs/10-ORCHESTRATION-AND-WORKFLOW.md](./10-ORCHESTRATION-AND-WORKFLOW.md)
- [docs/11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md)
- [docs/12-API-SPECIFICATION.md](./12-API-SPECIFICATION.md)
- [docs/13-EVENT-ARCHITECTURE.md](./13-EVENT-ARCHITECTURE.md)
- [docs/20-DEPLOYMENT-STRATEGY.md](./20-DEPLOYMENT-STRATEGY.md)
- [docs/21-DEVELOPMENT-ROADMAP.md](./21-DEVELOPMENT-ROADMAP.md)
- [docs/22-ACCEPTANCE-CRITERIA.md](./22-ACCEPTANCE-CRITERIA.md)
- [docs/diagrams/enterprise-architecture.mmd](./diagrams/enterprise-architecture.mmd)
- [docs/diagrams/event-architecture.mmd](./diagrams/event-architecture.mmd)
