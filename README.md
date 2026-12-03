# CH_AI_CORPORATION

> **Tên làm việc:** CH AI CORPORATION (có thể cấu hình động)
> **Phân loại:** Nền tảng Tập đoàn Số vận hành bằng AI (AI-Powered Digital Corporation / AI Operating System for Business)
> **Ngăn xếp kiến trúc chuẩn:** `pnpm` + Turborepo Monorepo | Node.js 24 LTS + NestJS 12 (`NodeAdapter`) | React 19.3 + Vite 8 + Tailwind 4 + R3F v9 | PostgreSQL 18 (`pgvector 0.8`, `uuidv7()`) + Drizzle ORM | Valkey 9 | Temporal TypeScript SDK + Vercel AI SDK 7 *(Phase 2)* | Python 3.14 Workers *(Phase 4)*
> **Trạng thái hiện tại:** `PHASE 1.1 – 1.4 ACCEPTED` (`phase-1.4-accepted`, merge `7531ccc`) · `PHASE 1.5 REALTIME SSE & DUAL-MODE SYNCHRONIZATION VERIFIED ON FEATURE BRANCH` (`feature/phase-1.5-realtime-dual-mode`)

- `MODE` / `STATUS`: `Phase 1.5 Transactional Outbox -> Valkey 9 Pub/Sub -> Authenticated NestJS SSE + Catch-Up Replay + Dual-Mode Live Sync Verified on PostgreSQL 18, Valkey 9 & Playwright Chromium E2E — Awaiting Owner Review`

---

## Hướng Dẫn Cài Đặt Môi Trường Phát Triển (Phase 1.1+)

### 1. Yêu cầu hệ thống
- **Node.js:** `24.21.0` LTS (khai báo tại `.node-version`, hỗ trợ `>= 24.15.0 < 25.0.0`).
- **Package Manager:** `pnpm` (`11.22.0` qua `corepack`). Không dùng song song `npm` và `pnpm`.
- **Docker & Docker Compose:** Docker Desktop / Docker Engine đang chạy.

### 2. Khởi tạo biến môi trường & cài đặt thư viện
```bash
cp .env.example .env
corepack enable
pnpm install
```
*(Lưu ý: Trên Windows nếu có `nvm` shim `pnpm.exe` chưa kích hoạt phiên bản chiếm trước trong `PATH`, hãy đảm bảo đường dẫn `corepack` nằm trước trong `PATH` hoặc chạy `corepack pnpm`.)*

### 3. Khởi động hạ tầng Docker cục bộ (PostgreSQL 18 + pgvector & Valkey 9)
```bash
docker compose up -d
docker compose ps
```
Dịch vụ được ghim phiên bản trong `docker-compose.yml`:
- `pgvector/pgvector:pg18` trên `127.0.0.1:5432` (volume `/var/lib/postgresql`)
- `valkey/valkey:9-alpine` trên `127.0.0.1:6379`

### 4. Chạy Database Migrations (`Drizzle ORM` & `pgvector`)
```bash
pnpm db:check
pnpm db:migrate
```
Migration `0000_enable_pgvector.sql` kích hoạt `CREATE EXTENSION IF NOT EXISTS vector;` trên PostgreSQL 18. Khi bổ sung/sửa schema trong `packages/database/src/schema/`, sinh migration mới bằng:
```bash
pnpm db:generate
```

### 5. Khởi tạo tài khoản Owner ban đầu (`Phase 1.2`)
```bash
pnpm --filter @ch/server owner:bootstrap -- --email owner@corp.local --name "Company Owner"
```
*(Đặt `OWNER_BOOTSTRAP_PASSWORD` >= 12 ký tự qua biến môi trường hoặc nhập tương tác — không có mật khẩu mặc định gắn cứng trong mã nguồn.)*

### 6. Các lệnh phát triển & kiểm thử chuẩn
- `pnpm dev`: Chạy song song Web (`http://localhost:5173`) và NestJS API (`http://127.0.0.1:4000/api/v1`) ở chế độ hot reload.
- `pnpm dev:worker`: Chạy **Outbox Relay Worker** (`pnpm --filter @ch/server worker:outbox`) để claim các sự kiện từ `outbox_events` (`FOR UPDATE SKIP LOCKED`) và phát tín hiệu đánh thức qua Valkey 9 Pub/Sub.
- `pnpm build`: Build production cho toàn bộ workspace (`@ch/web`, `@ch/server`, `@ch/database`, `@ch/contracts`, `@ch/config`, `@ch/ui`, `@ch/observability`).
- `pnpm lint`: Kiểm tra ESLint + ranh giới phụ thuộc (`eslint-plugin-boundaries`).
- `pnpm typecheck`: Kiểm tra kiểu TypeScript `strict` toàn monorepo.
- `pnpm test`: Chạy Vitest trên tất cả workspace packages (bao gồm kiểm thử tích hợp PostgreSQL 18 + Valkey 9 của `@ch/server`).
- `pnpm --filter @ch/web test:e2e`: Chạy Playwright Chromium E2E test toàn trình.

### 7. Kiểm tra Health Endpoints
- `GET /api/v1/health/live` — Liveness probe.
- `GET /api/v1/health/ready` — Readiness probe (trả `503` nếu PostgreSQL/`pgvector` hoặc Storage chưa sẵn sàng; báo trạng thái Valkey độc lập).
- `GET /api/v1/health` — Báo cáo đầy đủ trạng thái PostgreSQL, Valkey và `LocalFilesystemStorageAdapter`.
- OpenAPI Docs: `http://127.0.0.1:4000/api/docs`

---

## Tổng Quan Kiến Trúc

`CH AI CORPORATION` là một hệ thống doanh nghiệp số hợp nhất gồm **hai giao diện cho một ứng dụng duy nhất**:
- **Mode A — Virtual Headquarters (`VIRTUAL_HQ`):** Tòa nhà trụ sở 3D tương tác (Three.js `0.187.0` / React Three Fiber `9.8.2` lazy-loaded + Interactive 2D Architectural Fallback) phản ánh 100% trạng thái vận hành thật từ PostgreSQL 18 của các tầng (`B1`, `F1–F8+`, `F9 Reserved`, `F10 Executive`), tự động cập nhật tức thì qua luồng `PostgreSQL Outbox -> Outbox Relay Worker -> Valkey 9 Pub/Sub -> Authenticated SSE` kèm Catch-up Replay (`/api/v1/events/since`) và fallback polling chỉ khi mất kết nối SSE.
- **Mode B — Enterprise Workspace (`ENTERPRISE_WORKSPACE`):** Môi trường làm việc doanh nghiệp đầy đủ các phân khu quản trị đã triển khai ở Phase 1.2–1.3, vận hành độc lập 100% không tải `Three.js`, chia sẻ ngữ cảnh qua URL + Zustand `useHeadquartersStore` và đồng bộ dữ liệu hai chiều thời gian thực qua `RealtimeSyncClient` + TanStack Query.

## Chỉ Mục Tài Liệu Blueprint & Rebaseline

### Tài Liệu Quản Trị Dự Án (Thư mục gốc)
- [PROJECT-STATUS.md](./PROJECT-STATUS.md) — Trạng thái dự án, mức độ trưởng thành tính năng & kiểm toán nhất quán kiến trúc.
- [IMPLEMENTATION-BACKLOG.md](./IMPLEMENTATION-BACKLOG.md) — Backlog chi tiết cho Phase 1.1–1.5 và tóm tắt Phase 2–6.
- [ARCHITECTURE-DECISION-RECORDS.md](./ARCHITECTURE-DECISION-RECORDS.md) — Nhật ký quyết định kiến trúc (`ADR-001` đến `ADR-016`, đánh dấu rõ các quyết định Java/Spring Boot đã `SUPERSEDED`).

### Tài Liệu Sản Phẩm, Tổ Chức & Trải Nghiệm (`docs/`)
- [01-PRODUCT-VISION.md](./docs/01-PRODUCT-VISION.md) — Tầm nhìn sản phẩm, 10 nguyên lý cốt lõi & thang đo năng lực trung thực.
- [02-PRODUCT-REQUIREMENTS.md](./docs/02-PRODUCT-REQUIREMENTS.md) — Yêu cầu sản phẩm cho Dual-Mode & ánh xạ 16 phân khu Workspace <-> NestJS modules.
- [03-USER-PERSONAS-AND-ROLES.md](./docs/03-USER-PERSONAS-AND-ROLES.md) — Chân dung người dùng, vai trò con người, vai trò AI & lộ trình mở rộng.
- [04-USER-FLOWS.md](./docs/04-USER-FLOWS.md) — Các luồng người dùng trọng tâm.
- [05-CORPORATE-ORGANIZATION.md](./docs/05-CORPORATE-ORGANIZATION.md) — Ban Điều hành AI (`EXEC-*`), 8 Phòng ban (`DEPT-*`), Floor 9 dự phòng & Basement B1.
- [06-DUAL-MODE-UX-ARCHITECTURE.md](./docs/06-DUAL-MODE-UX-ARCHITECTURE.md) — Kiến trúc hợp nhất Mode A + Mode B, phân tách State & WebGL Fallback.
- [07-UI-UX-DESIGN-SYSTEM.md](./docs/07-UI-UX-DESIGN-SYSTEM.md) — Ngôn ngữ thị giác, điều hướng toàn cục, layout phòng ban & WCAG AA.

### Tài Liệu Kiến Trúc Kỹ Thuật, Dữ Liệu & Bảo Mật (`docs/`)
- [08-ENTERPRISE-ARCHITECTURE.md](./docs/08-ENTERPRISE-ARCHITECTURE.md) — NestJS 12 Modular Monolith, React 19.3 + Vite 8, Temporal & AI SDK 7.
- [09-AI-AGENT-ARCHITECTURE.md](./docs/09-AI-AGENT-ARCHITECTURE.md) — AI Workforce Registry (Phase 1.2) & AI Runtime 12 thành phần trên AI SDK 7 (Phase 2).
- [10-ORCHESTRATION-AND-WORKFLOW.md](./docs/10-ORCHESTRATION-AND-WORKFLOW.md) — Temporal TypeScript SDK, quy tắc tất định, Signals & State Machine 11 trạng thái.
- [11-DATABASE-DESIGN.md](./docs/11-DATABASE-DESIGN.md) — PostgreSQL 18 + `pgvector 0.8` + Drizzle ORM + SQL migrations + `uuidv7()` gốc + tách DB Temporal.
- [12-API-SPECIFICATION.md](./docs/12-API-SPECIFICATION.md) — REST API `/api/v1`, OpenAPI, Zod Standard Schema, RFC 9457 & SSE endpoints.
- [13-EVENT-ARCHITECTURE.md](./docs/13-EVENT-ARCHITECTURE.md) — `PostgreSQL Outbox -> Outbox Relay -> Valkey 9 Pub/Sub -> NestJS SSE -> React Client`.
- [14-KNOWLEDGE-AND-MEMORY.md](./docs/14-KNOWLEDGE-AND-MEMORY.md) — 4 phạm vi trí nhớ, `pgvector 0.8` pre-filter & chống Prompt Injection.
- [15-SECURITY-ARCHITECTURE.md](./docs/15-SECURITY-ARCHITECTURE.md) — Argon2id, Rotating Refresh Cookies, RBAC/ABAC, Temporal Approval Signals & `ObjectStoragePort`.
- [16-TOOLS-AND-INTEGRATIONS.md](./docs/16-TOOLS-AND-INTEGRATIONS.md) — AI SDK 7 Provider Gateway, Python 3.14 Workers (Phase 4) & `ObjectStoragePort` (Local FS / S3).

### Tài Liệu Vận Hành, Kiểm Thử, Lộ Trình & Kiểm Toán (`docs/`)
- [17-OBSERVABILITY-AND-COST.md](./docs/17-OBSERVABILITY-AND-COST.md) — Pino, OpenTelemetry + `@ai-sdk/otel`, Metering & Budget Guard.
- [18-NON-FUNCTIONAL-REQUIREMENTS.md](./docs/18-NON-FUNCTIONAL-REQUIREMENTS.md) — Mục tiêu thiết kế ban đầu (Performance, Reliability, Security, Scalability).
- [19-TESTING-STRATEGY.md](./docs/19-TESTING-STRATEGY.md) — Vitest, Testing Library, Playwright, Testcontainers, Temporal Testing & 9 bước CI.
- [20-DEPLOYMENT-STRATEGY.md](./docs/20-DEPLOYMENT-STRATEGY.md) — Docker Compose Dev, Production Topology, Temporal Cloud vs Self-Hosted & DR.
- [21-DEVELOPMENT-ROADMAP.md](./docs/21-DEVELOPMENT-ROADMAP.md) — Lộ trình 6 giai đoạn (`Phase 1.1`–`1.5` đến `Phase 6`).
- [22-ACCEPTANCE-CRITERIA.md](./docs/22-ACCEPTANCE-CRITERIA.md) — Tiêu chí nghiệm thu Dual-Mode & từng giai đoạn.
- [23-RISKS-AND-OPEN-DECISIONS.md](./docs/23-RISKS-AND-OPEN-DECISIONS.md) — Rủi ro kỹ thuật & các quyết định mở cần Chủ sở hữu chốt.
- [24-ARCHITECTURE-AUDIT-REPORT.md](./docs/24-ARCHITECTURE-AUDIT-REPORT.md) — Báo cáo kiểm toán kiến trúc giai đoạn trước (đã được Rebaseline kế thừa/thay thế).
- [26-ENGINEERING-STRUCTURE.md](./docs/26-ENGINEERING-STRUCTURE.md) — Cấu trúc Monorepo, phân tầng Hexagonal NestJS, Frontend feature boundaries & Governance.
- [27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./docs/27-TECHNOLOGY-COMPATIBILITY-MATRIX.md) — Ma trận tương thích phiên bản đã kiểm chứng.
- [28-ARCHITECTURE-REBASELINE-REPORT.md](./docs/28-ARCHITECTURE-REBASELINE-REPORT.md) — Báo cáo tổng hợp tái định chuẩn kiến trúc (Architecture Rebaseline Report).
- [29-PHASE-1-1-IMPLEMENTATION-REPORT.md](./docs/29-PHASE-1-1-IMPLEMENTATION-REPORT.md) — Báo cáo triển khai & nghiệm thu Phase 1.1 (`Gate 1`).
- [30-PHASE-1-2-IMPLEMENTATION-REPORT.md](./docs/30-PHASE-1-2-IMPLEMENTATION-REPORT.md) — Báo cáo triển khai Phase 1.2 (`Gate 2`).
- [31-PHASE-1-INTEGRATION-TEST-REPORT.md](./docs/31-PHASE-1-INTEGRATION-TEST-REPORT.md) — Báo cáo kiểm thử tích hợp PostgreSQL 18 + Valkey 9 + Playwright E2E (`Gate 3`).
- [32-PHASE-1-3-IMPLEMENTATION-REPORT.md](./docs/32-PHASE-1-3-IMPLEMENTATION-REPORT.md) — Báo cáo triển khai Phase 1.3 (Enterprise Workspace & Business Operations).
- [33-PHASE-1-3-TEST-REPORT.md](./docs/33-PHASE-1-3-TEST-REPORT.md) — Báo cáo kiểm thử toàn trình Phase 1.3 (Unit, PG18 Integration, Web Vitest & Chromium E2E).
- [34-PHASE-1-3-FINAL-ACCEPTANCE-AUDIT.md](./docs/34-PHASE-1-3-FINAL-ACCEPTANCE-AUDIT.md) — Báo cáo kiểm toán chấp thuận cuối Phase 1.3.
- [35-PHASE-1-4-IMPLEMENTATION-REPORT.md](./docs/35-PHASE-1-4-IMPLEMENTATION-REPORT.md) — Báo cáo triển khai Phase 1.4 (Virtual Headquarters 3D & 2D Fallback).
- [36-PHASE-1-4-TEST-REPORT.md](./docs/36-PHASE-1-4-TEST-REPORT.md) — Báo cáo kiểm thử toàn trình Phase 1.4 (Unit, PG18 Integration, Web Vitest, Chromium E2E, `axe-core` WCAG 2.2 AA & Lazy Telemetry).
- [37-VIRTUAL-HEADQUARTERS-TECHNICAL-REPORT.md](./docs/37-VIRTUAL-HEADQUARTERS-TECHNICAL-REPORT.md) — Báo cáo kỹ thuật kiến trúc 3D/2D Virtual Headquarters, InstancedMesh, Disposability & Fallback.
- [38-PHASE-1-5-IMPLEMENTATION-REPORT.md](./docs/38-PHASE-1-5-IMPLEMENTATION-REPORT.md) — Báo cáo triển khai Phase 1.5 (Transactional Outbox, Outbox Relay Worker, Valkey 9 Pub/Sub, Authenticated SSE & Dual-Mode Synchronization).
- [39-PHASE-1-5-TEST-REPORT.md](./docs/39-PHASE-1-5-TEST-REPORT.md) — Báo cáo kiểm thử toàn trình Phase 1.5 (Unit, Multi-Instance PG18/Valkey 9 Integration, Web Vitest & Dual-Mode Playwright Chromium E2E).
- [40-REALTIME-EVENT-ARCHITECTURE-REPORT.md](./docs/40-REALTIME-EVENT-ARCHITECTURE-REPORT.md) — Báo cáo kỹ thuật kiến trúc sự kiện thời gian thực, Signed HMAC Cursor, Permission Visibility Filtering & Backpressure Recovery.

### Sơ Đồ Kiến Trúc (`docs/diagrams/`)
- [system-context.mmd](./docs/diagrams/system-context.mmd) | [enterprise-architecture.mmd](./docs/diagrams/enterprise-architecture.mmd) | [corporate-organization.mmd](./docs/diagrams/corporate-organization.mmd)
- [ai-orchestration.mmd](./docs/diagrams/ai-orchestration.mmd) | [dual-mode-navigation.mmd](./docs/diagrams/dual-mode-navigation.mmd) | [task-lifecycle.mmd](./docs/diagrams/task-lifecycle.mmd)
- [cross-department-workflow.mmd](./docs/diagrams/cross-department-workflow.mmd) | [database-erd.mmd](./docs/diagrams/database-erd.mmd) | [permission-model.mmd](./docs/diagrams/permission-model.mmd) | [event-architecture.mmd](./docs/diagrams/event-architecture.mmd)
