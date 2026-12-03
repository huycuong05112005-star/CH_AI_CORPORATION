# 36. Báo Cáo Kiểm Thử Toàn Trình Phase 1.4

> **Nhánh kiểm thử:** `feature/phase-1.4-virtual-headquarters`
> **Hạ tầng thực tế sử dụng khi kiểm thử:** Docker PostgreSQL 18 (`pgvector/pgvector:pg18`) + Valkey 9 (`valkey/valkey:9-alpine`) + Vite Preview Production Build + Playwright Chromium + `@axe-core/playwright`

---

## 1. Tóm Tắt Các Hạng Mục Đã Kiểm Chứng

| Lớp kiểm thử | Bộ test / Lệnh | Phạm vi xác minh | Kết quả quan sát |
|---|---|---|---|
| Database Schema & Migrations | `pnpm db:check` & `pnpm db:migrate` | Kiểm tra & áp dụng SQL migrations trên PG18 + `pgvector` | Thành công (exit `0`) |
| Static Analysis & Types | `pnpm lint` & `pnpm typecheck` | ESLint boundary rules + TypeScript `strict` toàn monorepo | Thành công (`12/12` turbo tasks) |
| Production Bundle & Chunking | `pnpm build` | Build toàn bộ 7 workspace packages và kiểm tra entry vs lazy chunks | Thành công (`index-*.js`: `has3D=False`, `VirtualHQCanvas-*.js`: `has3D=True`) |
| Backend Unit & Integration (PG18 + Valkey 9) | [phase-1-4-headquarters.unit.test.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/tests/phase-1-4-headquarters.unit.test.ts) & [phase-1-4-headquarters.integration.test.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/tests/phase-1-4-headquarters.integration.test.ts) | `deriveDepartmentOperationalStatus`, `buildHeadquartersFloorStack`, `/headquarters/overview`, `/floors/:n`, `/departments/:id/summary`, phân quyền org/dept/B1 | `2/2` files, `5/5` passed |
| Frontend Component Vitest | [phase-1-4-headquarters.test.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/tests/phase-1-4-headquarters.test.tsx) + toàn bộ `@ch/web` suite | Loading/Error banner, 2D fallback tự động khi không có WebGL, phím mũi tên `FloorNavigation`, Inspector + `Escape`, `ModeSwitcher` & `defaultStartupMode=VIRTUAL_HQ`, Refresh | `4/4` files, `13/13` passed |
| Playwright Chromium E2E + Regression + Axe WCAG 2.2 AA | `pnpm --filter @ch/web test:e2e` ([phase-1-2.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-2.spec.ts), [phase-1-3.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-3.spec.ts), [phase-1-3.wcag-a11y.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-3.wcag-a11y.spec.ts), [phase-1-4.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-4.spec.ts)) | Regressions Phase 1.2–1.3 + Scenarios A–H Phase 1.4 + Light/Dark/ReducedMotion/Mobile + WebGL null simulation | `5/5` passed (`1.0m`), `AXE_FINDINGS_JSON=[]`, `HQ_AXE_FINDINGS_JSON=[]` |

---

## 2. Chi Tiết Kết Quả Đo Thực Tế Trong Playwright Chromium (Scenarios A–H)

- **Scenario A (Building Overview):** Xác nhận hiển thị đủ `F10 Executive Management`, `F9` (tự động ánh xạ `Legal Ops E2E` khi tạo phòng ban thứ 9 trong DB E2E, hoặc `Reserved Future Floor` khi chưa sử dụng), `F8–F1` 8 phòng ban và `B1 Infrastructure Center` theo số liệu PostgreSQL 18 thật.
- **Scenario B (Department Interaction):** Chọn `F7` (`Marketing`), mở `Department Inspector` hiển thị `F7 · DEPT-MARKETING`, `AI Workforce Registry (2/2 configured)` (`Marketing Director Agent`, `SEO Strategist Agent`), mở thẳng `Department Workspace` (`/departments/:id`).
- **Scenario C (Dual-Mode Sync & Startup Mode):** Chuyển `Workspace -> Virtual HQ` giữ `departmentId` trong URL & Inspector; chuyển `Virtual HQ -> Workspace` quay lại đúng trang phòng ban; bật `Default Startup Mode = VIRTUAL_HQ` khiến tải `/` tự mở `/hq` và khôi phục lại sạch sẽ.
- **Scenario D (Permission Isolation):** Tài khoản `E2E Employee` xem `B1` chỉ thấy thông báo `"Detailed infrastructure telemetry is restricted to Company Owner and Organization Administrators."`, không rò rỉ dữ liệu nội bộ; truy cập phòng ban ngoài scope ở Integration Test bị trả HTTP `403`.
- **Scenario E (Operational Status Reflection):** Tạo dự án `PRJ_HQ_MKT_01` + task quá hạn `2025-01-15` chuyển sang `IN_PROGRESS` -> F7 Marketing đổi trạng thái sang `Attention` (`ATTENTION_REQUIRED`); chuyển task sang `DONE` và bấm `Refresh` -> nhãn `Attention` biến mất đúng thực tế.
- **Scenario F (Accessibility):** Điều hướng phím `ArrowDown` + `Enter` trên `FloorNavigation`, nhấn `Escape` đóng Inspector thành công; `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) ghi nhận `0` lỗi Critical/Serious trên Light Mode, Dark Mode, Reduced Motion (`2D Fallback`) và Mobile Viewport (`390x844`). *Lưu ý: kiểm thử tự động `axe-core` không thay thế hoàn toàn đánh giá thủ công với trình đọc màn hình vật lý.*
- **Scenario G (WebGL Failure Simulation):** Hook `HTMLCanvasElement.prototype.getContext` trả `null` cho `webgl2`/`webgl` -> kích hoạt ngay `[data-testid="hq-2d-fallback"]` với `0` `pageerror`, chọn phòng ban và nhảy Workspace bình thường.
- **Scenario H (Performance & Bundle Telemetry thực đo):**
  - Workspace entry chunk `index` tải **0** chunk `HeadquartersPage` hay `VirtualHQCanvas`.
  - Khi mở `/hq`, trình duyệt tải động `HeadquartersPage` (`32.03 kB` / gzip `7.69 kB`) và `VirtualHQCanvas` (`960.68 kB` / gzip `252.55 kB`).
  - WebGL 2 khởi tạo hoàn chỉnh trong **`765 ms`** (`hqReadyMs`), thông số thực đo trên toolbar Chromium: **`174 calls · 6356 tris`**, thoát khỏi `/hq` không phát sinh lỗi `pageerror`.

*(Ghi chú: Cần chạy lại toàn bộ cổng `pnpm db:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test` sau lần cập nhật tài liệu cuối cùng trước khi hoàn tất bàn giao.)*
