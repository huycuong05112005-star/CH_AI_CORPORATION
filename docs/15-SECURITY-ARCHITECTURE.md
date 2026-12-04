# 15. Kiến Trúc Bảo Mật & Quản Trị Rủi Ro (Security Architecture)

> **Trạng thái tài liệu:** Updated Post-Phase 1.5 (NestJS 12 + Argon2id + Rotating Refresh Tokens + RBAC/ABAC + Bearer Fetch SSE + HMAC Cursors + Visibility Engine)
> **Tham chiếu liên quan:** [permission-model.mmd](./diagrams/permission-model.mmd), [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md), [19-TESTING-STRATEGY.md](./19-TESTING-STRATEGY.md)

---

## 1. Xác Thực & Bảo Vệ Phiên (Phase 1.2)

- **Băm mật khẩu:** Bắt buộc dùng **Argon2id** cho mật khẩu người dùng và quy trình one-time bootstrap tài khoản `COMPANY_OWNER` (`pnpm --filter @ch/server owner:bootstrap` — tuyệt đối không hardcode mật khẩu mặc định).
- **Access & Refresh Token:**
  - Access token thời hạn ngắn (VD: 15 phút) ký bằng thuật toán an toàn (EdDSA/RS256 hoặc HS256 với secret >= 256-bit).
  - Rotating opaque Refresh Token đặt trong **`HttpOnly` cookie** (cấm lưu trong `localStorage`), chỉ lưu **hash của refresh token** trong bảng `user_sessions` cùng `token_family_id`.
  - **Reuse Detection:** Nếu một refresh token cũ đã bị thu hồi được gửi lại, backend lập tức thu hồi toàn bộ `token_family_id` của phiên đó và ghi `AuditLog`.
- **Bảo vệ Edge:** `SameSite` policy, CSRF protection, kiểm tra `Origin` header, security headers (Helmet), CORS cấu hình chặt, và rate limiting trên Redis/Valkey cho các endpoint `/api/v1/auth/*`.
- **Môi trường Local HTTP:** Tài liệu hóa rõ cấu hình cookie `Secure: false` chỉ cho `NODE_ENV=development` trên `localhost`, bắt buộc `Secure: true` ở production HTTPS.

---

## 2. Phân Quyền RBAC + ABAC Thực Dụng

- **Vai trò khởi tạo (Phase 1.2):** `COMPANY_OWNER` (quyền tối cao), `ORGANIZATION_ADMIN`, `DEPARTMENT_MANAGER`, `EMPLOYEE`, `VIEWER` (và mở rộng `PROJECT_MANAGER`, `EXTERNAL_COLLABORATOR` khi kích hoạt dự án/cộng tác ngoài ở Phase 1.3–5).
- **Quyền tường minh (Explicit Permissions):**
  - **Phase 1.2:** `organization:read/update`, `users:read/create/update/deactivate`, `departments:read/create/update/manage`, `workforce:read/create/update/activate/deactivate`, `audit:read`.
  - **Phase 1.3:** `projects:read/create/update/archive/members:manage`, `tasks:read/create/update/assign/comment/cancel`, `activity:read`, `files:read/upload/delete` (mở rộng `approvals:*`, `knowledge:*` từ Phase 2).
- **Authorization Service tập trung (Backend-First):** Mọi API phải kiểm tra quyền tại NestJS Guard/Service; không tin vào ẩn/hiện route trên Frontend. Chỉ dùng **ABAC** cho các ràng buộc cần thuộc tính tài nguyên (`organizationId` isolation, `departmentId` scope của `DEPARTMENT_MANAGER`, `projectId` membership).
- **Tách biệt AI Agent & Ràng buộc Phân Công Phase 1.3:** `AIAgent` không có tài khoản đăng nhập người dùng, không tự nâng quyền và không bao giờ vượt qua quyết định phê duyệt của con người. Trong Phase 1.3, `project_members` và `tasks` chỉ cho phép phân công cho người dùng thật (`users` thuộc cùng `organizationId` ở trạng thái `ACTIVE`), từ chối UUID thuộc `agent_profiles` với HTTP `400` (`AI_AGENT_ASSIGNMENT_NOT_ALLOWED`) để không giả lập AI execution trước Phase 2.
- **Thông báo riêng tư (`notifications`):** Mọi truy vấn và thao tác đánh dấu đã đọc bắt buộc lọc theo `organizationId` và `recipient_user_id = currentUser.id`; không lộ thông báo của người dùng khác.
- **Bảo mật kênh Realtime SSE & Catch-Up (Phase 1.5):**
  - Client dùng `fetch()` gửi `Authorization: Bearer <accessToken>` thay vì `EventSource` kèm JWT trên URL; `EventsController` từ chối mọi query parameter `token` hoặc `access_token` với HTTP `400` và tăng counter `unauthorizedStreamAttemptsTotal`.
  - SSE `id:` sử dụng opaque HMAC-SHA256 signed cursor `v1.<payload>.<sig>` kiểm chứng bằng `crypto.timingSafeEqual` và ràng buộc đúng `organizationId` (trả `403` nếu cross-org, `410 STALE_CURSOR` nếu vượt retention).
  - Mỗi chu kỳ heartbeat (`SSE_HEARTBEAT_INTERVAL_MS`), server xác minh access token chưa hết hạn (`tokenExpiresAt`) và phiên `user_sessions` chưa bị thu hồi (`revoked_at IS NULL`); tự ngắt stream khi hết hạn hoặc logout.
  - `RealtimeVisibilityService` chỉ cho phép phát `DEPARTMENT` khi user có quyền phòng ban/`department_members`, `PROJECT` khi user thuộc `project_members` active (hoặc org-wide role), và `USER` duy nhất khi `targetUserId === currentUser.id`. Khi người dùng không được xem các sự kiện trung gian trên `/events/since`, `nextCursor` vẫn tiến tới `sequence` cuối đã quét mà không làm lộ metadata sự kiện bị ẩn.
  - `GET /api/v1/events/metrics` chỉ mở cho `COMPANY_OWNER` và `ORGANIZATION_ADMIN` (`organization:read`), trả `403` cho vai trò thấp hơn.

---

## 3. Quản Trị Phê Duyệt Con Người, Bí Mật & Lưu Trữ

- **Human Approval Gate (Phase 2):** Hành động `HIGH`/`CRITICAL` (gửi email ngoài, đăng mạng xã hội, chi tiêu, xóa dữ liệu quan trọng, deploy code) bị `Permission Guard` chặn, tạo bản ghi `approvals` và đặt **Temporal Workflow** vào trạng thái chờ Signal bền vững cho tới khi con người phê duyệt.
- **Secrets Management:** Mã hóa thông tin kết nối tích hợp bằng AES-256-GCM; biến môi trường backend được validate bằng Zod (fail-fast khi thiếu cấu hình); tuyệt đối không lộ secret qua `VITE_*` hay ghi vào `audit_logs`.
- **Object Storage Security:** `ObjectStoragePort` kiểm tra path traversal, giới hạn dung lượng, kiểm tra MIME/magic bytes, chặn các tệp thực thi nguy hiểm (PE/ELF/Mach-O/script), và kiểm tra UTF-8 cho tệp text. Ở Phase 1.3 cột `av_scan_status` ghi nhận rõ `NOT_INTEGRATED` (chưa giả lập Antivirus engine); signed URL ngắn hạn ở production không mở public bucket.
- **Isolated Execution & Audit:** Code execution (Phase 4) chạy trong rootless ephemeral container hoặc `workers/python` cô lập mạng; `audit_logs` thiết kế append-only.
