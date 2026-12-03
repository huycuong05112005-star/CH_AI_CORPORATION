# 30. Báo Cáo Triển Khai Phase 1.2 — Auth, Organization, Departments & AI Workforce Registry

> **Ngày hoàn thành:** 2026-12-03
> **Giai đoạn:** `Phase 1.2` (Gate 2)
> **Trạng thái:** **PASSED — Tất cả tiêu chí Gate 2 đạt kiểm chứng**
> **Tham chiếu:** [29-PHASE-1-1-IMPLEMENTATION-REPORT.md](./29-PHASE-1-1-IMPLEMENTATION-REPORT.md), [31-PHASE-1-INTEGRATION-TEST-REPORT.md](./31-PHASE-1-INTEGRATION-TEST-REPORT.md)

---

## 1. Phạm Vi Đã Triển Khai Đúng Rebaseline

### 1.1 Cơ Sở Dữ Liệu PostgreSQL 18 (`packages/database`)
- Khởi tạo schema Drizzle ORM trong `packages/database/src/schema/` (`organization.ts`, `auth.ts`, `workforce.ts`, `audit.ts`) sử dụng `uuidv7()` gốc của PostgreSQL 18 cho 13 bảng cốt lõi:
  - `organizations`, `departments`, `department_members`
  - `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `user_preferences`
  - `agent_profiles`, `agent_versions`
  - `audit_logs`
- Sinh và áp dụng migration `packages/database/migrations/0001_phase_1_2_core_org_auth_registry.sql` qua `pnpm db:check` và `pnpm db:migrate`.
- Tạo idempotent seed `seedCorporateBaseline(db)` trong `packages/database/src/seed.ts`:
  - Tổ chức mặc định `CH-AI-CORP` (`CH AI CORPORATION`).
  - 16 permission codes & 5 vai trò hệ thống (`COMPANY_OWNER`, `ORGANIZATION_ADMIN`, `DEPARTMENT_MANAGER`, `EMPLOYEE`, `VIEWER`).
  - 8 phòng ban khởi đầu theo tầng HQ (`DEPT-CREATIVE` F8, `DEPT-MARKETING` F7, `DEPT-IT` F6, `DEPT-EDUCATION` F5, `DEPT-LOGISTICS` F4, `DEPT-BUSINESS` F3, `DEPT-RESEARCH` F2, `DEPT-CS` F1; giữ Floor 9 trống dự phòng và Floor 10 cho Executive).
  - Hồ sơ AI Workforce Executive (`EXEC-*`) và quản lý/chuyên gia cơ sở với trạng thái cấu hình trung thực `CONFIGURED` / `DRAFT` / `DISABLED`.

### 1.2 Contracts & Validation (`packages/contracts`)
- Mở rộng Zod contracts dùng chung giữa Backend và Frontend (`auth.ts`, `organization.ts`, `workforce.ts`, `audit.ts`, `common.ts`) kèm `PaginationMeta`.

### 1.3 Backend NestJS 12 (`apps/server`)
- **`owner:bootstrap` (`src/bootstrap/owner-bootstrap.ts`):** CLI tạo tài khoản `COMPANY_OWNER` duy nhất bằng **Argon2id**, kích hoạt baseline seed, từ chối bootstrap lặp lại và ghi `OWNER_BOOTSTRAPPED` vào `audit_logs` không rò rỉ mật khẩu.
- **`identity-access`:**
  - `PasswordService` (Argon2id), `TokenService` (`jose` HS256 JWT access token + SHA-256 hashed refresh token lưu trong `user_sessions`), `AuthRateLimiterService` (dùng Valkey 9 `ratelimit:auth:*` kèm fallback cục bộ), `AuthorizationService` (RBAC + `departmentScopes`).
  - Rotating Refresh Token trong HttpOnly cookie `ch_refresh` (Path `/api/v1/auth`) + `ch_csrf` double-submit cookie & `OriginCsrfGuard` + **Reuse Detection** (phát hiện dùng lại token đã xoay vòng sẽ thu hồi toàn bộ `tokenFamilyId`).
  - Controllers: `/api/v1/auth/{login,refresh,logout,me}` và `/api/v1/users` (`GET`, `GET :id`, `PATCH :id`).
- **`organization`:** `GET / PATCH /api/v1/organization`.
- **`departments`:** `GET / POST / PATCH /api/v1/departments` và `POST /api/v1/departments/:id/deactivate` (áp dụng quy tắc tầng `assertValidDepartmentFloor`: cấm gán Floor 10 cho phòng ban chuẩn, chặn trùng `code` trả HTTP `409`).
- **`workforce`:** `GET / POST / PATCH /api/v1/agents` và `POST /api/v1/agents/:id/{activate,deactivate}`, tự động tạo bản ghi bất biến trong `agent_versions` khi tạo mới, cập nhật cấu hình hoặc đổi trạng thái (`DRAFT | CONFIGURED | DISABLED` — tuyệt đối không có `ONLINE` / `WORKING` / `BUSY`).
- **`preferences`:** `GET / PATCH /api/v1/users/me/preferences`.
- **`audit`:** `GET /api/v1/audit-logs` + `sanitizeAuditMetadata()` tự động thay thế các trường nhạy cảm (`password`, `secret`, `token`, `cookie`, `authorization`, `apiKey`, `credential`, `hash`) bằng `[REDACTED]`.

### 1.4 Frontend React 19.3 + Vite 8 (`apps/web`)
- Xác thực `auth-store.ts` (lưu `accessToken` trong RAM Zustand, tuyệt đối không lưu `localStorage`), tự động refresh silent khi `401` hoặc tải lại trang khi có cookie phiên qua `hydrateAuthSession()`.
- Đầy đủ 9 trang quản trị thực tế kết nối API thật + `SystemStatusPage`:
  1. `/login` (`LoginPage`)
  2. `/` (`ExecutiveDashboardPage` — số liệu đếm thật từ API, ghi nhận rõ chưa có Execution Telemetry của Phase 1.3+)
  3. `/organization` (`OrganizationSettingsPage`)
  4. `/departments` (`DepartmentManagementPage`)
  5. `/departments/:id` (`DepartmentDetailsPage`)
  6. `/workforce` (`WorkforceRegistryPage`)
  7. `/workforce/:id` (`AgentDetailsPage` kèm Configuration Version History)
  8. `/preferences` (`UserPreferencesPage` đồng bộ Theme/Sidebar ngay tức thì)
  9. `/audit` (`AuditLogsPage` kèm tìm kiếm & lọc phân trang)

---

## 2. Xác Nhận Không Vi Phạm Ranh Giới Giai Đoạn
- Không cài đặt `@temporalio/*`, Vercel AI SDK (`ai`), `three`, `@react-three/*` hay Python Workers trong mã nguồn Phase 1.1–1.2.
- Kiểm tra production bundle `apps/web/dist/assets/*.js`: `0` tham chiếu Three.js / WebGL / Temporal.
- Toàn bộ chức năng Phase 1.3 (`Tasks & Projects`), Phase 1.4 (`Virtual HQ 3D`), Phase 1.5 (`Notifications / SSE`) giữ nguyên trạng thái vô hiệu hóa kèm nhãn giai đoạn trung thực trên giao diện.
