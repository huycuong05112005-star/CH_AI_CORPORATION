# 07. Hệ Thống Thiết Kế Giao Diện & Trải Nghiệm (UI/UX Design System)

> **Trạng thái tài liệu:** Updated Post-Phase 1.4 (`Badge` WCAG 2.2 AA Contrast Hardening & Virtual HQ UI)
> **Tham chiếu liên quan:** [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md), [18-NON-FUNCTIONAL-REQUIREMENTS.md](./18-NON-FUNCTIONAL-REQUIREMENTS.md)

---

## 1. Định Hướng Thẩm Mỹ & Ngôn Ngữ Thị Giác

Sản phẩm phải mang phong thái của một **tập đoàn công nghệ hiện đại và hệ điều hành doanh nghiệp chính xác**, lấy cảm hứng từ kiến trúc kính–thép tối giản và các công cụ vận hành cao cấp:

- **Chủ đề hỗ trợ:** Dual-theme chuẩn chỉnh (**Light Mode** — sáng sạch, tương phản cao cho làm việc ban ngày; **Dark Mode** — nền than chì/slate sâu dịu mắt cho giám sát vận hành).
- **Hệ màu (Color Tokens):**
  - Nền bề mặt (Surface): Neutral Slate / Zinc có phân cấp độ sâu rõ rệt (`bg-canvas`, `bg-surface`, `bg-elevated`), viền mảnh `1px` thay cho đổ bóng nặng.
  - Màu nhấn thương hiệu (Brand Accent): Configurable qua `Organization.brandingConfig` (mặc định Cobalt/Indigo doanh nghiệp sắc nét, độ tương phản đạt tối thiểu WCAG AA `4.5:1`).
  - Màu ngữ nghĩa trạng thái chuẩn hóa xuyên suốt 3D và 2D (đạt độ tương phản WCAG 2.2 AA >= `4.5:1` cả Light/Dark mode, bao gồm `text-emerald-800`, `text-amber-800`, `text-rose-800` ở Light mode):
    - **Phase 1.4 Virtual HQ (`DepartmentOperationalStatus` thật):**
      - `ATTENTION_REQUIRED` (Quá hạn/Tắc nghẽn): Đỏ cảnh báo (`Rose/Red` + badge `"Attention"`)
      - `ACTIVE_WORK` (Đang xử lý/Duyệt): Xanh dương vận hành (`Blue` + badge `"Active"`)
      - `OPEN_WORK` (Còn task mở/Dự án active): Vàng hổ phách (`Amber` + badge `"Open"`)
      - `QUIET` (Không có việc mở): Xám trung tính (`Slate` + badge `"Quiet"`)
    - **Phase 2+ Mục tiêu mở rộng:** `IDLE | WORKING | WAITING_FOR_APPROVAL | COMPLETED | ERROR | OFFLINE` (kèm AI Runtime thực thi).
- **Kiểu chữ (Typography):** Font không chân hiện đại dễ đọc ở mật độ dữ liệu cao (VD: `Inter` cho văn bản UI + `JetBrains Mono` cho ID, mã lỗi, log, token, chi phí, số liệu bảng với `tabular-nums`).
- **Những điều tuyệt đối tránh:** Không lạm dụng neon rực rỡ, không gradient lòe loẹt, không hiệu ứng phát sáng (glow) tràn lan, không chữ tiêu đề khổng lồ vô nghĩa, không biểu đồ giả hoặc hoạt ảnh trang trí gây nhiễu.

---

## 2. Cấu Trúc Điều Hướng Toàn Cục (Global App Shell)

Thanh đỉnh toàn cục (`Global Top Bar`, chiều cao cố định `56px`) luôn hiển thị ở cả hai chế độ:
1. **Nhận diện Công ty (`Brand Switcher`):** Logo & tên động từ `Organization.name` (`CH AI CORPORATION` mặc định).
2. **Bộ chuyển Chế độ (`Mode Switcher`):** Segmented control rõ ràng giữa `Virtual HQ` và `Enterprise Workspace` (kèm phím tắt `Ctrl/Cmd + Shift + M`).
3. **Tìm kiếm Toàn cục (`Command Palette` — `Ctrl/Cmd + K`):** Tìm nhanh Task, Project, Department, AIAgent, Knowledge Document hoặc nhảy thẳng chức năng.
4. **Huy hiệu Thông báo Phê duyệt (`Approval Bell`):** Hiển thị chính xác số lượng `Approval` trạng thái `PENDING` cần con người quyết định; bấm vào mở ngăn kéo duyệt nhanh hoặc chuyển đến Approval Center.
5. **Huy hiệu Tiến độ Tác vụ (`Task Activity`):** Theo dõi các `Task` đang `RUNNING` hoặc mới hoàn tất/lỗi.
6. **Hồ sơ & Cài đặt (`User Profile & Settings`):** Chuyển theme, cấu hình `defaultStartupMode`, `reducedMotion`, `lite2dFallback`, đăng xuất.

---

## 3. Khung Bố Cục Chuẩn Của Department Workspace

Mọi phòng ban (8 phòng ban ban đầu và các phòng ban tạo mới về sau) đều sử dụng cùng một kiến trúc tab thống nhất tại `/workspace/departments/:departmentId`:

1. **Overview:** Trạng thái phòng ban, KPI thật (tỷ lệ hoàn thành, thời gian TB, chi phí), tóm tắt hoạt động gần nhất.
2. **Department Manager & AI Employees:** Hồ sơ `Department Manager` và lưới nhân sự AI trong phòng ban, trạng thái thời gian thực, ngân sách và quyền công cụ của từng agent.
3. **Tasks:** Danh sách tác vụ thuộc phòng ban (lọc theo status, priority, project), xem chi tiết cây subtask.
4. **Workflows:** Các mẫu quy trình của phòng ban và lịch sử chạy.
5. **Knowledge:** Kho tri thức phạm vi `DEPARTMENT` (tải lên, trạng thái index, phân quyền đọc).
6. **Deliverables:** Thư viện sản phẩm đầu ra (ảnh, tài liệu, mã nguồn, báo cáo) kèm trình xem trước.
7. **Activity:** Luồng sự kiện kiểm toán & hoạt động chi tiết của phòng ban.
8. **Performance:** Biểu đồ và chỉ số hiệu suất tính toán từ dữ liệu thực (`UsageRecord`, `CostRecord`, `TaskExecution`).
9. **Department Capabilities Slot (Mở rộng theo phòng ban):** Khu vực plugin giao diện nhỏ gọn tùy biến theo đặc thù (VD: Preview Gallery cho `DEPT-CREATIVE`, Sandbox Logs cho `DEPT-IT`, Route Map Preview khi có adapter cho `DEPT-LOGISTICS`) mà không phá vỡ layout chung.

---

## 4. Thiết Kế Đáp Ứng (Responsive) & Trợ Năng (Accessibility)

- **Responsive Breakpoints:**
  - `Desktop (>= 1280px)`: Đầy đủ sidebar thu gọn được, bảng đa cột, 3D HQ + Inspector Drawer song song.
  - `Tablet (768px–1279px)`: Sidebar chuyển sang drawer trượt; Workspace ưu tiên 1–2 cột.
  - `Mobile (< 768px)`: Workspace đầy đủ tính năng với thanh điều hướng dưới / menu drawer; `VIRTUAL_HQ` tự động chuyển sang **Interactive 2D Architectural Stack** nhẹ, dễ chạm thay vì bắt GPU di động gánh mô hình 3D nặng.
- **Trợ năng (WCAG 2.2 AA):**
  - Điều hướng đầy đủ bằng bàn phím (`Tab`, `Enter`, `Esc` đóng Inspector & dialog, phím mũi tên `ArrowUp`/`ArrowDown` trong `FloorNavigation` và `ArrowLeft`/`ArrowRight` trong Workspace tabs).
  - Mọi biểu tượng trạng thái đều kèm nhãn chữ hoặc `aria-label` rõ ràng (không chỉ dựa vào màu sắc cho người mù màu).
  - Hỗ trợ `prefers-reduced-motion` tắt chuyển động camera 3D, tự động bật Interactive 2D Fallback ở Virtual HQ và tắt hiệu ứng chuyển trang phức tạp.
  - Chuẩn hóa 4 trạng thái cho mọi thành phần dữ liệu: **Loading (Skeleton đúng cấu trúc)**, **Empty (hướng dẫn hành động tiếp theo)**, **Error (thông báo rõ mã lỗi + nút thử lại)**, và **Success**.
