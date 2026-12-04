# 41. Báo Cáo Kiểm Toán Phát Hành Cuối & Nghiệm Thu Phase 1.5

> **Dự án:** CH AI CORPORATION
> **Giai đoạn nghiệm thu:** Phase 1.5 — Transactional Outbox, Realtime SSE & Dual-Mode Synchronization
> **Nhánh phát triển:** `feature/phase-1.5-realtime-dual-mode` (cơ sở `b2a44fb` + hardening commit kiểm toán cuối) -> hợp nhất `--no-ff` vào `main` kèm tag `phase-1.5-accepted`
> **Ngày phát hành:** 2026-12-04

---

## 1. Kiểm Toán Kho Lưu Trữ Git & Bí Mật (Repository & Secrets Audit)

- **Nhánh & Commit nguồn ban đầu:** `feature/phase-1.5-realtime-dual-mode` tại `b2a44fb` khớp `origin/feature/phase-1.5-realtime-dual-mode`.
- **Kiểm tra bí mật & tệp cấm:** `git ls-files` xác nhận chỉ có `.env.example` và các adapter trong repo; không có `.env`, khóa riêng `.pem`/`.key`, chứng chỉ, `node_modules`, `dist`, `test-results` hay `.local-storage` được theo dõi trong Git.
- **Kiểm tra định dạng diff:** `git diff --check` đạt exit `0` trước khi commit và merge.

---

## 2. Kết Quả Rà Soát Bảo Mật Kết Nối SSE Đang Mở (Live Permission Revocation Audit)

Quá trình kiểm toán phát hành phát hiện và khắc phục triệt để điểm hở tiềm ẩn trên các kết nối SSE dài hạn (`GET /api/v1/events/stream`):

1. **Làm mới động Vai trò & Phạm vi Phòng ban (`user_role_assignments`):**
   - Trước audit, `AuthGuard` gán snapshot `roles`, `permissions`, `departmentScopes` vào `principal` lúc mới mở kết nối SSE; `RealtimeVisibilityService` đọc `isOrgAdmin(principal)` và `principal.departmentScopes` từ bộ nhớ.
   - **Đã khắc phục trong [realtime-visibility.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/application/realtime-visibility.service.ts):** `resolveVisibilityContext()` truy vấn trực tiếp `AuthorizationService.resolveAccessContext(organizationId, userId)` song song với `department_members` và `project_members` từ PostgreSQL 18 trên mỗi lần drain/catch-up. Khi vai trò (`ORGANIZATION_ADMIN` -> `EMPLOYEE` hoặc đổi `scopeDepartmentId`) bị hạ/thu hồi, kết nối SSE đang mở lập tức áp dụng quyền mới và ẩn sự kiện ngoài phạm vi.
2. **Thu hồi toàn bộ vai trò & Thu hồi phiên (`user_sessions` / `users.status`):**
   - **Đã tăng cường trong [events.service.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/server/src/modules/realtime/application/events.service.ts):** `isSessionStillValid()` kiểm tra song song `user_sessions.revoked_at IS NULL`, `user_sessions.expires_at > now()`, `users.deleted_at IS NULL`, `users.status = 'ACTIVE'`, `tokenExpiresAt` và `visibilityService.hasActiveRole()`. Nếu phiên bị thu hồi hoặc toàn bộ vai trò bị xóa trong khi SSE đang mở, stream lập tức phát `event: system.auth_expired` và đóng kết nối.
3. **Thành viên phòng ban & dự án (`department_members` & `project_members`):**
   - `RealtimeVisibilityService` đọc mới từ PostgreSQL ở mọi lần đánh thức; việc xóa khỏi `department_members` hoặc `project_members` (hoặc đặt `status !== 'ACTIVE'`) lập tức chặn sự kiện tiếp theo trên stream đang mở mà vẫn tiến cursor an toàn (`system.cursor`).

---

## 3. Cursor Replay, `410 STALE_CURSOR`, Resync & Phục Hồi Valkey

- **Server-side:** `CursorService` bảo vệ cursor HMAC-SHA256 `v1.<payload>.<sig>` qua `timingSafeEqual`, chặn cross-org (`403`), cursor lỗi (`400`), và trả `410 STALE_CURSOR` khi sequence rơi trước cửa sổ retention (`OUTBOX_RETENTION_HOURS = 168`).
- **Valkey Disconnect Recovery:** `ValkeyService.subscribeOrgWakeups()` duy trì subscriber riêng tự backoff reconnect và phát `onStateChange('up', true)` khi khôi phục; `RealtimeHubService` gửi frame `system.status` và đánh thức `drainCatchUpLoop()` trên mọi SSE stream đang mở để kéo bù toàn bộ sự kiện từ PostgreSQL.
- **Client-side (`RealtimeSyncClient`):** [realtime-sync-client.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/shared/realtime/realtime-sync-client.ts) đã được bổ sung bắt trực tiếp `ApiClientError(410)` ngay trong `runCatchUp()` (ngoài xử lý 410 tại `/events/stream` và `system.resync_required`) để xóa cursor cũ, đặt `RESYNCING`, gọi `invalidateAllWorkspaceAndHqQueries()`, và kết nối lại sạch sẽ.

---

## 4. Kết Quả Kiểm Chứng Toàn Bộ Các Cổng Phát Hành & Regression Phase 1.2 – 1.5

Chạy lại đầy đủ sau các chỉnh sửa hardening cuối cùng trên môi trường Docker thật (**PostgreSQL 18 + `pgvector`** và **Valkey 9**):

| Cổng kiểm thử | Lệnh / Phạm vi | Kết quả quan sát |
|---|---|---|
| Schema & Migration | `pnpm db:check` & `pnpm db:migrate` | Exit `0` (`Everything's fine`, `0000`–`0003` OK) |
| Lint & Dependency Boundaries | `pnpm lint` | Exit `0` (`12/12` turbo tasks) |
| Typecheck Strict | `pnpm typecheck` | Exit `0` (`12/12` turbo tasks) |
| Production Build | `pnpm build` | Exit `0` (`7/7` packages) |
| Unit & PG18/Valkey9 Integration (`@ch/server`) | `pnpm test` (`9/9` files) | **`38/38` passed** (bao gồm bài test mới xác minh live SSE revocation cho `user_role_assignments`, `department_members`, `project_members`, `user_sessions` & phục hồi catch-up Valkey) |
| Frontend Component Vitest (`@ch/web` + `@ch/database` + `@ch/config`) | `pnpm test` (`@ch/web`: `5/5`, `@ch/database`: `1/1`, `@ch/config`: `1/1`) | Web **`17/17` passed**, Database **`2/2` passed**, Config **`3/3` passed** |
| Playwright Chromium E2E Regression + Dual-Mode (`Phase 1.2 – 1.5`) | `pnpm --filter @ch/web test:e2e` (stack thật: `dist/main.js` + `dist/bootstrap/outbox-relay.worker.js` + `vite preview`) | **`6/6` passed (`1.2m`)**: `phase-1-2` (`3.5s`), `phase-1-3` (`4.8s`), `phase-1-3.wcag-a11y` (`21.3s`, `AXE_FINDINGS_JSON=[]`), `phase-1-4` A–E & H (`13.2s`, `hqReadyMs: 725`, `174 calls · 6356 tris`), `phase-1-4` F–G (`13.3s`, `HQ_AXE_FINDINGS_JSON:[]`), `phase-1-5` (`12.1s`) |

---

## 5. Quyết Định Nghiệm Thu & Phạm Vi Phase 2

- **Kết luận:** Phase 1.5 đạt toàn bộ tiêu chí kiểm toán phát hành cuối, được hợp nhất bằng `--no-ff` vào `main` và gắn annotated tag **`phase-1.5-accepted`**.
- **Ranh giới Phase 2:** Chưa triển khai Temporal Server / `@temporalio/*`, Vercel AI SDK 7, Python Workers hay AI workflow execution runtime trong lần phát hành này; sẵn sàng cho chỉ thị bắt đầu **Phase 2** từ Chủ sở hữu.
