# 39. Báo Cáo Kiểm Thử Toàn Trình Phase 1.5

> **Nhánh kiểm thử:** `feature/phase-1.5-realtime-dual-mode`
> **Hạ tầng thực tế sử dụng khi kiểm thử:** Docker PostgreSQL 18 (`pgvector/pgvector:pg18`) + Valkey 9 (`valkey/valkey:9-alpine`) + API Server (`@ch/server`) + Outbox Relay Worker (`worker:outbox`) + Vite Preview Production Build + Playwright Chromium + `@axe-core/playwright`

---

## 1. Tóm Tắt Các Lớp Kiểm Thử Đã Thực Hiện

| Lớp kiểm thử | Bộ test / Tệp | Phạm vi xác minh | Kết quả quan sát |
|---|---|---|---|
| Backend Unit (`@ch/server`) | [phase-1-5-outbox.unit.test.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/tests/phase-1-5-outbox.unit.test.ts) | `buildCompactOutboxPayload`, `validateVisibilityInvariant`, `computeRetryBackoffMs`, `classifyRelayError`, `sanitizeRelayErrorMessage` & HMAC cursor signing | `4/4` tests passed |
| Backend Multi-Instance Integration (PG18 + Valkey 9) | [phase-1-5-outbox.integration.test.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/tests/phase-1-5-outbox.integration.test.ts) + toàn bộ server suite | Transaction atomicity + rollback, row-locked sequence monotonicity, `OutboxRelayService` lease/skip-locked/retry/dead-letter/retention purge, **2 API instance (`appA`, `appB`) qua Valkey 9 Pub/Sub**, HMAC tampering/`403`/`410 STALE_CURSOR`, visibility filtering (`USER`, `DEPARTMENT`, `PROJECT`) + safe cursor advancement, session revocation SSE teardown, `/events/metrics` role guard | `9/9` files, `37/37` tests passed |
| Frontend Component Vitest (`@ch/web`) | [phase-1-5-realtime.test.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/tests/phase-1-5-realtime.test.tsx) + toàn bộ web suite | `createSseFrameParser` (comment heartbeat, multi-line `data:`, reconnect chunking), `RealtimeSyncClient` LRU dedup & query invalidation, xử lý `410 STALE_CURSOR` resync, `ConnectionStatusIndicator` (`Live`, `Reconnecting`, `Resyncing`, `Offline`) | `5/5` files, `17/17` tests passed |
| Playwright Chromium E2E Dual-Mode + Regression + WCAG 2.2 AA | `pnpm --filter @ch/web test:e2e` ([phase-1-2.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-2.spec.ts), [phase-1-3.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-3.spec.ts), [phase-1-3.wcag-a11y.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-3.wcag-a11y.spec.ts), [phase-1-4.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-4.spec.ts), [phase-1-5.spec.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/e2e/phase-1-5.spec.ts)) | Regressions Phase 1.2–1.4 + Kịch bản Dual-Mode Live Sync đa tab & đa user, Offline catch-up, `/events/stream` degraded resilience & `axe-core` WCAG 2.2 AA | `6/6` specs passed (`1.4m` trước cập nhật docs; cổng tĩnh + unit/integration chạy lại sau docs) |

---

## 2. Chi Tiết Kịch Bản E2E Phase 1.5 (`phase-1-5.spec.ts`)

Chạy trên stack thực gồm PostgreSQL 18, Valkey 9, NestJS API Server, Outbox Relay Worker (`worker:outbox`), Vite Preview production bundle và Chromium 3 browser contexts đồng thời:

1. **Multi-Tab & Multi-User Live Sync (`Mode A Virtual HQ <-> Mode B Enterprise Workspace <-> Employee Notification Bell`):**
   - **Tab 1 (Owner — Virtual HQ `/hq`):** Bật kết nối SSE `[data-testid="realtime-connection-indicator"]` trạng thái `Live`.
   - **Tab 2 (Owner — Workspace):** Tạo dự án và tạo task quá hạn (`overdue`, `IN_PROGRESS`) trong `DEPT-MARKETING`, đồng thời gán cho tài khoản `Employee` -> **không bấm Refresh thủ công**, Tab 1 tự chuyển trạng thái F7 Marketing sang `Attention` (`ATTENTION_REQUIRED`); sau đó chuyển task sang `DONE` -> Tab 1 tự gỡ `Attention`.
   - **Tab 3 (Employee — Workspace):** Nhận `NOTIFICATION_CREATED` real-time làm badge `NotificationBell` tăng tự động nhờ `OutboxWriter` phát scope `USER` (`targetUserId = Employee.id`).
   - **Department Rename Synchronization:** Cập nhật mô tả/tên phòng ban ở Workspace phản ánh tức thì sang Inspector của Virtual HQ mà không cần reload trang.
2. **Offline Disconnect & Catch-Up Replay Recovery (`setOffline`):**
   - Đặt context của Tab 1 sang chế độ offline (`setOffline(true)`), trong khi Tab 2 thực hiện thay đổi nghiệp vụ thật trong PostgreSQL 18.
   - Bật lại mạng (`setOffline(false)`): `RealtimeSyncClient` chuyển sang `Reconnecting` / `Resyncing`, gọi `GET /api/v1/events/since?cursor=...`, cập nhật lại state chuẩn xác và trở về `Live`.
3. **Stream Failure Degraded Mode Resilience:**
   - Chặn route `**/api/v1/events/stream` bằng HTTP `503` -> chỉ báo chuyển trạng thái kết nối xuống `Reconnecting`/`Offline`, giao diện Workspace và Virtual HQ vẫn thao tác CRUD và fallback polling bình thường không crash (`0` uncaught `pageerror`).
4. **Accessibility (`@axe-core/playwright`):**
   - Kiểm tra nhãn trạng thái `ConnectionStatusIndicator` (`Live`, `Reconnecting`, `Resyncing`, `Offline`) và toàn trang hậu đồng bộ đạt `0` lỗi Critical/Serious trên WCAG 2.2 AA (`AXE_FINDINGS_JSON=[]` cho Phase 1.3 và `HQ_AXE_FINDINGS_JSON:[]` cho Phase 1.4).

---

## 3. Đánh Giá Trung Thực & Phạm Vi Giới Hạn

- Kịch bản kiểm thử tự động `axe-core` không thay thế hoàn toàn đánh giá thủ công bằng thiết bị đọc màn hình vật lý.
- Đợt chạy Playwright Chromium E2E (`6/6` passed trong `1.4m`) được thực hiện trên bộ mã nguồn & kiểm thử hoàn chỉnh cuối cùng; sau đó chỉ bổ sung tài liệu Markdown (`README`, `PROJECT-STATUS`, `IMPLEMENTATION-BACKLOG`, `docs/*`) và chạy lại toàn bộ cổng `db:check`, `db:migrate`, `lint`, `typecheck`, `build` và `test`.
