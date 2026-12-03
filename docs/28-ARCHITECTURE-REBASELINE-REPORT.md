# 28. Báo Cáo Tái Định Chuẩn Kiến Trúc (Architecture Rebaseline Report)

> **Ngày hoàn tất Rebaseline:** 2026-12-03  
> **Trạng thái:** Documentation & Architecture Rebaseline Completed (Chưa viết mã nguồn ứng dụng)  
> **Tham chiếu liên quan:** [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md), [26-ENGINEERING-STRUCTURE.md](./26-ENGINEERING-STRUCTURE.md), [27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./27-TECHNOLOGY-COMPATIBILITY-MATRIX.md)

---

## 1. Kiến Trúc Tổng Thể Cuối Cùng (Final Architecture)

`CH AI CORPORATION` áp dụng kiến trúc **TypeScript Fullstack Monorepo (`pnpm` + `Turborepo`) + NestJS 12 Modular Monolith + Pragmatic Hexagonal Architecture + Temporal Durable Execution + Vercel AI SDK 7**, kết hợp có chọn lọc **Python 3.14 Specialized Workers** ở Phase 4 cho ML/CV/OCR/Data Science/Media. Không sử dụng Microservices hay Kubernetes ở giai đoạn đầu.

---

## 2. Ngăn Xếp Công Nghệ Chuẩn Hóa (Final Technology Stack)

- **Runtime & Ngôn ngữ:** **Node.js 24 LTS** (`>= 24.15`, Native ESM) + **TypeScript 6.x** (`strict: true`).
- **Frontend (`apps/web`):** **React 19.3 + Vite 8.x + Tailwind CSS 4 (`>= 4.2.2`) + shadcn/ui + Motion + React Router 7 + TanStack Query + Zustand + React Hook Form + Zod + Three.js / React Three Fiber v9** *(lazy-loaded từ Phase 1.4)*.
- **Backend (`apps/server`):** **NestJS 12.x + NodeAdapter (`v12.3+`) + REST + OpenAPI + Zod Standard Schema + Pino + SSE** (WebSocket chỉ dùng khi cần giao tiếp 2 chiều).
- **Database & Cache:** **PostgreSQL 18.x (`pgvector/pgvector:pg18`, `pgvector 0.8.x`, `uuidv7()` gốc) + Drizzle ORM + Drizzle Kit SQL migrations** + **Valkey 9.x** (`valkey/valkey:9-alpine` cho cache & ephemeral Pub/Sub).
- **AI & Durable Workflow *(Phase 2)*:** **Temporal TypeScript SDK** (bộ điều phối duy nhất) + **Vercel AI SDK 7** (model routing, structured output, tool calling, approvals, `@ai-sdk/otel`).
- **Specialized Processing *(Phase 4)*:** **Python 3.14.x** (`workers/python/`).
- **Storage & Infra:** `ObjectStoragePort` (`LocalFilesystemStorageAdapter` dev / S3-compatible prod), Docker Compose, GitHub Actions, OpenTelemetry, Prometheus & Grafana (Phase 5–6).

---

## 3. Cấu Trúc Kho Lưu Trữ (Repository Structure)

- `apps/web` (React 19.3 Dual-Mode SPA) & `apps/server` (`api/`, `worker/`, `modules/`, `workflows/`, `activities/`, `infrastructure/`, `shared/`, `bootstrap/`, `tests/`).
- `packages/contracts` (`@ch/contracts`), `packages/database` (`@ch/database`), `packages/ui` (`@ch/ui`), `packages/config` (`@ch/config`), `packages/observability` (`@ch/observability`).
- `workers/python` (từ Phase 4), `infra/` (`docker/`, `temporal/`, `monitoring/`, `scripts/`), `docs/`, `.github/workflows/`.
- Chi tiết trách nhiệm từng thư mục xem tại [26-ENGINEERING-STRUCTURE.md](./26-ENGINEERING-STRUCTURE.md).

---

## 4. Ranh Giới Module Backend & Feature Frontend

- **Backend (15 miền cốt lõi + `preferences`):** `identity-access`, `preferences`, `organization`, `departments`, `workforce`, `projects`, `tasks`, `approvals`, `workflows`, `ai-runtime`, `knowledge`, `files`, `integrations`, `usage-billing`, `notifications`, `audit`. Áp dụng Pragmatic Hexagonal (`domain/`, `application/`, `infrastructure/`, `presentation/`) cho miền phức tạp, kiểm tra phụ thuộc tự động chống circular import & cross-module DB access.
- **Frontend (`apps/web`):** Tổ chức theo `app/`, `features/`, `entities/`, `shared/`. Tách riêng `virtual-hq` (lazy-load R3F v9 ở Phase 1.4 + 2D Fallback) khỏi `workspace`. Tách bạch State: TanStack Query (server), Zustand (UI), URL (navigation), RHF+Zod (forms), Backend (user preferences).

---

## 5. Kiến Trúc AI Runtime & Workflow (Phase 2)

- **AI Runtime (`modules/ai-runtime`):** 12 thành phần chuẩn (`Agent Registry`, `Model Registry`, `Provider Gateway` dùng AI SDK 7, `Model Router`, `Context Builder`, `Agent Executor`, `Tool Gateway`, `Permission Guard`, `Budget Guard`, `Result Validator`, `Quality Control`, `Usage Tracker`).
- **Temporal Orchestration:** Tiến trình API và Temporal Worker chạy độc lập nhưng dùng chung tầng nghiệp vụ. Temporal Workflow code thuần túy tất định; mọi lời gọi AI SDK 7, Drizzle DB, HTTP ngoài, `ObjectStoragePort` nằm trong **Temporal Activities** có timeout, heartbeat, retry, cancellation và `Workflow Signals` cho Human Approval.

---

## 6. Cơ Sở Dữ Liệu, Lưu Trữ & Realtime

- **PostgreSQL 18 + Drizzle ORM:** Dùng SQL migrations kiểm soát phiên bản (cấm `push` ở production), `uuidv7()` gốc, soft deletion, optimistic locking (`version`), append-only `audit_logs`, và tách riêng database nghiệp vụ (`ch_ai_corp`) với database Temporal (`temporal`, `temporal_visibility`).
- **Object Storage:** `ObjectStoragePort` dùng `LocalFilesystemStorageAdapter` ở dev và S3-compatible adapter ở production (không bắt buộc MinIO Community); không truyền file lớn qua Temporal payload.
- **Realtime:** `PostgreSQL Outbox -> Outbox Relay -> Valkey 9 Pub/Sub -> NestJS SSE -> React Client` kèm `eventId` cursor, deduplication và catch-up API `/api/v1/events/since`.

---

## 7. Hạ Tầng Triển Khai & Chuẩn Kiểm Thử

- **Dev:** Docker Compose (`pgvector/pgvector:pg18`, `valkey:9-alpine`, Local FS storage; thêm Temporal local server ở Phase 2), chạy web/server qua `pnpm dev`.
- **Prod ban đầu:** Containerized Web + API + Temporal Worker (độc lập) + PostgreSQL 18 + Valkey 9 + S3-compatible storage + Reverse Proxy HTTPS (không cần Kubernetes).
- **CI 9 bước:** Frozen lockfile -> Format -> Lint -> Typecheck -> Unit (Vitest/RTL) -> Integration (Testcontainers + Temporal Testing) -> Dependency boundaries -> Build -> Security audit.

---

## 8. Các Quyết Định Java / Spring Boot Đã Thay Thế (Superseded Decisions)

| Quyết định cũ (Java Blueprint) | Trạng thái | Quyết định Rebaseline thay thế |
|---|---|---|
| Java 21 LTS + Spring Boot 4.2.x + Spring Security 7.2 | **SUPERSEDED** | **Node.js 24 LTS + TypeScript 6 + NestJS 12 (`NodeAdapter`)** (`ADR-001`, `ADR-011`) |
| Spring AI 2.1.x GA + Custom Java DAG Engine + PG Polling (`SKIP LOCKED`) | **SUPERSEDED** | **Temporal TypeScript SDK + Vercel AI SDK 7** (`ADR-003`, `ADR-009`, `ADR-011`, `ADR-012`) |
| PostgreSQL 16 + Java JUG UUIDv7 (`java-uuid-generator`) | **SUPERSEDED** | **PostgreSQL 18 + `pgvector 0.8` + `uuidv7()` gốc + Drizzle ORM** (`ADR-004`, `ADR-010`, `ADR-013`) |
| Redis 7 + MinIO Community bắt buộc | **SUPERSEDED** | **Valkey 9 + `ObjectStoragePort` (Local FS dev / S3 prod)** (`ADR-004`, `ADR-014`) |
| WebSocket STOMP là kênh chính | **AMENDED** | **NestJS SSE là kênh chính** (WebSocket chỉ dùng khi cần 2 chiều thực sự) (`ADR-005`) |

---

## 9. Kiểm Chứng 17 Tiêu Chí Kiến Trúc Cuối Cùng (Final Validation Checklist)

1. Monorepo dependency structure (`apps/* -> packages/*`): **Verified (Design)**
2. Backend module boundaries (15+1 NestJS modules + automated check): **Verified (Design)**
3. Frontend feature boundaries & state separation: **Verified (Design)**
4. API and Worker process separation (sharing `apps/server` domain/app): **Verified (Design)**
5. Temporal determinism (AI SDK 7 & I/O strictly inside Activities): **Verified (Design)**
6. Database consistency (PG18, Drizzle SQL migrations, Temporal DB separation): **Verified (Design)**
7. AI provider abstraction (Vercel AI SDK 7 behind `ModelGatewayPort`): **Verified (Design)**
8. Tool security & RBAC/ABAC + Argon2id + Rotating Refresh Tokens: **Verified (Design)**
9. Realtime architecture (Outbox -> Valkey -> SSE + Catch-Up): **Verified (Design)**
10. Object storage abstraction (`ObjectStoragePort` Local FS / S3): **Verified (Design)**
11. 3D lazy loading (R3F v9 Phase 1.4 + 2D Fallback): **Verified (Design)**
12. Cross-mode state synchronization (URL + Zustand + TanStack Query + SSE): **Verified (Design)**
13. Local development reproducibility (`docker-compose` + `pnpm` scripts): **Verified (Design)**
14. Production deployment feasibility (No Kubernetes): **Verified (Design)**
15. Testing strategy (Vitest, Playwright, Testcontainers, Temporal Testing): **Verified (Design)**
16. Maintainability & verified compatibility matrix ([27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./27-TECHNOLOGY-COMPATIBILITY-MATRIX.md)): **Verified (Design)**
17. Future multi-user & commercial SaaS readiness (`organization_id`, deferred billing): **Verified (Design)**

---

## 10. Rủi Ro Tương Thích, Quyết Định Chờ Chủ Sở Hữu & Bước Tiếp Theo

- **Rủi ro tương thích:** Cả NestJS 12 và Vercel AI SDK 7 đều yêu cầu Native ESM (`"type": "module"`), còn TypeScript 6 loại bỏ `baseUrl`; `drizzle-orm` phải dùng bản mới đã vá cho TS 6; `@tailwindcss/vite >= 4.2.2` để tương thích gốc với Vite 8.
- **Quyết định còn chờ Chủ sở hữu:** `DEC-01` (tên/branding thương hiệu chính thức), `DEC-02` (môi trường hạ tầng mục tiêu sau local), `DEC-03`/`DEC-04` (chốt API keys LLM/Media trước Phase 2–3).
- **Bước triển khai khuyến nghị tiếp theo:** Sau khi Chủ sở hữu phê duyệt bản Rebaseline này, thực hiện tuần tự **Phase 1.1 (Project Infrastructure & Database Foundation)** rồi **Phase 1.2 (Authentication, Organization, Departments & AI Workforce Registry)** theo đúng phạm vi đã thống nhất.
