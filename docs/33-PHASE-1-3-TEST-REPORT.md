# 33. Báo Cáo Kiểm Thử Tích Hợp & Chất Lượng Phase 1.3

> **Ngày kiểm thử:** 2026-12-03
> **Nhánh kiểm thử:** `feature/phase-1.3-enterprise-workspace`
> **Hạ tầng thật:** Docker `pgvector/pgvector:pg18` (`127.0.0.1:5435`) · Docker `valkey/valkey:9-alpine` (`127.0.0.1:6379`) · Node.js `v24.21.0` · Playwright Chromium

---

## 1. Tổng Hợp Kết Quả Cổng Chất Lượng Cuối Cùng

| Cổng kiểm tra | Lệnh thực thi | Kết quả | Chi tiết |
|---|---|---|---|
| Schema Check | `pnpm db:check` | **PASS** | `Everything's fine` (22 bảng, snapshot `0002` khớp 100%) |
| Database Migration | `pnpm db:migrate` | **PASS** | Idempotent trên `ch_ai_corp` đã nâng cấp từ Phase 1.2 và DB test trống (`ch_ai_corp_test`, `ch_ai_corp_test_p13`) |
| Lint & Boundaries | `pnpm lint` | **PASS** | `12/12` turbo tasks, `0` ESLint errors, ranh giới module hợp lệ |
| TypeScript Strict | `pnpm typecheck` | **PASS** | `12/12` turbo tasks (`tsc --noEmit`) |
| Production Build | `pnpm build` | **PASS** | `7/7` workspace packages build sạch |
| Bundle Scope Guard | Quét `apps/web/dist/assets/*.js` | **PASS** | `0` tham chiếu `Three.js` / `THREE.WebGLRenderer` / `temporalio` |
| Unit + Integration Tests | `pnpm test` | **PASS** | `10` test files · **`39/39` tests passed** (`0` failed, `0` skipped) |
| Playwright E2E | `pnpm --filter @ch/web test:e2e` | **PASS** | **`2/2` spec suites passed** (`16.7s`) trên Chromium thật |

---

## 2. Chi Tiết Kiểm Thử Theo Tầng

### 2.1 `@ch/config` & `@ch/database`
- `@ch/config` (`packages/config/tests/env.test.ts`): **`3/3` passed**.
- `@ch/database` (`packages/database/tests/database.test.ts`): **`2/2` passed**.

### 2.2 Backend Unit & Real PostgreSQL 18 / Valkey 9 Integration (`@ch/server`: `5` files, `25/25` passed)
1. `tests/local-storage.test.ts` (`3/3` passed): Local FS storage, chặn path traversal, MIME/size check.
2. `tests/health.test.ts` (`4/4` passed): `/health/live`, `/health/ready`, `/health`.
3. `tests/phase-1-3-rules.unit.test.ts` (`4/4` passed):
   - Tính tiến độ `DONE / non-cancelled tasks`.
   - Quy tắc chuyển trạng thái dự án & vai trò thành viên (`PROJECT_OWNER`..`PROJECT_VIEWER`).
   - State machine chuyển trạng thái task & chặn `DONE -> IN_PROGRESS` nếu không qua reopen.
   - Kiểm tra magic bytes cho PDF/PNG/text, chặn `.exe` và chữ ký `MZ` giả mạo `.pdf`, trả `PayloadTooLargeException` (`413`).
4. `tests/phase-1-2.integration.test.ts` (`9/9` passed — hồi quy đầy đủ Phase 1.2 trên DB `ch_ai_corp_test`).
5. `tests/phase-1-3.integration.test.ts` (`5/5` passed — kiểm thử HTTP thật qua NestJS 12 NodeAdapter trên DB riêng `ch_ai_corp_test_p13` + Valkey 9):
   - Dự án: Tạo mới, trùng mã `409`, cập nhật `v1 -> v2`, xung đột optimistic `409`, thêm/xóa thành viên nhân sự, chặn gán AI Agent UUID (`400`), lưu trữ mềm (`ARCHIVED`).
   - Tác vụ: Từ chối gán AI Agent (`400`), tạo task + subtask, chặn vòng lặp cha–con (`400`), chặn nhảy cóc `TODO -> DONE` (`400`), luồng `TODO -> IN_PROGRESS -> DONE`, chặn `DONE -> IN_PROGRESS` trực tiếp (`400`), mở lại qua `/reopen` kèm lý do (`200`), bình luận & chặn sửa bình luận của người khác (`403`).
   - Tệp đính kèm: Chặn tệp giả `.pdf` chứa `MZ` (`400`), upload & tải xuống khớp từng byte + SHA-256 + `X-Content-Type-Options: nosniff`, chặn tải từ nhân viên ngoài dự án (`403`) và người dùng khác tổ chức (`404`).
   - Thông báo, Phòng ban & Dashboard: Xác nhận `notifications` riêng tư (`404` nếu tài khoản khác đọc), thống kê tổng hợp `/departments/:id/overview` và `/dashboard/overview` khớp SQL thật, `activity_events` đầy đủ.
   - Ma trận bảo mật âm bản (Negative Security Matrix): `VIEWER` bị chặn `POST /projects` & `POST /tasks` (`403`), `EMPLOYEE` ngoài dự án bị chặn `403`, `DEPARTMENT_MANAGER` phòng ban B bị chặn `403` khi tác động vào phòng ban A, người dùng tổ chức `ORG-BETA` bị chặn `404` trên project/task của tổ chức chính.

### 2.3 Frontend Vitest + Testing Library (`@ch/web`: `3` files, `9/9` passed)
1. `tests/app-shell.test.tsx` (`2/2` passed).
2. `tests/phase-1-2.test.tsx` (`4/4` passed).
3. `tests/phase-1-3.test.tsx` (`3/3` passed): Executive Dashboard empty state thật + CTA, chuyển đổi Tasks List <-> Kanban Board, Notification Bell hiển thị unread badge và đánh dấu đã đọc.

### 2.4 Real Browser Playwright Chromium E2E (`2/2` specs passed)
1. `e2e/phase-1-2.spec.ts` (`passed`): Hồi quy đầy đủ Phase 1.1 & 1.2 (Health telemetry, Login, Organization Settings + cookie reload, Department CRUD, AI Workforce v1->v2, Dark Theme persistence, Audit Logs, Logout).
2. `e2e/phase-1-3.spec.ts` (`passed`, **Scenarios A–F**):
   - **Scenario A:** Đăng nhập Owner -> Tạo project `PRJ_E2E_01` gắn vào `Creative & Media` -> Chỉnh sửa tên -> Reload kiểm chứng dữ liệu bền vững -> Thêm nhân viên nhân sự.
   - **Scenario B:** Tạo task gán cho nhân viên -> Tạo subtask -> Chuyển trạng thái `BACKLOG -> TODO` -> Đăng bình luận -> Reload kiểm chứng.
   - **Scenario F:** Thử upload `bad.exe` bị từ chối với alert lỗi -> Upload `sop-deliverable.txt` thành công và tồn tại sau reload.
   - **Scenario C:** Mở Department Workspace (`Creative & Media`), duyệt tab `Projects` và `AI Workforce` (`CONFIGURED`, không trạng thái online giả).
   - **Scenario D:** Mở Executive Dashboard kiểm chứng `1 Total` project và `2 Total` tasks thật từ DB.
   - **Scenario E:** Đăng xuất Owner, đăng nhập nhân viên được giao việc -> mở Notification Bell có unread badge -> `Mark all read` -> badge ẩn sạch.
