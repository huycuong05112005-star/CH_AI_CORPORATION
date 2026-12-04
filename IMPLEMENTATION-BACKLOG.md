# Nhật Ký Công Việc Triển Khai (Rebaselined Implementation Backlog)

> **Trạng thái:** Phase 1.1 – 1.4 Accepted (`7531ccc`, tag `phase-1.4-accepted`) · Phase 1.5 Completed & Verified on `feature/phase-1.5-realtime-dual-mode` (Awaiting Owner Review)
> **Ngăn xếp chuẩn:** `pnpm` + Turborepo | Node.js 24 LTS | NestJS 12 (`NodeAdapter`) | React 19.3 + Vite 8 + Tailwind 4 | PostgreSQL 18 (`pgvector 0.8`, `uuidv7()`) + Drizzle ORM | Valkey 9 | Three.js `0.187.0` + React Three Fiber `9.8.2` *(Lazy HQ)*
> **Quy tắc:** Không cài đặt `@temporalio/*`, Vercel AI SDK 7 hay Python Workers trong Phase 1.1–1.5; sẵn sàng mở rộng Phase 2 sau khi nghiệm thu Phase 1.5.

---

## PHASE 1 BACKLOG — 5 CỘT MỐC THỰC THI TUẦN TỰ

### Phase 1.1: Project Infrastructure & Database Foundation — **[COMPLETED · Gate 1 Passed]**
- **Phụ thuộc:** Phê duyệt Architecture Rebaseline.
- **Công việc:**
  - `[x]` `P1.1-01`: Tạo cấu trúc monorepo (`apps/web`, `apps/server`, `packages/contracts`, `packages/database`, `packages/config`, `packages/ui`, `packages/observability`, `workers/python/README.md`, `infra/`), `pnpm-workspace.yaml`, `turbo.json`, `.node-version` (Node 24 LTS), `tsconfig.base.json` (TypeScript 6 strict, ESM).
  - `[x]` `P1.1-02`: Cấu hình `docker-compose.yml` với image ghim phiên bản `pgvector/pgvector:pg18` và `valkey/valkey:9-alpine`, healthchecks, named volumes, cổng localhost-only; tài liệu hóa lệnh chuẩn (`pnpm install`, `dev`, `build`, `lint`, `typecheck`, `test`, `db:generate`, `db:migrate`, `db:check`).
  - `[x]` `P1.1-03`: Thiết lập `packages/database` (Drizzle ORM + Drizzle Kit + PostgreSQL 18 pooling + SQL migration đầu tiên `CREATE EXTENSION IF NOT EXISTS vector;`) và kiểm thử persistence sau restart container.
  - `[x]` `P1.1-04`: Thiết lập `apps/server` (NestJS 12 + `NodeAdapter`, Zod env validation, Global Exception Filter RFC 9457, Pino logging kèm `correlationId`, OpenAPI, CORS, security headers, `/api/v1/health/live`, `/ready` kiểm tra PostgreSQL thật & Valkey tách biệt, `/health`).
  - `[x]` `P1.1-05`: Xây dựng `ObjectStoragePort` + `LocalFilesystemStorageAdapter` (lưu ngoài source dir, chống path traversal, giới hạn dung lượng & MIME).
  - `[x]` `P1.1-06`: Thiết lập `apps/web` (React 19.3 + Vite 8 + Tailwind CSS 4 + `shadcn/ui` + React Router 7 + TanStack Query + Zustand + RHF + Zod + Motion) với App Shell doanh nghiệp (Light/Dark theme, responsive) và trang System Status đọc `/api/v1/health` thật (không có 3D, không có fake chart).
  - `[x]` `P1.1-07`: Thiết lập Vitest, dependency boundary check, ESLint/formatting và GitHub Actions CI pipeline 6+ bước (frozen lockfile, lint, typecheck, test, build web, build server).

### Phase 1.2: Authentication, Organization, Departments & AI Workforce Registry — **[COMPLETED · Gate 2 & 3 Passed]**
- **Phụ thuộc:** Gate 1 (Phase 1.1 đạt 19/19 tiêu chí DoD).
- **Công việc:**
  - `[x]` `P1.2-01`: Drizzle SQL migrations cho bảng Phase 1.2 (`organizations`, `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `departments`, `department_members`, `agent_profiles`, `agent_versions`, `user_preferences`, `audit_logs`) sử dụng `uuidv7()` gốc của PostgreSQL 18.
  - `[x]` `P1.2-02`: Triển khai `pnpm --filter @ch/server owner:bootstrap` tạo tài khoản `COMPANY_OWNER` duy nhất (Argon2id, chống bootstrap lặp, ghi AuditLog, không log mật khẩu).
  - `[x]` `P1.2-03`: Triển khai module `identity-access` (Login, Logout, Rotating Refresh Token trong HttpOnly cookie lưu hash trong `user_sessions`, Reuse Detection, CSRF/Origin check, Rate limit trên Valkey, RBAC 5 vai trò khởi đầu + Department-scoped authorization service).
  - `[x]` `P1.2-04`: Triển khai module `organization` (`GET/PATCH /api/v1/organization`, mặc định `CH AI CORPORATION`, cấu hình động) và `departments` (Seed `DEPT-CREATIVE` F8, `DEPT-MARKETING` F7, `DEPT-IT` F6, `DEPT-EDUCATION` F5, `DEPT-LOGISTICS` F4, `DEPT-BUSINESS` F3, `DEPT-RESEARCH` F2, `DEPT-CS` F1; Floor 9 để trống; Floor 10 Executive; B1 Infra; chống trùng code & deactivate an toàn).
  - `[x]` `P1.2-05`: Triển khai module `workforce` (Seed `EXEC-CEO`, `EXEC-COO`, `EXEC-CTO`, `EXEC-QC` + managers/specialists chuẩn; trạng thái trung thực `DRAFT | CONFIGURED | DISABLED` — tuyệt đối không fake AI execution/online status; tách biệt khỏi bảng `users`).
  - `[x]` `P1.2-06`: Triển khai `preferences` (`/api/v1/users/me/preferences`) và `audit` (`/api/v1/audit-logs` append-only).
  - `[x]` `P1.2-07`: Xây dựng 9 trang Frontend kết nối API thật: Login, Executive Dashboard (empty state trung thực, không fake chart), Organization Settings, Department Management, Department Details, AI Workforce Registry, AI Employee Details, User Preferences, Audit Logs.
  - `[x]` `P1.2-08`: Bộ kiểm thử tích hợp & E2E đầy đủ cho Auth, Org, Departments, Workforce Registry, Audit & Frontend (không load Three.js, không cài Temporal).

### Phase 1.3: Enterprise Workspace & Business Modules — **[COMPLETED & ACCEPTED · `ac4eb78`]**
- `[x]` `P1.3-01`: Migration `0002_phase_1_3_enterprise_workspace.sql` + 9 bảng (`projects`, `project_members`, `tasks`, `task_comments`, `activity_events`, `notifications`, `file_assets`, `project_file_links`, `task_file_links`) + 15 permissions mới (`projects:*`, `tasks:*`, `activity:read`, `files:*`).
- `[x]` `P1.3-02`: Projects & Project Members CRUD + Dept-scoped ABAC + Project Membership guard.
- `[x]` `P1.3-03`: Tasks CRUD, parent-child `parentTaskId` cùng project, assignment hợp lệ cho nhân sự thật (chặn gán cho AI Agent trong Phase 1.3) & Task Comments (`task_dependencies` lùi sang Phase 2).
- `[x]` `P1.3-04`: Department 6-Tab Workspace (`/overview`, `/projects`, `/tasks`, `/members`, `/workforce`, `/activity`).
- `[x]` `P1.3-05`: Executive Dashboard (`/api/v1/dashboard/overview`) dùng SQL aggregates thật trên PostgreSQL 18.
- `[x]` `P1.3-06`: Activity Feed (`/api/v1/activity`) & Private Notifications (`/api/v1/notifications`).
- `[x]` `P1.3-07`: File Upload/Download/Delete (`/api/v1/files`) qua `OBJECT_STORAGE_PORT` với magic-byte & executable validation (`av_scan_status = 'NOT_INTEGRATED'`).
- `[x]` `P1.3-08`: Frontend Enterprise Workspace + Unit, PG18 Integration, Vitest UI & Playwright Chromium E2E + Final Acceptance Audit (`phase-1.3-accepted`).

### Phase 1.4: Virtual Headquarters & 3D Navigation — **[COMPLETED & ACCEPTED · `7531ccc`]**
- `[x]` `P1.4-01`: Mở rộng `@ch/contracts` (`headquarters.ts`) & triển khai `HeadquartersModule` (`GET /api/v1/headquarters/overview`, `/floors/:floorNumber`, `/departments/:departmentId/summary`) truy vấn đơn-lượt (`groupBy`) từ PostgreSQL 18, áp dụng phân quyền theo tổ chức, phòng ban, project membership & ẩn telemetry B1 với non-admin.
- `[x]` `P1.4-02`: Quy tắc trạng thái vận hành trung thực Phase 1.4 (`ATTENTION_REQUIRED`, `ACTIVE_WORK`, `OPEN_WORK`, `QUIET`) dựa hoàn toàn vào dữ liệu project/task thật (tuyệt đối không giả lập trạng thái AI đang chạy).
- `[x]` `P1.4-03`: Kiến trúc 3D `three@0.187.0` + `@react-three/fiber@9.8.2` tách lazy chunk (`VirtualHQCanvas` `960.68 kB`, entry `index` chứa `0` byte 3D), sử dụng `InstancedMesh`, `frameloop="demand"`, `OrbitControls` giới hạn góc & CanvasTexture nội bộ không gọi CDN ngoài.
- `[x]` `P1.4-04`: Interactive 2D Architectural Fallback (`BuildingFallback2D`) tự động kích hoạt khi WebGL 2 thiếu/lỗi/context-lost, `prefers-reduced-motion`, hoặc mobile viewport `< 768px`.
- `[x]` `P1.4-05`: `ModeSwitcher`, bảo toàn ngữ cảnh (`selectedDepartmentId`, `selectedFloorNumber`, `lastWorkspacePath`), `defaultStartupMode = 'VIRTUAL_HQ'`, `FloorNavigation` phím mũi tên + `DepartmentInspector` (`F10 Executive`, `F9 Reserved/Active`, `F8–F1 Depts`, `B1 Infra`) hỗ trợ `Escape`.
- `[x]` `P1.4-06`: Kiểm thử đầy đủ Backend Unit + PG18/Valkey9 Integration (`5/5`), Web Vitest (`13/13`), và Playwright Chromium E2E Scenarios A–H + WCAG 2.2 AA `axe-core` (`5/5`, `0` violations).

### Phase 1.5: Transactional Outbox, Realtime SSE & Dual-Mode Synchronization — **[COMPLETED · Feature Branch]**
- `[x]` `P1.5-01`: Migration `0003_phase_1_5_transactional_outbox.sql` (`organization_event_counters`, `outbox_events`, `uuidv7()`, 5 indexes gồm `(organization_id, organization_sequence)` & `(organization_id, idempotency_key)`), cấu hình env tại `@ch/config` và hợp đồng 21 `DomainEventType` tại `@ch/contracts/events`.
- `[x]` `P1.5-02`: Triển khai `OutboxModule` (`OutboxWriter` cấp phát chuỗi tuần tự khóa hàng trong transaction, `OutboxRelayService` dùng `FOR UPDATE SKIP LOCKED`, backoff retry, dead-letter & dọn giữ lại `OUTBOX_RETENTION_HOURS`, `OutboxMetricsService`) và tích hợp nguyên tử vào 7 module nghiệp vụ (`organization`, `departments`, `workforce`, `notifications`, `projects`, `tasks`, `files`).
- `[x]` `P1.5-03`: Triển khai tiến trình độc lập **Outbox Relay Worker** (`apps/server/src/bootstrap/outbox-relay.worker.ts`, `pnpm dev:worker`) giao tiếp Valkey 9 Pub/Sub (`subscribeOrgWakeups` tự reconnect + heartbeat + shutdown sạch).
- `[x]` `P1.5-04`: Triển khai `RealtimeModule` (`CursorService` ký HMAC-SHA256 `v1`, `RealtimeVisibilityService` lọc `ORGANIZATION/DEPARTMENT/PROJECT/USER`, `RealtimeHubService` đa instance, `EventsService` & `EventsController` cho `/api/v1/events/stream`, `/since`, `/metrics`), từ chối JWT qua query param (`400`) và đóng stream khi hết hạn hoặc thu hồi phiên.
- `[x]` `P1.5-05`: Triển khai `RealtimeSyncClient` (fetch Bearer SSE, `Last-Event-ID`, `410 STALE_CURSOR` resync, LRU dedup, backoff, `ConnectionStatusIndicator`) tích hợp vào `AppShell`, thay thế polling 30s vô điều kiện ở `NotificationBell` & `headquarters.queries` bằng SSE-first + fallback polling khi mất kết nối.
- `[x]` `P1.5-06`: Kiểm thử đầy đủ Unit (`4/4`), Multi-Instance PG18/Valkey9 Integration (`3/3`), Web Vitest (`4/4`), và Dual-Mode Playwright Chromium E2E đa tab/đa tài khoản + offline catch-up + degraded resilience + WCAG 2.2 AA (`6/6` specs passed).

---

## TÓM TẮT BACKLOG PHASE 2 – PHASE 6

- **Phase 2:** **Temporal Server + Temporal TypeScript SDK** (tách API & Worker process, tách DB Temporal), **Vercel AI SDK 7** (`modules/ai-runtime` 12 thành phần), `AI CEO` + Dept Managers + QC Workflows, `pgvector 0.8` 4-Scope RAG, `approvals` Temporal Signals, `usage-billing` metering & Budget Guard.
- **Phase 3:** `DEPT-CREATIVE`, `DEPT-MARKETING`, `DEPT-RESEARCH` hoạt động thực tế.
- **Phase 4:** `DEPT-IT`, `DEPT-EDUCATION`, `DEPT-LOGISTICS`, `DEPT-BUSINESS`, `DEPT-CS` + **Python 3.14 Specialized Workers** (`workers/python`).
- **Phase 5:** External Integrations + Production S3-compatible `ObjectStoragePort` adapter.
- **Phase 6:** Load/Security/DR testing, Prometheus/Grafana, Runbooks.
