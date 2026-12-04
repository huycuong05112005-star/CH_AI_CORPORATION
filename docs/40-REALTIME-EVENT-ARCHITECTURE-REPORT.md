# 40. Báo Cáo Kiến Trúc Sự Kiện Thời Gian Thực (Phase 1.5 Realtime Event Architecture)

> **Tài liệu kỹ thuật chuyên sâu cho Phase 1.5:** Mô tả chính xác kiến trúc `Transactional Outbox -> Outbox Relay Worker -> Valkey 9 Pub/Sub -> Authenticated NestJS SSE -> React RealtimeSyncClient` đã triển khai trong mã nguồn thực tế.

---

## 1. Pipeline End-to-End & Bảo Toàn Nguyên Tử (Atomicity)

```text
[1] Service Mutation (organization/departments/workforce/projects/tasks/files/notifications)
      │  db.transaction(tx)
      ├──▶ Update Domain Tables (PostgreSQL 18)
      └──▶ OutboxWriter.record(tx, ...)
             ├── INSERT ... ON CONFLICT DO NOTHING vào organization_event_counters
             ├── UPDATE organization_event_counters SET last_sequence = last_sequence + 1 RETURNING last_sequence
             ├── SELECT uuidv7() AS id
             └── INSERT INTO outbox_events (..., organization_sequence, idempotency_key)
      │  COMMIT (cả nghiệp vụ + sự kiện cùng thành công hoặc cùng rollback)
      ▼
[2] OutboxRelayWorkerRunner (apps/server/src/bootstrap/outbox-relay.worker.ts)
      ├── OutboxRelayService.claimPendingBatch() — SELECT ... FOR UPDATE SKIP LOCKED + UPDATE locked_by/lease_expires_at
      ├── ValkeyService.publishOrgWakeup(organizationId, wakeupPayload) -> Channel ${prefix}:${env}:realtime:org:${orgId}
      └── OutboxRelayService.markPublished() hoặc scheduleRetry() / deadLetteredAt (sau maxAttempts=8)
      │
      ▼ (Valkey 9 Pub/Sub Ephemeral Wakeup — mọi API instance đang subscribe)
[3] RealtimeHubService & EventsService (apps/server/src/modules/realtime/)
      ├── Đăng ký kết nối vào Hub trước -> Drain catch-up từ PostgreSQL (race-free)
      ├── RealtimeVisibilityService.canViewEvent(principal, row)
      └── Ghi khung SSE id: <signed_cursor> + event: wakeup / domain_event + data: <SseWakeupPayloadDto>
      │
      ▼ (fetch() Streaming với Authorization: Bearer — KHÔNG dùng EventSource query token)
[4] RealtimeSyncClient (apps/web/src/shared/realtime/realtime-sync-client.ts)
      ├── Lưu seenKeys LRU (tối đa 500 keys) chống xử lý trùng
      ├── invalidateQueriesForEvent(queryClient, wakeup) -> cập nhật đồng bộ Mode A (/hq) & Mode B (Workspace)
      ├── Reconnect: gửi Last-Event-ID hoặc gọi GET /api/v1/events/since?cursor=...
      └── Nếu HTTP 410 STALE_CURSOR -> reset cursor & gọi invalidateAllWorkspaceAndHqQueries()
```

---

## 2. Thiết Kế Schema Outbox & Cấp Phát Sequence Đơn Điệu

- **Bảng [outbox.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/database/src/schema/outbox.ts) (Migration `0003`):**
  - `organization_event_counters`: `(organization_id PK, last_sequence BIGINT NOT NULL DEFAULT 0, updated_at)`. Mỗi tổ chức chỉ khóa một hàng đếm duy nhất khi commit, tránh sai lệch thứ tự đa giao dịch đồng thời so với `timestamp` thuần túy hoặc PostgreSQL `SERIAL` không gắn `organization_id`.
  - `outbox_events`: Khóa chính `id UUID DEFAULT uuidv7()`, `organization_id`, `organization_sequence`, `event_type`, `event_schema_version`, `aggregate_type`, `aggregate_id`, `aggregate_version`, `actor_user_id`, `department_id`, `project_id`, `visibility_scope`, `target_user_id`, `payload (JSONB compact)`, `idempotency_key`, `occurred_at`, `available_at`, `attempts`, `locked_by`, `lease_expires_at`, `published_at`, `last_error`, `dead_lettered_at`.
  - **5 Indexes chuẩn hóa:** `uq_outbox_org_seq` `(organization_id, organization_sequence)`, `uq_outbox_org_idempotency` `(organization_id, idempotency_key)`, `idx_outbox_unpublished_poll`, `idx_outbox_replay_scope`, và `idx_outbox_retention`.
- **21 `DomainEventType` trong [events.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/packages/contracts/src/events.ts):**
  `ORGANIZATION_UPDATED`, `DEPARTMENT_CREATED`, `DEPARTMENT_UPDATED`, `DEPARTMENT_DEACTIVATED`, `PROJECT_CREATED`, `PROJECT_UPDATED`, `PROJECT_ARCHIVED`, `PROJECT_MEMBER_ADDED`, `PROJECT_MEMBER_REMOVED`, `TASK_CREATED`, `TASK_UPDATED`, `TASK_ASSIGNED`, `TASK_STATUS_CHANGED`, `TASK_COMPLETED`, `TASK_REOPENED`, `TASK_COMMENT_ADDED`, `FILE_ATTACHED`, `FILE_REMOVED`, `NOTIFICATION_CREATED`, `NOTIFICATION_READ`, `AGENT_CONFIGURATION_UPDATED`.

---

## 3. Worker Lease, Retry Backoff, Dead-Letter & Retention

- `OutboxRelayService` luôn **commit giao dịch claim trước khi gọi Valkey** (`claimPendingBatch` dùng `FOR UPDATE SKIP LOCKED` gắn `locked_by` và `lease_expires_at = now() + OUTBOX_RELAY_LEASE_SECONDS`). Nếu worker crash giữa chừng, lô quá hạn lease sẽ tự được worker khác tiếp quản sau khi hết lease (`30s`).
- Khi lỗi tạm thời, `classifyRelayError` phân loại và `computeRetryBackoffMs` dời `available_at`; khi `attempts >= OUTBOX_RELAY_MAX_ATTEMPTS` (`8`), bản ghi được đánh dấu `dead_lettered_at` với `last_error` đã khử thông tin nhạy cảm qua `sanitizeRelayErrorMessage`.
- `purgeExpiredPublishedEvents()` chỉ xóa các bản ghi đã `published_at IS NOT NULL`, không khóa lease và quá cửa sổ `OUTBOX_RETENTION_HOURS` (`168` giờ / 7 ngày) theo chu kỳ `OUTBOX_CLEANUP_INTERVAL_SECONDS` (`3600s`); không bao giờ xóa sự kiện đang pending hoặc dead-lettered.

---

## 4. Cursor HMAC Bảo Mật & Kiểm Soát Quyền Đọc (Visibility Filtering)

- **Định dạng Cursor ([cursor.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/domain/cursor.service.ts)):**
  - `v1.<base64url({ v: 1, org: organizationId, seq: sequence })>.<hmac_sha256_base64url>` ký bằng `SSE_CURSOR_HMAC_SECRET` (hoặc `JWT_ACCESS_SECRET` khi dev fallback), đối chiếu bằng `crypto.timingSafeEqual`.
  - Mọi cursor sai cấu trúc / sai phiên bản / sai chữ ký -> HTTP `400`; cursor thuộc tổ chức khác -> HTTP `403`; cursor có `seq < minRetainedSequence - 1` (hoặc đã dọn hết bảng khi `highWatermark > 0`) -> HTTP `410 STALE_CURSOR`.
- **Phân Quyền 4 Phạm Vi (`RealtimeVisibilityService`):**
  - `ORGANIZATION`: Toàn bộ thành viên hợp lệ trong tổ chức.
  - `DEPARTMENT`: Theo quyền phòng ban của vai trò / `department_members`.
  - `PROJECT`: `COMPANY_OWNER` / `ORGANIZATION_ADMIN` hoặc thành viên active trong `project_members` (tự làm mới context quyền khi nhận sự kiện `PROJECT_MEMBER_*`).
  - `USER`: Duy nhất khi `targetUserId === principal.userId` (bảo vệ tuyệt đối `NOTIFICATION_CREATED` và `NOTIFICATION_READ`).
  - Khi `GET /api/v1/events/since` quét qua các dòng không thuộc quyền đọc của user, server **ẩn sự kiện khỏi mảng `events` nhưng vẫn trả `nextCursor` trỏ tới sequence cuối cùng đã quét**, tránh user bị kẹt vòng lặp vô hạn ở cursor cũ.
- **Bảo Vệ Kết Nối SSE (`EventsController` & `EventsService`):**
  - Chỉ nhận `Authorization: Bearer <accessToken>` qua `fetch()`; mọi request có `?token=` hoặc `?access_token=` bị từ chối với HTTP `400 QUERY_TOKEN_FORBIDDEN` và tăng counter `unauthorizedStreamAttemptsTotal`.
  - Kiểm tra `tokenExpiresAt` và trạng thái `user_sessions.revoked_at IS NULL` định kỳ trên heartbeat; chấm dứt kết nối nếu client thoát hoặc buffer backpressure quá `MAX_SLOW_CLIENT_DRAIN_MS` (`10_000ms`).

---

## 5. Observability & Ranh Giới Giai Đoạn

- Endpoint `GET /api/v1/events/metrics` (chặn chặt bởi `organization:read` + `isOrgAdmin`) trả hợp đồng `OutboxOperationalMetricsDto`: `pendingCount`, `publishedCount`, `failedCount`, `deadLetteredCount`, `oldestPendingAgeSeconds`, `averagePublicationLatencyMs`, `workerHealth`, `valkeySubscriberStatus`, `activeSseConnections`, `sseReconnectionsTotal`, `catchUpRequestsTotal`, `eventReplayCountTotal`, `unauthorizedStreamAttemptsTotal`, `resynchronizationsTotal`, `highWatermarkSequence`, `retentionHours`.
- Toàn bộ hạ tầng này là nền tảng event-driven dùng lại trực tiếp cho **Phase 2** khi kết nối Temporal Workflow signals, Approvals (`WAITING_FOR_APPROVAL`) và AI execution updates mà không phải sửa lại kiến trúc truyền tải.
