# 17. Giám Sát Hệ Thống, Chi Phí & Hiệu Suất (Observability, Finance & Performance)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (Pino + Outbox/SSE Real Metrics + OpenTelemetry & Metering Blueprint)
> **Tham chiếu liên quan:** [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md), [20-DEPLOYMENT-STRATEGY.md](./20-DEPLOYMENT-STRATEGY.md)

---

## 1. Theo Dõi Sử Dụng & Chi Phí (`modules/usage-billing` — Phase 2+)

- Mọi lời gọi **Vercel AI SDK 7** (trong Temporal Activity) hoặc Tool có tính phí đều ghi nhận `UsageRecord` và `CostRecord` vào PostgreSQL (`ch_ai_corp`), phân tách rõ `PROVIDER_ACTUAL` và `RATE_CARD_ESTIMATED` (`is_estimated = true`).
- Tổng hợp theo `taskId`, `agentId`, `departmentId`, `projectId`, `organizationId`.
- `Budget Guard` kiểm tra ngân sách trước mỗi bước gọi model; chạm ngưỡng mềm (`80%`) phát `OutboxEvent` cảnh báo, chạm ngưỡng cứng (`100%`) chặn gọi thêm AI SDK 7 và báo lỗi rõ ràng.
- **Trung thực ở Phase 1:** Không hiển thị số liệu token, chi phí hay biểu đồ năng suất giả khi chưa có lượt chạy AI thực tế từ Phase 2.

---

## 2. Chỉ Số Hiệu Suất (Performance Analytics — Phase 2+)

Các chỉ số hiệu suất (`Task Completion Rate`, `Failure Rate`, `Average Duration`, `Retry Rate`, `Human Revision Rate`, `QC Score`, `Cost per Task`) đều tính trực tiếp từ dữ liệu thật trong PostgreSQL + lịch sử thực thi liên kết từ Temporal, kèm hiển thị trạng thái rỗng (Empty State) trung thực khi chưa có dữ liệu.

---

## 3. Khả Năng Quan Sát Kỹ Thuật (Observability Stack)

- **Structured Logging:** **Pino** (`nestjs-pino` trong `packages/observability`) xuất log JSON chuẩn kèm `requestId`, `correlationId`, `organizationId`, `userId`, `temporalWorkflowId`; tự động redact toàn bộ `password`, `authorization`, `cookie`, `refreshToken`, `apiKey`.
- **Distributed Tracing:** **OpenTelemetry** (`@opentelemetry/sdk-node` + **`@ai-sdk/otel`** của Vercel AI SDK 7 + Temporal OpenTelemetry interceptor) nối liền vết từ React -> NestJS API -> Temporal Worker Activity -> AI Provider -> PostgreSQL.
- **Operational Realtime Telemetry (Phase 1.5 — `GET /api/v1/events/metrics`):** Truy vấn trực tiếp từ PostgreSQL 18 (`outbox_events`, `organization_event_counters`), Valkey 9 worker heartbeat và `RealtimeHubService` cho phép `COMPANY_OWNER`/`ORGANIZATION_ADMIN` giám sát thực tế `pendingCount`, `publishedCount`, `failedCount`, `deadLetteredCount`, `oldestPendingAgeSeconds`, `averagePublicationLatencyMs`, `workerHealth`, `valkeySubscriberStatus`, `activeSseConnections`, `sseReconnectionsTotal`, `catchUpRequestsTotal`, `eventReplayCountTotal`, `unauthorizedStreamAttemptsTotal`, `resynchronizationsTotal`, `highWatermarkSequence` và `retentionHours`.
- **Metrics & Dashboards (Phase 5–6):** Nối Prometheus & Grafana theo dõi API latency, PostgreSQL connection pool, Valkey hit/latency, Temporal task queue lag và chi phí AI.
