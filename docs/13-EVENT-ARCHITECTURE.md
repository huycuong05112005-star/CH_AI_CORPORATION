# 13. Kiến Trúc Sự Kiện & Đồng Bộ Thời Gian Thực (Realtime & Event Architecture)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (`PostgreSQL Outbox -> Outbox Relay Worker -> Valkey 9 Pub/Sub -> Authenticated NestJS SSE -> React RealtimeSyncClient`)
> **Tham chiếu liên quan:** [event-architecture.mmd](./diagrams/event-architecture.mmd), [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md), [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md), [40-REALTIME-EVENT-ARCHITECTURE-REPORT.md](./40-REALTIME-EVENT-ARCHITECTURE-REPORT.md)

---

## 1. Kiến Trúc Luồng Sự Kiện Chuẩn

```text
PostgreSQL 18 (ch_ai_corp.organization_event_counters + ch_ai_corp.outbox_events)
   -> Outbox Relay Worker (apps/server/src/bootstrap/outbox-relay.worker.ts · OutboxRelayService)
   -> Valkey 9 Pub/Sub (${prefix}:${env}:realtime:org:${orgId} — Ephemeral wakeup)
   -> NestJS Authenticated SSE Endpoint (GET /api/v1/events/stream + /since + /metrics)
   -> React Client (RealtimeSyncClient -> TanStack Query invalidation + Zustand sync)
```

> **Nguyên tắc bất di bất dịch:** **Valkey Pub/Sub chỉ là kênh phân phối tức thời (ephemeral)**. Tuyệt đối không coi Valkey Pub/Sub là nơi lưu trữ sự kiện kinh doanh bền vững hoặc hàng đợi thực thi tác vụ (vốn do PostgreSQL + Temporal đảm nhiệm).

Xem sơ đồ tại [event-architecture.mmd](./diagrams/event-architecture.mmd).

---

## 2. Đảm Bảo Độ Tin Cậy, Thứ Tự & Bảo Mật

1. **Transactional Outbox & Row-Locked Monotonic Sequencing:** Mọi biến đổi nghiệp vụ tại 7 module (`organization`, `departments`, `workforce`, `notifications`, `projects`, `tasks`, `files`) đều gọi `OutboxWriter.record(tx, ...)` trong **cùng một transaction PostgreSQL (Drizzle `db.transaction(...)`)**. `OutboxWriter` khóa hàng trên `organization_event_counters` (`INSERT ... ON CONFLICT DO NOTHING` + `UPDATE ... RETURNING last_sequence`) để cấp `organization_sequence` đơn điệu theo từng tổ chức, hỗ trợ `idempotency_key` (`ON CONFLICT DO NOTHING`) và `SELECT uuidv7() AS id`.
2. **Signed HMAC Cursors & Relay Lease/Dead-Letter:** `OutboxRelayService` claim lô sự kiện bằng `FOR UPDATE SKIP LOCKED` kèm `locked_by` + `lease_expires_at`, retry backoff và đánh dấu `dead_lettered_at` khi vượt `OUTBOX_RELAY_MAX_ATTEMPTS` (`8`). Phía SSE dùng cursor ký HMAC-SHA256 định dạng `v1.<base64url>.<sig>` gắn `(organizationId, seq)` (trả `410 STALE_CURSOR` nếu đã quá `OUTBOX_RETENTION_HOURS = 168h` hoặc sequence vượt quá cửa sổ retention).
3. **Bearer Fetch SSE & Permission Visibility Engine:** `GET /api/v1/events/stream` dùng `fetch` Streaming kèm header `Authorization: Bearer` (từ chối JWT trong query string với `400`). `RealtimeVisibilityService` kiểm tra `visibilityScope` (`ORGANIZATION | DEPARTMENT | PROJECT | USER`) dựa trên `department_members`, `project_members` active và `targetUserId` trước khi phát; stream tự đóng khi phiên bị thu hồi hoặc access token hết hạn.
4. **Xử lý trùng lặp phía Client & Fallback:** `RealtimeSyncClient` dùng bộ đệm LRU lưu `seenEventIds` và chỉ kích hoạt fallback polling (`30s`) ở `NotificationBell` và `headquarters.queries` khi `connectionStatus !== 'CONNECTED'`.
5. **Reconnect & Catch-Up API:** Khi rớt kết nối hoặc khởi động từ `lastCursor`, client gọi `GET /api/v1/events/since?cursor=...` (hoặc gửi `Last-Event-ID`), server tiến cursor an toàn ngay cả qua các sự kiện bị lọc quyền; nếu nhận `410 STALE_CURSOR`, client gọi resync invalidation toàn phần và reset cursor.
6. **Khi nào dùng WebSocket:** Chỉ bổ sung WebSocket cho các tính năng thực sự cần giao tiếp **hai chiều liên tục** (ví dụ: phiên cộng tác tương tác trực tiếp trong Phase 3+); đồng bộ trạng thái một chiều từ server xuống cả Virtual HQ và Enterprise Workspace sử dụng **SSE** để đơn giản, chuẩn HTTP/2 và dễ qua proxy doanh nghiệp.

---

## 3. Hợp Đồng Sự Kiện Chuẩn (`RealtimeEventDto` — 21 `DomainEventType` trong `@ch/contracts`)

```json
{
  "eventId": "0193a8c0-aaaa-7000-8000-000000000099",
  "eventType": "DEPARTMENT_UPDATED",
  "schemaVersion": 1,
  "organizationId": "0193a8b0-0000-7000-8000-000000000001",
  "organizationSequence": 42,
  "cursor": "v1.eyJvcmdhbml6YXRpb25JZCI6IjAxOTNhOGIwLi4uIiwic2VxIjo0Mn0.<hmac>",
  "aggregateType": "DEPARTMENT",
  "aggregateId": "0193a8b0-1111-7000-8000-000000000007",
  "aggregateVersion": 4,
  "departmentId": "0193a8b0-1111-7000-8000-000000000007",
  "projectId": null,
  "actorUserId": "0193a8b0-2222-7000-8000-000000000002",
  "visibilityScope": "DEPARTMENT",
  "occurredAt": "2026-12-03T01:45:00.000Z",
  "payload": {
    "departmentId": "0193a8b0-1111-7000-8000-000000000007",
    "code": "DEPT-MARKETING",
    "name": "Marketing Department"
  }
}
```
