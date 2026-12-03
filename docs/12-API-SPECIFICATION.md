# 12. Đặc Tả API Hợp Nhất (API Specification)

> **Trạng thái tài liệu:** Architecture Rebaseline (**NestJS 12 + NodeAdapter + OpenAPI + Zod Standard Schema**)  
> **Phiên bản API:** `/api/v1` (URI Versioning)  
> **Giao thức:** REST over HTTPS (JSON UTF-8) + Server-Sent Events (`/api/v1/events/stream`)  
> **Tham chiếu liên quan:** [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md), [13-EVENT-ARCHITECTURE.md](./13-EVENT-ARCHITECTURE.md), [15-SECURITY-ARCHITECTURE.md](./15-SECURITY-ARCHITECTURE.md)

---

## 1. Quy Ước Chuẩn Hóa Toàn Hệ Thống

- **Success Envelope:** `{ "success": true, "data": ..., "meta": { "requestId", "timestamp", "pagination?" } }`.
- **Error Contract (RFC 9457 Problem Details):** `{ "type", "title", "status", "detail", "instance", "code", "errors?", "requestId", "timestamp" }`.
- **Validation:** Dùng **Zod** (tích hợp Native Standard Schema của NestJS 12) dùng chung schema từ `packages/contracts` cho cả Frontend và Backend.
- **Pagination, Filtering, Sorting & Idempotency:** `?page=1&limit=20&sort=-createdAt&q=...`; hỗ trợ `Idempotency-Key` cho các thao tác tạo tác vụ, duyệt rủi ro và tải tệp.

---

## 2. Danh Mục Endpoint Theo Từng Giai Đoạn

### 2.1 System Health (Phase 1.1)
| Method | Endpoint | Mục đích | Quy tắc |
|---|---|---|---|
| `GET` | `/api/v1/health/live` | Liveness probe của NestJS process | Public |
| `GET` | `/api/v1/health/ready` | Readiness probe: **bắt buộc kiểm tra kết nối PostgreSQL 18 thật**; báo trạng thái Valkey riêng biệt, không đánh đồng readiness DB với Valkey | Public / Internal Monitor |
| `GET` | `/api/v1/health` | Tổng hợp tình trạng API, PostgreSQL (`pgvector`), Valkey, Storage adapter | Public / Scoped |

### 2.2 Authentication, Users & Preferences (Phase 1.2)
| Method | Endpoint | Mục đích | Quyền / Bảo mật |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Đăng nhập email/mật khẩu (Argon2id), cấp Access Token ngắn hạn + HttpOnly Rotating Refresh Cookie | Public (Rate-limited, Origin check) |
| `POST` | `/api/v1/auth/refresh` | Xoay vòng Refresh Token (reuse detection -> thu hồi cả token family nếu bị dùng lại) | Refresh Cookie + Origin/CSRF check |
| `POST` | `/api/v1/auth/logout` | Thu hồi phiên hiện tại trong `user_sessions` & xóa cookie | Authenticated |
| `GET` | `/api/v1/auth/me` | Lấy hồ sơ người dùng hiện tại, vai trò và quyền hiệu lực | Authenticated |
| `GET` | `/api/v1/users` | Danh sách tài khoản con người trong tổ chức | `users:read` |
| `GET / PATCH` | `/api/v1/users/:id` | Xem / cập nhật thông tin, vai trò, kích hoạt/vô hiệu hóa | `users:read` / `users:update` / `users:deactivate` |
| `GET / PATCH` | `/api/v1/users/me/preferences` | Đọc / cập nhật `theme`, `preferredInterface`, `defaultStartupMode`, `locale`, `timezone`, `sidebar` | Authenticated |

### 2.3 Organization, Departments & AI Workforce Registry (Phase 1.2)
| Method | Endpoint | Mục đích | Quyền yêu cầu |
|---|---|---|---|
| `GET / PATCH` | `/api/v1/organization` | Đọc / cập nhật cấu hình tổ chức (`CH AI CORPORATION` có thể đổi tên, timezone, locale, branding) | `organization:read` / `organization:update` |
| `GET / POST` | `/api/v1/departments` | Liệt kê 8+ phòng ban (dữ liệu thật) / Tạo phòng ban mới (chống trùng `code`) | `departments:read` / `departments:create` |
| `GET / PATCH` | `/api/v1/departments/:id` | Chi tiết / cập nhật phòng ban (manager, tầng, cấu hình) | `departments:read` / `departments:update` + Dept Scope |
| `POST` | `/api/v1/departments/:id/deactivate` | Vô hiệu hóa an toàn phòng ban (không xóa bản ghi có lịch sử) | `departments:manage` |
| `GET / POST` | `/api/v1/agents` | Danh sách / tạo hồ sơ `AIAgent` trong Registry (trạng thái Phase 1.2: `DRAFT \| CONFIGURED \| DISABLED`) | `workforce:read` / `workforce:create` |
| `GET / PATCH` | `/api/v1/agents/:id` | Chi tiết / cập nhật cấu hình Agent (tạo `agent_versions` mới khi đổi instruction/schema) | `workforce:read` / `workforce:update` |
| `POST` | `/api/v1/agents/:id/activate` & `/deactivate` | Kích hoạt (`CONFIGURED`) / Vô hiệu hóa (`DISABLED`) cấu hình Agent | `workforce:activate` / `workforce:deactivate` |
| `GET` | `/api/v1/audit-logs` | Truy vấn nhật ký kiểm toán bất biến (ẩn mọi bí mật/token) | `audit:read` (`COMPANY_OWNER` / `ORGANIZATION_ADMIN`) |

### 2.4 Projects, Tasks & Events (Phase 1.3–1.5)
- `GET / POST / PATCH /api/v1/projects`, `/api/v1/projects/:id`
- `GET / POST /api/v1/tasks`, `/api/v1/tasks/:id`, `/cancel`, `/pause`, `/resume`, `/retry` (`POST /api/v1/tasks` trả `202 Accepted` khi kích hoạt Workflow từ Phase 2)
- `GET /api/v1/events/stream` (**NestJS SSE** stream theo `organizationId` & quyền đọc)
- `GET /api/v1/events/since?cursor=...` (Catch-up API khôi phục sự kiện lỡ khi reconnect)

### 2.5 Workflows, Approvals, Knowledge, Files, AI Models, Tools & Usage (Phase 2+)
- `GET / POST /api/v1/workflows`, `GET / POST /api/v1/approvals/:id/resolve` (gửi Temporal Signal `approvalResolvedSignal`)
- `GET / POST /api/v1/knowledge/collections`, `/documents`, `/search`
- `POST /api/v1/files/upload` & `GET /api/v1/files/:id/signed-url` (qua `ObjectStoragePort`)
- `GET / POST / PATCH /api/v1/models/providers`, `/models/configs`, `/tools`, `/integrations/connections`
- `GET /api/v1/analytics/executive-summary`, `/costs`, `/performance`
