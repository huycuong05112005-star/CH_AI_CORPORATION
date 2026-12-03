# Nhật Ký Quyết Định Kiến Trúc (Architecture Decision Records — ADRs)

> **Trạng thái:** Architecture Rebaseline (Cập nhật kiến trúc TypeScript Fullstack + NestJS 12 + Temporal + Vercel AI SDK 7 + PostgreSQL 18)  
> **Quy tắc:** Mọi thay đổi công nghệ lõi phải cập nhật hoặc bổ sung ADR mới kèm phân tích đánh đổi. Các quyết định Java/Spring Boot trước đây được đánh dấu `SUPERSEDED` rõ ràng để bảo toàn lịch sử kiến trúc.

---

## Bảng Tổng Hợp Trạng Thái ADR

| Mã ADR | Chủ đề | Trạng thái | Quyết định hiện hành / Thay thế |
|---|---|---|---|
| `ADR-001` | Kiến trúc Backend — Modular Monolith | **Amended (Rebaselined)** | Modular Monolith trên **NestJS 12 (Node.js 24 LTS)** theo Hexagonal/Layered, thay cho Java/Spring Boot. |
| `ADR-002` | Frontend Dual-Mode SPA | **Accepted (Updated)** | **React 19.3 + Vite 8 + Tailwind CSS 4 + shadcn/ui + R3F v9** (lazy-loaded 3D + 2D Fallback). |
| `ADR-003` | Động cơ Điều phối AI (Java DAG) | **SUPERSEDED by `ADR-011` & `ADR-012`** | *Đã thay thế:* Không dùng Java/Spring AI/Custom DAG; dùng **Temporal TypeScript SDK + Vercel AI SDK 7**. |
| `ADR-004` | Lưu trữ Dữ liệu & Cache (PG16/Redis/MinIO) | **SUPERSEDED by `ADR-013` & `ADR-014`** | *Đã thay thế:* Nâng lên **PostgreSQL 18 + pgvector 0.8 + Drizzle ORM + Valkey 9 + ObjectStoragePort (Local FS / S3)**. |
| `ADR-005` | Giao thức Thời gian thực | **Amended (Rebaselined)** | PostgreSQL Outbox -> Outbox Relay -> **Valkey Pub/Sub -> NestJS SSE** (WebSocket chỉ dùng khi cần song công thực sự). |
| `ADR-006` | Chiến lược Đa tổ chức (Tenant-Ready) | **Accepted (Preserved)** | Giữ `organization_id` trên mọi thực thể gốc; chưa xây SaaS billing ở Phase 1–2. |
| `ADR-007` | Quản lý Bí mật & Phê duyệt Rủi ro | **Accepted (Preserved)** | Envelope Encryption (AES-256-GCM) + Human Approval Gate (tích hợp Temporal Signals). |
| `ADR-008` | Cô lập Thực thi Mã nguồn & Media | **Accepted (Updated)** | Ephemeral Rootless Container + **Python 3.14 Specialized Workers** (chỉ từ Phase 4 cho ML/CV/OCR/Data/Media). |
| `ADR-009` | PostgreSQL Polling thay Redis Streams | **SUPERSEDED by `ADR-011`** | *Đã thay thế:* **Temporal TypeScript SDK** đảm nhiệm durable execution; Outbox vẫn dùng PostgreSQL. |
| `ADR-010` | Java JUG UUIDv7 trên PostgreSQL 16 | **SUPERSEDED by `ADR-013`** | *Đã thay thế:* Dùng **PostgreSQL 18 `uuidv7()`** gốc. |
| `ADR-011` | **Runtime & Durable Orchestration — Node 24 + NestJS 12 + Temporal** | **Accepted (Active)** | Tiến trình API & Temporal Worker tách biệt nhưng chia sẻ module nghiệp vụ trong `apps/server`. |
| `ADR-012` | **AI Runtime — Vercel AI SDK 7 (Provider-Independent)** | **Accepted (Active)** | Chuẩn hóa model routing, structured output, tool calling, approvals; gọi qua Temporal Activities. |
| `ADR-013` | **Database — PostgreSQL 18 + pgvector 0.8 + Drizzle ORM + UUIDv7** | **Accepted (Active)** | Migration SQL kiểm soát phiên bản bằng Drizzle Kit; DB Temporal tách riêng DB nghiệp vụ. |
| `ADR-014` | **Object Storage Abstraction (Local FS dev / S3 prod)** | **Accepted (Active)** | `ObjectStoragePort` loại bỏ phụ thuộc bắt buộc vào MinIO Community. |
| `ADR-015` | **Monorepo — pnpm Workspaces + Turborepo** | **Accepted (Active)** | Thống nhất TypeScript fullstack (`apps/web`, `apps/server`, `packages/*`, `workers/python`). |
| `ADR-016` | **Specialized Python 3.14 Workers** | **Accepted (Deferred to Phase 4)** | Chỉ dùng Python cho ML/CV/OCR/Data Science/Media chuyên sâu; cấm biến thành backend thứ hai. |

---

## Chi Tiết Các ADR Cốt Lõi (Active & Rebaselined)

### ADR-001 (Amended): Kiến Trúc Backend — Modular Monolith trên NestJS 12
- **Bối cảnh:** Hệ thống có 15 miền nghiệp vụ cốt lõi (`identity-access`, `organization`, `departments`, `workforce`, `projects`, `tasks`, `approvals`, `workflows`, `ai-runtime`, `knowledge`, `files`, `integrations`, `usage-billing`, `notifications`, `audit`) kèm `preferences` tách gọn ở Phase 1.2.
- **Quyết định:** Áp dụng **Modular Monolith** trong `apps/server` (NestJS 12.x + **NodeAdapter** từ v12.3+ trên **Node.js 24 LTS** + Native ESM). Các module phức tạp áp dụng Pragmatic Hexagonal (`domain/`, `application/`, `infrastructure/`, `presentation/`), giao tiếp qua Public Module Interface, cấm vòng lặp phụ thuộc và cấm truy cập chéo repository.
- **Lý do Rebaseline:** Thống nhất một ngôn ngữ chính (TypeScript) từ Frontend đến Backend, Temporal Workflows và AI SDK 7; loại bỏ rào cản hai hệ sinh thái Java/TS; chia sẻ trực tiếp Zod/TypeScript contracts trong `packages/contracts`.
- **Rủi ro & Giai đoạn:** Cần công cụ kiểm tra ranh giới import tự động (ESLint boundaries / `dependency-cruiser`) ngay từ Phase 1.1 để tránh module hóa biến thành monolith rối.

### ADR-002 (Updated): Frontend Dual-Mode SPA — React 19.3 + Vite 8 + Tailwind 4
- **Quyết định:** Một React 19.3 SPA (`apps/web`) với Vite 8 (Rolldown), Tailwind CSS 4 (`@tailwindcss/vite`), `shadcn/ui`, `Motion`, React Router 7, TanStack Query (server state), Zustand (UI state), URL (navigation context), React Hook Form + Zod (form state), và `@react-three/fiber` v9 + Three.js (lazy-loaded ở Phase 1.4, kèm 2D Fallback).
- **Phân tích:** Tách chunk 3D hoàn toàn khỏi Workspace để Workspace vận hành độc lập ngay cả khi WebGL lỗi.

### ADR-005 (Amended): Realtime — Transactional Outbox -> Valkey Pub/Sub -> NestJS SSE
- **Quyết định:** Luồng sự kiện chuẩn ở giai đoạn đầu là `PostgreSQL Outbox -> Outbox Relay -> Valkey 9 Pub/Sub -> NestJS SSE -> React Client`. WebSocket chỉ bổ sung ở phân khu thực sự cần giao tiếp hai chiều thực thời. Valkey chỉ là kênh phân phối tức thời (ephemeral), không lưu trữ sự kiện bền vững; client mất mạng khôi phục qua Catch-Up API từ PostgreSQL.

### ADR-006, ADR-007, ADR-008: Bảo Lưu Nguyên Tắc Tổ Chức, Bảo Mật & Cô Lập
- **ADR-006:** Mọi thực thể gốc giữ `organization_id` (**Tenant-Ready**); chưa xây SaaS subscription/billing trong Phase 1–2.
- **ADR-007:** Mã hóa thông tin nhạy cảm bằng AES-256-GCM; cổng `Human Approval` chạy qua Temporal Signals & bảng `approvals`, không AI agent nào được phép vượt qua.
- **ADR-008:** Thực thi mã/xử lý nặng chạy trong container cô lập hoặc Python Workers cô lập (Phase 4).

### ADR-011: Runtime & Durable Orchestration — Node.js 24 LTS + NestJS 12 + Temporal TypeScript SDK
- **Thay thế cho:** `ADR-003` (Java/Spring Boot 4.2 + Spring AI 2.1 + Custom Java DAG) và `ADR-009` (PostgreSQL Worker Polling).
- **Các lựa chọn đã cân nhắc:** (1) Custom Java DAG Engine; (2) LangGraph + Python; (3) **Temporal TypeScript SDK (`@temporalio/*`)** trên Node.js 24 LTS.
- **Phân tích:**
  - Temporal TypeScript SDK hỗ trợ chính thức **Node.js 20, 22, 24 LTS** (không dùng Bun hay runtime chưa được SDK chứng nhận).
  - Temporal loại bỏ hoàn toàn gánh nặng tự viết và bảo trì máy trạng thái bền vững, lease reaper, backoff retry, signal chờ duyệt vô hạn (`Durable Approval Waiting`) và lịch sử thực thi.
  - **Cấm** kết hợp Temporal với LangGraph hoặc custom DAG engine cạnh tranh nhau; Temporal là **bộ điều phối bền vững duy nhất**.
  - Tiến trình **API Server** và **Temporal Worker** triển khai/scale độc lập nhưng dùng chung tầng `application`/`domain` của `apps/server`.
- **Giai đoạn áp dụng:** **Phase 2** (chưa cài gói `@temporalio/*` hay chạy Temporal Server ở Phase 1.1/1.2).

### ADR-012: AI Runtime — Vercel AI SDK 7
- **Quyết định:** Sử dụng **Vercel AI SDK 7** (`ai` v7, yêu cầu Node >= 22 và Native ESM) làm lớp thực thi model thống nhất (model routing, structured output với Zod, tool calling, tool approvals, usage tracking, `@ai-sdk/otel`).
- **Ràng buộc:** Mọi lời gọi AI SDK 7 **bắt buộc** nằm trong **Temporal Activities** (tuyệt đối không gọi trực tiếp trong Temporal Workflow code mang tính tất định).
- **Giai đoạn áp dụng:** **Phase 2**.

### ADR-013: Cơ Sở Dữ Liệu — PostgreSQL 18 + pgvector 0.8 + Drizzle ORM + UUIDv7 Gốc
- **Thay thế cho:** `ADR-004` (PG16 + MinIO) và `ADR-010` (Java JUG UUIDv7).
- **Quyết định:** Sử dụng **PostgreSQL 18.x** (`pgvector/pgvector:pg18` với `pgvector 0.8.x`), **Drizzle ORM** và **Drizzle Kit** (SQL migrations có kiểm soát phiên bản; cấm `drizzle-kit push` ở production). Tận dụng hàm **`uuidv7()` gốc của PostgreSQL 18** làm mặc định sinh khóa chính có thứ tự thời gian (tùy ngữ cảnh có thể truyền UUIDv7 từ app khi cần idempotency trước commit).
- **Phân tách DB:** DB nghiệp vụ (`ch_ai_corp`) và DB Temporal (`temporal`, `temporal_visibility`) tách biệt quyền truy cập, user và vòng đời migration (ở local dev có thể chạy chung server Postgres nhưng tách database riêng).

### ADR-014: Object Storage Abstraction (`ObjectStoragePort`)
- **Quyết định:** Xây dựng cổng `ObjectStoragePort` theo chuẩn S3-compatible. Phát triển cục bộ dùng `LocalFilesystemStorageAdapter` (lưu ngoài thư mục mã nguồn); production dùng nhà cung cấp S3-compatible cấu hình động (AWS S3, Cloudflare R2, v.v.). Loại bỏ phụ thuộc bắt buộc vào MinIO Community.

### ADR-015: Monorepo — pnpm Workspaces + Turborepo
- **Quyết định:** Quản lý toàn bộ mã nguồn trong một Monorepo (`apps/web`, `apps/server`, `packages/contracts`, `packages/database`, `packages/ui`, `packages/config`, `packages/observability`, `workers/python`, `infra`). Dùng thống nhất `pnpm` (với `pnpm-lock.yaml` committed), không dùng song song `npm` và `pnpm`.

### ADR-016: Specialized Python 3.14 Workers (Phase 4)
- **Quyết định:** Chỉ bổ sung Python 3.14.x tại `workers/python/` từ Phase 4 cho các tác vụ có lợi thế vượt trội: Machine Learning, Computer Vision, Advanced OCR, Data Science, xử lý ảnh/âm thanh/video chuyên sâu (gọi từ Temporal Activities hoặc hàng đợi tác vụ chuyên biệt). Nghiêm cấm biến Python thành backend nghiệp vụ thứ hai.
