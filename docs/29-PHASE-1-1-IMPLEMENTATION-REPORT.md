# 29. Báo Cáo Triển Khai Phase 1.1 — Project Infrastructure & Database Foundation

> **Ngày nghiệm thu Gate 1:** 2026-12-03
> **Trạng thái:** **PASSED (19/19 Definition of Done)**
> **Commits liên quan:** `cd6a047`, `2eda52c`, `976217b`

---

## 1. Tính Năng Đã Triển Khai (Implemented Features)

- **Monorepo `pnpm` (`11.22.0`) + `Turborepo` (`2.11.13`) trên `Node.js` `24.21.0` LTS & `TypeScript` `6.0.3`:**
  - Tổ chức chặt chẽ: `apps/web`, `apps/server`, `packages/config`, `packages/contracts`, `packages/observability`, `packages/database`, `packages/ui`, `workers/python/README.md`, `infra/`.
- **Backend Foundation (`@ch/server` — `NestJS 12.6.3` + `NodeAdapter`):**
  - Zod fail-fast environment validation (`EnvService`), Global RFC 9457 `ProblemDetailsFilter`, `CorrelationIdMiddleware` (`x-correlation-id`), `ResponseEnvelopeInterceptor`, Helmet security headers, Cookie Parser, CORS, Pino structured logging (kèm redact secrets), OpenAPI (`/api/docs`), API URI versioning (`/api/v1`).
  - `ObjectStoragePort` & `LocalFilesystemStorageAdapter`: lưu trữ ngoài thư mục source, chặn directory traversal, kiểm tra MIME/size/SHA-256, không mở public URL.
  - Endpoints sức khỏe: `GET /api/v1/health/live`, `GET /api/v1/health/ready` (bắt buộc kiểm tra PostgreSQL + `pgvector`; trả `503` khi DB tắt; báo trạng thái Valkey độc lập), `GET /api/v1/health`.
- **Database & Cache Foundation:**
  - `docker-compose.yml`: `pgvector/pgvector:pg18` (`pgvector 0.8.7`, PostgreSQL 18 hỗ trợ `uuidv7()` gốc) và `valkey/valkey:9-alpine`, named volumes, mạng nội bộ `ch_ai_internal`, bind localhost-only.
  - `@ch/database`: Drizzle ORM `0.45.4` + Drizzle Kit `0.31.11` + migration SQL kiểm soát phiên bản `0000_enable_pgvector.sql`.
- **Frontend Foundation (`@ch/web` — `React 19.3.1` + `Vite 8.4.1` + `Tailwind CSS 4.3.5`):**
  - `AppShell` doanh nghiệp (Light/Dark/System theme toggle, responsive sidebar + mobile drawer, placeholder trung thực cho các module Phase 1.2+) và trang `SystemStatusPage` đọc `/api/v1/health` thật qua TanStack Query.
- **Chất lượng & CI:** `eslint.config.mjs` (kèm `eslint-plugin-boundaries` cưỡng chế phụ thuộc giữa các gói), `.prettierrc`, `.github/workflows/ci.yml`.

---

## 2. Tệp Thay Đổi & Migration

- **Tệp mới/cập nhật chính:** toàn bộ cấu trúc monorepo (`apps/server`, `apps/web`, `packages/*`, `docker-compose.yml`, `.github/workflows/ci.yml`, `README.md`).
- **Database Migration đã chạy:** `packages/database/migrations/0000_enable_pgvector.sql` (`CREATE EXTENSION IF NOT EXISTS vector;`).

---

## 3. API Endpoints Phase 1.1

| Method | Endpoint | Kết quả kiểm chứng |
|---|---|---|
| `GET` | `/api/v1/health/live` | `200 OK` (`{"status":"alive"}`) |
| `GET` | `/api/v1/health/ready` | `503 ServiceUnavailable` khi DB tắt; `200 OK` (`databaseReady: true, pgvectorEnabled: true, valkeyStatus: "up", storageReady: true`) khi DB & Valkey chạy |
| `GET` | `/api/v1/health` | `200 OK` (`status: "ok"` hoặc `"degraded"`/`"error"` phản ánh đúng trạng thái thực) |
| `GET` | `/api/docs-json` | `200 OK` (`OpenAPI` spec hợp lệ) |

---

## 4. Kiểm Thử Đã Chạy & Kết Quả Thực Tế

- `pnpm build`: **7/7 packages PASSED** (bao gồm `vite build`).
- `pnpm lint`: **12/12 tasks PASSED** (`eslint .` + `boundaries/dependencies` 0 errors, 0 warnings).
- `pnpm typecheck`: **12/12 tasks PASSED**.
- `pnpm test`: **9/9 tasks PASSED** (`14` tests: `@ch/config` 3, `@ch/database` 2, `@ch/server` 7, `@ch/web` 2).
- `pnpm db:check`: Passed (`Everything's fine`).
- `pnpm db:migrate` trên DB trống + chạy lại lần 2 (idempotency): **PASSED** (`vector 0.8.7`, `uuidv7()` xác minh trực tiếp trên `ch_ai_postgres_18`).
- Restart container `docker compose restart postgres`: dữ liệu `drizzle.__drizzle_migrations` và extension `vector 0.8.7` **bền vững 100%**.
- Live `node apps/server/dist/main.js` HTTP smoke test: **PASSED**.

---

## 5. Giới Hạn & Hạng Mục Hoãn Theo Phạm Vi

- Trên môi trường local hiện tại có container của dự án khác đang dùng cổng `5432`, nên file `.env` cục bộ (gitignored) ánh xạ `POSTGRES_PORT=5435` cho `ch_ai_postgres_18`; `.env.example` vẫn giữ chuẩn mặc định `5432`.
- Toàn bộ bảng nghiệp vụ (`users`, `organizations`, `departments`, `agent_profiles`, ...) và nghiệp vụ Phase 1.2 được hoãn đúng phạm vi sang **Phase 1.2**.

---

## 6. Danh Sách Kiểm Tra Nghiệm Thu (19/19 Phase 1.1 DoD)

1. [x] Clean checkout cài đặt được dependency (`pnpm install --frozen-lockfile` / `pnpm-lock.yaml`).
2. [x] `pnpm` workspace resolution hoạt động.
3. [x] Frontend khởi động/build thành công.
4. [x] Backend (`NestJS 12 NodeAdapter`) khởi động thành công.
5. [x] PostgreSQL 18 (`pgvector/pgvector:pg18`) khởi động `healthy`.
6. [x] Extension `pgvector` (`0.8.7`) được kích hoạt qua migration.
7. [x] Valkey 9 (`valkey/valkey:9-alpine`) khởi động `healthy` (`PING -> PONG`).
8. [x] `LocalFilesystemStorageAdapter` hoạt động & chặn path traversal.
9. [x] Các endpoint health trả về kết quả chính xác cả khi DB tắt và khi DB bật.
10. [x] Migration chạy thành công trên database trống.
11. [x] Migration chạy lại lần 2 an toàn (idempotent).
12. [x] Dữ liệu PostgreSQL bền vững sau khi restart container.
13. [x] Environment validation (`Zod`) fail-fast hoạt động.
14. [x] Không commit bí mật/credentials lên Git.
15. [x] `pnpm lint` (kèm dependency boundaries) pass.
16. [x] `pnpm typecheck` pass.
17. [x] `pnpm test` pass.
18. [x] Production builds (`apps/web`, `apps/server`) thành công.
19. [x] Hướng dẫn cài đặt trong `README.md` đã được xác minh thực tế.
