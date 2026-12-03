# 13. Kiến Trúc Sự Kiện & Đồng Bộ Thời Gian Thực (Realtime & Event Architecture)

> **Trạng thái tài liệu:** Architecture Rebaseline (`PostgreSQL Outbox -> Outbox Relay -> Valkey 9 Pub/Sub -> NestJS SSE -> React Client`)  
> **Tham chiếu liên quan:** [event-architecture.mmd](./diagrams/event-architecture.mmd), [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md), [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md)

---

## 1. Kiến Trúc Luồng Sự Kiện Chuẩn

```text
PostgreSQL (ch_ai_corp.outbox_events)
   -> Outbox Relay (NestJS notifications module)
   -> Valkey 9 Pub/Sub (Ephemeral distribution)
   -> NestJS SSE Endpoint (GET /api/v1/events/stream)
   -> React Client (TanStack Query invalidation + Zustand UI sync)
```

> **Nguyên tắc bất di bất dịch:** **Valkey Pub/Sub chỉ là kênh phân phối tức thời (ephemeral)**. Tuyệt đối không coi Valkey Pub/Sub là nơi lưu trữ sự kiện kinh doanh bền vững hoặc hàng đợi thực thi tác vụ (vốn do PostgreSQL + Temporal đảm nhiệm).

Xem sơ đồ tại [event-architecture.mmd](./diagrams/event-architecture.mmd).

---

## 2. Đảm Bảo Độ Tin Cậy, Thứ Tự & Bảo Mật

1. **Transactional Outbox:** Mọi biến đổi nghiệp vụ quan trọng (tạo task, cập nhật phòng ban, đổi cấu hình agent, tạo approval) đều ghi đồng thời vào bảng nghiệp vụ và `outbox_events` trong **cùng một transaction PostgreSQL (Drizzle `db.transaction(...)`)**.
2. **Persisted Event IDs & Cursors:** Mỗi bản ghi `outbox_events` có `id` (UUIDv7 tăng đơn điệu theo thời gian) đóng vai trò `eventId` và `cursor`, kèm `aggregateType`, `aggregateId`, `aggregateVersion`, `correlationId`.
3. **Authorization trước khi đẩy SSE:** Kết nối `GET /api/v1/events/stream` bắt buộc xác thực JWT/session; server chỉ phát sự kiện thuộc đúng `organizationId` và vượt qua bộ lọc quyền của người dùng (`departmentId`/`projectId`).
4. **Xử lý trùng lặp phía Client:** Client dùng bộ đệm LRU lưu `seenEventIds` và map `lastAggregateVersion`; bỏ qua gói tin trùng hoặc có `aggregateVersion` cũ hơn.
5. **Reconnect & Catch-Up API:** Khi rớt kết nối SSE, trình duyệt tự động kết nối lại kèm `Last-Event-ID` (hoặc gọi `GET /api/v1/events/since?cursor={lastEventId}`) để nhận toàn bộ sự kiện đã lưu bền vững trong PostgreSQL trong thời gian mất mạng (hoặc invalidate TanStack Query nếu vượt cửa sổ retention).
6. **Khi nào dùng WebSocket:** Chỉ bổ sung WebSocket cho các tính năng thực sự cần giao tiếp **hai chiều liên tục** (ví dụ: phiên cộng tác tương tác trực tiếp trong Phase 3+); đồng bộ trạng thái một chiều từ server xuống cả Virtual HQ và Enterprise Workspace sử dụng **SSE** để đơn giản, chuẩn HTTP/2 và dễ qua proxy doanh nghiệp.

---

## 3. Hợp Đồng Sự Kiện Chuẩn (`DomainEvent`)

```json
{
  "eventId": "0193a8c0-aaaa-7000-8000-000000000099",
  "eventType": "DEPARTMENT_UPDATED",
  "schemaVersion": "1.0",
  "organizationId": "0193a8b0-0000-7000-8000-000000000001",
  "aggregateType": "DEPARTMENT",
  "aggregateId": "0193a8b0-1111-7000-8000-000000000007",
  "aggregateVersion": 4,
  "correlationId": "cor_0193a8b0_3333",
  "timestamp": "2026-12-03T01:45:00.000Z",
  "payload": {
    "departmentCode": "DEPT-MARKETING",
    "status": "WORKING",
    "runningTaskCount": 2
  }
}
```
