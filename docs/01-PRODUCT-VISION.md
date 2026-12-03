# 01. Tầm Nhìn Sản Phẩm (Product Vision)

> **Trạng thái tài liệu:** Bản thiết kế kiến trúc (Architecture Blueprint — Chưa triển khai mã nguồn)  
> **Tên sản phẩm tạm thời:** `CH AI CORPORATION` (Có thể cấu hình qua `Organization.name` và `Organization.brandingConfig`)  
> **Tham chiếu liên quan:** [02-PRODUCT-REQUIREMENTS.md](./02-PRODUCT-REQUIREMENTS.md), [05-CORPORATE-ORGANIZATION.md](./05-CORPORATE-ORGANIZATION.md), [06-DUAL-MODE-UX-ARCHITECTURE.md](./06-DUAL-MODE-UX-ARCHITECTURE.md)

---

## 1. Định Vị Sản Phẩm (Product Identity)

- **Tên làm việc:** `CH AI CORPORATION` — giá trị tạm thời, lưu trong thực thể `Organization` dưới dạng cấu hình động (không hardcode vào UI hay logic nghiệp vụ).
- **Phân loại:** Nền tảng Doanh nghiệp Số vận hành bằng AI (**AI-Powered Digital Corporation / AI Operating System for Business**).
- **Khác biệt cốt lõi:** Đây không phải là một chatbot hỏi-đáp đơn lẻ hay trang đích (landing page) trình diễn AI. Hệ thống mô phỏng và vận hành một **tập đoàn công nghệ số thực thụ**, nơi con người đóng vai trò Chủ sở hữu / Người điều hành tối cao (**Human Owner / Executive**), trực tiếp giao việc, giám sát, phê duyệt và cộng tác với các **nhân sự AI chuyên trách** (**AI Employees**) được tổ chức theo **Ban Điều hành (Executive Management)** và **các Phòng ban chuyên môn (Departments)**.

---

## 2. Bài Toán Nghiệp Vụ & Giá Trị Cốt Lõi

Các công cụ AI rời rạc hiện nay buộc người dùng phải tự đóng vai điều phối viên: mở nhiều tab, sao chép ngữ cảnh thủ công giữa các mô hình, tự kiểm tra chất lượng, và thiếu hoàn toàn kiểm soát phân quyền hay chi phí. `CH AI CORPORATION` giải quyết bài toán này bằng một hệ điều hành doanh nghiệp hợp nhất:

1. **Tiếp nhận yêu cầu kinh doanh cấp cao:** Người dùng chỉ cần đưa ra mục tiêu (ví dụ: *"Xây dựng chiến dịch ra mắt thương hiệu mỹ phẩm mới"*).
2. **Phân tích & điều phối liên phòng ban:** Ban Điều hành AI (`AI CEO`, `AI COO`, `AI CTO`) phân rã yêu cầu thành kế hoạch thực thi có thứ tự phụ thuộc (DAG), giao xuống các `Department Manager` và các `AI Agent` chuyên môn.
3. **Thực thi có kiểm soát & bền vững (Durable Execution):** Tác vụ chạy nền trên backend bất kể trình duyệt đóng hay mở; giới hạn bước, ngân sách token, thời gian chờ và vòng lặp được kiểm soát chặt chẽ.
4. **Kiểm soát chất lượng & Con người giữ quyền quyết định:** `Quality Control Agent` đánh giá đầu ra theo tiêu chí đo lường được; mọi hành động rủi ro cao (gửi email ra ngoài, đăng bài mạng xã hội, chi tiêu, triển khai mã nguồn, xóa dữ liệu) bắt buộc qua cổng phê duyệt của con người (**Human-in-the-Loop**).
5. **Trải nghiệm Hợp nhất Hai Chế Độ (Dual-Mode UX):** Người dùng vừa có thể quan sát và điều hành tập đoàn qua **Trụ sở Ảo 3D (`VIRTUAL_HQ`)** phản ánh dữ liệu thật theo thời gian thực, vừa có thể làm việc chuyên sâu tại **Không gian Làm việc Doanh nghiệp (`ENTERPRISE_WORKSPACE`)** với đầy đủ công cụ quản trị.

---

## 3. Mười Nguyên Lý Triết Lý Cốt Lõi (Core Product Philosophy)

| # | Nguyên lý | Biểu hiện kiến trúc bắt buộc |
|---|---|---|
| 1 | **ONE COMPANY** | Một ứng dụng duy nhất, một cơ sở dữ liệu nghiệp vụ duy nhất; Mode A (`VIRTUAL_HQ`) và Mode B (`ENTERPRISE_WORKSPACE`) chia sẻ chung thực thể và trạng thái thời gian thực. |
| 2 | **MULTI-AGENT** | Mỗi `AI Employee` có định danh, vai trò, `systemInstruction`, `ModelConfiguration`, `AgentTool`, `AgentKnowledgeAccess`, giới hạn ngân sách và tiêu chí đánh giá riêng. |
| 3 | **DEPARTMENT-BASED** | Khởi tạo với Ban Điều hành + 8 phòng ban chuẩn; cho phép tạo mới, chỉnh sửa, vô hiệu hóa phòng ban qua cấu hình dữ liệu mà không viết lại hệ thống. |
| 4 | **WORKFLOW-DRIVEN** | Thực thi theo đồ thị phụ thuộc có kiểm soát (`WorkflowNode`, `WorkflowEdge`, `TaskDependency`), không cho phép agent tự hội thoại vô định hay đệ quy không giới hạn. |
| 5 | **HUMAN-IN-THE-LOOP** | Chủ sở hữu con người giữ quyền tối cao; mọi `AI CEO` hay agent đều không thể vượt qua chính sách bảo mật hoặc cổng phê duyệt (`Approval`). |
| 6 | **SHARED KNOWLEDGE** | Kho tri thức phân tách rõ 4 phạm vi (`USER`, `PROJECT`, `DEPARTMENT`, `ENTERPRISE`), lọc truy xuất theo quyền (`RBAC/ABAC`) và chống prompt injection. |
| 7 | **MULTI-MODAL** | Hỗ trợ văn bản, hình ảnh, âm thanh, video, tài liệu văn phòng và dữ liệu có cấu trúc thông qua các provider/tool adapter phù hợp thay vì ép LLM văn bản làm mọi việc. |
| 8 | **PROVIDER-INDEPENDENT** | Tách biệt logic nghiệp vụ khỏi nhà cung cấp AI thông qua lớp `AI Gateway` (OpenAI, Google Gemini, Anthropic Claude, self-hosted, media services). |
| 9 | **EXTENSIBLE** | Mở rộng phòng ban, nhân sự AI, mô hình AI, công cụ tích hợp và từ mô hình 1 chủ sở hữu sang đa người dùng hoặc SaaS đa tổ chức (tenant-ready). |
| 10 | **OPERATIONAL TRANSPARENCY** | Mọi bước thực thi, chi phí ước tính/thực tế, token, truy xuất tri thức và phê duyệt đều được ghi nhận vào `TaskExecutionStep`, `ActivityEvent` và `AuditLog`. |

---

## 4. Ranh Giới Trung Thực Về Năng Lực (Capability Maturity Matrix)

Để tuân thủ nguyên tắc **Không tạo năng lực giả (No False Capabilities)**, mọi tài liệu trong dự án phân biệt rạch ròi 6 mức độ trạng thái:

1. **Concept:** Ý tưởng định hướng ở tầng tầm nhìn.
2. **Architecture Design:** Đã thiết kế mô hình dữ liệu, API, luồng bảo mật và hợp đồng kỹ thuật (trạng thái hiện tại của toàn bộ blueprint này).
3. **Planned Capability:** Đã phân rã vào lộ trình phát triển (Phase 1 -> Phase 6).
4. **Implemented Capability:** Đã viết mã nguồn và vượt qua kiểm thử nội bộ.
5. **Connected Integration:** Đã cấu hình xác thực thực tế với dịch vụ ngoài (OpenAI, Gemini, GitHub, Maps...).
6. **Verified Capability:** Đã kiểm chứng end-to-end trong môi trường mục tiêu và đạt toàn bộ `Acceptance Criteria`.

> [!IMPORTANT]
> Ở giai đoạn kết thúc Master Prompt 01, toàn bộ nền tảng đang ở trạng thái **Architecture Design / Planned Capability**. Chưa có thành phần mã nguồn, cơ sở dữ liệu hay tích hợp bên ngoài nào được triển khai hoặc kết nối.

---

## 5. Phạm Vi Khởi Đầu & Tầm Nhìn Mở Rộng Thương Mại

- **Phạm vi khởi đầu (Phase 1–3):** Vận hành bởi Chủ sở hữu duy nhất (`COMPANY_OWNER`) trên kiến trúc **Modular Monolith** (Node.js 24 + NestJS 12 + React 19.3 + PostgreSQL 18/`pgvector 0.8` + Valkey 9 + Temporal + ObjectStoragePort), tập trung vào nền tảng hợp nhất hai chế độ, lõi điều phối đa tác nhân và 3 phòng ban ưu tiên (`DEPT-CREATIVE`, `DEPT-MARKETING`, `DEPT-RESEARCH`).
- **Mở rộng doanh nghiệp nội bộ (Phase 4–5):** Kích hoạt 5 phòng ban còn lại, bổ sung nhiều người dùng nhân sự thật (`DEPARTMENT_MANAGER`, `PROJECT_MANAGER`, `HUMAN_EMPLOYEE`, `VIEWER`, `EXTERNAL_COLLABORATOR`) và tích hợp doanh nghiệp qua Adapter độc lập.
- **Sẵn sàng thương mại hóa (Future Extension):** Mọi thực thể gốc đều mang `organization_id` (**Tenant-Ready**), cho phép chuyển sang mô hình đa khách hàng (Multi-Tenant SaaS) trong tương lai mà không phải đập bỏ cấu trúc dữ liệu, nhưng **không** triển khai sớm bảng cước/thanh toán khi chưa có yêu cầu thương mại chính thức.

---

## 6. Sơ Đồ Ngữ Cảnh Hệ Thống (System Context)

Xem sơ đồ chi tiết tại [system-context.mmd](./diagrams/system-context.mmd):

```mermaid
flowchart LR
    Owner["Human Owner / Enterprise Users"] -->|"HTTPS + SSE"| Platform["CH AI CORPORATION\n(Dual-Mode SPA + NestJS 12 Modular Monolith + Temporal)"]
    Platform --> DB[("PostgreSQL 18 + pgvector 0.8")]
    Platform --> Cache[("Valkey 9")]
    Platform --> Storage[("ObjectStoragePort (Local FS / S3)")]
    Platform -->|"AI Gateway Adapters"| AIProviders["LLM & Media AI Providers"]
    Platform -->|"Tool Registry & Policy Gate"| BizTools["Search, Comms, GitHub, Maps, ClamAV"]
    Platform -->|"Ephemeral Rootless Container"| Sandbox["Isolated Code/Media Sandbox"]
```
