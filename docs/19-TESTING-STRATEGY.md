# 19. Chiến Lược Kiểm Thử & Kỹ Thuật Chất Lượng (Testing & Quality Engineering)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (Vitest + Testing Library + Playwright + `@axe-core/playwright` + PG18/Valkey 9 + Multi-Instance SSE + Dependency Boundaries)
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
- **Phase 1.3:** Migration `0002` idempotent trên PG18, domain rules unit tests (`project-rules`, `task-rules`), kiểm thử tích hợp PostgreSQL 18 + Valkey 9 cho Projects/Members ABAC, Tasks & Human-only assignment, Comments, File upload/magic-bytes/cleanup, Department 6-Tab Workspace, Activity Feed, Private Notifications & Dashboard aggregates, Vitest UI tests và Playwright Chromium E2E Scenarios A–F kèm `axe-core` WCAG 2.2 AA (`0` lỗi Critical/Serious, `Three.js` bundle = 0 KB).
- **Phase 1.4:** `headquarters-rules` unit tests, PostgreSQL 18 + Valkey 9 integration cho `/api/v1/headquarters/*` (đo org/dept isolation, B1 telemetry admin-only), Web Vitest component tests (`HeadquartersPage`, `FloorNavigation`, `DepartmentInspector`, `BuildingFallback2D`, `ModeSwitcher`, `defaultStartupMode`), và Playwright Chromium E2E Scenarios A–H (lazy chunk verification, thực đo `174` draw calls / `6356` tris trên WebGL 2, operational status transitions, WebGL failure fallback simulation, Light/Dark/`prefers-reduced-motion`/Mobile `390x844` `axe-core` `0` violations).
- **Phase 1.5:** Outbox rules & visibility invariants unit tests (`phase-1-5-outbox.unit.test.ts` — `4/4` pass), kiểm thử tích hợp đa tiến trình trên PostgreSQL 18 + Valkey 9 với 2 NestJS HTTP instance (`appA`, `appB`) + `OutboxRelayService` + HMAC cursor tampering/cross-org/stale `410` + permission scope filtering + session revocation SSE close (`phase-1-5-outbox.integration.test.ts` — `3/3` pass), Web Vitest `RealtimeSyncClient`/LRU dedup/`410` resync/`ConnectionStatusIndicator` (`phase-1-5-realtime.test.tsx` — `4/4` pass), và Playwright Chromium Dual-Mode E2E (`phase-1-5.spec.ts` + toàn bộ regression `6/6` specs pass gồm 3 browser contexts đồng bộ live Virtual HQ <-> Workspace <-> Employee Notification Bell, `setOffline` catch-up, `/events/stream` degraded resilience & `axe-core` WCAG 2.2 AA). Xem chi tiết tại [39-PHASE-1-5-TEST-REPORT.md](./39-PHASE-1-5-TEST-REPORT.md).
- **Phase 2+:** AI Provider outage fallback, Budget Guard cap, Workflow cancellation & signal approval, cross-department parent/child workflow (`TC-XDEPT-01`), cross-department knowledge pre-filter block (`TC-SEC-01`).
