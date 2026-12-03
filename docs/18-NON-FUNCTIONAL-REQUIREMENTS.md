# 18. Yêu Cầu Phi Chức Năng (Non-Functional Requirements)

> **Trạng thái tài liệu:** Architecture Rebaseline  
> **Lưu ý trung thực:** Các chỉ số dưới đây là **Mục tiêu Thiết kế Ban đầu (Initial Design Targets)** kèm giả định hạ tầng Node 24 / NestJS 12 / PostgreSQL 18 / Temporal, **chưa** phải benchmark thực tế.

---

## 1. Hiệu Năng (Performance Targets)

| Hạng mục | Mục tiêu thiết kế ban đầu | Giả định & Điều kiện |
|---|---|---|
| **Tải ứng dụng Workspace (LCP)** | `< 2.0s` (First Load), `< 400ms` (Chuyển chế độ client-side) | Vite 8 Rolldown bundle; Three.js / R3F v9 tách chunk lazy-load riêng. |
| **Hiển thị 3D Virtual HQ** | `>= 30 FPS` ổn định (mục tiêu `60 FPS` trên GPU tích hợp phổ thông) | `InstancedMesh` + vật liệu PBR nhẹ; hạ cấp sang 2D Fallback nếu GPU yếu/không có WebGL. |
| **API CRUD phản hồi (P95)** | `< 200ms` cho truy vấn danh sách/chi tiết; `< 400ms` cho khởi tạo Workflow `202 Accepted` | NestJS 12 NodeAdapter trên Node 24 LTS + PostgreSQL 18 index chuẩn. |
| **Tìm kiếm Tri thức (`pgvector 0.8`)** | `< 300ms` cho top-10 chunks | Dưới 500,000 vector chunks với HNSW index trên PostgreSQL 18. |
| **Đồng bộ Thời gian thực (SSE)** | `< 500ms` từ lúc PostgreSQL commit tới khi client nhận qua SSE | Outbox Relay + Valkey 9 Pub/Sub + NestJS SSE. |

---

## 2. Độ Tin Cậy, Bảo Mật, Mở Rộng & Bảo Trì

- **Độ tin cậy (Temporal + PostgreSQL 18):** `0%` mất lịch sử thực thi workflow khi trình duyệt đóng hoặc Worker/API restart nhờ event sourcing của **Temporal** và giao dịch ACID của PostgreSQL 18. `RPO <= 15 phút`, `RTO <= 60 phút`.
- **Bảo mật:** `100%` endpoint kiểm tra JWT + RBAC/ABAC phía NestJS backend; Argon2id + rotating refresh token (hash trong `user_sessions`); không lộ secret qua `VITE_*`; `ObjectStoragePort` chặn path traversal.
- **Khả năng mở rộng:**
  - *Phase 1–3:* 1 API container + 1 Temporal Worker container (từ Phase 2) + PostgreSQL 18 + Valkey 9 -> đáp ứng `1–50` users, `10–50` concurrent workflows.
  - *Phase 4–6:* Scale ngang API và Temporal Worker độc lập theo Task Queue, bổ sung `workers/python` cho ML/CV/OCR/Media và S3-compatible object storage.
- **Khả năng bảo trì:** TypeScript `strict: true`, ESLint, dependency-boundary verification tự động, Drizzle SQL migrations kiểm soát phiên bản, và Vitest/Playwright/Testcontainers coverage cho luồng trọng yếu.
