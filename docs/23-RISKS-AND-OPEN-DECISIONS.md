# 23. Phân Tích Rủi Ro & Các Quyết Định Chưa Chốt (Risks & Open Decisions)

> **Trạng thái tài liệu:** Architecture Design  
> **Tham chiếu liên quan:** [ARCHITECTURE-DECISION-RECORDS.md](../ARCHITECTURE-DECISION-RECORDS.md), [PROJECT-STATUS.md](../PROJECT-STATUS.md)

---

## 1. Sổ Đăng Ký Rủi Ro Kỹ Thuật & Vận Hành (Risk Register)

| Mã | Rủi ro | Xác suất | Tác động | Biện pháp giảm thiểu đã thiết kế |
|---|---|---|---|---|
| `RSK-01` | **Độ phức tạp 3D Virtual HQ làm chậm tiến độ Workspace và nặng máy người dùng** | Cao | Cao | Tách chunk 3D bằng `React.lazy`, dùng `InstancedMesh` hình khối kiến trúc tối giản, xây dựng sớm **2D Fallback** để Workspace không bao giờ bị nghẽn bởi 3D. |
| `RSK-02` | **Chi phí API AI tăng vọt do agent lặp vô tận hoặc phân rã quá sâu** | Trung bình | Rất cao | Áp đặt cứng `maxDelegationDepth=3`, `maxSubtasksPerParent=25`, `maxStepsPerExecution=40`, `maxRevisionCycles=2` và `FinanceGuard` chặn cứng khi đạt 100% ngân sách. |
| `RSK-03` | **Prompt Injection gián tiếp qua tài liệu tải lên hoặc trang web tìm kiếm** | Cao | Cao | Phân tách dữ liệu bằng delimiter `untrusted_data`, kiểm tra quyền tool/tri thức 100% ở backend Java, chặn SSRF và bắt buộc `Human Approval` cho hành động ngoài. |
| `RSK-04` | **Độ tin cậy đầu ra AI (Ảo giác / Hallucination) làm sai lệch quyết định kinh doanh** | Cao | Cao | Bắt buộc Structured Output Schema, `EXEC-QC` kiểm định chéo, báo cáo `DEPT-RESEARCH` tách Fact/Assumption/Recommendation và yêu cầu human review cho tài chính/pháp lý. |
| `RSK-05` | **Gián đoạn nhà cung cấp AI (OpenAI/Gemini/Claude outage hoặc rate limit)** | Trung bình | Trung bình | Temporal Activity RetryPolicy + fallback routing trong `Model Router` (Vercel AI SDK 7); lịch sử thực thi được Temporal bảo toàn. |
| `RSK-06` | **Rủi ro thực thi mã độc trong `DEPT-IT` hoặc Python Worker** | Thấp | Nghiêm trọng | Không thực thi trực tiếp trên API server; bắt buộc chạy trong Ephemeral Rootless Container hoặc `workers/python` tách mạng từ Phase 4. |
| `RSK-07` | **Đồng bộ trạng thái hai chế độ bị lệch hoặc trùng lặp sự kiện SSE** | Trung bình | Cao | Dùng **Transactional Outbox** trong PostgreSQL + `Valkey Pub/Sub -> NestJS SSE` kết hợp deduplication theo `eventId` + `aggregateVersion` và catch-up API `/api/v1/events/since`. |
| `RSK-08` | **Xung đột Native ESM / TypeScript 6 / Peer Deps Vite 8 & Tailwind 4** | Trung bình | Trung bình | Khóa phiên bản qua `pnpm-lock.yaml`, dùng `@tailwindcss/vite >= 4.2.2`, cài đặt chuẩn ESM (`NodeNext`/`Bundler`) và chạy `pnpm typecheck` + `pnpm build` trong CI. |
| `RSK-09` | **Vi phạm tính tất định (Determinism) trong Temporal Workflow Code** | Trung bình | Cao | Tách cứng `workflows/` và `activities/`, kiểm tra import boundary tự động ngăn Workflow gọi AI SDK 7 / DB / HTTP trực tiếp, và test với `TestWorkflowEnvironment`. |

---

## 2. Các Vấn Đề & Quyết Định Cần Chủ Sở Hữu Chốt (Unresolved Owner Decisions)

Trước khi bước vào viết mã Phase 1 và Phase 2, Chủ sở hữu cần xem xét và xác nhận các điểm mở sau:

| Mã | Vấn đề chưa chốt | Các lựa chọn | Khuyến nghị từ đội kiến trúc | Thời điểm cần chốt |
|---|---|---|---|---|
| `DEC-01` | **Tên thương hiệu & bộ nhận diện chính thức** | Giữ tạm `CH AI CORPORATION` hay đổi sang tên thương mại chính thức; bảng màu thương hiệu riêng. | Hệ thống đã lưu động trong `Organization`; có thể bắt đầu code với `CH AI CORPORATION` và thay sau chỉ qua 1 cấu hình. | Trước khi thiết kế tài sản 3D/Logo chính thức (Phase 1/3) |
| `DEC-02` | **Môi trường triển khai mục tiêu đầu tiên** | Self-hosted Docker (VPS/Server riêng) hay Cloud Managed (AWS / GCP / Azure). | Bắt đầu bằng Docker Compose chuẩn hóa (`pgvector/pgvector:pg18`, `valkey/valkey:9-alpine`), dùng `ObjectStoragePort` để chuyển mượt từ Local FS (dev) sang S3-compatible (prod). | Trước Phase 1 CI/CD setup |
| `DEC-03` | **Danh sách AI Model Providers ưu tiên ký hợp đồng/cấp API key** | OpenAI, Google Gemini, Anthropic Claude, hoặc Self-hosted GPU. | Khuyến nghị kích hoạt ít nhất 2 provider (VD: Google Gemini + OpenAI/Anthropic) để thử nghiệm cơ chế fallback thực tế ở Phase 2. | Trước Phase 2 |
| `DEC-04` | **Nhà cung cấp Image/Video/Audio cho `DEPT-CREATIVE`** | Gemini Imagen / OpenAI Image / Stability / Flux / ElevenLabs + FFmpeg nội bộ. | Tách qua Adapter trong Phase 3; cần chủ sở hữu duyệt ngân sách & lựa chọn nhà cung cấp hình ảnh/âm thanh chính thức. | Trước Phase 3 |
| `DEC-05` | **Chính sách lưu trữ dữ liệu & tuân thủ (Data Retention / Compliance)** | Thời hạn lưu `FileAsset`, `AuditLog` (1 năm, 3 năm, 7 năm); có yêu cầu cư trú dữ liệu tại vùng địa lý cụ thể (VN/SG/EU) không. | Cấu hình tham số retention mặc định (AuditLog tối thiểu 3 năm, tệp tạm 90 ngày) và chọn vùng cloud phù hợp. | Trước Phase 6 (Production) |
| `DEC-06` | **Mô hình thương mại dài hạn** | Chỉ dùng nội bộ công ty hay mở bán B2B SaaS đa khách hàng. | Giữ kiến trúc **Tenant-Ready (`organization_id`)** nhưng **chưa** xây billing/subscription cho tới khi chủ sở hữu chốt chiến lược thương mại. | Sau Phase 3–4 |
