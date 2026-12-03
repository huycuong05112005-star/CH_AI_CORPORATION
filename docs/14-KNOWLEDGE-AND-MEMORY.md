# 14. Kiến Trúc Tri Thức & Trí Nhớ (Knowledge & Memory Architecture)

> **Trạng thái tài liệu:** Architecture Rebaseline (PostgreSQL 18 + `pgvector 0.8.x` + Drizzle ORM + Vercel AI SDK 7 + `ObjectStoragePort`)  
> **Tham chiếu liên quan:** [11-DATABASE-DESIGN.md](./11-DATABASE-DESIGN.md), [15-SECURITY-ARCHITECTURE.md](./15-SECURITY-ARCHITECTURE.md), [16-TOOLS-AND-INTEGRATIONS.md](./16-TOOLS-AND-INTEGRATIONS.md)

---

## 1. Mô Hình 4 Phạm Vi Trí Nhớ Cô Lập (Four Memory Scopes)

Hệ thống phân tách 4 phạm vi `MemoryScope` trên `knowledge_collections`:
- **`USER`:** Ngữ cảnh cá nhân được phép lưu cho chính `userId` đó.
- **`PROJECT`:** Tài liệu, quyết định và tri thức gắn với một `projectId`.
- **`DEPARTMENT`:** Quy trình SOP, mẫu biểu và tài liệu chuyên môn của `departmentId`.
- **`ENTERPRISE`:** Tri thức dùng chung cấp `organizationId`.

---

## 2. Đường Ống Xử Lý Tài Liệu & Vector Retrieval (Phase 2+)

1. **Lưu trữ qua `ObjectStoragePort`:** Tệp gốc lưu qua `LocalFilesystemStorageAdapter` (dev) hoặc S3-compatible provider (prod) với kiểm tra kích thước, MIME/magic-byte và chặn path traversal.
2. **Quét mã độc (`Malware Scanning Gate`):** Tài liệu đi qua cổng quét mã độc trước khi chuyển `scan_status = CLEAN` và đưa vào hàng đợi lập chỉ mục (chỉ thực thi trong **Temporal Activity**, không chạy trên API thread).
3. **Trích xuất văn bản (`Document Parsing`):**
   - Tài liệu văn bản (`TXT`, `CSV`, `MD`, `PDF` text-based, `DOCX`, `XLSX`) xử lý bằng thư viện Node.js chuẩn trong Temporal Activity.
   - Tài liệu scan/OCR phức tạp hoặc đa phương tiện nâng cao chuyển sang **Python 3.14 Specialized Worker** (`workers/python`) từ Phase 4.
4. **Chunking & Embedding qua Vercel AI SDK 7:** Gọi `embedMany()` qua `Provider Gateway` (AI SDK 7) tạo vector lưu vào `document_chunks` (`vector('embedding', { dimensions: 1536 })` trên Drizzle ORM + chỉ mục HNSW của `pgvector 0.8.x`).
5. **Phiên bản hóa, Tái lập chỉ mục & Xóa:** Xóa tài liệu xóa bỏ các vector chunk tương ứng để thông tin đã xóa không xuất hiện lại trong RAG.

---

## 3. Truy Xuất An Toàn & Phòng Chống Prompt Injection

- **SQL Pre-Filtering trên PostgreSQL 18 + Drizzle:** Mọi truy vấn `cosineDistance` trên `pgvector` bắt buộc lọc `WHERE organization_id = :orgId AND collection_id IN (:authorizedCollectionIds)` ngay trong câu SQL.
- **Untrusted Context Isolation:** Dữ liệu truy xuất từ `document_chunks` luôn bọc trong delimiter `<retrieved_context trust="untrusted_data">` khi đưa vào `Context Builder` của `ai-runtime`; mọi lệnh gọi tool vẫn bị kiểm soát hoàn toàn bởi `Permission Guard` và `Approval Gate` ở tầng TypeScript backend.
