# 21. Lộ Trình Phát Triển (Revised Development Roadmap)

> **Trạng thái tài liệu:** Architecture Rebaseline  
> **Nguyên tắc cổng kiểm soát:** Không cài đặt hoặc triển khai công nghệ của các giai đoạn tương lai trước thời hạn (ví dụ: không cài `@temporalio/*`, `ai` v7 hay Python Workers ở Phase 1.1–1.2).  
> **Tham chiếu liên quan:** [IMPLEMENTATION-BACKLOG.md](../IMPLEMENTATION-BACKLOG.md), [22-ACCEPTANCE-CRITERIA.md](./22-ACCEPTANCE-CRITERIA.md)

---

## Tổng Quan Lộ Trình Điều Chỉnh (Rebaselined Roadmap)

| Giai đoạn | Phạm vi cốt lõi | Công nghệ trọng tâm bổ sung |
|---|---|---|
| **Phase 1.1** | Monorepo (`pnpm` + Turborepo), Docker Compose (`pgvector/pgvector:pg18`, `valkey:9-alpine`), NestJS 12 + NodeAdapter foundation, React 19.3 + Vite 8 + Tailwind 4 + shadcn/ui shell, Drizzle ORM foundation & `pgvector` extension, `LocalFilesystemStorageAdapter`, CI. | Node 24 LTS, TypeScript, NestJS 12, React 19.3, Vite 8, PG 18, Valkey 9. |
| **Phase 1.2** | Auth (Argon2id + Rotating Refresh Cookie + Reuse Detection), Owner Bootstrap, Organization, 8 Departments (`DEPT-*`), RBAC + Dept-scoped ABAC, AI Workforce Registry (`DRAFT`/`CONFIGURED`/`DISABLED` — chưa chạy AI), User Preferences, Audit Logs. | Drizzle SQL migrations cho bảng cốt lõi Phase 1.2. |
| **Phase 1.3** | Enterprise Workspace: Dashboard số liệu thật, Projects, Tasks CRUD, Department Management & unified Department Workspace, File upload metadata. | TanStack Query + Zustand + RHF + Zod. |
| **Phase 1.4** | Virtual Headquarters 3D (Floors B1, F1–F8, F9 Reserved, F10 Executive), 4 mức camera, `DepartmentInspectorDrawer`, WebGL Guard + 2D Fallback. | Three.js + `@react-three/fiber` v9 (lazy-loaded). |
| **Phase 1.5** | Shared State (`URL` + Zustand), Transactional Outbox -> Valkey Pub/Sub -> NestJS SSE -> React Client + Catch-Up API, E2E Dual-Mode QA (`12/12` tiêu chí). | Playwright E2E + `axe-core`. |
| **Phase 2** | **Temporal** (API & Worker tách tiến trình), **Vercel AI SDK 7** (`modules/ai-runtime` 12 thành phần), Multi-Agent Workflows (`AI CEO` + Dept Managers + Specialists + QC), `pgvector` 4-Scope Knowledge RAG, Human Approval Signals, Usage & Cost Control. | Temporal TypeScript SDK, Temporal Server, Vercel AI SDK 7, `@ai-sdk/otel`. |
| **Phase 3** | Vận hành thực tế 3 phòng ban ưu tiên: `DEPT-CREATIVE`, `DEPT-MARKETING`, `DEPT-RESEARCH`. | AI SDK 7 Multimodal (Image/Speech) + Web Search Adapter. |
| **Phase 4** | Triển khai 5 phòng ban còn lại: `DEPT-IT` (kèm Sandbox), `DEPT-EDUCATION`, `DEPT-LOGISTICS`, `DEPT-BUSINESS`, `DEPT-CS` + đa nhân sự thật. | **Python 3.14 Specialized Workers** (`workers/python`) cho ML/CV/OCR/Data/Media. |
| **Phase 5** | Enterprise Integrations qua Adapter độc lập (GitHub/GitLab, Email/Calendar, Social, Maps, External Cloud Storage). | S3-compatible Production Adapter (`ObjectStoragePort`). |
| **Phase 6** | Production & Scale: Load test, Security/PenTest, DR Drill, Prometheus/Grafana alerts, Runbooks vận hành. | Prometheus, Grafana, Production Topology. |
