# 38. Báo Cáo Triển Khai Phase 1.5 — Transactional Outbox, Realtime SSE & Dual-Mode Synchronization

> **Dự án:** CH AI CORPORATION
> **Nhánh phát triển:** `feature/phase-1.5-realtime-dual-mode` (tạo từ `main` tại `7531ccc`, tag `phase-1.4-accepted`)
> **Ngày hoàn thành:** 2026-12-03
> **Trạng thái:** Hoàn thành triển khai & kiểm thử trên feature branch — chờ Chủ sở hữu review & nghiệm thu

---

## 1. Mục Tiêu & Phạm Vi Đã Hoàn Thành

Phase 1.5 hoàn thiện mảnh ghép cuối cùng của **Phase 1 — Platform Foundation**: nối liền hai chế độ **Mode A (`VIRTUAL_HQ`)** và **Mode B (`ENTERPRISE_WORKSPACE`)** bằng kênh đồng bộ thời gian thực tin cậy trên **PostgreSQL 18 + Valkey 9 + Authenticated NestJS SSE + React `RealtimeSyncClient`**, loại bỏ nhu cầu polling 30 giây vô điều kiện khi kênh SSE đang khỏe:

1. **Giải phóng & đóng nhánh Phase 1.4 sạch sẽ:**
   - Xác minh toàn bộ suite Phase 1.4 trên `fde5cf2`, hợp nhất `--no-ff` vào `main` (`7531ccc`), tạo & đẩy annotated tag `phase-1.4-accepted`, và mở nhánh `feature/phase-1.5-realtime-dual-mode`.
2. **Database Schema & Migration (`packages/database`):**
   - Bổ sung [outbox.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/database/src/schema/outbox.ts) định nghĩa bảng `organization_event_counters` và `outbox_events` (`uuidv7()` gốc PostgreSQL 18), xuất qua [schema/index.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/database/src/schema/index.ts).
   - Sinh và áp dụng migration [0003_phase_1_5_transactional_outbox.sql](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/database/migrations/0003_phase_1_5_transactional_outbox.sql) với 5 indexes gồm `uq_outbox_org_seq`, `uq_outbox_org_idempotency`, `idx_outbox_unpublished_poll`, `idx_outbox_replay_scope` và `idx_outbox_retention`.
3. **Biến Môi Trường & Contracts Dùng Chung:**
   - Mở rộng [env.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/config/src/env.ts) (`OUTBOX_RELAY_POLL_INTERVAL_MS=250`, `OUTBOX_RELAY_BATCH_SIZE=50`, `OUTBOX_RELAY_MAX_ATTEMPTS=8`, `OUTBOX_RELAY_LEASE_SECONDS=30`, `OUTBOX_RETENTION_HOURS=168`, `OUTBOX_CLEANUP_INTERVAL_SECONDS=3600`, `VALKEY_CHANNEL_PREFIX='ch_ai'`, `SSE_HEARTBEAT_INTERVAL_MS=20000`, `SSE_CURSOR_HMAC_SECRET`).
   - Tạo [events.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/contracts/src/events.ts) (xuất qua `@ch/contracts`) chuẩn hóa 21 `DomainEventType`, 7 `EventAggregateType`, 4 `EventVisibilityScope`, 4 `ConnectionStatus`, cùng `outboxPayloadSchema`, `realtimeEventDtoSchema`, `eventsSinceQuerySchema`, `eventsSinceResponseSchema`, `sseWakeupPayloadSchema` và `outboxOperationalMetricsSchema`.
4. **Module Outbox & Tích Hợp Giao Dịch Nguyên Tử 7 Miền (`apps/server`):**
   - Mở rộng [valkey.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/infrastructure/valkey/valkey.service.ts) hỗ trợ `publishOrgWakeup`, `subscribeOrgWakeups` (subscriber kết nối riêng với auto-reconnect), và theo dõi worker heartbeat (`recordWorkerHeartbeat`, `isWorkerHeartbeatAlive`, `clearWorkerHeartbeat`).
   - Triển khai `OutboxModule` (`@Global()`): [outbox-rules.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/outbox/domain/outbox-rules.ts), [outbox-writer.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/outbox/application/outbox-writer.service.ts), [outbox-relay.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/outbox/application/outbox-relay.service.ts) và [outbox-metrics.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/outbox/application/outbox-metrics.service.ts).
   - Ghi đồng thời sự kiện vào `outbox_events` trong **cùng transaction DB (`tx`)** tại cả 7 service: `organization.service.ts`, `departments.service.ts`, `workforce.service.ts`, `notifications.service.ts` (kèm `visibilityScope='USER'` và `targetUserId`), `projects.service.ts`, `tasks.service.ts` và `files.service.ts`.
5. **Tiến Trình Độc Lập Outbox Relay Worker:**
   - Triển khai [outbox-relay.worker.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/bootstrap/outbox-relay.worker.ts) (`OutboxRelayWorkerModule`, `OutboxRelayWorkerRunner`, chạy qua `pnpm dev:worker` / `pnpm --filter @ch/server worker:outbox`), hỗ trợ claim lô `FOR UPDATE SKIP LOCKED`, xử lý tín hiệu `SIGINT`/`SIGTERM`, ghi heartbeat Valkey và dọn dẹp theo `OUTBOX_RETENTION_HOURS`.
6. **Module Realtime SSE, Signed HMAC Cursors & Permission Filtering:**
   - Bổ sung `tokenExpiresAt` trên `AuthenticatedPrincipal` ở `identity-access` (`auth.decorators.ts`, `token.service.ts`, `auth.guards.ts`).
   - Triển khai `RealtimeModule`: [cursor.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/domain/cursor.service.ts), [realtime-visibility.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/application/realtime-visibility.service.ts), [realtime-hub.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/application/realtime-hub.service.ts), [events.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/application/events.service.ts) và [events.controller.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/presentation/events.controller.ts), gắn vào [app.module.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/bootstrap/app.module.ts).
7. **Frontend Realtime Client & Dual-Mode Synchronization (`apps/web`):**
   - Triển khai [sse-parser.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/sse-parser.ts), [invalidation-map.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/invalidation-map.ts), [realtime.store.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/realtime.store.ts), [realtime-sync-client.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/realtime-sync-client.ts) và [ConnectionStatusIndicator.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/ConnectionStatusIndicator.tsx).
   - Gắn `RealtimeSyncClient` và `<ConnectionStatusIndicator />` vào [AppShell.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/app/AppShell.tsx); thay polling 30s vô điều kiện bằng cơ chế SSE-first (chỉ poll dự phòng khi `status !== 'CONNECTED'`) tại [NotificationBell.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/features/notifications/NotificationBell.tsx) và [headquarters.queries.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/features/virtual-headquarters/api/headquarters.queries.ts).

---

## 2. Tuân Thủ Phạm Vi (Strict Scope Protection)

- **Tuyệt đối không đưa vào sớm trước Phase 2+:** Không cài đặt Temporal Server / `@temporalio/*`, Vercel AI SDK 7, Python Workers (`workers/python`), vector RAG embeddings/agent execution runtime, hoặc microservice/Kubernetes mới.
- **Tài liệu & Trạng thái trung thực:** Hệ thống chỉ đồng bộ các thay đổi dữ liệu kinh doanh thật phát sinh từ PostgreSQL 18 (`ORGANIZATION`, `DEPARTMENT`, `PROJECT`, `TASK`, `FILE`, `NOTIFICATION`, `AGENT` registry config); không phát sự kiện giả lập AI đang chạy hoặc chờ phê duyệt Temporal.
