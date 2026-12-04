# 08. Kiến Trúc Doanh Nghiệp & Công Nghệ Tổng Thể (Enterprise Architecture)

> **Trạng thái tài liệu:** Architecture Rebaseline (Node.js 24 LTS + NestJS 12 + React 19.3 + Temporal + Vercel AI SDK 7 + PostgreSQL 18 · Đã triển khai đến Phase 1.5)
> **Tham chiếu liên quan:** [enterprise-architecture.mmd](./diagrams/enterprise-architecture.mmd), [26-ENGINEERING-STRUCTURE.md](./26-ENGINEERING-STRUCTURE.md), [27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./27-TECHNOLOGY-COMPATIBILITY-MATRIX.md), [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md)

---

## 1. Triết Lý Kiến Trúc Tổng Thể

Hệ thống áp dụng **Monorepo (`pnpm` + `Turborepo`) + Modular Monolith (`NestJS 12`) + Pragmatic Hexagonal Architecture + Durable Workflow Execution (`Temporal`)**.

**Nguyên tắc cốt lõi:**
- Không khởi đầu bằng Microservices; không tách mỗi phòng ban thành một service hay AI backend độc lập.
- Tính toàn vẹn nghiệp vụ nằm trong cơ sở dữ liệu quan hệ **PostgreSQL 18** (`Drizzle ORM`), còn độ bền vững thực thi dài hạn nằm trong **Temporal**.
- Chỉ tách thành tiến trình chạy độc lập khi có lý do vận hành thực sự:
  1. **API Server Process** (`apps/server` entrypoint API — NestJS 12 `NodeAdapter`).
  2. **Outbox Relay Worker Process** (`apps/server/src/bootstrap/outbox-relay.worker.ts` — triển khai từ Phase 1.5 qua lệnh `pnpm dev:worker`, claim `outbox_events` bằng `FOR UPDATE SKIP LOCKED` và phát tín hiệu qua Valkey 9 Pub/Sub).
  3. **Temporal Worker Process** (`apps/server` entrypoint Worker — chạy từ Phase 2, dùng chung domain/application logic với API).
  4. **Python Specialized Worker** (`workers/python` — chạy từ Phase 4 cho ML/CV/OCR/Data Science/Media chuyên sâu).

Xem sơ đồ kiến trúc tại [enterprise-architecture.mmd](./diagrams/enterprise-architecture.mmd).

---

## 2. Ngăn Xếp Công Nghệ Chuẩn (Approved Rebaseline Stack)

### 2.1 Runtime & Monorepo
- **Runtime:** **Node.js 24 LTS** (`>= 24.15` tương thích NestJS 12 CLI và hỗ trợ chính thức của Temporal TypeScript SDK). Không dùng Bun hay runtime chưa được Temporal SDK xác thực.
- **Ngôn ngữ:** **TypeScript** (phiên bản ổn định `6.x` tương thích NestJS 12, React 19.3, Vite 8, Drizzle ORM; tuân thủ Native ESM `"type": "module"` và `strict: true`).
- **Quản lý Monorepo:** **pnpm Workspaces + Turborepo** (`pnpm-lock.yaml` bắt buộc commit).

### 2.2 Frontend (`apps/web`)
| Thành phần | Lựa chọn | Vai trò kỹ thuật |
|---|---|---|
| Core & Build | **React 19.3 + Vite 8.x (Rolldown) + TypeScript** | SPA duy nhất cho cả Virtual HQ và Enterprise Workspace. |
| Styling & UI | **Tailwind CSS 4 (`@tailwindcss/vite`) + shadcn/ui + Motion** | Hệ thống thiết kế Light/Dark, WCAG AA, chuyển cảnh tiết chế. |
| Routing & Forms | **React Router 7 + React Hook Form + Zod** | Đồng bộ ngữ cảnh qua URL, xác thực form dùng chung schema từ `@ch/contracts`. |
| State Management | **TanStack Query (Server State) + Zustand (UI State)** | Không nhân bản dữ liệu backend vào nhiều store; tách biệt rõ ràng từng lớp trạng thái. |
| 3D Rendering (Phase 1.4) | **Three.js `0.187.0` + React Three Fiber `9.8.2`** | **Lazy-loaded** hoàn toàn (tách chunk `VirtualHQCanvas`, `0` byte trong Workspace entry chunk); kèm Interactive 2D Architectural Fallback (`BuildingFallback2D`) khi WebGL 2 không khả dụng. |

### 2.3 Backend & Durable Execution (`apps/server`)
| Thành phần | Lựa chọn | Vai trò & Lưu ý |
|---|---|---|
| Framework | **NestJS 12.x + NodeAdapter (`v12.3+`)** | REST API + OpenAPI + Standard Schema (Zod) + Pino Structured Logging + **SSE** cho đồng bộ server-to-client (WebSocket chỉ dùng khi cần giao tiếp 2 chiều thực sự). |
| Durable Workflow *(Phase 2)* | **Temporal TypeScript SDK (`@temporalio/*`)** | Bộ điều phối bền vững **duy nhất**; cấm dùng song song LangGraph hay custom DAG engine. |
| AI Runtime *(Phase 2)* | **Vercel AI SDK 7 (`ai` v7)** | Model routing, structured output, tool calling, approvals, `@ai-sdk/otel`; chỉ gọi từ bên trong **Temporal Activities**. |
| Specialized Processing *(Phase 4)* | **Python 3.14.x (`workers/python`)** | Chỉ dùng cho ML, CV, OCR nâng cao, Data Science, xử lý ảnh/audio/video chuyên sâu. |

### 2.4 Dữ Liệu, Cache & Lưu Trữ
- **PostgreSQL 18.x + `pgvector 0.8.x` + Drizzle ORM + Drizzle Kit:** Cơ sở dữ liệu nghiệp vụ & vector RAG; sử dụng SQL migrations có kiểm soát phiên bản (cấm schema push ở production) và hàm `uuidv7()` gốc của PostgreSQL 18. DB nghiệp vụ và DB của Temporal tách biệt hoàn toàn.
- **Valkey 9.x:** Cache, rate limiting và **Ephemeral Pub/Sub** (`PostgreSQL Outbox -> Outbox Relay -> Valkey Pub/Sub -> NestJS SSE`). Cấm dùng Valkey làm hàng đợi tác vụ bền vững.
- **Object Storage (`ObjectStoragePort`):** `LocalFilesystemStorageAdapter` (dev, lưu ngoài thư mục source) và S3-compatible provider (production). Không phụ thuộc bắt buộc vào MinIO Community.

---

## 3. Cấu Trúc Miền Nghiệp Vụ Backend (NestJS Modular Monolith)

Các miền nghiệp vụ tại `apps/server/src/modules/`:

```text
apps/server/src/modules/
├── identity-access   // Xác thực (Argon2id + Rotating Refresh Token), RBAC/ABAC, Sessions
├── preferences       // UserPreference tách biệt khỏi dữ liệu nghiệp vụ (Phase 1.2)
├── organization      // Organization config, branding, timezone, locale
├── departments       // 8+ Phòng ban, floor mapping, manager, deactivation rules
├── headquarters      // Tổng hợp không gian Virtual HQ F10/F9/F8-F1/B1 từ PG18 (Phase 1.4)
├── workforce         // AI Employee Registry (AgentProfile, AgentVersion, capability refs)
├── projects          // Project, ProjectMember, Project visibility/budget
├── tasks             // Task, Parent-Child hierarchy, Dependencies, Deliverables
├── approvals         // Human-in-the-Loop Approval Gate & Temporal Signal bridge
├── workflows         // Workflow definitions & Temporal Client dispatch (Phase 2)
├── ai-runtime        // AgentExecutor, ModelRouter, AI SDK 7 Gateway, Guards, QC (Phase 2)
├── knowledge         // 4-Scope Memory, Ingestion, pgvector RAG (Phase 2)
├── files             // ObjectStoragePort metadata, signed URLs, malware gate
├── integrations      // ToolRegistry, ToolConnection, encrypted credentials (Phase 2/5)
├── usage-billing     // UsageRecord, CostRecord, Budget alerts (metering nội bộ)
├── notifications     // Thông báo riêng tư người dùng + phát sự kiện qua Outbox (Phase 1.3–1.5)
├── outbox            // @Global() Transactional OutboxWriter, OutboxRelayService, Metrics & Retention (Phase 1.5)
├── realtime          // CursorService (HMAC), VisibilityService, RealtimeHub, Authenticated SSE & Catch-up (Phase 1.5)
└── audit             // Append-only AuditLog & ActivityFeed
```

*Chi tiết cấu trúc phân tầng `domain/`, `application/`, `infrastructure/`, `presentation/`, quy tắc import và cổng phụ thuộc xem tại [26-ENGINEERING-STRUCTURE.md](./26-ENGINEERING-STRUCTURE.md).*

---

## 4. Tách Bạch Tiến Trình & Thực Thi Bền Vững

1. **API Process (`apps/server` API entrypoint):** Nhận REST request -> kiểm tra JWT & RBAC/ABAC -> ghi `Task` + `OutboxEvent` vào PostgreSQL -> gửi lệnh khởi tạo **Temporal Workflow** (Phase 2) -> trả `202 Accepted` ngay lập tức.
2. **Temporal Worker Process (`apps/server` Worker entrypoint — Phase 2):** Chạy độc lập và scale ngang độc lập với API; thực thi Workflow code thuần túy tất định (deterministic) và gọi AI SDK 7 / DB / Storage / Python Workers thông qua **Temporal Activities** có timeout, heartbeat, retry và cancellation.
3. **Browser Independence:** Đóng trình duyệt không ảnh hưởng bất kỳ workflow đang chạy nào; trạng thái kinh doanh lưu tại PostgreSQL nghiệp vụ, lịch sử thực thi lưu tại Temporal Persistence, liên kết qua `taskId` và `correlationId`.
