# 19. Chiến Lược Kiểm Thử & Kỹ Thuật Chất Lượng (Testing & Quality Engineering)

> **Trạng thái tài liệu:** Architecture Rebaseline (Vitest + Testing Library + Playwright + Testcontainers + Temporal Testing + Dependency Boundaries)  
> **Tham chiếu liên quan:** [22-ACCEPTANCE-CRITERIA.md](./22-ACCEPTANCE-CRITERIA.md), [26-ENGINEERING-STRUCTURE.md](./26-ENGINEERING-STRUCTURE.md)

---

## 1. Bộ Công Cụ Kiểm Thử Chuẩn

| Tầng kiểm thử | Công cụ | Phạm vi |
|---|---|---|
| **Unit & Component** | **Vitest + React Testing Library** | Logic domain, Zod schemas (`@ch/contracts`), NestJS services, React forms/stores/UI states. |
| **Integration & DB** | **Vitest + Testcontainers (PostgreSQL 18 + Valkey 9)** | Drizzle queries, SQL migrations trên DB sạch, Auth refresh rotation & reuse detection, RBAC/ABAC, Outbox. |
| **API Contract** | **Vitest + NestJS NodeAdapter HTTP testing (`supertest` / `fetch`)** | Kiểm tra status codes, RFC 9457 error envelope, OpenAPI & Zod validation. |
| **Workflow & Multi-Agent *(Phase 2)*** | **Temporal TypeScript Testing (`@temporalio/testing` — `TestWorkflowEnvironment`) + Mock AI SDK 7 Provider** | Kiểm tra determinism, time-skipping approval timeout, Signals, cancellation, retry & idempotency. |
| **Architecture Boundaries** | **ESLint boundary rules / `dependency-cruiser`** | Cưỡng chế cấm circular dependencies, cấm cross-module repository access, cấm Frontend import SDK AI. |
| **E2E & Accessibility** | **Playwright + `axe-core`** | Đăng nhập, Dual-Mode sync (`TC-DUAL-01..03`), `TC-3D-01` (tắt WebGL), WCAG AA & `prefers-reduced-motion`. |

---

## 2. Pipeline CI Bắt Buộc (GitHub Actions)

Mọi Pull Request phải vượt qua đủ **9 bước cổng chất lượng**:
1. Cài đặt phụ thuộc khóa cứng phiên bản (`pnpm install --frozen-lockfile`).
2. Kiểm tra định dạng (`pnpm format:check` / Prettier).
3. Lint (`pnpm lint`).
4. Kiểm tra kiểu nghiêm ngặt (`pnpm typecheck`).
5. Kiểm thử đơn vị (`pnpm test:unit`).
6. Kiểm thử tích hợp (`pnpm test:integration` với Testcontainers).
7. Kiểm tra ranh giới kiến trúc (`pnpm test:boundaries`).
8. Kiểm chứng build production (`pnpm build` cho cả `apps/web` và `apps/server`).
9. Kiểm tra bảo mật & lỗ hổng phụ thuộc (`pnpm audit` / secret scan).

*(Không triển khai production tự động từ CI ở giai đoạn đầu.)*

---

## 3. Bộ Kịch Bản Kiểm Thử Trọng Yếu (Critical Scenarios)

- **Phase 1.1–1.2:** Clean DB migration + `pgvector` check, owner bootstrap, login/logout/refresh reuse detection, RBAC/ABAC chặn quyền, 8 phòng ban + Executive agents seed thật, không trạng thái chạy AI giả.
- **Phase 1.3:** Migration `0002` idempotent trên PG18, domain rules unit tests (`project-rules`, `task-rules`), kiểm thử tích hợp PostgreSQL 18 + Valkey 9 cho Projects/Members ABAC, Tasks & Human-only assignment, Comments, File upload/magic-bytes/cleanup, Department 6-Tab Workspace, Activity Feed, Private Notifications & Dashboard aggregates, Vitest UI tests và Playwright Chromium E2E Scenarios A–F (đồng thời giữ `Three.js` bundle = 0 KB).
- **Phase 1.4–1.5:** Dual-mode context sync (`TC-DUAL-01..03`), disable WebGL fallback (`TC-3D-01`), SSE reconnect + `/api/v1/events/since` catch-up, `axe-core` automated accessibility scan.
- **Phase 2+:** AI Provider outage fallback, Budget Guard cap, Workflow cancellation & signal approval, cross-department parent/child workflow (`TC-XDEPT-01`), cross-department knowledge pre-filter block (`TC-SEC-01`).
