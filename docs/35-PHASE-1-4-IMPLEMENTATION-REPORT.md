# 35. Báo Cáo Triển Khai Phase 1.4 — Virtual Headquarters (`VIRTUAL_HQ`)

> **Dự án:** CH AI CORPORATION
> **Nhánh phát triển:** `feature/phase-1.4-virtual-headquarters` (từ `main` tại `ac4eb78`, tag `phase-1.3-accepted`)
> **Ngày hoàn thành:** 2026-12-03
> **Trạng thái:** Hoàn thành triển khai & kiểm thử trên feature branch — chờ Chủ sở hữu review & nghiệm thu

---

## 1. Mục Tiêu & Phạm Vi Đã Hoàn Thành

Phase 1.4 bổ sung giao diện thứ hai của kiến trúc Dual-Mode (`VIRTUAL_HQ`) gắn trực tiếp với cùng nguồn dữ liệu thật trên PostgreSQL 18 và Valkey 9 đã thiết lập ở Phase 1.1–1.3:

1. **Giải phóng & đóng nhánh Phase 1.3 sạch sẽ:** Hoàn thành commit hardening Phase 1.3 (`acf6268`), hợp nhất `--no-ff` vào `main` (`ac4eb78`), đẩy tag `phase-1.3-accepted` và rẽ nhánh `feature/phase-1.4-virtual-headquarters`.
2. **Backend Aggregation Module (`apps/server/src/modules/headquarters/`):**
   - `GET /api/v1/headquarters/overview`: Tổng hợp đơn-lượt (`groupBy`) từ `departments`, `projects`, `tasks`, `department_members`, `agent_profiles`, `user_role_assignments` và `HealthService` (chỉ trả chi tiết B1 cho `COMPANY_OWNER` / `ORGANIZATION_ADMIN`).
   - `GET /api/v1/headquarters/floors/:floorNumber`: Trả dữ liệu tầng cụ thể (`F10`, `F9`, `F8–F1+`, `B1`).
   - `GET /api/v1/headquarters/departments/:departmentId/summary`: Trả hồ sơ chi tiết cho `DepartmentInspector` (cưỡng chế tổ chức, `departmentScopes` và `project_members`).
3. **Contracts Dùng Chung (`packages/contracts/src/headquarters.ts`):** Chuẩn hóa schema Zod cho `HeadquartersOverviewDto`, `HeadquartersFloorDto`, `HeadquartersDepartmentSummaryDto`, `HeadquartersDepartmentInspectorDto`, `DepartmentOperationalStatus`.
4. **Frontend 3D Lazy-Loaded + 2D Fallback (`apps/web/src/features/virtual-headquarters/`):**
   - Cài đặt đúng bộ tương thích `three@0.187.0`, `@react-three/fiber@9.8.2`, `@types/three@0.187.0` theo React `19.3.1` và TypeScript `6.0.3` (không dùng R3F v8/v10 alpha, không dùng `@react-three/drei` phụ thuộc CDN).
   - Tách route `/hq` qua `React.lazy` trong [router.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/app/router.tsx) và tách `VirtualHQCanvas` qua `React.lazy` trong [HeadquartersPage.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/features/virtual-headquarters/components/HeadquartersPage.tsx).
   - Triển khai đầy đủ tòa nhà tương tác F10 Executive (`EXEC-*` + Human Executives), F9 Reserved (hoặc phòng ban động thứ 9 nếu đã tạo), F8–F1 các phòng ban, B1 Infrastructure, `FloorNavigation` hỗ trợ phím mũi tên, `DepartmentInspector` hỗ trợ `Escape`, `HeadquartersToolbar` (Overview, Focus Selected, Zoom In/Out, Reset View, Cutaway 3 mức, Switch 2D/3D, Refresh) và `BuildingFallback2D`.
5. **Dual-Mode & Context Preservation:**
   - Kích hoạt `ModeSwitcher` trong [AppShell.tsx](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/app/AppShell.tsx), đồng bộ URL/Zustand (`selectedDepartmentId`, `selectedFloorNumber`, `lastWorkspacePath`) giữa Workspace và Virtual HQ.
   - Hỗ trợ `user_preferences.defaultStartupMode === 'VIRTUAL_HQ'` tự điều hướng một lần khi đăng nhập vào `/`, không chặn thao tác quay lại Workspace sau đó.
6. **Hardening Độ Tương Phản UI (`packages/ui/src/components/Badge.tsx`):** Nâng tương phản Light mode của badge trạng thái (`text-emerald-800`, `text-amber-800`, `text-rose-800`) để vượt `>= 4.5:1` trên cả nền xám nhạt của B1 2D Fallback.

---

## 2. Tuân Thủ Phạm Vi (Strict Scope Protection)

- **Chưa triển khai và không giả lập:** Temporal workflows (`@temporalio/*`), Vercel AI SDK 7 (`ai`), trạng thái AI chạy thật (`ONLINE` / `WORKING` / `BUSY`), Python Workers (`workers/python`), Outbox Relay / SSE stream thời gian thực (thuộc Phase 1.5), hay cơ chế thanh toán/cước SaaS thương mại.
- **Số liệu AI hiển thị trung thực:** Chỉ hiển thị cấu hình blueprint `DRAFT` / `CONFIGURED` / `DISABLED` theo cột `agent_profiles.config_status`.
- **Trạng thái phòng ban Phase 1.4 (`DepartmentOperationalStatus`):** Tính tất định hoàn toàn từ dự án/công việc thật (`ATTENTION_REQUIRED > ACTIVE_WORK > OPEN_WORK > QUIET`), cập nhật qua TanStack Query REST polling 30 giây, focus cửa sổ và nút `Refresh`.
