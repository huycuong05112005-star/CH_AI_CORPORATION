# 11. Thiết Kế Cơ Sở Dữ Liệu (Database Design)

> **Trạng thái tài liệu:** Architecture Rebaseline (PostgreSQL 18.x + `pgvector 0.8.x` + Drizzle ORM + Drizzle Kit · Đã triển khai migration `0000`–`0003`)
> **Tham chiếu liên quan:** [database-erd.mmd](./diagrams/database-erd.mmd), [08-ENTERPRISE-ARCHITECTURE.md](./08-ENTERPRISE-ARCHITECTURE.md), [15-SECURITY-ARCHITECTURE.md](./15-SECURITY-ARCHITECTURE.md)

---

## 1. Chiến Lược Cơ Sở Dữ Liệu, Drizzle ORM & UUIDv7

- **Hệ quản trị:** **PostgreSQL 18.x** kèm extension **`pgvector 0.8.x`** (bật qua SQL migration `CREATE EXTENSION IF NOT EXISTS vector;`).
- **ORM & Migration:** **Drizzle ORM** và **Drizzle Kit** với **version-controlled SQL migrations** (`packages/database`). **Nghiêm cấm** sử dụng `drizzle-kit push` ở môi trường production; mọi thay đổi schema đều đi qua SQL migration có kiểm soát phiên bản.
- **Chính sách khóa chính (UUIDv7 Policy):**
  - Tận dụng hàm **`uuidv7()` gốc của PostgreSQL 18** (`DEFAULT uuidv7()`) cho khóa chính của các thực thể nghiệp vụ, tối ưu thứ tự B-tree theo thời gian và loại bỏ phụ thuộc thư viện sinh UUID bên ngoài ở tầng DB.
  - Khi cần khóa idempotency hoặc định danh trước khi commit (VD: `correlationId`, `outbox_events` batch), ứng dụng TypeScript có thể sinh UUIDv7 hợp lệ RFC 9562 và truyền tường minh vào cột `uuid`.
- **Tách biệt Database Temporal & Database Nghiệp vụ:**
  - DB nghiệp vụ (`ch_ai_corp`) chỉ chứa bảng dữ liệu kinh doanh qua Drizzle ORM.
  - DB Temporal (`temporal`, `temporal_visibility` từ Phase 2) dùng user, mật khẩu và vòng đời migration hoàn toàn độc lập với DB nghiệp vụ. Ở môi trường local dev có thể chạy trên cùng instance PostgreSQL nhưng bắt buộc tách database, credentials và quyền sở hữu.
- **Sẵn sàng Đa tổ chức (Organization Isolation):** Mọi bảng gốc đều mang `organization_id UUID NOT NULL REFERENCES organizations(id)`. Mọi truy vấn tầng ứng dụng bắt buộc lọc theo `organizationId` hiện hành.
- **Xóa mềm, Khóa lạc quan & Bất biến:**
  - `organizations`, `users`, `departments`, `projects`, `agent_profiles`, `knowledge_documents`, `file_assets`: hỗ trợ `deleted_at TIMESTAMPTZ` (soft delete).
  - `audit_logs`, `agent_versions`, `usage_records`, `cost_records`: **append-only / bất biến**, không cho phép xóa hoặc sửa đè.
  - Bảng có cạnh tranh trạng thái (`tasks`, `approvals`, `workflows`) mang `version BIGINT NOT NULL DEFAULT 0` cho Optimistic Concurrency Control và `aggregateVersion` sự kiện.
  - Chính sách lưu trữ (Data Retention): `user_sessions` hết hạn dọn định kỳ; `outbox_events` đã phát giữ tối thiểu 7–30 ngày cho catch-up; `audit_logs` lưu dài hạn theo chính sách tuân thủ.

Xem sơ đồ ERD tổng thể tại [database-erd.mmd](./diagrams/database-erd.mmd).

---

## 2. Phân Loại Thực Thể Theo Lộ Trình Triển Khai

| Giai đoạn | Bảng dữ liệu | Ghi chú |
|---|---|---|
| **Phase 1.1** | Foundation only (`pgvector` extension enabled, health/migration verification) | Không tạo sớm bảng nghiệp vụ ở Phase 1.1. |
| **Phase 1.2** | `organizations`, `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `user_preferences`, `departments`, `department_members`, `agent_profiles`, `agent_versions`, `audit_logs` | Các thực thể thật phục vụ Auth, Org, 8 Phòng ban, AI Workforce Registry tĩnh & Audit. |
| **Phase 1.3** | `projects`, `project_members`, `tasks`, `task_comments`, `activity_events`, `notifications`, `file_assets`, `project_file_links`, `task_file_links` | Đã triển khai qua migration `0002_phase_1_3_enterprise_workspace.sql` (`DEFAULT uuidv7()`). (`task_dependencies` lùi sang Phase 2 cùng Workflow DAG; `av_scan_status = 'NOT_INTEGRATED'`). |
| **Phase 1.4–1.5** | `organization_event_counters`, `outbox_events` (migration `0003_phase_1_5_transactional_outbox.sql`) | Phase 1.4 bổ sung `HeadquartersModule` đọc PostgreSQL 18; Phase 1.5 bổ sung Transactional Outbox (`uuidv7()`, sequence khóa hàng, 5 indexes) & hạ tầng SSE catch-up. |
| **Phase 2+** | `model_providers`, `model_configurations`, `tool_definitions`, `tool_connections`, `integration_credential_references`, `agent_tools`, `agent_knowledge_access`, `workflows`, `approvals`, `deliverables`, `knowledge_collections`, `knowledge_documents`, `document_chunks`, `usage_records`, `cost_records` | Gắn kết Temporal (`temporal_workflow_id`), Vercel AI SDK 7, RAG `pgvector`, Approvals & Metering. |

---

## 3. Đặc Tả Các Bảng Trọng Yếu

### 3.1 Tổ chức, Người dùng & Phiên đăng nhập (Phase 1.2)
- **`organizations`**: `id (UUID PK DEFAULT uuidv7())`, `code (UNIQUE)`, `name`, `slug (UNIQUE)`, `description`, `branding_config (JSONB)`, `timezone`, `locale`, `status (ACTIVE|INACTIVE)`, `default_budget_monthly_usd`, `created_at`, `updated_at`, `deleted_at`.
- **`users`**: `id (UUID PK DEFAULT uuidv7())`, `organization_id (FK)`, `email`, `password_hash` (Argon2id), `full_name`, `avatar_url`, `status (ACTIVE|INVITED|SUSPENDED)`, `mfa_enabled`, `last_login_at`, `created_at`, `updated_at`, `deleted_at`. *Unique index:* `(organization_id, LOWER(email)) WHERE deleted_at IS NULL`.
- **`user_sessions`**: `id (UUID PK DEFAULT uuidv7())`, `user_id (FK)`, `organization_id (FK)`, `refresh_token_hash (TEXT UNIQUE)`, `token_family_id (UUID)`, `user_agent`, `ip_address`, `expires_at`, `revoked_at`, `revoked_reason`, `created_at`. Hỗ trợ refresh token rotation và phát hiện dùng lại token cũ (reuse detection).
- **`roles`, `permissions`, `role_permissions`, `user_role_assignments`**: RBAC chuẩn (`scope_type`: `ORG | DEPARTMENT | PROJECT`, `scope_id UUID`).
- **`user_preferences`**: `user_id (PK, FK)`, `default_startup_mode (VIRTUAL_HQ|ENTERPRISE_WORKSPACE)`, `last_selected_mode`, `theme (LIGHT|DARK|SYSTEM)`, `locale`, `timezone`, `sidebar_collapsed (BOOLEAN)`, `reduced_motion (BOOLEAN)`, `lite_2d_fallback (BOOLEAN)`, `updated_at`.

### 3.2 Phòng ban & AI Workforce Registry (Phase 1.2)
- **`departments`**: `id (UUID PK DEFAULT uuidv7())`, `organization_id (FK)`, `code`, `name`, `description`, `floor_number (INT)`, `parent_department_id (FK self nullable)`, `display_order (INT)`, `spatial_slot_config (JSONB)`, `manager_user_id (FK nullable)`, `manager_agent_id (FK nullable)`, `config (JSONB)`, `is_active (BOOLEAN)`, `created_at`, `updated_at`, `deleted_at`. *Unique index:* `(organization_id, code) WHERE deleted_at IS NULL`.
- **`department_members`**: `id (PK)`, `department_id (FK)`, `user_id (FK)`, `member_role`, `joined_at`. *Unique:* `(department_id, user_id)`.
- **`agent_profiles`**: `id (UUID PK DEFAULT uuidv7())`, `organization_id (FK)`, `department_id (FK)`, `code`, `name`, `avatar_ref`, `job_title`, `agent_tier (EXECUTIVE|MANAGER|SPECIALIST)`, `description`, `responsibilities (JSONB)`, `config_status (DRAFT|CONFIGURED|DISABLED)`, `system_instruction_ref (TEXT)`, `model_policy_ref (JSONB)`, `tool_config_ref (JSONB)`, `knowledge_scope_ref (JSONB)`, `input_schema (JSONB)`, `output_schema (JSONB)`, `execution_limits (JSONB)`, `budget_limits (JSONB)`, `evaluation_criteria (JSONB)`, `current_version (INT)`, `created_at`, `updated_at`, `deleted_at`. *Unique index:* `(organization_id, code) WHERE deleted_at IS NULL`.
- **`agent_versions`**: `id (UUID PK DEFAULT uuidv7())`, `agent_id (FK agent_profiles)`, `version_number (INT)`, `snapshot_config (JSONB)`, `change_reason`, `created_by (FK users)`, `created_at`. *Unique:* `(agent_id, version_number)`.

### 3.3 Dự án, Tác vụ, Tệp & Sự kiện (Phase 1.3–2)
- **`projects` & `project_members`**: Quản lý dự án (`organization_id`, `department_id`, `code`, `name`, `owner_user_id`, `manager_user_id nullable`, `status (DRAFT|ACTIVE|ON_HOLD|COMPLETED|ARCHIVED)`, `priority (LOW|NORMAL|HIGH|URGENT)`, `version`).
- **`tasks` & `task_comments`**: `tasks` gồm `id (PK DEFAULT uuidv7())`, `organization_id (FK)`, `project_id (FK)`, `parent_task_id (FK self nullable)`, `department_id (FK)`, `created_by_user_id (FK)`, `assignee_user_id (FK nullable — human-only ở Phase 1.3)`, `code`, `title`, `description`, `priority (LOW|NORMAL|HIGH|URGENT)`, `status (BACKLOG|TODO|IN_PROGRESS|BLOCKED|IN_REVIEW|DONE|CANCELLED)`, `start_date`, `due_date`, `completed_at`, `version`, `created_at`, `updated_at`, `deleted_at`. `task_comments` lưu trao đổi nghiệp vụ theo tác vụ.
- **`file_assets`, `project_file_links`, `task_file_links`**: `file_assets` gồm `id (PK DEFAULT uuidv7())`, `organization_id (FK)`, `uploaded_by_user_id (FK)`, `original_filename`, `mime_type`, `size_bytes`, `sha256_checksum`, `storage_provider (LOCAL_FS)`, `storage_key`, `av_scan_status (NOT_INTEGRATED|PENDING|CLEAN|INFECTED|SCAN_FAILED)`, `created_at`, `deleted_at`. Hai bảng link gắn tệp với dự án/tác vụ mà không buộc `project_id`/`task_id` vào nhân `file_assets`.
- **`activity_events` & `notifications`**: Nhật ký hoạt động tổ chức/phòng ban (không sửa đè) và thông báo riêng tư theo `recipient_user_id` (`read_at`).
- **`organization_event_counters` & `outbox_events` (Phase 1.5):** `organization_event_counters` giữ `organization_id (PK)` và `last_sequence (BIGINT)` để cấp `organization_sequence` đơn điệu khóa hàng trong transaction nghiệp vụ; `outbox_events` dùng `id (PK DEFAULT uuidv7())`, `visibility_scope (ORGANIZATION|DEPARTMENT|PROJECT|USER)`, `payload (JSONB compact)`, `idempotency_key`, `attempts`, `locked_by`, `lease_expires_at`, `published_at`, `dead_lettered_at`, kèm `uq_outbox_org_seq`, `uq_outbox_org_idempotency`, `idx_outbox_unpublished_poll`, `idx_outbox_replay_scope` và `idx_outbox_retention` (`OUTBOX_RETENTION_HOURS = 168`).
- **`task_dependencies`, `approvals`, `deliverables`, `knowledge_collections`, `knowledge_documents`, `document_chunks` (`embedding VECTOR(1536)` + HNSW index), `usage_records`, `cost_records`**: Thuộc Phase 2+ (Temporal / AI / RAG).

---

## 4. Quy Tắc Toàn Vẹn & Xóa Dữ Liệu

- Không dùng `ON DELETE CASCADE` trên bảng nghiệp vụ cốt lõi (`organizations`, `users`, `departments`, `projects`, `tasks`, `agent_profiles`). Phòng ban đã có dữ liệu lịch sử chỉ được `deactivate` (`is_active = false`), không xóa cứng.
- Ranh giới truy vấn (Query Boundary): Mọi repository trong một module NestJS chỉ truy vấn bảng thuộc quyền sở hữu của module đó (`table ownership`), không JOIN chéo vào bảng nội bộ của module khác.
