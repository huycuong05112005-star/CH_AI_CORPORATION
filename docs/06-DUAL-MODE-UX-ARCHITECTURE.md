# 06. Kiến Trúc Trải Nghiệm Hai Chế Độ (Dual-Mode UX Architecture)

> **Trạng thái tài liệu:** Updated Post-Phase 1.4 Implementation (Three.js `0.187.0` + `@react-three/fiber` `9.8.2` + 2D Fallback)
> **Tham chiếu liên quan:** [dual-mode-navigation.mmd](./diagrams/dual-mode-navigation.mmd), [07-UI-UX-DESIGN-SYSTEM.md](./07-UI-UX-DESIGN-SYSTEM.md), [13-EVENT-ARCHITECTURE.md](./13-EVENT-ARCHITECTURE.md)

---

## 1. Nguyên Tắc Kiến Trúc Bắt Buộc

`Mode A — Virtual Headquarters` và `Mode B — Enterprise Workspace` là **hai giao diện của MỘT ứng dụng duy nhất**.

Quy tắc bất di bất dịch:
1. **Chung một backend, chung một nguồn sự thật:** Không xây dựng API riêng hay dữ liệu trạng thái giả cho bản 3D.
2. **Chuyển chế độ tức thì phía client:** Dùng chung React SPA và bộ định tuyến; chuyển đổi giữa `/hq/...` và `/workspace/...` không tải lại trang (`no full page reload`).
3. **Bảo toàn ngữ cảnh tuyệt đối:** Khi chuyển chế độ, toàn bộ định danh đang chọn (`selectedDepartmentId`, `selectedProjectId`, `selectedTaskId`, `selectedAgentId`), bộ lọc (`filters`), từ khóa tìm kiếm (`searchQuery`) và dữ liệu biểu mẫu đang nhập dở (`formDrafts`) được giữ nguyên.
4. **Workspace độc lập hoàn toàn:** Người dùng có thể hoàn thành 100% nghiệp vụ doanh nghiệp trong `ENTERPRISE_WORKSPACE` mà không bao giờ cần mở `VIRTUAL_HQ`. Lỗi WebGL hoặc thiết bị yếu không được làm gián đoạn vận hành.

---

## 2. Mode A — Virtual Headquarters (`VIRTUAL_HQ`)

### 2.1 Kiến trúc Không gian Tòa nhà 3D
Tòa nhà tập đoàn được dựng tối ưu hóa bằng Three.js / React Three Fiber với hình khối kiến trúc hiện đại (kính, thép, bê tông tối giản, ánh sáng phân lớp theo trạng thái thực):
- **Tầng 10 — Executive Suite:** Văn phòng Human Owner, AI CEO, AI COO, AI CTO, Quality Control Hub & Phòng họp điều phối liên phòng ban.
- **Tầng 9 — Reserved Expansion Floor:** Tầng dự phòng sẵn sàng hiển thị khi quản trị viên tạo thêm phòng ban mới qua cấu hình.
- **Tầng 1–8 — Department Floors:** Mỗi phòng ban sở hữu khu vực tầng/phòng rõ ràng, các bàn làm việc (`workstations`) đại diện cho từng `AIAgent` đã đăng ký trong phòng ban đó, kèm phòng họp nhỏ cho tác vụ đa agent.
- **Tầng B1 — Infrastructure & Data Center:** Khu vực trực quan hóa kết nối AI Gateway, Knowledge Vector Store và Execution Sandboxes.

### 2.2 Điều khiển Camera & Chuyển Cảnh Tiết Chế
4 mức góc nhìn chuẩn hóa (không xoay tự do rối mắt, hỗ trợ phím tắt `1`–`4` và `Esc` để lùi cấp):
1. `BUILDING_OVERVIEW`: Toàn cảnh tòa nhà, hiển thị tóm tắt trạng thái 8+ phòng ban.
2. `FLOOR_VIEW`: Cắt lớp/tập trung vào một tầng cụ thể.
3. `DEPARTMENT_FOCUS`: Phóng tới đúng không gian phòng ban được chọn, làm nổi bật viền ánh sáng và mở **Department Inspector Drawer**.
4. `ROOM_FOCUS` (tùy chọn): Phóng cận cảnh vị trí làm việc của một `AIAgent` cụ thể khi người dùng chọn `selectedAgentId`.

Mọi chuyển động camera đều tôn trọng `prefers-reduced-motion` (nếu bật, chuyển cảnh tức thì bằng cross-fade thay vì bay camera).

### 2.3 Dữ Liệu Thật & Máy Trạng Thái Hiển Thị
- **Phase 1.4 (Hiện tại — trước khi có AI Execution Runtime ở Phase 2+ & SSE Outbox ở Phase 1.5):** Virtual Headquarters đọc dữ liệu thật qua REST API (`GET /api/v1/headquarters/overview`, `/floors/:floorNumber`, `/departments/:departmentId/summary`) với TanStack Query (`refetchInterval: 30_000`, `refetchOnWindowFocus: true`, nút `Refresh` thủ công):
  - Hiển thị tên phòng ban, trưởng phòng (`managerName`), số thành viên con người (`humanMemberCount`), số blueprint AI (`CONFIGURED` / `DRAFT` / `DISABLED` — tuyệt đối không giả lập trạng thái AI đang chạy), số dự án, task mở/đang làm/quá hạn/tắc nghẽn/hoàn tất và hoạt động gần nhất.
  - **Quy tắc ánh xạ `DepartmentOperationalStatus` Phase 1.4 (tất định từ SQL aggregates):** `ATTENTION_REQUIRED` (có task quá hạn `overdueTasks > 0` hoặc `blockedTasks > 0`) > `ACTIVE_WORK` (`inProgressTasks > 0` hoặc `inReviewTasks > 0`) > `OPEN_WORK` (`openTasks > 0` hoặc `activeProjectCount > 0`) > `QUIET`.
- **Phase 2+ (Mục tiêu mở rộng sau Temporal & AI SDK 7):** Mở rộng sang `OFFLINE | ERROR | WAITING_FOR_APPROVAL | WORKING | COMPLETED | IDLE` theo `TaskExecution` và `Approval` Signals thật.

### 2.4 Tối Ưu Hiệu Năng & Dự Phòng Không-3D (Non-3D Fallback)
- **Code Splitting & Lazy Loading:** Toàn bộ `three@0.187.0`, `@react-three/fiber@9.8.2` và `scene/` tách qua `React.lazy` thành chunk riêng (`VirtualHQCanvas`); entry chunk `index` của Enterprise Workspace chứa `0` byte mã 3D. Tự build UI nội bằng `CanvasTexture` + `OrbitControls` từ `three` (không dùng CDN font hay model nặng ngoài).
- **Tối ưu dựng hình:** Sử dụng `InstancedMesh` cho hệ cột, thanh đứng mặt dựng, bàn, ghế, màn hình và cây cảnh; chạy `frameloop="demand"` (`invalidate()` khi thay đổi góc nhìn/chọn tầng) với `dpr={[1, 2]}` và giải phóng geometry/material/texture khi unmount.
- **WebGL Guard & Fallback (`BuildingFallback2D`):** Tự động kiểm tra `webgl2` trước khi mount `<Canvas>`; tự động chuyển sang Interactive 2D Architectural Stack nếu thiếu WebGL 2, gặp `webglcontextlost`, lỗi React ErrorBoundary, `prefers-reduced-motion`, hoặc màn hình di động (`< 768px`), giữ nguyên toàn bộ Inspector và chuyển sang Workspace.

---

## 3. Mode B — Enterprise Workspace (`ENTERPRISE_WORKSPACE`)

Môi trường vận hành chính hằng ngày với mật độ thông tin rõ ràng, bảng dữ liệu có tìm kiếm, lọc, sắp xếp, phân trang phía server (`server-side pagination`), xem trước tệp và thao tác nhanh bằng bàn phím.

16 phân khu chức năng đầy đủ:
1. Executive Dashboard
2. Department Management (kèm Department Workspace thống nhất theo từng phòng ban)
3. AI Workforce Management
4. Central Task Center
5. Project Management
6. Workflow Management
7. Approval Center
8. AI Conversation Center
9. Knowledge Management
10. File & Deliverables Management
11. AI Model Management
12. Tool & Integration Management
13. Cost & Usage Analytics
14. Performance Analytics
15. Security & Audit Logs
16. System Settings

---

## 4. Kiến Trúc Chia Sẻ Trạng Thái & Đồng Bộ Chuyển Chế Độ

### 4.1 Cấu trúc URL & Shared Navigation Context
Mọi ngữ cảnh cốt lõi được lưu đồng bộ trong **URL Query/Params** kết hợp **Zustand `SharedContextStore`**:

```typescript
interface SharedNavigationContext {
  uiMode: 'VIRTUAL_HQ' | 'ENTERPRISE_WORKSPACE';
  selectedDepartmentId: string | null;
  selectedProjectId: string | null;
  selectedTaskId: string | null;
  selectedAgentId: string | null;
  searchQuery: string;
  activeFilters: Record<string, string | string[]>;
  cameraLevel: 'BUILDING_OVERVIEW' | 'FLOOR_VIEW' | 'DEPARTMENT_FOCUS' | 'ROOM_FOCUS';
}
```

**Bảng ánh xạ chuyển đổi hai chiều (Context Preservation Matrix):**

| Ngữ cảnh đang mở tại nguồn | Hành động chuyển chế độ | Điểm đến tương ứng ở chế độ đích |
|---|---|---|
| `VIRTUAL_HQ`: đang chọn `DEPT-MARKETING` | Bấm **"Enter Workspace"** hoặc **Mode Switcher** | `ENTERPRISE_WORKSPACE`: `/workspace/departments/DEPT-MARKETING` |
| `VIRTUAL_HQ`: đang chọn `selectedTaskId` trong Inspector | Chuyển sang `ENTERPRISE_WORKSPACE` | `/workspace/tasks/{selectedTaskId}` (giữ filter phòng ban) |
| `ENTERPRISE_WORKSPACE`: đang xem Task thuộc `DEPT-CREATIVE` | Chuyển sang `VIRTUAL_HQ` | `/hq?dept=DEPT-CREATIVE&task={selectedTaskId}` (Camera `DEPARTMENT_FOCUS`, mở sẵn Drawer highlight task đó) |
| `ENTERPRISE_WORKSPACE`: đang chọn `AIAgent` tại Workforce | Chuyển sang `VIRTUAL_HQ` | `/hq?dept={agent.deptId}&agent={agent.id}` (Camera `ROOM_FOCUS` vào bàn của agent đó) |
| `ENTERPRISE_WORKSPACE`: đang soạn dở form tạo Task | Chuyển tạm sang `VIRTUAL_HQ` rồi quay lại | Dữ liệu nháp trong `DraftStore` vẫn còn nguyên, khôi phục lại dialog/form đang mở. |

### 4.2 Lưu Trữ Tùy Chọn Giao Diện & Phân Tách State
- **TanStack Query:** Server state (tự invalidate khi có sự kiện SSE).
- **Zustand:** Ephemeral UI state (`uiMode`, camera focus, draft forms). Không nhân bản bản ghi backend vào nhiều store.
- **URL (React Router 7):** Ngữ cảnh điều hướng chia sẻ được (`selectedDepartmentId`, `selectedProjectId`, `selectedTaskId`).
- **React Hook Form + Zod:** Form state & validation.
- **Backend (`user_preferences`):** Tùy chọn bền vững (`theme`, `preferredInterface`, `defaultStartupMode`, `locale`, `timezone`, `sidebar`) lưu qua `PATCH /api/v1/users/me/preferences`.

### 4.3 Đồng Bộ Thời Gian Thực (Real-Time Sync)
- Cả hai chế độ dùng chung một `RealtimeSyncClient` kết nối **NestJS SSE (`GET /api/v1/events/stream`)** nhận luồng sự kiện từ `PostgreSQL Outbox -> Valkey Pub/Sub -> SSE` (chi tiết tại [13-EVENT-ARCHITECTURE.md](./13-EVENT-ARCHITECTURE.md)). WebSocket chỉ bổ sung ở tính năng thực sự cần giao tiếp 2 chiều.
- Mỗi sự kiện mang `eventId` (UUIDv7 cursor) và `aggregateVersion` để chống trùng lặp; khi nhận sự kiện mới, đồng thời cập nhật TanStack Query cache (cho Workspace) và bộ chọn dữ liệu của Virtual HQ.
