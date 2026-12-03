# 31. Báo Cáo Kiểm Thử Tích Hợp & Nghiệm Thu Phase 1.1–1.2 (Gate 2 & Gate 3)

> **Ngày kiểm thử:** 2026-12-03
> **Môi trường kiểm thử thật:** Windows 11 · Node.js `v24` LTS · `pnpm 11.22.0` · Docker `pgvector/pgvector:pg18` (`127.0.0.1:5435`, DB `ch_ai_corp` & `ch_ai_corp_test`) · Docker `valkey/valkey:9-alpine` (`127.0.0.1:6379`)

---

## 1. Kết Quả Kiểm Thử Tự Động Toàn Monorepo

### 1.1 Lint, Typecheck & Build
| Kiểm tra | Phạm vi | Kết quả |
|---|---|---|
| `pnpm lint` (`eslint . && turbo run lint`) | Toàn bộ 7 packages (`12/12` tasks) | **PASS** (0 errors, 0 warnings) |
| `pnpm typecheck` (`turbo run typecheck`) | Toàn bộ 7 packages (`12/12` tasks) | **PASS** |
| `pnpm build` (`turbo run build`) | 7/7 packages (`@ch/web` Vite 8 + `@ch/server` TypeScript 6) | **PASS** |
| Bundle Scope Check (`apps/web/dist/assets/*.js`) | Kiểm tra không chứa `Three.js` / `THREE.WebGLRenderer` / `temporalio` | **PASS** |

### 1.2 Vitest Unit & Integration Tests (`pnpm test`)
Tổng cộng **7 test files · 27 tests PASSED · 0 failed · 0 skipped**:

1. **`@ch/config` (`packages/config/tests/env.test.ts`):** `3/3` passed.
2. **`@ch/database` (`packages/database/tests/database.test.ts`):** `2/2` passed.
3. **`@ch/server` (`apps/server/tests/`):** `16/16` passed:
   - `tests/local-storage.test.ts`: `3/3` passed (ghi/đọc tệp cục bộ, chặn path traversal, giới hạn MIME/dung lượng).
   - `tests/health.test.ts`: `4/4` passed (`/health/live`, `/health/ready`, `/health` với PostgreSQL + Valkey tách biệt).
   - `tests/phase-1-2.integration.test.ts`: `9/9` passed chạy thật trên **NestJS 12 NodeAdapter + PostgreSQL 18 (`ch_ai_corp_test`) + Valkey 9**:
     - Bootstrap `COMPANY_OWNER` bằng Argon2id (`$argon2id$`), seed 8 phòng ban + `EXEC-*` agents, từ chối bootstrap lặp lại.
     - Từ chối sai mật khẩu (`401`) và truy cập không token (`401`).
     - Đăng nhập cấp access token + `ch_refresh` HttpOnly cookie + `ch_csrf` cookie + `/auth/me`.
     - Xoay vòng refresh token với kiểm tra CSRF (`403` khi thiếu) và thu hồi toàn bộ token family khi phát hiện reuse (`401`).
     - Đọc/cập nhật `/organization` ghi nhận vào PostgreSQL & audit trail.
     - Liệt kê 8 phòng ban chuẩn theo tầng, chặn tầng 10 (`400`), tạo phòng ban thứ 9 (`201`), chặn trùng mã (`409`), cập nhật & deactivate (`isActive: false`).
     - Kiểm tra danh sách `EXEC-*` (`DRAFT | CONFIGURED | DISABLED`), tạo mới (`v1`), chặn trùng mã (`409`), cập nhật (`v2`), kích hoạt `CONFIGURED` (`v3`) và kiểm tra lịch sử 3 versions.
     - Kiểm tra RBAC (`VIEWER` bị chặn `403`), ranh giới phòng ban (`DEPARTMENT_MANAGER` bị chặn `403` ngoài scope), và cô lập đa tổ chức (`404` khi đọc tài nguyên tổ chức khác).
     - Lưu bền vững `/users/me/preferences`, truy vấn `/audit-logs`, kiểm tra `sanitizeAuditMetadata` ẩn bí mật (`[REDACTED]`), và thu hồi phiên khi `/auth/logout`.
4. **`@ch/web` (`apps/web/tests/`):** `6/6` passed:
   - `tests/app-shell.test.tsx`: `2/2` passed (System Status telemetry + toggle theme + honest offline error).
   - `tests/phase-1-2.test.tsx`: `4/4` passed (redirect `/login` & đăng nhập, quản lý & tạo phòng ban, hiển thị trung thực `DRAFT/CONFIGURED/DISABLED` không có trạng thái giả, hiển thị banner `403` trên Audit Logs).

### 1.3 Real Browser E2E Test (Playwright Chromium)
- **Tập lệnh:** `apps/web/e2e/phase-1-2.spec.ts` chạy qua `pnpm --filter @ch/web test:e2e`.
- **Cấu hình thực thi:** Headless Chromium 159 kết nối Vite preview (`http://127.0.0.1:4173`) -> NestJS API (`http://127.0.0.1:4000/api/v1`) -> PostgreSQL 18 (`ch_ai_corp_test`) + Valkey 9.
- **Kết quả:** **`1 passed` (`4.3s` test, `9.8s` tổng)** kiểm chứng toàn trình:
  1. Trang `/system-status` hiển thị `pgvector: enabled`.
  2. Điều hướng `/` chưa đăng nhập tự chuyển về `/login`.
  3. Đăng nhập chủ sở hữu bootstrap thành công -> vào Executive Overview hiển thị `8 Active`.
  4. Cập nhật `Organization Settings`, tải lại trang (`page.reload()`) kiểm chứng khôi phục phiên qua cookie & bền vững PostgreSQL.
  5. Tạo phòng ban mới `LEGAL_OPS_E2E` -> xem trang chi tiết phòng ban.
  6. Đăng ký AI agent `E2E_QA_BOT`, mở chi tiết (`v1`), cập nhật cấu hình kiểm chứng tăng lên `v2`.
  7. Đổi `Color Theme` sang `DARK` ở `/preferences`, tải lại trang kiểm chứng class `dark` vẫn giữ nguyên.
  8. Mở `/audit` kiểm chứng sự kiện `AUTH_LOGIN_SUCCESS`.
  9. Bấm `Sign Out` -> quay về `/login` và truy cập lại `/` bị chặn về `/login`.

---

## 2. Kết Luận Gate 2 & Gate 3
- **Gate 1 (Phase 1.1):** Đạt `19/19` tiêu chí DoD.
- **Gate 2 (Phase 1.2):** Đạt toàn bộ tiêu chí bảo mật, cơ sở dữ liệu, RBAC/ABAC, Registry AI và 9 màn hình Frontend kết nối dữ liệu thật.
- **Gate 3 (Final Integration Audit):** Không phát hiện rò rỉ bí mật, không có tính năng giả lập hay thư viện thuộc Phase 1.3–2+. Dự án đủ điều kiện dừng bàn giao cho Chủ sở hữu đánh giá trước khi phê duyệt Phase 1.3.
