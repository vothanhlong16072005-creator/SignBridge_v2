# WAVE 3 — Agent A (ST-GCN Reverse Search, FastAPI AI Service, Studio LLM & Purge Jobs)

> **Nhánh làm việc bắt buộc:** `agent-a/wave-3` (trên worktree `../signbridge-agent-a-w3`)
> **Phạm vi được phép sửa:** `apps/api/**`, `apps/ai-service/**`, `ml-studio/**`, `infra/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_3_AGENT_A.md` này.
> **Vùng CẤM sửa:** `apps/web/**`, `apps/mobile/**`, `packages/**`, `docs/**`, `.github/**`, `pnpm-lock.yaml` ở root.
> **Lưu ý từ Gate 2:** Hợp đồng `POST /studio/compose` (`studioComposeInput`, `studioComposeResult`) và MSW mock cho `/reverse-search`, `/reverse-search/:id/feedback`, `/studio/compose` đã được công bố sẵn trong `@signbridge/api-sdk` và `docs/02-API-CONTRACT.md`.

---

### [x] Task A3.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-a/wave-3` tại worktree `../signbridge-agent-a-w3`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_A.md`, `.agents/WAVE_BOARD.md`, `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `docs/07-AI-EVALUATION.md` và `docs/99-PROGRESS-LOG.md` (mục Gate 2).
  3. Xác nhận `pnpm install --frozen-lockfile` sạch và toàn bộ `packages/*` đã có sẵn từ BASE của Wave 3.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task A3.1 (không cần commit riêng).

---

### [x] Task A3.1: `ml-studio/` — Đánh giá ST-GCN ASL Citizen & Chuẩn bị Pipeline Tinh chỉnh Practice
- **Phạm vi file:** `ml-studio/**`
- **Yêu cầu thực hiện:**
  1. Xác minh nguồn, giấy phép sử dụng (license) của mã nguồn, checkpoint và dataset ST-GCN ASL Citizen theo `docs/07-AI-EVALUATION.md`; ghi rõ phần nào chỉ dùng cho đánh giá nội bộ và phần nào đủ quyền xuất bản công khai.
  2. Xây dựng script đánh giá `reverse_search` (`ml-studio/evaluate_reverse.py`) đo `recall@5` trên clip chuẩn/webcam (mục tiêu beta ≥ 75%) và xuất bộ golden fixture / artifact có checksum SHA-256 cho `apps/ai-service`.
  3. Chuẩn bị pipeline tinh chỉnh `asl-practice-popsign-1` (nhất là các nhãn yếu như `dog`, `book`) khi có dữ liệu Pilot người ký mới để sẵn sàng nâng từ `runtime_parity_only` (macro-F1 0,8189) lên ngưỡng mục tiêu ≥ 0,85.
- **Lệnh tự kiểm chứng:**
  - `pytest ml-studio/tests`
  - Chạy script đánh giá ST-GCN / reverse search và lưu báo cáo số đo thật trong `ml-studio/artifacts/`.
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(ml-studio): add ST-GCN ASL Citizen reverse-search evaluation and license audit`.

---

### [x] Task A3.2: `apps/ai-service/` — Khởi tạo FastAPI Inference Service (`/internal/reverse-search` & `/internal/studio/compose`)
- **Phạm vi file:** `apps/ai-service/**`
- **Yêu cầu thực hiện:**
  1. Khởi tạo ứng dụng FastAPI (Python 3.11) trong `apps/ai-service/` kèm `requirements.txt`, `pytest.ini`, `.env.example` (không chứa secret thật) và healthcheck `/healthz`.
  2. Triển khai `POST /internal/reverse-search`:
     - Nhận chuỗi landmark khớp `searchInput` (`model_version`, `schema_version`, `landmarks` tối đa 300 frame), kiểm tra tín hiệu tối thiểu.
     - Chạy ST-GCN (hoặc baseline đã xác minh) xếp hạng tối đa 5 ứng viên (`sign_id` / nhãn + `score`), hoặc trả trạng thái `insufficient_signal`.
     - Dọn toàn bộ buffer landmark ngay sau request; tuyệt đối không ghi raw landmark hay dữ liệu nhận dạng cá nhân vào log.
  3. Triển khai `POST /internal/studio/compose`:
     - Chuyển chuỗi `tokens` (1–64 gloss) sang câu tự nhiên qua LLM (giữ phủ định, chủ thể, thời gian; hỗ trợ `locale: "vi" | "en"`).
     - Áp dụng timeout cứng (configurable qua env); khi thiếu credential LLM hoặc timeout/lỗi nhà cung cấp, trả kết quả `status: "fallback"` có cấu trúc để `apps/api` và client hạ cấp an toàn sang chỉnh sửa thủ công.
  4. Viết bộ test `pytest apps/ai-service/tests` kiểm thử: tra ngược hợp lệ, tín hiệu yếu, input sai shape, LLM compose giữ phủ định/nghi vấn/tên riêng, timeout và fallback khi thiếu API key.
- **Lệnh tự kiểm chứng:**
  - `pytest apps/ai-service/tests`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(ai-service): scaffold FastAPI reverse-search and studio LLM compose endpoints`.

---

### [x] Task A3.3: `apps/api/` — Triển khai `POST /api/v1/reverse-search` & `POST /api/v1/reverse-search/:request_id/feedback`
- **Phạm vi file:** `apps/api/src/reverse-search/**`, `apps/api/src/app.module.ts`, `apps/api/src/config.ts`, `apps/api/.env.example`, `apps/api/test/**`
- **Yêu cầu thực hiện:**
  1. Triển khai `POST /api/v1/reverse-search`:
     - Xác thực người dùng qua `AuthGuard`, kiểm tra `reverse_landmarks` consent (`scope_key: "account"`) đang còn hiệu lực theo `consentIsActive` (trả `403 CONSENT_REQUIRED` nếu chưa cấp hoặc đã thu hồi/hết hạn).
     - Kiểm tra kích thước payload (413), hợp đồng shape landmark theo `searchInput` (422 `INVALID_LANDMARK_SHAPE`), và rate limit theo tài khoản.
     - Gọi `apps/ai-service` qua private HTTP client kèm timeout; chỉ giữ các `sign_id` đang ở trạng thái `published` trong danh mục công khai (tối đa 5 ứng viên).
     - Lưu `reverse_requests` (hạn lưu tối đa 30 ngày `expires_at`), không lưu raw landmark vào PostgreSQL hay log.
  2. Triển khai `POST /api/v1/reverse-search/:request_id/feedback`:
     - Kiểm tra chủ sở hữu `request.user_id === user_id` (404/403 nếu không phải chủ request), kiểm tra hết hạn (`410` nếu còn dấu hết hạn hoặc `404` sau khi purge).
     - Chỉ chấp nhận `selected_sign_id` nằm trong `candidate_sign_ids` của request đó hoặc `null` ("Không có từ phù hợp", 422 nếu ngoài danh sách).
     - Lưu `reverse_feedback`: 201 lần đầu, 200 nếu gửi lại cùng lựa chọn, 409 nếu gửi lại lựa chọn khác; tuyệt đối không tự động cấp `training_contribution` consent.
  3. Viết integration test đầy đủ trong `apps/api/test/reverse-search.test.mjs` cho: thiếu/thu hồi consent (403), payload sai shape (422) / quá cỡ (413), lọc bỏ nhãn chưa xuất bản, cách ly chủ request A vs B, feedback 201/200/409/410, và xác nhận không log tọa độ landmark.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api typecheck`
  - `pnpm --filter ./apps/api test -- reverse-search`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): implement consent-gated reverse search and owner-scoped feedback`.

---

### [x] Task A3.4: `apps/api/` — Triển khai `POST /api/v1/studio/compose`
- **Phạm vi file:** `apps/api/src/studio/**`, `apps/api/src/app.module.ts`, `apps/api/test/**`
- **Yêu cầu thực hiện:**
  1. Xác thực request bằng `AuthGuard` và validate payload bằng `studioComposeInput` từ `@signbridge/api-sdk`.
  2. Gọi `apps/ai-service` `/internal/studio/compose` với timeout cứng; không giữ hoặc trả credential LLM trong log/error response.
  3. Khi `ai-service` timeout, mất kết nối hoặc trả lỗi, hạ cấp sạch về HTTP 200 `{ request_id, status: "fallback", sentence: null, tokens, fallback_reason }` theo `studioComposeResult` để UI cho phép sửa token thủ công.
  4. Viết test trong `apps/api/test/studio.test.mjs` cho: auth 401, validate input 422, phản hồi `ok` giữ phủ định, và fallback HTTP 200 khi `ai-service` timeout/503.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api typecheck`
  - `pnpm --filter ./apps/api test -- studio`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): add /studio/compose endpoint with strict timeout and fallback`.

---

### [x] Task A3.5: Purge Job định kỳ & Hạ tầng `ai-service` (`apps/api`, `infra`)
- **Phạm vi file:** `apps/api/src/maintenance/**` (hoặc CLI script), `infra/**`
- **Yêu cầu thực hiện:**
  1. Cài đặt job/CLI dọn dữ liệu hết hạn theo `docs/03-DATABASE.md`:
     - Xóa `reverse_requests` (và cascade `reverse_feedback`) đã quá `expires_at` (30 ngày).
     - Xóa `user_consents` đã qua `purge_at` (90 ngày sau thu hồi/hết hạn).
     - Viết test kiểm chứng dữ liệu chưa hết hạn được giữ nguyên và dữ liệu hết hạn bị purge sạch.
  2. Cập nhật `infra/docker-compose.yml` và `infra/docker-compose.staging.yml` bổ sung service `ai-service` trong private network (không expose port public ở staging), cập nhật `infra/.env.staging.example`.
  3. Cập nhật `infra/scripts/database_gate.py` chạy thêm `pytest apps/ai-service/tests` trong luồng kiểm chứng gate.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api test`
  - `python infra/scripts/database_gate.py gate`
- **Hoàn thành:** Đánh dấu `[x]`, commit `chore(infra): add retention purge job and ai-service private networking`.

---

### [x] Task A3.6: Kiểm thử tổng thể cuối Wave 3 (Agent A)
- **Yêu cầu thực hiện:**
  1. Chạy `pnpm --filter ./apps/api typecheck`, `pnpm --filter ./apps/api build`, `pnpm --filter ./apps/api test` (với `TEST_DATABASE_URL`, **0 skipped**), `pytest apps/ai-service/tests`, `pytest ml-studio/tests`, và `python infra/scripts/database_gate.py gate`.
  2. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **100% file thay đổi** nằm trong `apps/api/**`, `apps/ai-service/**`, `ml-studio/**`, `infra/**` và `.agents/plans/WAVE_3_AGENT_A.md`.
  3. Ghi rõ đề xuất hợp đồng Live Room signaling, thứ tự phụ đề (`sequence_id`), TURN credential và bảng ký tự Fingerspelling cho Wave 4 vào `apps/api/.contract-requests.md`.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 3 Agent A.
