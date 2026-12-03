# 06. Kiến Trúc Trải Nghiệm Hai Chế Độ (Dual-Mode UX Architecture)

> **Trạng thái tài liệu:** Architecture Design  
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
Mỗi phòng ban trên tòa nhà 3D đọc trực tiếp từ `DepartmentOperationalSummary` (cập nhật qua REST + WebSocket):
- Tên phòng ban, tên `Department Manager`, số `AIAgent` đang hoạt động.
- Số `Task` đang chạy (`RUNNING`), đang chờ duyệt (`WAITING_FOR_APPROVAL`), đã hoàn thành gần đây (`COMPLETED`), bị lỗi/tắc nghẽn (`FAILED`).
- Thời điểm và mô tả hoạt động mới nhất.

**Quy tắc ánh xạ `DepartmentStatus` (tính tất định tại Backend, không random):**
1. Nếu phòng ban bị vô hiệu hóa (`isActive = false`): `OFFLINE`.
2. Nếu có ít nhất 1 task thuộc phòng ban ở trạng thái `FAILED` chưa xử lý hoặc agent lỗi nghiêm trọng: `ERROR`.
3. Nếu có ít nhất 1 `Approval` đang `PENDING` thuộc phòng ban: `WAITING_FOR_APPROVAL`.
4. Nếu có ít nhất 1 `TaskExecution` ở trạng thái `RUNNING`: `WORKING`.
5. Nếu vừa có task chuyển `COMPLETED` trong cửa sổ gần nhất (VD: 15 phút) và không có task đang chạy/lỗi: `COMPLETED`.
6. Mặc định khi không có hoạt động đang chạy: `IDLE`.

### 2.4 Tối Ưu Hiệu Năng & Dự Phòng Không-3D (Non-3D Fallback)
- **Code Splitting & Lazy Loading:** Toàn bộ `@react-three/fiber`, `three`, `@react-three/drei` và geometry 3D được tách thành chunk riêng; chỉ tải khi người dùng mở `VIRTUAL_HQ`.
- **Tối ưu dựng hình:** Dùng `InstancedMesh` cho bàn ghế/đèn/cấu trúc lặp lại, giới hạn polygon, dùng vật liệu PBR nhẹ và baking shadow/AO thay cho realtime shadow nặng.
- **WebGL Guard & Fallback:** Tự động kiểm tra khả năng WebGL2/WebGL1 trước khi mount `<Canvas>`; nếu thất bại, gặp `webglcontextlost`, hoặc người dùng chọn chế độ nhẹ (`liteMode`), hiển thị ngay **Interactive 2D Isometric/Architectural Floor Stack** (HTML/SVG) giữ nguyên đầy đủ khả năng chọn tầng, chọn phòng ban, xem dữ liệu thật và nhảy sang Workspace.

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
