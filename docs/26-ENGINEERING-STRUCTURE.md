# 26. Cấu Trúc Kỹ Thuật, Monorepo & Quản Trị Phát Triển (Engineering Structure & Governance)

> **Trạng thái tài liệu:** Architecture Rebaseline  
> **Tham chiếu liên quan:** [08-ENTERPRISE-ARCHITECTURE.md](./08-ENTERPRISE-ARCHITECTURE.md), [27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./27-TECHNOLOGY-COMPATIBILITY-MATRIX.md), [19-TESTING-STRATEGY.md](./19-TESTING-STRATEGY.md)

---

## 1. Kiến Trúc Monorepo (`pnpm` Workspaces + `Turborepo`)

```text
CH_AI_CORPORATION/
├── apps/
│   ├── web/                  # React 19.3 + Vite 8 Dual-Mode SPA (Feature-based)
│   └── server/               # NestJS 12 Modular Monolith + Temporal Worker (từ Phase 2)
│       ├── src/
│       │   ├── api/          # API HTTP entrypoint & global Edge setup (NodeAdapter)
│       │   ├── worker/       # Temporal Worker entrypoint (Phase 2 — dùng chung modules)
│       │   ├── modules/      # 15 miền nghiệp vụ chính + preferences
│       │   ├── workflows/    # Temporal Workflows tất định (Phase 2 — 0 I/O)
│       │   ├── activities/   # Temporal Activities (Phase 2 — AI SDK 7, DB, Storage)
│       │   ├── infrastructure/ # Cross-cutting adapters (DB, Valkey, ObjectStoragePort)
│       │   ├── shared/       # Shared kernel thuần (errors, types, utils — không nghiệp vụ)
│       │   ├── bootstrap/    # Config validation (Zod), startup hooks, CLI scripts (owner:bootstrap)
│       │   └── main.ts       # Bootstrap mặc định API
│       └── tests/            # Integration & API contract tests
├── packages/
│   ├── contracts/            # @ch/contracts — Zod schemas, DTO types, API & Event contracts
│   ├── database/             # @ch/database — Drizzle ORM client, schemas & versioned SQL migrations
│   ├── ui/                   # @ch/ui — Design System tokens & shadcn/ui primitives dùng chung
│   ├── config/               # @ch/config — ESLint, TypeScript base configs, Prettier, Env schema
│   └── observability/        # @ch/observability — Pino logger factory & OpenTelemetry setup
├── workers/
│   └── python/               # Python 3.14 Specialized Workers (Chỉ kích hoạt từ Phase 4)
├── infra/
│   ├── docker/               # Dockerfiles & init scripts
│   ├── temporal/             # Cấu hình Temporal local dev & namespaces (từ Phase 2)
│   ├── monitoring/           # Prometheus & Grafana configs (từ Phase 5–6)
│   └── scripts/              # Dev/DB/Verify scripts
├── docs/                     # Tài liệu kiến trúc & báo cáo từng phase
├── .github/workflows/        # CI pipeline (không auto-deploy production ban đầu)
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
├── pnpm-lock.yaml
├── docker-compose.yml
├── .node-version             # Pin Node.js 24 LTS
├── .env.example
└── tsconfig.base.json
```

**Quy tắc gói chia sẻ (`packages/*`):**
- Tuyệt đối không tạo một gói chung hỗn tạp chứa logic nghiệp vụ.
- Mọi phụ thuộc trong monorepo chỉ đi một chiều: `apps/*` -> `packages/*`. Các `packages/*` không được import ngược lại từ `apps/*`.

---

## 2. Cấu Trúc Backend NestJS 12 (`apps/server/src/modules/*`)

15 miền nghiệp vụ chính (cộng module gọn `preferences` cho Phase 1.2):
`identity-access`, `preferences`, `organization`, `departments`, `workforce`, `projects`, `tasks`, `approvals`, `workflows`, `ai-runtime`, `knowledge`, `files`, `integrations`, `usage-billing`, `notifications`, `audit`.

### Phân tầng Pragmatic Hexagonal cho module phức tạp
```text
modules/<domain>/
├── domain/          # Entities, Value Objects, Business Rules, Domain Events (0 phụ thuộc DB/HTTP)
├── application/     # Use Cases, Commands/Queries, Ports (Interfaces), Transaction Coordination
├── infrastructure/  # Drizzle Repositories, External/Storage/AI Adapters
├── presentation/    # NestJS Controllers, Zod Validation Pipes, Response Mappers
└── <domain>.module.ts
```
- **Chủ nghĩa thực dụng:** Các module CRUD đơn giản (VD: `preferences`) không bắt buộc tách thừa thãi nếu không có logic nghiệp vụ phức tạp, nhưng vẫn phải giữ ranh giới module công khai.
- **5 điều bị cấm & kiểm tra tự động (`eslint-plugin-boundaries` / `dependency-cruiser`):**
  1. Cấm circular dependencies giữa các module.
  2. Cấm module A truy cập trực tiếp repository/table nội bộ của module B (chỉ gọi qua Public Service/Port được export).
  3. Cấm đặt business rules trong Controllers.
  4. Cấm logic phụ thuộc Drizzle/SQL bên trong `domain/` entities.
  5. Cấm Frontend (`apps/web`) import bất kỳ AI Provider SDK nào.

---

## 3. Cấu Trúc Frontend Feature-Based (`apps/web/src`)

```text
apps/web/src/
├── app/          # Root shell, Providers (QueryClient, Theme), React Router 7 routes
├── features/     # Tính năng độc lập: auth, dashboard, departments, workforce, tasks,
│                 # virtual-hq (lazy-loaded Three.js/R3F + 2D Fallback), settings, audit
├── entities/     # Kiểu dữ liệu & query hooks theo thực thể (department, agent, task, project)
└── shared/       # API client (fetch + RFC 9457 parser), Zustand UI stores, SSE sync, utils
```

**Phân tách State rõ ràng:**
- **TanStack Query:** Server state (không copy bản ghi backend sang Zustand).
- **Zustand:** Ephemeral UI state (`uiMode`, inspector open, 3D camera, form drafts).
- **URL (React Router 7):** Navigation & shareable context (`departmentId`, `projectId`, `taskId`).
- **React Hook Form + Zod:** Form state & client validation dùng chung schema từ `@ch/contracts`.
- **Backend (`user_preferences`):** Tùy chọn bền vững (`theme`, `preferredInterface`, `defaultStartupMode`).

---

## 4. Quy Chuẩn Quản Trị Kỹ Thuật (Engineering Governance)

| Hạng mục | Quy chuẩn bắt buộc |
|---|---|
| **Naming & Folders** | Files/folders dùng `kebab-case` (`department.service.ts`); Classes/Components `PascalCase`; Functions/Vars `camelCase`; DB tables/columns `snake_case`; Env vars `SCREAMING_SNAKE_CASE`. |
| **TypeScript & ESM** | `strict: true`, `noUncheckedIndexedAccess: true`, **cấm `any`**, **cấm `ts-ignore`**, Native ESM (`"type": "module"`). |
| **Error Handling & Logging** | Backend chuẩn hóa qua Global Exception Filter trả **RFC 9457 Problem Details**; log qua **Pino** JSON kèm `correlationId`, redact 100% secrets/tokens. |
| **API Standards** | URI versioning (`/api/v1/*`), OpenAPI spec tự sinh, Zod validation tại biên presentation, phân trang/lọc/sắp xếp chuẩn. |
| **Database Migrations** | Drizzle Kit generate SQL migrations có kiểm soát trên Git (`pnpm db:generate`, `pnpm db:migrate`, `pnpm db:check`); cấm `push` ở production. |
| **Secrets & Env** | Validate bằng Zod tại `bootstrap` (fail-fast); không commit `.env`; Frontend chỉ nhận `VITE_PUBLIC_*` không nhạy cảm. |
| **Testing & Code Review** | PR chỉ được merge khi CI 9 bước xanh (lockfile, format, lint, typecheck, unit, integration, boundary check, build, security audit) và cập nhật ADR nếu đổi kiến trúc. |
