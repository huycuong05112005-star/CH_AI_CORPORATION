# 27. Ma Trận Tương Thích Công Nghệ (Technology Compatibility Matrix)

> **Trạng thái tài liệu:** Architecture Rebaseline (Đã kiểm chứng tương thích hệ sinh thái tại thời điểm 12/2026)  
> **Quy tắc:** Trước khi cài đặt thực tế trong từng phase, đối chiếu lại `package.json` metadata và peer dependencies thông qua `pnpm`.

---

## 1. Ma Trận Tương Thích Chuẩn Hóa

| Lớp | Công nghệ | Phiên bản mục tiêu | Giai đoạn đưa vào | Ràng buộc tương thích đã kiểm chứng |
|---|---|---|---|---|
| **Runtime** | **Node.js LTS** | **24.x** (`>= 24.15`) | Phase 1.1 | Temporal TypeScript SDK hỗ trợ chính thức Node 20/22/24; NestJS 12 CLI yêu cầu `>= 24.15` hoặc `20.19+/22.12+`; AI SDK 7 yêu cầu `>= 22`. **Cấm dùng Bun** cho Temporal Worker. |
| **Package Manager** | **pnpm + Turborepo** | `pnpm 10.x` (pinned) | Phase 1.1 | Dùng duy nhất `pnpm` + `pnpm-lock.yaml`; không dùng song song `npm`. |
| **Language** | **TypeScript** | **6.x** (stable) | Phase 1.1 | NestJS 12 & `@nestjs/schematics` yêu cầu TypeScript 6; bỏ flags cũ (`baseUrl`, `es5`), dùng Native ESM (`NodeNext`/`Bundler`). |
| **Backend** | **NestJS + NodeAdapter** | **12.x** (`>= 12.3`) | Phase 1.1 | Native ESM, Standard Schema validation tích hợp sẵn cho Zod, dùng `NodeAdapter` (`node:http`) theo khuyến nghị chính thức từ v12.3+. |
| **Frontend Core** | **React + Vite** | **React 19.3 + Vite 8.x** | Phase 1.1 | Vite 8 (Rolldown) chạy trên Node 20.19+/22.12+/24; React 19.3 tương thích React Router 7, TanStack Query, Zustand, RHF + Zod, Motion. |
| **Styling** | **Tailwind CSS + shadcn/ui** | **Tailwind CSS 4 (`>= 4.2.2`)** | Phase 1.1 | Bản `4.2.2+` hỗ trợ gốc Vite 8 (`@tailwindcss/vite`) không cần override peer dependency. |
| **3D Engine** | **Three.js + React Three Fiber** | **R3F `9.x`** | **Phase 1.4** | R3F v9 hỗ trợ chính thức **React 19**; bắt buộc lazy-load chunk riêng. Không cài ở Phase 1.1–1.2 nếu chưa dùng. |
| **Database** | **PostgreSQL + pgvector** | **PostgreSQL 18.x + `pgvector 0.8.x`** | Phase 1.1 | Image ghim `pgvector/pgvector:pg18` (volume path `/var/lib/postgresql`); hỗ trợ gốc `uuidv7()`. Tránh PG 19 khi chưa kiểm chứng toàn bộ extension/driver. |
| **ORM & Migrations** | **Drizzle ORM + Drizzle Kit** | `drizzle-orm` (latest `1.0` / TS6-patched) | Phase 1.1 | Đã vá lỗi suy luận kiểu cho TypeScript 6; hỗ trợ gốc kiểu cột `vector()` và `cosineDistance` cho `pgvector`. |
| **Cache & Pub/Sub** | **Valkey** | **Valkey 9.x** (`valkey/valkey:9-alpine`) | Phase 1.1 | Tương thích giao thức Redis (`iovalkey` / `ioredis` / `redis`); chỉ làm cache, rate-limit và ephemeral Pub/Sub. |
| **Logging & Tracing** | **Pino + OpenTelemetry** | Stable compatible | Phase 1.1 (`Pino`), Phase 2 (`OTel`) | `nestjs-pino` ghi structured JSON; `@ai-sdk/otel` nối trace AI SDK 7 (Phase 2). |
| **Durable Workflow** | **Temporal TypeScript SDK** | `@temporalio/*` (latest stable) | **Phase 2** | **Hoãn cài đặt tới Phase 2.** Hỗ trợ Node 24 LTS; tách tiến trình API & Worker; tách DB riêng khỏi DB nghiệp vụ. |
| **AI Runtime** | **Vercel AI SDK** | **`ai` 7.x** | **Phase 2** | **Hoãn cài đặt tới Phase 2.** Yêu cầu Node 22+ & **Native ESM**; gọi qua Temporal Activities. |
| **Specialized ML/Media** | **Python Workers** | **Python 3.14.x** | **Phase 4** | Chỉ đưa vào từ Phase 4 tại `workers/python/` cho ML/CV/OCR/Data Science/Media. Không cài ở Phase 1–2. |

---

## 2. Lưu Ý Di Trú & Xung Đột Cần Phòng Tránh

1. **Native ESM xuyên suốt (`"type": "module"`):** Cả **NestJS 12** và **Vercel AI SDK 7** đều chuyển sang Native ESM (AI SDK 7 bỏ hẳn CommonJS `require()`). Vì vậy ngay từ Phase 1.1, `apps/server` và `packages/*` cần thiết lập ESM sạch để không vướng cấu trúc khi sang Phase 2.
2. **TypeScript 6 `tsconfig`:** Không dùng thuộc tính `baseUrl` đã deprecated trong TypeScript 6; cấu hình workspace alias thông qua `package.json` `exports` + `paths` chuẩn.
3. **PostgreSQL 18 Docker Volume:** Image PostgreSQL 18 dùng mount point `/var/lib/postgresql` (khác với `/var/lib/postgresql/data` ở các bản cũ hơn nếu dùng cấu trúc PG18 mới); kiểm tra chính xác Dockerfile của `pgvector/pgvector:pg18` khi viết `docker-compose.yml` ở Phase 1.1.
4. **Hạn chế cài sớm công nghệ tương lai:** Tuyệt đối **không** cài `@temporalio/*`, `ai`, `@react-three/fiber`, hay `python` dependencies trong Phase 1.1–1.2 để giữ lockfile gọn nhẹ và đúng phạm vi kiểm thử.
