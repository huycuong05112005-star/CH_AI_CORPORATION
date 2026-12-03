# 20. Chiến Lược Triển Khai & Hạ Tầng (Deployment Strategy)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (Docker Compose Dev + Web/API/Outbox Relay Worker + Temporal Worker Phase 2+ — Không Kubernetes)
> **Tham chiếu liên quan:** [08-ENTERPRISE-ARCHITECTURE.md](./08-ENTERPRISE-ARCHITECTURE.md), [27-TECHNOLOGY-COMPATIBILITY-MATRIX.md](./27-TECHNOLOGY-COMPATIBILITY-MATRIX.md)

---

## 1. Hạ Tầng Phát Triển Cục Bộ (Local Development — Docker Compose)

Môi trường dev chỉ containerize hạ tầng trạng thái, còn Web, API và Outbox Relay Worker chạy trực tiếp bằng `pnpm dev` / `pnpm dev:worker` để hot-reload nhanh trên **Node.js 24 LTS**:
- **Phase 1 (Docker Compose tối thiểu):**
  1. `postgres`: Image ghim phiên bản **`pgvector/pgvector:pg18`** (volume mount chuẩn PG18 `/var/lib/postgresql`, cổng mở chỉ `127.0.0.1:5432`, healthcheck `pg_isready`).
  2. `valkey`: Image ghim phiên bản **`valkey/valkey:9-alpine`** (cổng mở chỉ `127.0.0.1:6379`, healthcheck `valkey-cli ping`).
  3. **Local Object Storage:** Thư mục cục bộ ngoài source code thông qua `LocalFilesystemStorageAdapter` (không dùng MinIO Community).
- **Phase 2 (Bổ sung khi bắt đầu Phase 2):**
  4. `temporal`: Local Temporal development server (kết nối database `temporal` & `temporal_visibility` tách biệt khỏi database nghiệp vụ `ch_ai_corp`).
- **Phase 4 (Bổ sung khi cần ML/CV/OCR/Media):**
  5. `python-worker`: Container **Python 3.14.x** (`workers/python`).

> **Lệnh chuẩn Monorepo:** `pnpm install`, `pnpm dev`, `pnpm dev:worker` (Outbox Relay Worker), `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:check`.

---

## 2. Cấu Trúc Production Ban Đầu (Initial Production Topology)

Không dùng Kubernetes hay Microservices. Hệ thống chạy bằng container độc lập sau Reverse Proxy + HTTPS:
1. **Containerized Web:** Static React 19.3 + Vite 8 bundle phục vụ qua Nginx/Caddy (hoặc CDN).
2. **Containerized API (`apps/server` API):** NestJS 12 + NodeAdapter trên Node 24 LTS (hỗ trợ SSE scale nhiều instance qua Valkey Pub/Sub wakeup).
3. **Outbox Relay Worker (`pnpm --filter @ch/server worker:outbox:start` — Phase 1.5+):** Tiến trình Node 24 LTS claim `outbox_events` qua `FOR UPDATE SKIP LOCKED` và phát tín hiệu Valkey Pub/Sub; chạy độc lập với API server.
4. **Independently Deployed Temporal Worker (`apps/server` Worker — Phase 2+):** Scale ngang độc lập với API theo tải Workflow/Activity.
5. **Persistent PostgreSQL 18 + `pgvector 0.8`:** Managed Postgres hoặc VM chuyên dụng với backup PITR/WAL; tách riêng DB nghiệp vụ và DB Temporal.
6. **Valkey 9:** Cache, rate limiting & Ephemeral Pub/Sub.
7. **S3-Compatible Object Storage:** AWS S3 / Cloudflare R2 qua `ObjectStoragePort`.

---

## 3. Đánh Đổi: Temporal Cloud vs. Self-Hosted Temporal (Phase 2+)

| Tiêu chí | Temporal Cloud | Self-Hosted Temporal (Docker / Managed VM) |
|---|---|---|
| **Vận hành & Bảo trì** | Zero ops, SLA cao, nâng cấp server tự động, mTLS sẵn. | Đội ngũ phải tự quản lý schema `temporal`/`temporal_visibility`, retention, monitoring. |
| **Chi phí ban đầu** | Trả theo Actions + Storage (rất thấp ở tải nhỏ, tăng tuyến tính). | Chi phí cố định VPS/RAM/DB, tiết kiệm khi chạy lưu lượng nội bộ cao liên tục. |
| **Kiểm soát dữ liệu** | Dữ liệu payload đi qua Temporal Cloud (dù có thể dùng Payload Codec mã hóa). | 100% dữ liệu nằm trong hạ tầng riêng của doanh nghiệp. |
| **Khuyến nghị** | Phù hợp nhất cho giai đoạn tăng trưởng & thương mại hóa khi muốn giảm gánh nặng vận hành. | Phù hợp cho môi trường local dev & triển khai self-hosted bảo mật nội bộ ban đầu. |

*(Nhờ dùng `@temporalio/client` & `@temporalio/worker` chuẩn, chuyển giữa Self-Hosted và Temporal Cloud chỉ là thay đổi cấu hình kết nối & TLS, không sửa code Workflow/Activity.)*

---

## 4. Sao Lưu, Giám Sát & Phục Hồi (Backup, Monitoring & DR)

- **PostgreSQL 18:** `pg_dump` tự động hàng ngày + Continuous WAL Archiving (`RPO <= 15m`, `RTO <= 60m`), diễn tập khôi phục định kỳ từ Phase 6.
- **Object Storage (S3):** Bật Versioning và lifecycle retention.
- **Monitoring:** Pino JSON logs + OpenTelemetry traces; từ Phase 5–6 nối Prometheus + Grafana để cảnh báo API/Worker/DB/Cost.
