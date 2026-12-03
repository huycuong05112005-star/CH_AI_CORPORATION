# 09. Kiến Trúc Lực Lượng Lao Động & AI Runtime (AI Workforce & Runtime Architecture)

> **Trạng thái tài liệu:** Architecture Rebaseline (Vercel AI SDK 7 + Temporal Activities)  
> **Tham chiếu liên quan:** [05-CORPORATE-ORGANIZATION.md](./05-CORPORATE-ORGANIZATION.md), [10-ORCHESTRATION-AND-WORKFLOW.md](./10-ORCHESTRATION-AND-WORKFLOW.md), [15-SECURITY-ARCHITECTURE.md](./15-SECURITY-ARCHITECTURE.md)

---

## 1. Phân Tách Lộ Trình Trưởng Thành Của Nhân Sự AI

Để bảo đảm tính trung thực tuyệt đối theo từng giai đoạn:
- **Phase 1.2 (AI Workforce Registry — Cấu hình tĩnh):** Nhân sự AI tồn tại dưới dạng hồ sơ cấu hình trong `agent_profiles` và `agent_versions` với 3 trạng thái trung thực: `DRAFT`, `CONFIGURED`, `DISABLED`. **Không** hiển thị `ONLINE`, `WORKING`, `BUSY`, hay bất kỳ số liệu chạy/token giả nào.
- **Phase 2+ (AI Runtime Execution):** Khi **Temporal + Vercel AI SDK 7** được kích hoạt, trạng thái vận hành thực tế (`IDLE`, `WORKING`, `WAITING_FOR_APPROVAL`, `ERROR`, `OFFLINE`, `DISABLED`) mới được tính từ phiên chạy thực tế.

---

## 2. Cấu Trúc Hồ Sơ Nhân Sự AI (`AIAgent` & `AgentVersion`)

Mỗi `AIAgent` là một cấu hình có phiên bản và vai trò thực thi gồm 12 thành phần chuẩn:
1. **Identity:** `id` (UUIDv7), `code` (ổn định, VD: `EXEC-CEO`, `MKT-SEO`), `name`, `avatarRef`.
2. **Department:** `departmentId` (`DEPT-*` hoặc tầng Executive).
3. **Role & Tier:** `jobTitle`, `agentTier` (`EXECUTIVE | MANAGER | SPECIALIST`), `responsibilities`.
4. **Versioned Instructions:** `systemInstruction` lưu lịch sử bất biến trong `agent_versions`.
5. **Model Policy:** `primaryModelPolicyRef`, `fallbackModelPolicyRef`, tham số suy luận (`temperature`, `maxOutputTokens`).
6. **Tool Permissions:** Danh sách công cụ được cấp qua `agent_tools` (`ToolDefinition`).
7. **Knowledge Permissions:** Danh sách bộ sưu tập được đọc qua `agent_knowledge_access` (`USER | PROJECT | DEPARTMENT | ENTERPRISE`).
8. **Input Schema:** JSON Schema / Zod schema đầu vào chuẩn hóa.
9. **Output Schema:** JSON Schema / Zod schema cho Structured Output qua AI SDK 7.
10. **Execution Limits:** `maxStepsPerTask`, `maxDelegationDepth`, `timeoutSeconds`, `retryPolicy`.
11. **Budget Limits:** `maxCostPerTaskUsd`, `monthlyBudgetUsd`.
12. **Evaluation Criteria:** `qualityCriteria` để module `Quality Control` nghiệm thu đầu ra.

> **Ranh giới bảo mật:** Hồ sơ `AIAgent` tách biệt hoàn toàn khỏi bảng `users` (tài khoản con người). Một `AIAgent` **không bao giờ** tự đăng nhập như người dùng và chỉ hoạt động dưới sự ủy quyền có giới hạn của `Task` / `Workflow`.

---

## 3. Kiến Trúc 12 Thành Phần Của AI Runtime (`modules/ai-runtime` — Phase 2)

Thay vì để từng phòng ban tự gọi API AI rời rạc, toàn bộ hệ thống dùng chung **một AI Runtime thống nhất** xây dựng trên **Vercel AI SDK 7** và chạy bên trong **Temporal Activities**:

| # | Thành phần | Trách nhiệm cốt lõi |
|---|---|---|
| 1 | **Agent Registry** | Đọc cấu hình `AgentProfile` và `AgentVersion` được khóa tại thời điểm khởi tạo `Task`. |
| 2 | **Model Registry** | Danh mục `ModelProvider` và `ModelConfiguration` (OpenAI, Gemini, Anthropic, OpenAI-compatible). |
| 3 | **Provider Gateway** | Bao bọc **Vercel AI SDK 7** provider adapters (`@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/anthropic`...), tách biệt 100% khỏi logic nghiệp vụ. |
| 4 | **Model Router** | Chọn model chính/dự phòng theo chính sách chi phí, năng lực (text/vision/audio) và trạng thái lỗi của provider. |
| 5 | **Context Builder** | Tổng hợp yêu cầu nhiệm vụ, `MemoryScope` được phép (RAG từ `pgvector`), và đầu ra từ các bước phụ thuộc; gắn thẻ `untrusted_data` chống Prompt Injection. |
| 6 | **Agent Executor** | Thực thi vòng suy luận bounded-step qua AI SDK 7 (`generateText`/`streamText`/`Output.object` với Zod schema) trong giới hạn `maxSteps` và `timeoutSeconds`. |
| 7 | **Tool Gateway** | Kiểm tra schema tham số, rate limit và chuyển tiếp lời gọi công cụ hợp lệ. |
| 8 | **Permission Guard** | Kiểm tra giao điểm quyền của Agent và người khởi tạo (`RBAC/ABAC`); chặn hành động `HIGH`/`CRITICAL` để phát yêu cầu `Human Approval` (tạm dừng Temporal Workflow bằng Signal). |
| 9 | **Budget Guard** | Kiểm tra ngân sách còn lại của Task/Agent/Department trước mỗi lượt gọi AI SDK 7. |
| 10 | **Result Validator** | Xác thực đầu ra tuân thủ `outputSchema` (Zod) trước khi ghi `Deliverable`. |
| 11 | **Quality Control** | `EXEC-QC` đối chiếu đầu ra với `AcceptanceCriteria` và `citations`; trả về đạt hoặc yêu cầu chỉnh sửa (`REQUIRES_REVISION`). |
| 12 | **Usage Tracker** | Ghi nhận token, thời gian, loại dịch vụ và chi phí (`PROVIDER_ACTUAL` / `RATE_CARD_ESTIMATED`) vào `usage-billing`. |

---

## 4. Hợp Đồng Bàn Giao & Chống Vòng Lặp Vô Hạn

- Mọi giao tiếp giữa `AI CEO -> Department Manager -> Specialist -> QC` đi qua Temporal Workflow & Activity với payload nhỏ gọn có cấu trúc (`taskId`, `correlationId`, `agentVersionId`, `objective`, `constraints`, `artifactRefs`).
- Tuyệt đối không đưa tệp nhị phân/ảnh lớn vào Temporal Workflow payload; luôn lưu vào `ObjectStoragePort` và truyền `fileAssetId` / `storageKey`.
- Cưỡng chế giới hạn cứng trong `Agent Executor` và `Workflow`: không cho phép agent tự sinh vô hạn subtask hoặc tự gọi đệ quy không kiểm soát.
