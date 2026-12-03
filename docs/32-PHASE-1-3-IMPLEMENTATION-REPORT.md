# 32. Báo Cáo Triển Khai Phase 1.3 — Enterprise Workspace & Business Operations

> **Ngày hoàn thành:** 2026-12-03
> **Nhánh phát triển:** `feature/phase-1.3-enterprise-workspace` (tách từ `main` commit `081812d` / tag `phase-1.2-accepted`)
> **Trạng thái:** **COMPLETED & VERIFIED** — Dừng chờ Chủ sở hữu đánh giá trước khi phê duyệt Phase 1.4

---

## 1. Năng Lực Nghiệp Vụ Đã Triển Khai (7 Miền Kết Nối)

### 1.1 Project Management (`modules/projects/`)
- Đầy đủ CRUD, lọc theo phòng ban/trạng thái/ưu tiên, tìm kiếm, sắp xếp, phân trang server-side và lưu trữ mềm (`POST /api/v1/projects/:id/archive`).
- Trạng thái dự án: `DRAFT`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`; độ ưu tiên: `LOW`, `NORMAL`, `HIGH`, `URGENT`.
- Khóa lạc quan (`version` check) trả HTTP `409 OPTIMISTIC_LOCK_CONFLICT` khi ghi đè đồng thời; chống trùng `code` trong cùng `organizationId`.
- Thành viên dự án (`project_members`) với 4 vai trò nhân sự con người: `PROJECT_OWNER`, `PROJECT_MANAGER`, `CONTRIBUTOR`, `PROJECT_VIEWER`.
- **Chính sách tách biệt AI Agent:** Từ chối gán UUID của `agent_profiles` vào `project_members` (`AI_AGENT_ASSIGNMENT_NOT_ALLOWED`); bảo vệ `PROJECT_OWNER` không thể bị xóa hoặc hạ vai trò trái phép.
- **Công thức tính tiến độ (`calculateProjectProgressPercent`):** `Math.round((completedDoneTasks / totalNonCancelledTasks) * 100)` (trả `0%` nếu chưa có task hợp lệ; không giả lập số liệu).

### 1.2 Human-Managed Task Management (`modules/tasks/`)
- CRUD tác vụ kinh doanh (`BACKLOG`, `TODO`, `IN_PROGRESS`, `BLOCKED`, `IN_REVIEW`, `DONE`, `CANCELLED`), khóa lạc quan `version`, mã tự sinh theo dự án (`<PROJECT_CODE>-T<n>`).
- Phân cấp cha–con (`parentTaskId`): kiểm tra cùng `organizationId`, cùng `projectId`, chống tự tham chiếu, chống vòng lặp (`TASK_CIRCULAR_HIERARCHY`) và giới hạn độ sâu tối đa `5` tầng (`MAX_TASK_HIERARCHY_DEPTH = 5`) bên trong transaction.
- **Chuyển trạng thái chính thức (`task-rules.ts`):** Chặn nhảy cóc bất hợp lệ (`BACKLOG -> DONE` trả `400`); tác vụ đã `DONE` chỉ được mở lại về `IN_PROGRESS` qua `POST /api/v1/tasks/:id/reopen` kèm lý do bắt buộc (`reason`).
- **Phân công nhân sự con người:** Chỉ cho phép user con người trạng thái `ACTIVE`, cùng `organizationId`, có quyền/thành viên hợp lệ trên dự án (từ chối `PROJECT_VIEWER` và từ chối UUID AI Agent).
- **Bình luận tác vụ (`task_comments`):** Tạo, sửa (`authorOnly`), xóa mềm (`author` hoặc org admin), render text thoát XSS an toàn qua React.
- **Ghi chú Task Dependencies (Mục 4.2):** Đã đánh giá và giữ phân cấp cha–con + trạng thái `BLOCKED` cho Phase 1.3; bảng `task_dependencies` DAG đầy đủ giữ nguyên cho giai đoạn điều phối quy trình (Phase 2) để không tạo động cơ workflow thứ hai.

### 1.3 Department Workspace Mở Rộng (`modules/departments/`)
- Bổ sung 6 endpoint workspace cho từng phòng ban (`overview`, `projects`, `tasks`, `members`, `workforce`, `activity`) và mở rộng trang `DepartmentDetailsPage.tsx` thành 6 tab vận hành thật.
- Tôn trọng ranh giới `departmentScopes` và tư cách `project_members`; AI Workforce chỉ hiển thị trạng thái cấu hình trung thực (`DRAFT`, `CONFIGURED`, `DISABLED`).

### 1.4 Executive Dashboard (`modules/dashboard/`)
- Triển khai `GET /api/v1/dashboard/overview` sử dụng truy vấn tổng hợp SQL một lượt theo phạm vi truy cập người dùng (không N+1, không số liệu giả):
  - Thống kê dự án theo trạng thái, tổng/mở/đang chạy/bị chặn/quá hạn/hoàn thành tác vụ.
  - Bảng phân bổ tải trọng theo từng phòng ban (số dự án, open/overdue/done tasks, configured AI agents).
  - Empty state hướng dẫn tạo dự án khi tổ chức chưa có dữ liệu vận hành.

### 1.5 Activity Timeline (`modules/activity/`)
- Tách biệt hoàn toàn bảng `activity_events` khỏi `audit_logs` bảo mật; hỗ trợ lọc `departmentId`, `projectId`, `taskId`, `eventType`, `q` theo phạm vi quyền đọc.
- Tạo sự kiện nguyên tử trong cùng database transaction cho 15 loại sự kiện nghiệp vụ (`PROJECT_*`, `TASK_*`, `FILE_*`) kèm cơ chế che giấu khóa nhạy cảm `sanitizeAuditMetadata`.

### 1.6 Notification Center (`modules/notifications/`)
- Thông báo riêng tư bền vững trong PostgreSQL (`recipientUserId = principal.userId`, tự động bỏ qua nếu tự thao tác cho chính mình) khi gán/chuyển task, thêm vào dự án, đổi trạng thái hoặc bình luận mới.
- Đủ 5 endpoint `/api/v1/notifications/*`, truy cập chéo sang thông báo của người dùng khác bị chặn `404`.
- Frontend `NotificationBell` dùng polling có kiểm soát qua TanStack Query (`refetchInterval: 30_000`), chưa triển khai WebSocket/SSE (giữ đúng ranh giới Phase 1.5).

### 1.7 Deliverables & File Management (`modules/files/`)
- Tái sử dụng hoàn toàn `OBJECT_STORAGE_PORT` (`LocalFilesystemStorageAdapter`), tuyệt đối không lưu binary trong PostgreSQL và không mở URL công khai.
- Kiểm tra magic bytes thực tế (`validateUploadedFileContent`) theo MIME cho PDF (`%PDF-`), PNG, JPEG, WEBP, Office OpenXML (`PK`), JSON và UTF-8 text/CSV/Markdown; chặn tuyệt đối chữ ký thực thi PE/MZ, ELF, Mach-O, shebang `#!` và phần mở rộng thực thi (`.exe`, `.bat`, `.sh`, `.ps1`, `.js`...).
- Giới hạn kích thước (`413 PayloadTooLargeException`), rate-limit upload trên Valkey 9 (`30 req/min/user`), rollback xóa object nếu lưu DB thất bại, và đánh dấu `DELETE_FAILED` nếu xóa storage lỗi.
- **Lưu ý Antivirus:** Cột `av_scan_status` ghi nhận rõ `NOT_INTEGRATED` do chưa tích hợp nhà cung cấp quét virus bên thứ ba.

---

## 2. Thay Đổi Cơ Sở Dữ Liệu & Migrations (`packages/database`)

- **Migration mới:** `packages/database/migrations/0002_phase_1_3_enterprise_workspace.sql` + `meta/0002_snapshot.json` + cập nhật `meta/_journal.json`.
- **9 bảng mới sử dụng `DEFAULT uuidv7()` gốc PostgreSQL 18:**
  1. `projects`
  2. `project_members`
  3. `tasks`
  4. `task_comments`
  5. `activity_events`
  6. `notifications`
  7. `file_assets`
  8. `project_file_links`
  9. `task_file_links`
- **Nâng cấp tương thích Phase 1.2 -> 1.3:** Migration `0002` chứa câu lệnh SQL idempotent (`ON CONFLICT DO NOTHING`) tự động bổ sung 15 quyền Phase 1.3 (`projects:*`, `tasks:*`, `activity:read`, `files:*`) vào `permissions` và ánh xạ vào `role_permissions` hiện hữu, đồng thời cập nhật `packages/database/src/seed.ts`.

---

## 3. Routes Frontend Đã Triển Khai (`apps/web`)

| Route | Component | Chức năng chính |
|---|---|---|
| `/` | `ExecutiveDashboardPage` | Dashboard tổng hợp SQL thật từ `/dashboard/overview` |
| `/projects` | `ProjectsListPage` | Danh sách dự án, lọc, tìm kiếm, sắp xếp, phân trang |
| `/projects/new` | `CreateProjectPage` | Khởi tạo dự án + gán quản lý nhân sự |
| `/projects/:id` | `ProjectDetailPage` | 5 tab (`Overview`, `Tasks`, `Members`, `Files`, `Activity`) + Edit + Archive |
| `/tasks` | `TasksWorkspacePage` | Task List & Kanban Board 7 cột (persist API, rollback lỗi), bộ lọc đa chiều |
| `/tasks/:id` | `TaskDetailPage` | Sửa tác vụ, chuyển trạng thái, reopen kèm lý do, subtasks, comments, attachments, activity |
| `/departments/:id` | `DepartmentDetailsPage` | Mở rộng 6 tab Workspace (`Overview`, `Projects`, `Tasks`, `Human Members`, `AI Workforce`, `Activity`) |
| `/activity` | `ActivityFeedPage` | Dòng thời gian hoạt động toàn công ty trong phạm vi quyền |

---

## 4. Hạng Mục Hoãn Theo Phạm Vi & Đề Xuất Tiếp Theo
- **Không triển khai trong Phase 1.3:** Virtual HQ 3D (`three`, `@react-three/*`), WebSocket/Outbox/SSE realtime (Phase 1.5), Temporal Server/Workers (Phase 2), Vercel AI SDK 7 & chạy AI Agent thật (Phase 2+), Python Workers (Phase 4).
- **Đề xuất bước tiếp theo:** Chủ sở hữu kiểm thử nghiệm thu `feature/phase-1.3-enterprise-workspace`; sau khi chấp thuận, hợp nhất vào `main`, gắn tag nghiệm thu và chuyển sang **Phase 1.4 — Virtual Headquarters & 3D Navigation** (R3F v9 lazy-loaded + 2D fallback).
