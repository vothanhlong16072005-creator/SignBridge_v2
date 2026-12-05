# WAVE 0 — Khởi tạo Monorepo & Khóa Hợp Đồng (Chạy đơn luồng trên `main`)

> **Người thực hiện:** Duy nhất 1 Agent trên nhánh `main` (chưa tách worktree).
> **Mục tiêu:** Vá các điểm lệch trong docs, dựng khung Turborepo và đóng băng 4 package dùng chung ở bản `v0.1` để Agent A và Agent B chạy song song ở Wave 1 mà không xung đột.

---

### [ ] Task 0.1: Vá đồng bộ tài liệu gốc trước khi viết code
- **Phạm vi file:** `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `docs/05-TECH-STACK.md`
- **Yêu cầu thực hiện:**
  1. Trong `02-API-CONTRACT.md` và `03-DATABASE.md`: bổ sung `lesson_id` (nullable) đi kèm `lesson_revision` vào bảng `attempts` và payload `POST /me/attempts`.
  2. Trong `03-DATABASE.md`: bổ sung bảng `user_lesson_progress` (`user_id`, `lesson_id`, `locked_revision`, `current_position`, `status`, `updated_at`), bảng `user_saved_signs`, bảng `user_consents` (3 quyền độc lập: camera, reverse_search, data_contribution), cột `kind` (`video`/`poster`) và `variant_label` cho `media_assets`.
  3. Thống nhất role người dùng ở cả 3 tài liệu thành `learner`, `editor`, `reviewer`, `admin`.
  4. Trong `02-API-CONTRACT.md`: bổ sung hợp đồng cho `GET /me`, `GET /lessons`, `GET /me/progress`, `PUT /me/progress/{lessonId}`, `POST /me/saved-signs/{signId}`, `DELETE /me/saved-signs/{signId}`, và `POST /reverse-search/{requestId}/feedback`.
  5. Trong `05-TECH-STACK.md`: ghi rõ Auth Provider (Firebase Auth hoặc JWT nội bộ — chốt 1 phương án duy nhất) và lưu trữ cục bộ Mobile (`expo-sqlite` + `expo-file-system`).
- **Lệnh tự kiểm chứng:**
  - Rà soát chéo các tên bảng/cột và đường dẫn API giữa 3 file không còn mâu thuẫn.
- **Hoàn thành:** Đánh dấu `[x]`, commit `docs: align api contract, database schema, and tech stack for v2`.

---

### [ ] Task 0.2: Khởi tạo khung Monorepo (Turborepo + pnpm workspaces)
- **Phạm vi file:** `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore`, `.nvmrc`, `.github/workflows/ci.yml`
- **Yêu cầu thực hiện:**
  1. Khởi tạo workspace với 2 thư mục gốc `apps/*` và `packages/*`.
  2. Cấu hình script gốc: `build`, `dev`, `typecheck`, `lint`, `test` chạy qua Turborepo.
  3. Tạo cấu trúc thư mục rỗng (kèm `.gitkeep` nếu cần) cho `apps/api`, `apps/ai-service`, `apps/web`, `apps/mobile`, `ml-studio`, `infra`.
  4. Thiết lập workflow CI cơ bản chạy `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`.
- **Lệnh tự kiểm chứng:**
  - `pnpm install` thành công không lỗi.
- **Hoàn thành:** Đánh dấu `[x]`, commit `chore(repo): initialize turborepo and pnpm workspaces`.

---

### [ ] Task 0.3: Xây dựng `packages/shared-domain` (v0.1)
- **Phạm vi file:** `packages/shared-domain/**`
- **Yêu cầu thực hiện:**
  1. Định nghĩa Zod schemas và TypeScript types cho Sign, Lesson, LessonStep, Attempt, ReviewState, UserProgress, PackManifest, UserConsent và ErrorResponse.
  2. Cài đặt thuật toán lặp lại ngắt quãng **SM-2** thuần hàm (pure function) hỗ trợ 2 kỹ năng độc lập (`receptive` và `expressive`), quy tắc không trừ tiến độ khi `insufficient_signal`/`skipped`, và tie-break theo `attempt_id`.
  3. Cài đặt hàm tính `payload_hash` chuẩn hóa (canonical JSON SHA-256) dùng chung để kiểm tra idempotency.
  4. Viết unit test đầy đủ cho SM-2 và `payload_hash`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter @signbridge/shared-domain typecheck`
  - `pnpm --filter @signbridge/shared-domain test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(shared-domain): add schemas, SM-2 scheduler, and payload hashing`.

---

### [ ] Task 0.4: Xây dựng `packages/ml-contract` và `packages/landmark-core` (v0.1)
- **Phạm vi file:** `packages/ml-contract/**`, `packages/landmark-core/**`
- **Yêu cầu thực hiện:**
  1. Trong `packages/ml-contract`: định nghĩa Zod schema cho Model Manifest (`version`, `task`, `sha256`, `runtime`, `input_signature`, `label_map`, `landmark_indices`, `mirror_rule`, `nan_fill`, `sequence_length`, `confidence_threshold`), tạo danh mục 10–15 từ Pilot mẫu (`pilot-labels.v1.json`) và tạo bộ mock golden fixture đầu tiên.
  2. Trong `packages/landmark-core`: viết các hàm thuần TypeScript trích lọc đúng thứ tự landmark, chuẩn hóa tọa độ, lật gương theo manifest, điền giá trị thiếu (`NaN`), và kiểm tra tín hiệu tay trong khung (`evaluateHandPresence`).
  3. Viết unit test xác minh kích thước tensor đầu ra, xử lý `NaN` và lật gương.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter @signbridge/ml-contract test`
  - `pnpm --filter @signbridge/landmark-core test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(ml): lock ml-contract v0.1 and landmark-core preprocessing`.

---

### [ ] Task 0.5: Xây dựng `packages/api-sdk` kèm bộ Mock Server (MSW)
- **Phạm vi file:** `packages/api-sdk/**`
- **Yêu cầu thực hiện:**
  1. Viết typed HTTP client cho toàn bộ endpoint `/api/v1` đã chốt trong `docs/02-API-CONTRACT.md` (hỗ trợ gắn access token, parse lỗi chuẩn, xử lý `Retry-After` cho 429/503).
  2. Tạo bộ **MSW (Mock Service Worker) handlers** và dữ liệu seed giả lập 10–15 từ Pilot + 1 bài học mẫu hoàn chỉnh để Agent B phát triển Web độc lập không cần chờ Backend.
  3. Viết unit test kiểm tra các hàm gọi API chính với MSW.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter @signbridge/api-sdk typecheck`
  - `pnpm --filter @signbridge/api-sdk test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api-sdk): implement typed api client and pilot MSW mocks`.

---

### [ ] Task 0.6: Chốt Gate 0 trên `main`
- **Phạm vi file:** `docs/99-PROGRESS-LOG.md`
- **Yêu cầu thực hiện:**
  1. Chạy kiểm tra toàn workspace từ thư mục gốc.
  2. Ghi mốc hoàn thành Wave 0 vào `docs/99-PROGRESS-LOG.md`.
- **Lệnh tự kiểm chứng:**
  - `pnpm install`
  - `pnpm typecheck`
  - `pnpm test`
  - `git status` sạch sau khi commit.
- **Hoàn thành:** Đánh dấu `[x]`, commit `chore: complete wave 0 setup and freeze v0.1 contracts`, dừng lại báo người dùng tách 2 Git Worktree cho Wave 1.