# 37. Báo Cáo Kỹ Thuật Kiến Trúc Virtual Headquarters (`Three.js` / `R3F v9` & `2D Fallback`)

> **Phạm vi tài liệu:** Thiết kế kỹ thuật đồ họa 3D, tối ưu hiệu năng, quản lý tài nguyên GPU, fallback 2D và luồng dữ liệu thật của `Virtual Headquarters` (Phase 1.4)

---

## 1. Stack Đồ Họa & Kiểm Chứng Tương Thích

| Thư viện | Phiên bản cài đặt trong `@ch/web` | Lý do chọn & giới hạn tương thích |
|---|---|---|
| `three` | `0.187.0` | Engine WebGL 2 lõi dùng ổn định trong React 19 + TypeScript 6. |
| `@react-three/fiber` | `9.8.2` | Phiên bản ổn định hỗ trợ chính thức `react >=19 <19.4` (không dùng R3F v8 của React 18 và không dùng R3F v10 alpha/WebGPU). |
| `@types/three` | `0.187.0` | Khớp phiên bản type definitions cho TypeScript `6.0.3` chế độ `strict`. |

*Quyết định kỹ thuật:* Không cài `@react-three/drei` để giữ kích thước lazy chunk tinh gọn và loại bỏ phụ thuộc font CDN ngoài mạng; thay bằng `OrbitControls` chuẩn từ `three/examples/jsm/controls/OrbitControls.js` và `CanvasTexture` tự dựng cục bộ ([canvasTextures.ts](file:///e:/CA_NHAN_CV/CH_AI_CORPORATION/apps/web/src/features/virtual-headquarters/utils/canvasTextures.ts)).

---

## 2. Cấu Trúc Phân Lớp Mã Nguồn & Tách Chunk Lazy

- **Shell & Điều phối:** `HeadquartersPage`, `HeadquartersToolbar`, `FloorNavigation`, `DepartmentInspector`, `BuildingFallback2D`, `ModeSwitcher` nằm hoàn toàn bên ngoài `scene/` và không import `three` hay `@react-three/fiber`.
- **Cảnh 3D Cô Lập (`apps/web/src/features/virtual-headquarters/scene/`):** Toàn bộ `VirtualHQCanvas`, `VirtualHQScene`, `CameraController`, `FloorStack`, `FloorLayer`, `BuildingStructure`, `BuildingFacade`, `OfficeInterior`, `DepartmentRoom`, `ExecutiveFloor`, `ReservedFloor`, `InfrastructureBasement` chỉ được nạp qua:
  - Route `/hq` (`React.lazy` tại `router.tsx`) -> sinh chunk `HeadquartersPage-*.js` (`has3D=False`).
  - Render WebGL (`React.lazy` tại `HeadquartersPage.tsx`) -> sinh chunk `VirtualHQCanvas-*.js` (`has3D=True`, `960.68 kB` / gzip `252.55 kB`).
  - Entry chunk `index-*.js` của Enterprise Workspace không chứa bất kỳ mã `WebGLRenderer`, `OrbitControls` hay `VirtualHQScene` nào (`has3D=False`).

---

## 3. Chiến Lược Dựng Hình Hiệu Năng Cao & Giải Phóng Tài Nguyên

1. **Giảm Draw Calls bằng `InstancedMesh`:** Hệ thống cột kết cấu, thanh đứng mặt dựng kính, bàn làm việc, ghế, màn hình, cây xanh quảng trường và trụ đèn đều gộp qua `InstancedMesh`. Nhờ vậy toàn bộ tòa nhà đa tầng trên Chromium thật chỉ tiêu tốn **`174` draw calls** và **`6,356` triangles**.
2. **`frameloop="demand"` (`CameraController.tsx`):** Không chạy vòng lặp render 60 FPS liên tục khi đứng yên; chỉ gọi `invalidate()` khi chuyển `cameraMode` (`BUILDING_OVERVIEW`, `FLOOR_FOCUS`, `DEPARTMENT_FOCUS`, `INSPECTOR_FOCUS`), chọn tầng/phòng ban, đổi `cutawayMode` (`COMPLETE`, `EMPHASIZE_FLOOR`, `ISOLATE_FLOOR`), tương tác `OrbitControls` hoặc đang lerp camera.
3. **Biển hiệu cục bộ Cache (`canvasTextures.ts`):** Tạo nhãn tầng & bảng hiệu tòa nhà qua HTML Canvas nội bộ, lưu cache tái sử dụng và dọn sạch (`disposeCachedSignTextures()`) khi `VirtualHQCanvas` unmount.
4. **An toàn vòng đời WebGL:** Gắn `CanvasErrorBoundary`, lắng nghe `webglcontextlost` / `webglcontextrestored` trên DOM canvas và gọi `controls.dispose()` + giải phóng tài nguyên khi chuyển về Workspace hoặc rời `/hq`.

---

## 4. Cơ Chế Interactive 2D Architectural Fallback (`BuildingFallback2D`)

Trước khi quyết định render `<VirtualHQCanvas />`, hàm `detectWebGL2Capability()` (`webglCapability.ts`) và trạng thái runtime xử lý 4 điều kiện fallback tự động (người dùng vẫn giữ toàn bộ tính năng điều hướng tầng, mở `DepartmentInspector` và nút `Open Department Workspace`):
1. Trình duyệt / môi trường không hỗ trợ ngữ cảnh `webgl2` (hoặc GPU bị vô hiệu hóa).
2. Xảy ra sự kiện `webglcontextlost` hoặc ngoại lệ khởi tạo bên trong `CanvasErrorBoundary`.
3. Hệ điều hành / trình duyệt bật `prefers-reduced-motion: reduce`.
4. Viewport thiết bị di động (`width < 768px`) ở chế độ `AUTO` mặc định dùng bố cục 2D gọn nhẹ thay vì tải engine 3D nặng.

---

## 5. Khả Năng Mở Rộng Cho Phase 1.5 Và Phase 2+

- **Phase 1.5:** Chỉ cần kết nối sự kiện SSE từ `Outbox -> Valkey Pub/Sub -> /api/v1/events/stream` để gọi `queryClient.invalidateQueries({ queryKey: ['headquarters'] })`, toàn bộ màu trạng thái tầng trên 3D và 2D Fallback sẽ đồng bộ tức thì theo thời gian thực mà không phải thiết kế lại scene hay DTO.
- **Phase 2+:** Mở rộng `DepartmentInspector` hiển thị tiến trình `TaskExecution` và `Approval` Signals từ Temporal + Vercel AI SDK 7 trên nền F10 Executive và từng `DepartmentRoom`.
