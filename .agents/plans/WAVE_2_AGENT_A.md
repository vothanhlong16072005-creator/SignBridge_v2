# WAVE 2 — Agent A (CMS Backend, Pack Builder, Staging/Restore & Model Thật)

> **Nhánh làm việc bắt buộc:** `agent-a/wave-2` (trên worktree `../signbridge-agent-a-w2`, tách từ `main` tại `cb90298e7b427495a5d0a6016cbf8b150de771b9`)
> **Phạm vi được phép sửa:** `apps/api/**`, `ml-studio/**`, `infra/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_2_AGENT_A.md` này.
> **Vùng CẤM sửa:** `apps/web/**`, `apps/mobile/**`, `packages/**`, `docs/**`, `.github/**`, `pnpm-lock.yaml` ở root.
> **Lưu ý từ Gate 1:** Các đề xuất hợp đồng Wave 1 (`state`, `terms_version`, `synonyms`, `confusable_sign_ids`, `manifests_by_runtime`, `tensor_signature`, `training_data`, `deployment_scope`, SM-2 cap 36.500 ngày) đã được cập nhật vào `packages/*` và `docs/*`.

---

### [x] Task A2.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-a/wave-2` tại worktree `../signbridge-agent-a-w2`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_A.md`, `.agents/WAVE_BOARD.md`, `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `docs/07-AI-EVALUATION.md`, `docs/08-OPERATIONS.md` và `docs/99-PROGRESS-LOG.md` (mục Gate 1).
  3. Xác nhận `pnpm install --frozen-lockfile` sạch và toàn bộ `packages/*` từ BASE `cb90298e7b427495a5d0a6016cbf8b150de771b9` đã sẵn sàng.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task A2.1 (không cần commit riêng).

---

### [x] Task A2.1: API CMS Nội bộ (`/api/v1/staff/*`) & Thu hồi quyền Media
- **Phạm vi file:** `apps/api/src/staff/**`, `apps/api/src/signs/**`, `apps/api/src/auth/**`, `apps/api/test/**`
- **Yêu cầu thực hiện:**
  1. Cài đặt phân quyền Role Guard ở server dựa trên `permissionForRole` từ `@signbridge/shared-domain` (`editor`/`admin` cho tạo/sửa nháp và media; `reviewer`/`admin` cho publish và revoke; bỏ qua role trong body/header).
  2. Triển khai các endpoint CMS theo `docs/02-API-CONTRACT.md`:
     - `POST /api/v1/staff/signs` (201 tạo mục `draft`, ghi `last_edited_by`).
     - `PATCH /api/v1/staff/signs/{id}` (kiểm `expected_revision`, trả `409` nếu xung đột sửa đồng thời; thay đổi mục đã công khai tạo revision nháp mới, cập nhật `last_edited_by`).
     - `POST /api/v1/staff/signs/{id}/media` (201 thêm asset nháp kèm `source`, `rights_scope`, `sha256`, `bytes`, giữ ràng buộc tối đa 1 poster chính / 1 video chính mỗi biến thể trong `sign_revision_media`).
     - `PATCH /api/v1/staff/media/{id}` (sửa metadata kèm `expected_revision` của mục từ; trả `409` nếu lệch revision; cập nhật `last_edited_by`).
     - `POST /api/v1/staff/signs/{id}/publish` (kiểm `expected_revision`, bắt buộc người xuất bản khác `last_edited_by` kể cả `admin`, trả `403` nếu tự duyệt bài của mình; chuyển `published_revision` sang revision mới và ghi `reviewer`/`reviewed_at`).
     - `POST /api/v1/staff/media/{id}/revoke` (gán `revoked_at` và lý do; lập tức loại asset khỏi `GET /signs`, `GET /signs/{id}`, `GET /lessons/{id}` và `GET /packs/{id}/manifest` ở mọi revision).
  3. Bổ sung hỗ trợ tùy chọn `synonyms` (qua `sign_aliases`) và `confusable_sign_ids` trên API `/signs` & `/signs/{id}` nếu phù hợp với schema đã mở ở Gate 1 (hoặc ghi đề xuất migration vào `.contract-requests.md` nếu cần thêm bảng/cột liên kết).
  4. Viết integration test đầy đủ cho: phân quyền `learner`/`editor`/`reviewer`/`admin`, chặn tự duyệt (`last_edited_by === reviewer`), xung đột `409 expected_revision`, tạo nháp từ mục đã xuất bản mà không làm hỏng revision cũ đang phát, và revoke media áp dụng ngay trên cả revision cũ.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api typecheck`
  - `pnpm --filter ./apps/api test -- staff`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): implement CMS draft, publish, expected_revision conflict, and media revoke`.

---

### [x] Task A2.2: Pack Builder Bất biến & Phục vụ Asset/Model đa Runtime
- **Phạm vi file:** `apps/api/src/packs/**`, `apps/api/prisma/**`, `apps/api/test/packs.test.mjs`
- **Yêu cầu thực hiện:**
  1. Xây dựng service/CLI tạo `pack_revisions` bất biến: gom các `lesson_revisions` đã `published`, lọc bỏ media đã `revoked_at` và sign chưa `published`, tính `bytes` và `sha256` tổng thể của manifest.
  2. Cập nhật `GET /api/v1/packs/{id}/manifest` hỗ trợ `manifests_by_runtime` (`onnx` cho Web và `litert` cho Android S23) khớp contract `packManifest` mới từ Gate 1.
  3. Bổ sung cơ chế phục vụ/cấp URI tải trực tiếp (hoặc signed URL cấu hình qua `MEDIA_BASE_URL` / local artifact endpoint cho dev & staging) cho cả video/poster asset và model bundle `.onnx` / `.tflite` kèm header/digest để `apps/mobile` tải vào vùng staging và kiểm tra SHA-256 thành công.
  4. Viết test kiểm chứng: pack sau khi `revoke` media sinh hoặc trả danh sách asset sạch, digest SHA-256 khớp byte thật, và URI trong `manifests_by_runtime` phân giải được cả `onnx` lẫn `litert`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api test -- packs`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(api): add immutable pack builder and multi-runtime manifest serving`.

---

### [x] Task A2.3: Nâng cấp `ml-studio` sang Checkpoint thật & Artifact LiteRT cho S23
Bundle `asl-practice-popsign-1` ở phạm vi `runtime_parity_only`. Macro-F1 đạt 0,8189 (mục tiêu 0,85), false accept 2,60% (5/192), parity top-1 đạt 100% trên 4 golden fixture ở Keras, ONNX Runtime, LiteRT và ONNX Web. Hoãn tinh chỉnh đến khi có dữ liệu Pilot thực tế từ người ký mới.
- **Phạm vi file:** `ml-studio/**`
- **Yêu cầu thực hiện:**
  1. Xác minh nguồn, quyền sử dụng (license) và tích hợp mô hình thật cho Tầng 1 (`hoyso48` ISLR hoặc baseline có thể tái hiện trên tập dữ liệu pilot 10–15 nhãn). Tách người ký theo `identity` giữa tập tuning và tập test.
  2. Xây dựng tập đánh giá chuẩn (có mẫu đứng yên, đang chuyển động, nhiều góc/ánh sáng/tay thuận và lượt âm ngoài danh mục) và chạy đo:
     - `macro-F1` trên nhãn đã mở (mục tiêu ≥ 0,85),
     - `false accept` trên lượt âm (mục tiêu ≤ 5%),
     - Báo cáo chi tiết từng nhãn và mẫu số (thiếu tín hiệu ở lượt đúng tính là bỏ sót).
  3. Xuất cặp artifact phiên bản mới sang `.onnx` (Web) và `.tflite` (LiteRT cho Galaxy S23) với `deployment_scope: "learner_practice"`, `training_data: { kind: "real" }`, `tensor_signature`, `labels.json`, `golden_fixtures.json`, SHA-256 và manifest hợp lệ theo `modelManifestSchema` mới.
  4. Chạy đối chiếu parity 2 tầng (`evaluate_parity.py`, `pytest ml-studio/tests`, `node ml-studio/verify_web_fixture.mjs`) bảo đảm độ lệch xác suất tuyệt đối giữa PyTorch/Keras gốc, ONNX Runtime và LiteRT < 0,01 và `top-1` agreement 100% trên golden fixtures.
- **Lệnh tự kiểm chứng:**
  - `pytest ml-studio/tests`
  - `python ml-studio/evaluate_parity.py`
  - `node ml-studio/verify_web_fixture.mjs`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(ml-studio): upgrade pipeline to verified real checkpoint and S23 LiteRT bundle`.

---

### [ ] Task A2.4: Kiểm thử Đồng bộ trễ đa Thiết bị & Độ bền Retry (`apps/api`)
- **Phạm vi file:** `apps/api/test/attempts.test.mjs`, `apps/api/test/learner.test.mjs`, `apps/api/src/attempts/**`, `apps/api/src/me/**`
- **Yêu cầu thực hiện:**
  1. Mở rộng integration test cho đồng bộ trễ phức tạp:
     - Hai thiết bị của cùng 1 user gửi attempt trễ xen kẽ có trùng `occurred_at` để kiểm chứng tie-break xác định theo `attempt_id` (`ORDER BY occurred_at, attempt_id`).
     - Gửi lại `attempt_id` sau timeout mạng (200 OK giữ nguyên XP và `review_state`).
     - Xung đột revision giữa 2 thiết bị (`409 REVISION_CONFLICT` kèm `error.state`) và đổi điều khoản (`409 TERMS_CHANGED` kèm `error.terms_version`).
  2. Kiểm chứng khi `apps/api` nhận lô sync từ offline queue sau khi media đã bị `revoke` hoặc lesson đã nâng revision: attempt gắn `locked_revision` cũ vẫn ghi nhận hợp lệ nếu sign thuộc revision đã khóa, trong khi gói đồng bộ mới loại media đã thu hồi.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/api test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `test(api): verify multi-device late sync tie-breaking and conflict recovery`.

---

### [ ] Task A2.5: Hạ tầng Staging tách biệt, Kịch bản Backup/Restore & Script CI
- **Phạm vi file:** `infra/**`
- **Yêu cầu thực hiện:**
  1. Tạo cấu hình môi trường Staging tách biệt trong `infra/` (`infra/docker-compose.staging.yml`, `infra/.env.staging.example`) tách DB, bucket/media base URL, khóa Firebase project và cấu hình CORS khỏi môi trường local/production.
  2. Viết script backup và diễn tập restore PostgreSQL (`infra/scripts/backup_db.ps1` / `.sh` và `infra/scripts/restore_db.ps1` / `.sh` dùng `pg_dump` / `pg_restore`), kèm test diễn tập tự động:
     - Nạp dữ liệu học tập + CMS + attempt,
     - Backup ra file dump,
     - Tạo DB sạch mới, chạy restore,
     - Kiểm chứng bảng `attempts`, `review_state`, `xp_events`, `user_lesson_progress`, `media_assets` khớp 100% và gửi lại một attempt offline vẫn idempotent (200 OK).
  3. Viết script chạy kiểm tra CI Gate 2 (`infra/scripts/ci_verify.ps1` / `.sh`) bao gồm frozen install, migration trên DB tạm, test authz/idempotency/CMS, kiểm manifest và parity Python; nếu cần cập nhật `.github/workflows/gate.yml`, ghi đề xuất vào `apps/api/.contract-requests.md` để áp dụng tại Sync Gate 2.
- **Lệnh tự kiểm chứng:**
  - Chạy diễn tập backup & restore trên Docker PostgreSQL local thành công.
- **Hoàn thành:** Đánh dấu `[x]`, commit `chore(infra): add staging compose, backup/restore drill, and gate verification scripts`.

---

### [ ] Task A2.6: Kiểm thử tổng thể cuối Wave 2 (Agent A)
- **Yêu cầu thực hiện:**
  1. Chạy lại toàn bộ `pnpm --filter ./apps/api typecheck`, `pnpm --filter ./apps/api build`, `pnpm --filter ./apps/api test` (với `TEST_DATABASE_URL`, **0 skipped**), `pytest ml-studio/tests`, `python ml-studio/evaluate_parity.py`, `node ml-studio/verify_web_fixture.mjs` và script diễn tập backup/restore.
  2. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **100% file thay đổi** nằm trong `apps/api/**`, `ml-studio/**`, `infra/**` và `.agents/plans/WAVE_2_AGENT_A.md`.
  3. Ghi rõ các artifact URI/checksum model thật mới nhất và mọi đề xuất hợp đồng (nếu có) vào `apps/api/.contract-requests.md` để bàn giao Sync Gate 2.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 2 Agent A.
