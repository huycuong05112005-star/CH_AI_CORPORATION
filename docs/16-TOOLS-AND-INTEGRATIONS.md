# 16. Kiến Trúc AI Gateway, Công Cụ & Tích Hợp Ngoài (Tools & Integrations)

> **Trạng thái tài liệu:** Architecture Rebaseline (Vercel AI SDK 7 + Temporal Activities + Python 3.14 Workers + `ObjectStoragePort`)  
> **Tham chiếu liên quan:** [08-ENTERPRISE-ARCHITECTURE.md](./08-ENTERPRISE-ARCHITECTURE.md), [09-AI-AGENT-ARCHITECTURE.md](./09-AI-AGENT-ARCHITECTURE.md), [21-DEVELOPMENT-ROADMAP.md](./21-DEVELOPMENT-ROADMAP.md)

---

## 1. Provider Gateway Với Vercel AI SDK 7 (Phase 2)

`modules/ai-runtime` đóng gói **Vercel AI SDK 7 (`ai` v7)** phía sau interface độc lập nhà cung cấp (`ModelGatewayPort`):
- **Nhà cung cấp hỗ trợ qua adapter chuẩn:** OpenAI (`@ai-sdk/openai`), Google Gemini (`@ai-sdk/google`), Anthropic Claude (`@ai-sdk/anthropic`), OpenAI-compatible self-hosted (`@ai-sdk/openai-compatible`).
- **Năng lực thống nhất:** Text & Reasoning, Structured Outputs (Zod schema), Tool Calling kèm **Tool Execution Approvals**, Multimodal Image/Speech/Transcription APIs và MCP (Model Context Protocol).
- **Ràng buộc thực thi:** Mọi lời gọi `ModelGatewayPort` **bắt buộc** chạy bên trong **Temporal Activities** (kèm timeout, heartbeat và retry policy của Temporal), không bao giờ gọi từ Frontend hay bên trong Temporal Workflow code.

---

## 2. Xử Lý Chuyên Sâu Bằng Python 3.14 Workers (Phase 4)

Thay vì biến Python thành một backend chung thứ hai, `workers/python/` (**Python 3.14.x**) chỉ được đưa vào từ **Phase 4** cho các tác vụ đặc thù mà hệ sinh thái Python vượt trội rõ rệt:
- Machine Learning & phân tích thống kê nâng cao (`DEPT-RESEARCH`, `DEPT-LOGISTICS`).
- Computer Vision & Advanced OCR (`DEPT-CREATIVE`, `knowledge` scan tài liệu phức tạp).
- Data Science & trực quan hóa dữ liệu định lượng.
- Xử lý hình ảnh, âm thanh, video chuyên sâu (FFmpeg/CV pipelines).

Giao tiếp giữa NestJS/Temporal Activity và Python Worker đi qua hợp đồng rõ ràng + tham chiếu `ObjectStoragePort` (không truyền file nhị phân lớn trực tiếp trong payload).

---

## 3. Object Storage Abstraction (`ObjectStoragePort`)

Loại bỏ phụ thuộc cứng vào MinIO Community:
- **`ObjectStoragePort` (`modules/files`):** Định nghĩa các thao tác chuẩn `putObject`, `getObjectStream`, `deleteObject`, `getSignedDownloadUrl`, `headObject` kèm kiểm tra MIME, giới hạn kích thước và chống path traversal.
- **Development (`Phase 1.1+`):** `LocalFilesystemStorageAdapter` lưu tệp trong thư mục cục bộ cấu hình qua biến môi trường (nằm ngoài thư mục source code), **chưa** mở public file URLs.
- **Production (`Phase 5/6`):** S3-compatible Adapter (AWS S3, Cloudflare R2, v.v.) sử dụng short-lived signed URLs.

---

## 4. Tool Registry & Chiến Lược Tích Hợp Ngoài

Mọi công cụ gắn với `AIAgent` đăng ký trong `tool_definitions` và trạng thái kết nối thực trong `tool_connections` (`AVAILABLE`, `CONNECTED`, `DISCONNECTED`, `NOT_CONFIGURED`, `FAILED`, `DISABLED`):
- **Phase 1–2:** Không giả lập tích hợp ngoài đã kết nối; công cụ chưa cấu hình hiển thị trung thực `NOT_CONFIGURED`.
- **Phase 3:** Web Search/Fetch (chống SSRF), Image Generation/Editing (qua AI SDK 7), Audio STT/TTS.
- **Phase 5:** GitHub/GitLab, Email/Calendar, Social Media APIs, Maps/Routing, External Cloud Storage (đều qua Adapter độc lập và cổng `Human Approval` cho thao tác gửi/đăng/merge ra ngoài).
