# WAVE 1 — Agent A (Backend API & Lõi AI Tầng 1)

> **Nhánh làm việc bắt buộc:** `agent-a/wave-1` (trên worktree `../signbridge-agent-a-w1`)
> **Phạm vi được phép sửa:** `apps/api/**`, `ml-studio/**`, `infra/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_1_AGENT_A.md` này.
> **Vùng CẤM sửa:** `apps/web/**`, `apps/mobile/**`, `packages/**`, `docs/**`, `pnpm-lock.yaml` ở root.

---

### [x] Task A1.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-a/wave-1`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_A.md`, `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `docs/07-AI-EVALUATION.md`.
  3. Xác nhận các package trong `packages/` đã có sẵn từ Wave 0.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task A1.1 (không cần commit riêng).

---

### [x] Task A1.1: Khởi tạo `apps/api` (NestJS) và hạ tầng PostgreSQL cục bộ
- **Phạm vi file:** `apps/api/**`, `infra/docker-compose.yml`
- **Yêu cầu thực hiện:**
  1. Tạo `infra/docker-compose.yml` cấu hình PostgreSQL 16 phục vụ môi trường local/test.
  2. Khởi tạo ứng dụng NestJS trong `apps/api` sử dụng TypeScript strict, nạp các package dùng chung `@signbridge/shared-domain` và `@signbridge/ml-contract`.
  3. Cấu hình validation pipe dùng Zod, bộ lọc lỗi toàn cục (Global Exception Filter) trả đúng định dạng `{"error":{"code","message","request_id"}}`, và đảm bảo không log token hay tọa độ landmark.
  4. Tạo `apps/api/.env.example` đầy đủ các biến môi trường cần thiết.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api typecheck`
  - `pnpm --filter ./apps/api build`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): scaffold nestjs app, global error filter, and local postgres`.

---

### [x] Task A1.2: Prisma Schema, Migration đầu tiên & Seed 10–15 từ Pilot
- **Phạm vi file:** `apps/api/prisma/**`
- **Yêu cầu thực hiện:**
  1. Viết `schema.prisma` bám sát 100% bảng, khóa chính, khóa ngoại, unique constraint và index trong `docs/03-DATABASE.md` (bao gồm `users`, `signs`, `sign_aliases`, `media_assets`, `lessons`, `lesson_revisions`, `lesson_steps`, `model_versions`, `model_labels`, `attempts`, `review_state`, `xp_events`, `user_lesson_progress`, `user_saved_signs`, `user_consents`).
  2. Tạo migration khởi tạo (`init_v2_schema`).
  3. Viết script `prisma/seed.ts` nạp dữ liệu Pilot (10–15 từ khớp `packages/ml-contract/fixtures/pilot-labels.json`, 1 bài học mẫu có revision 1, 2 tài khoản học viên mẫu và 1 tài khoản editor/reviewer).
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api exec prisma validate`
  - Chạy migration + seed trên DB local thành công (chạy lại seed 2 lần không lỗi nhờ upsert).
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): add prisma schema, initial migration, and pilot seed`.

---

### [x] Task A1.3: Auth Guard & Các API đọc Từ điển, Bài học, Ôn tập, Hồ sơ
- **Phạm vi file:** `apps/api/src/auth/**`, `apps/api/src/signs/**`, `apps/api/src/lessons/**`, `apps/api/src/me/**`
- **Yêu cầu thực hiện:**
  1. Cài đặt Auth Guard xác thực Firebase ID token, gắn `user_id` và `role` vào request, chặn truy cập chéo tài khoản (trả 401/403 chuẩn).
  2. Cài đặt `GET /api/v1/signs` (tìm theo tiếng Việt có/không dấu qua `normalized_search`/`sign_aliases`, lọc `topic`, phân trang cursor mờ limit 1–50, chỉ trả `published`).
  3. Cài đặt `GET /api/v1/signs/{id}`, `GET /api/v1/lessons`, `GET /api/v1/lessons/{id}` (hỗ trợ query `revision` tùy chọn).
  4. Cài đặt `GET /api/v1/me`, `GET /api/v1/me/reviews`, `GET /api/v1/me/progress`, `PUT /api/v1/me/progress/{lessonId}` (lưu `locked_revision` và `current_position`), và `GET /api/v1/me/saved-signs`, `PUT/DELETE /api/v1/me/saved-signs/{signId}` và `GET /api/v1/me/consents`, `PUT /api/v1/me/consents/{purpose}`.
  5. Viết unit/integration test kiểm tra phân trang cursor, lọc từ chưa xuất bản và cách ly dữ liệu giữa tài khoản A và B.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api typecheck`
  - `pnpm --filter ./apps/api test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): implement auth guard, dictionary, lessons, and learner endpoints`.

---

### [x] Task A1.4: Cài đặt `POST /api/v1/me/attempts` (Idempotency + Transaction SM-2)
- **Phạm vi file:** `apps/api/src/attempts/**`
- **Yêu cầu thực hiện:**
  1. Xác thực payload bằng schema từ `@signbridge/shared-domain`, tính `payload_hash`.
  2. Thực thi trong 1 Prisma transaction có khóa trạng thái:
     - Nếu `(user_id, attempt_id)` chưa tồn tại: tạo mới, trả `201`.
     - Nếu đã tồn tại và trùng `payload_hash`: trả `200` (không cộng lại XP hay đổi SM-2).
     - Nếu đã tồn tại nhưng khác `payload_hash`: trả `409 Conflict`.
  3. Khi `outcome` là `matched` hoặc `incorrect`: cập nhật `review_state` bằng thuật toán SM-2 từ `@signbridge/shared-domain` (áp dụng theo `occurred_at` và tie-break theo `attempt_id`), ghi `xp_events`.
  4. Khi `outcome` là `insufficient_signal` hoặc `skipped`: lưu attempt nhưng không đổi `review_state` và không cộng XP.
  5. Viết integration test cho: gửi mới, gửi lặp cùng payload, gửi trùng ID khác payload, 2 request chạy đồng thời (race condition), và đồng bộ sự kiện trễ.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api test -- attempts`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): implement idempotent attempts ingestion with SM-2 transaction`.

---

### [x] Task A1.5: Cài đặt `GET /api/v1/packs` và `GET /api/v1/packs/{id}/manifest`
- **Phạm vi file:** `apps/api/src/packs/**`
- **Yêu cầu thực hiện:**
  1. Trả danh sách gói tải trước, sau đó trả danh sách asset của bài học/gói tải (URL/object key, kích thước bytes, SHA-256) và model manifest tương ứng cho bản Pilot.
  2. Đảm bảo lọc bỏ các media đã bị `revoked_at` hoặc sign chưa `published`.
  3. Viết unit test kiểm tra cấu trúc manifest trả về khớp `@signbridge/ml-contract`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api test -- packs`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): add offline pack manifest endpoint`.

---

### [x] Task A1.6: Dựng `ml-studio/` — Xuất model Tầng 1 & Tạo Golden Fixtures
- **Phạm vi file:** `ml-studio/**`
- **Yêu cầu thực hiện:**
  1. Thiết lập môi trường Python (`pyproject.toml` hoặc `requirements.txt`) và script tải/xác minh mô hình Tầng 1 (`hoyso48` 1D-CNN + Transformer hoặc baseline đối chứng).
  2. Viết script xuất model sang định dạng `.onnx` (cho Web) và `.tflite` (cho Mobile/LiteRT), tự động tính SHA-256 và sinh file manifest JSON chuẩn theo `docs/07-AI-EVALUATION.md`.
  3. Viết script chạy kiểm thử tương đương 2 tầng (`evaluate_parity.py`): đối chiếu đầu ra giữa PyTorch/Keras gốc, ONNX Runtime và TFLite trên cùng tensor đầu vào (yêu cầu độ lệch xác suất nhỏ hơn 1%).
  4. Xuất bộ **golden fixtures** (`ml-studio/artifacts/golden_fixtures.json`) chứa input landmark và top-5 xác suất tham chiếu để Sync Gate 1 đối chiếu với Web Worker của Agent B.
- **Lệnh tự kiểm chứng:**
  - `pytest ml-studio/tests`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(ml-studio): add model export, manifest generator, and parity tests`.

---

### [x] Task A1.7: Kiểm thử tổng thể cuối Wave 1 (Agent A)
- **Yêu cầu thực hiện:**
  1. Chạy lại toàn bộ `pnpm --filter ./apps/api typecheck`, `pnpm --filter ./apps/api test`, `pytest ml-studio/tests`.
  2. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **không có bất kỳ file nào** nằm ngoài `apps/api/**`, `ml-studio/**`, `infra/**` và `.agents/plans/WAVE_1_AGENT_A.md`.
  3. Nếu cần bổ sung contract cho Sync Gate, ghi rõ vào `apps/api/.contract-requests.md`.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 1 Agent A.