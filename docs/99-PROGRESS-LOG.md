# Tiến độ và bàn giao

## 05/12/2026 — Khởi tạo workspace

Đã chuẩn bị hướng dẫn agent, skill cục bộ và đặc tả sản phẩm, dữ liệu, API, AI, UI và vận hành. Giai đoạn hiện tại là chuẩn bị triển khai. Chưa có mã ứng dụng v2 hay checkpoint được chứng nhận trên S23.

**Ước lượng 18 tuần.** Tuần 1–2 dựng vertical slice cho một bài trên web + S23 và chốt model bằng số đo. Tuần 3–6 làm Academy, từ điển, đồng bộ và kiểm tra nhớ sau bảy ngày. Tuần 7–10 thử tra ngược. Tuần 11–14 mở nhãn có học liệu đạt tiêu chuẩn và thử Studio/đánh vần. Tuần 15–18 pilot, hardening và thử Live Room theo kết quả nhận diện. iOS là hướng mở rộng.

**Hạng mục tiếp theo.** Lập catalog 10–15 nhãn kèm nguồn video, quyền dùng, người duyệt. Chọn checkpoint có thể tái hiện. Scaffold một luồng lấy landmark, ghi lượt và hiển thị kết quả trên thiết bị thật.

**Các quyết định còn mở.** Nguồn video có quyền xuất bản, checkpoint, hosting, ngân sách inference/TURN và thời điểm iOS. Mỗi mục cần chủ sở hữu và bằng chứng trước khi phát hành.

**Mẫu ghi mốc.** Ngày, thay đổi, file/commit, bài test hoặc thiết bị đã chạy, kết quả, việc còn mở và người tiếp nhận.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.

## Gate 0

pnpm/Turbo và bốn package v0.1.0 đã có schema, client, mock MSW 10 từ, manifest, checksum và fixture tổng hợp. Commit `61adc42` đã qua frozen install, 12 tác vụ Turbo, 15 test Node và đối chiếu Python trên GitHub. Chưa đo model thật trên S23. [CI](https://github.com/vothanhlong16072005-creator/SignBridge_v2/actions/runs/47541636061)

## Bàn giao cấu trúc Wave 1

Hai worktree nằm ngang cấp với SignBridge-v2. Đã sửa metadata Git sau khi phát hiện đường dẫn cũ bị lệch và xác minh nhánh A/B từ từng thư mục. Hai checklist Wave 1 được dùng trong chính worktree của agent. Quyền sửa checklist giới hạn theo chủ sở hữu.

## Gate 1 (`gate/wave-1`) — 07/12/2026

- **Nhánh tích hợp:** BASE `fecbcfa0d6a03a6953be942b8bb84cfb722bf80c` · Agent A (`agent-a/wave-1`) `97ee76be1c9450d3380136fe039cff259fcffdc1` · Agent B (`agent-b/wave-1`) `6b2c11602ab59928ee7da2bcd08c0c36ddeeb80d`. Cả hai nhánh đều chỉ sửa đúng phạm vi sở hữu.
- **Hợp đồng & lockfile đã xử lý tại Gate 1:**
  - `packages/shared-domain/src/index.ts`: giới hạn `interval_days` SM-2 tối đa 36.500 ngày để tránh tràn `Date` ở chuỗi luyện dài (`+1` unit test).
  - `packages/api-sdk/src/contracts.ts` & `packages/api-sdk/src/index.ts`: bổ sung tùy chọn `state` (`REVISION_CONFLICT`) và `terms_version` (`TERMS_CHANGED`) vào `errorEnvelope`/`ApiError`; bổ sung tùy chọn `synonyms` và `confusable_sign_ids` vào `signSummary`/`signDetail`; bổ sung tùy chọn `manifests_by_runtime` (`onnx`, `litert`) vào `packManifest.model_manifest`.
  - `packages/ml-contract/src/index.ts`: bổ sung tùy chọn `reference_weights`, `tensor_signature`, `training_data` (`synthetic` | `real`), `deployment_scope` (`runtime_parity_only` | `learner_practice`) vào `modelManifestSchema`.
  - Cập nhật `docs/02-API-CONTRACT.md`, `docs/07-AI-EVALUATION.md`, đồng bộ `pnpm-lock.yaml` (`pnpm install --lockfile-only` + `pnpm install --frozen-lockfile`).
- **Phiên bản SDK / Model & Checksum:**
  - Workspace packages (`@signbridge/shared-domain`, `@signbridge/ml-contract`, `@signbridge/landmark-core`, `@signbridge/api-sdk`, `@signbridge/api`, `@signbridge/web`): `0.1.0`.
  - Pilot fixture model trong pack API: `wave0-pilot` (`packages/ml-contract/fixtures/pilot-manifest.json`, 960 bytes, SHA-256 `536ae96d098e529c36fc9d5670b86c45dff20d21afb9399d0ff44f6dce9825d`).
  - Baseline parity model: `asl-practice-baseline-1` (`deployment_scope: "runtime_parity_only"`, `training_data.kind: "synthetic"`, 32 mẫu/nhãn; Python: `keras==3.11.3`, `tensorflow-cpu==2.20.0`, `onnx==1.19.1`, `onnxruntime==1.23.2`, `ai-edge-litert==2.4.1`, `numpy==1.26.4`; Web: `onnxruntime-web@^1.31.1`):
    - `practice.onnx`: 4.655 bytes, SHA-256 `ef297d08176f9e67d54e373be50c1cd5c9571256a8a37b9632bacc6f1948005d`
    - `practice.tflite`: 5.804 bytes, SHA-256 `be7a964cf4ccae60029e87d0cef0e7463f2ecbc86acec13f94bcc6b503318044`
    - `manifest-onnx.json`: 1.211 bytes, SHA-256 `218894c591c33b61ebf41cc69381066b3a4c19cf381b72fb7412ed49fc64ca8c`
    - `manifest-litert.json`: 1.237 bytes, SHA-256 `a57b0b889c99f91fd93babd10ec17e963541b1e63716243b15f56415a474adf8`
    - `golden_fixtures.json`: 22.631 bytes, SHA-256 `b8a32cf6f69d31d90cb627ec4817f4293508b8c6feaff47d75023a8b1f641561`
    - `labels.json`: 103 bytes, SHA-256 `98b686577cb9c4ab716baf446e5645803e272b28749880cc8d6b4053ab03996a`
- **Kết quả & Số đo thực tế:**
  - `pnpm install --frozen-lockfile` + `pnpm check`: 18/18 tác vụ Turbo PASS (`shared-domain` 10, `ml-contract` 3, `landmark-core` 3, `api-sdk` 1, `web` 21/7 file + `next build` 8 route, `api` build/typecheck).
  - Migration, seed & API integration trên PostgreSQL 16 (Docker `postgres:16-alpine`, DB tạm `signbridge_gate1`): `prisma validate` PASS, `prisma migrate deploy` (`20261207000000_init_v2_schema`) PASS, `prisma db seed` chạy lặp 2 lần không lỗi, `pnpm --filter @signbridge/api test` với `TEST_DATABASE_URL`: 8/8 PASS, 0 skipped (authz 401/403, cách ly A/B, không phản chiếu token, phân trang cursor, lọc draft/revoked, idempotency 201/200/409, race condition, rollback transaction, SM-2 trễ + cap 36.500 ngày, pack manifest & digest fixture).
  - Web SDK <-> Real NestJS API (`createWebApiClient` -> `apps/api` + Postgres): 10 từ Pilot, tìm `nuoc -> water`, bài học 3 bước, `packManifest` URI, CORS `http://localhost:3000`, 401 khi thiếu token `/me`, 409 `REVISION_CONFLICT` trả `ApiError.state`, 201/200/409 trên `/me/attempts` — PASS.
  - Python `ml-studio`: `pytest ml-studio/tests` 5/5 PASS; `verify_pilot_fixture.py` PASS; `bundle.py` PASS; `verify_web_fixture.mjs` PASS; `evaluate_parity.py` (4 mẫu golden, Keras vs ONNX Runtime vs LiteRT): `top_1_agreement = 1.0`, `max_absolute_probability_delta = 6.556510925292969e-7` (trên cả `tensor` và `preprocessed`, đạt `< 0,01`).
  - Web `OnnxInferenceEngine` (`onnxruntime-web` WASM `numThreads=1` trên Windows 11 `win32 10.0.26300 x64`, `11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz`, 12 luồng, Node `v22.23.2`) chạy `practice.onnx` thật: 4/4 `top_1_agreement = 1.0`, `maxTensorDiff = 0`, `maxProbDiff = 1.862645149230957e-9`, cold inference `18,28 ms`, warm median `0,109 ms`, warm p95 `0,707 ms` (đạt `<= 80 ms`).
- **Quyền học liệu, phần hoãn & quyết định mở:**
  - Galaxy S23 (offline/latency/FPS/nhiệt): **chưa đo** (chuyển Wave 2).
  - Học liệu video thật có bản quyền & benchmark người ký thật (`macro-F1 >= 0,85`, `false accept <= 5%`): **chưa đo / hoãn** (Pilot dùng `media: []` placeholder; `asl-practice-baseline-1` là baseline tổng hợp `runtime_parity_only`).
  - Giao diện đăng nhập Firebase Web Auth trên `apps/web`: hoãn sang Wave 2 (hiện mặc định MSW `NEXT_PUBLIC_USE_MOCK_API=true`; khi tắt mock cần cung cấp `token` callback).
  - Các endpoint CMS `/staff/*` và `/reverse-search*`: thực hiện theo lộ trình Wave 2–3.

## Gate 2 (`gate/wave-2`) — 08/12/2026

- **Nhánh tích hợp:** Gate 1 `main` đạt tại `cb90298e7b427495a5d0a6016cbf8b150de771b9` · BASE Wave 2 (sau commit plan) `16f02c380f66c0fbafb2439b28fb6124d177ad57` · Agent A (`agent-a/wave-2`) `83f5287a1bf74b2116de77a4b533012737d0a216` · Agent B (`agent-b/wave-2`) `1269a6c9f5936d3f9a6628cc575aff3f4819062a`. Cả hai nhánh đều chỉ sửa đúng phạm vi sở hữu.
- **Hợp đồng, endpoint & hạ tầng đã hợp nhất tại Gate 2:**
  - `packages/api-sdk/src/contracts.ts` & `packages/api-sdk/src/index.ts`: bổ sung `staffSignStatus`, `staffSignItem` cùng method `staffSigns` (`GET /staff/signs`) và `staffSign` (`GET /staff/signs/{id}`); bổ sung tùy chọn `instructions_vi` trên `draftInput`, tùy chọn `sha256`, `bytes`, `expected_revision` trên `mediaInput`, tùy chọn `sha256`, `bytes`, `revoke_reason`, `revision` trên `asset`.
  - `apps/api`: bổ sung `GET /api/v1/staff/signs` và `GET /api/v1/staff/signs/:id` cho `editor` / `reviewer` / `admin` (`learner` trả `403`, cập nhật `StaffRoleGuard` hỗ trợ nhiều quyền); tích hợp đầy đủ CMS write/publish/revoke, `pack_revisions.manifest_snapshot`, phục vụ media/model bundle kèm `Content-Digest` và `manifests_by_runtime`.
  - `apps/web`: bổ sung ô nhập tùy chọn `sha256` và `bytes` (cùng `expected_revision`) trong `StaffSignWorkspace` để nối được với `POST /staff/signs/:id/media` thật.
  - `apps/mobile`: cập nhật `pack-downloader.ts` phân giải URI gốc (`/api/v1/packs/...`) theo `apiBaseUrl` và phân giải tên tệp (`practice.tflite`, `labels.json`) theo URL manifest runtime trước khi kiểm chứng SHA-256 trong staging.
  - `turbo.json`: đặt `typecheck` `dependsOn: ["build"]` để tránh race condition `.next/types` khi `pnpm check` chạy song song.
  - `.github/workflows/gate.yml`, `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `pnpm-lock.yaml`: cập nhật đồng bộ hợp đồng, pipeline `database_gate.py gate` và khóa lockfile qua `pnpm install --lockfile-only` + `pnpm install --frozen-lockfile`.
- **Phiên bản SDK / Model & Checksum:**
  - Workspace packages (`@signbridge/shared-domain`, `@signbridge/ml-contract`, `@signbridge/landmark-core`, `@signbridge/api-sdk`, `@signbridge/api`, `@signbridge/web`, `@signbridge/mobile`): `0.1.0`.
  - Model Wave 2: `asl-practice-popsign-1` (`deployment_scope: "runtime_parity_only"`, `training_data.kind: "real"`, dataset `https://www.kaggle.com/datasets/sohier/461054610546105` v5, ngưỡng `confidence_threshold: 0.96`; giữ `fixture_only: true` trên pack descriptor cho đến khi có dữ liệu Pilot mới):
    - `practice.onnx`: 576.336 bytes, SHA-256 `ff75dc50d252d31c8dba50cf58d1e05bc6980c5e8f73f9b002e3e1dc7f4236b7`
    - `practice.tflite`: 574.768 bytes, SHA-256 `aed61aa158e2f3738da285e82fd2529c1b2180ffb1b1c12838049037e954053b`
    - `manifest-onnx.json`: 1.419 bytes, SHA-256 `a44e53e27d4c23c8bf9b0dc9ca5b91ed4ee39b6fea713ef71ae049827fb7c7b3`
    - `manifest-litert.json`: 1.445 bytes, SHA-256 `e2d48b139ade07557cf4899facf0048af54baaa0e1b9bb13bc37893b0e9c5345`
    - `golden_fixtures.json`: 369.110 bytes, SHA-256 `2bda6758320d46dc0804ff6abdfbc49d2bb1ad1fc9e5ad876b997cb7a283db7d`
    - `labels.json`: 72 bytes, SHA-256 `aad1c1ce8979c4ab716baf446e5645803e272b28749880cc8d6b4053ab03996a`
    - `benchmark.json`: 3.294 bytes, SHA-256 `0a95924cfe0a26c32bca5bc3a68711381886ae4c04707e91578c89d5f69f31b2`
- **Kết quả & Số đo thực tế:**
  - `pnpm install --frozen-lockfile` + `pnpm check` (Turbo 21/21 tác vụ sau khi xóa `apps/web/.next`): `shared-domain` 10, `ml-contract` 3, `landmark-core` 3, `api-sdk` 1, `web` 32 tests / 9 files + `next build` (9 routes) + `tsc --noEmit`, `mobile` 12 tests / 4 files + `expo export --platform android` (`3.82 MB`) + `tsc --noEmit`, `api` build/typecheck — PASS.
  - `python infra/scripts/database_gate.py gate` (PostgreSQL 16 tạm trong Docker `postgres:16-alpine`):
    - Áp dụng đủ 3 migration (`20261207000000_init_v2_schema`, `20261208000000_staff_review_and_revocation`, `20261208000100_pack_snapshots`) + seed idempotent x2 PASS.
    - `@signbridge/api`: **13/13 integration tests PASS, 0 skipped** (gồm `GET/POST/PATCH /staff/*`, chặn tự duyệt kể cả admin, `expected_revision` 409, revoke media trên revision cũ, pack snapshot + bundle digest, đồng bộ trễ đa thiết bị + tie-break `(occurred_at, attempt_id)` + khôi phục offline khi media bị thu hồi).
    - `pytest ml-studio/tests`: **6/6 PASS**; `verify_pilot_fixture.py` PASS.
    - `evaluate_parity.py` (`asl-practice-popsign-1`, 4 mẫu golden): `top_1_agreement = 1.0`, `max_absolute_probability_delta = 5.21540641784668e-8` (trên cả `tensor` và `preprocessed`).
    - `verify_web_fixture.mjs` (`asl-practice-popsign-1` + `onnxruntime-web` WASM): 4 golden tensors khớp hoàn toàn trên cả 2 manifest, `ONNX Web top-1 100%`, `max Δ = 5.960464477539063e-8`.
    - Diễn tập Backup & Restore (`pg_dump` -> `pg_restore` -> kiểm tra SHA-256 5 bảng `attempts`, `review_state`, `xp_events`, `user_lesson_progress`, `media_assets` -> replay offline HTTP 200): **PASS** (`Restore verified: five populated tables match before and after HTTP 200 retry`).
  - Kiểm thử liên thông thực tế (Real NestJS API + Postgres `signbridge_gate2` + `@signbridge/api-sdk` + `asl-practice-popsign-1`):
    - Luồng `GET /staff/signs` -> `GET /staff/signs/:id` -> `POST /staff/signs` -> `POST /staff/signs/:id/media` -> `POST /staff/signs/:id/publish` -> `POST /staff/media/:id/revoke` — PASS.
    - `pack:register-model asl-practice-popsign-1` + `pack:build` -> phân giải `manifests_by_runtime.litert` + tải `practice.tflite` (574.768 bytes, khớp SHA-256) + đồng bộ attempt lặp lại -> `dbAttemptCount = 1`, `webProgressPos = 1` — PASS.
  - Android unit test `LandmarkPreprocessorTest` & Kotlin build trên máy Agent B (ghi trong `apps/mobile/S23_FIELD_VERIFICATION.md`): `:signbridge-vision:testDebugUnitTest`, `:signbridge-vision:assembleDebug`, `:app:compileDebugKotlin` — `BUILD SUCCESSFUL`.
- **Phần hoãn có điều kiện đã chốt & quyết định mở:**
  - **(a) Độ chính xác model thực tế:** `asl-practice-popsign-1` giữ `deployment_scope: "runtime_parity_only"` (`fixture_only: true`) vì trên tập held-out (717 mẫu, 3 người ký tách rời, 192 lượt âm) đạt `macro-F1 = 0,8189` (< mục tiêu `0,85`), `false accept = 5/192 = 2,60%` (đạt `<= 5%`); nhãn `dog` (F1 `0,5797`) và `book` (F1 `0,6761`) chờ dữ liệu Pilot người ký mới để tinh chỉnh ở Wave 3.
  - **(b) Thiết bị Galaxy S23 vật lý:** **chưa đo** (không có thiết bị S23 cắm `adb` tại thời điểm Gate 2; không dùng số giả lập). Toàn bộ logic `expo-sqlite` outbox tách theo `uid`, `expo-file-system` staging/SHA-256/atomic swap, crash recovery và Kotlin preprocessor đã kiểm chứng bằng test tự động.
  - Nguồn video học liệu Pilot có bản quyền công khai & endpoint `/reverse-search*` / Studio chuyển sang Wave 3.

## 2026-12-09 — Sync Gate 3 (`gate/wave-3`) — PASS (hoãn có điều kiện)

- **Nguồn tích hợp & BASE:**
  - `main` BASE trước Gate 3: `5c4f32e1d60dccbad4e866fff060566c52e82852`
  - `agent-a/wave-3` HEAD: `b67de6f26bbc328b6d7ade97de0a50813e2a65cc`
  - `agent-b/wave-3` HEAD: `5b889ab741ce7cd56806dca1de07f1f0acc51337`
  - `git merge --no-ff` sạch, 0 conflict, 100% file của Agent A và Agent B nằm đúng phạm vi sở hữu trước Gate.
- **Đồng bộ hợp đồng & đóng băng Wave 4 (bước 3):**
  - Hợp nhất client/server Reverse Search sang `asl-practice-popsign-1` + `holistic-543` + khung `543` điểm `[x, y, z]`: cập nhật `packages/api-sdk/src/contracts.ts`, `apps/web/src/components/dictionary/ReverseSearchPanel.tsx`, `apps/mobile/src/inference/reverse-search-service.ts`, `apps/mobile/src/inference/offline-vision.ts`, và `apps/mobile/modules/signbridge-vision/android/src/main/java/expo/modules/signbridgevision/SignBridgeVisionModule.kt`.
  - Đóng băng hợp đồng Wave 4 tương thích ngược trong `packages/shared-domain`, `packages/ml-contract`, `packages/api-sdk` (Live Room `/rooms`, `/rooms/:id/join`, `/rooms/:id/ice-servers`, `/rooms/:id/end`, signaling & subtitle `sequence_id` đơn điệu, cùng manifest `task: "spelling"` / `ctc_greedy` / `alphabet` / `blank_token_index`), tài liệu hóa vào `docs/02-API-CONTRACT.md`, `docs/03-DATABASE.md`, `docs/07-AI-EVALUATION.md`, và bổ sung cài đặt phụ thuộc Python `apps/ai-service/requirements.txt` trong `.github/workflows/gate.yml`.
- **Phiên bản SDK / Model & Checksum Artifact (`ml-studio/artifacts/reverse-popsign-1`):**
  - `@signbridge/shared-domain`, `@signbridge/ml-contract`, `@signbridge/api-sdk`, `@signbridge/landmark-core`: `0.1.0`
  - Model tra ngược (`asl-practice-popsign-1`):
    - `assets.json`: 407 B, SHA-256 `6399e323b28bdc88d17630dda0f95db9faeaac829e5acbdf8074f31933ce0462`
    - `benchmark.json`: 619 B, SHA-256 `f464a26c0da8ee795c6fd84d76242f13dddbf0d887116d20299d94a32b67077b`
    - `citizen-test.json`: 1.483 B, SHA-256 `48926f0bbbffd421d95d1f8bb73c4b1be54b121fff5bf080d31af294e64f9cb1`
    - `golden.json`: 1.218 B, SHA-256 `29f1f65b1679a2cf8ac316b6338ddcf4fd3d0634cce6e427a3712cbab8756251`
    - Tham chiếu từ `assets.json` / `golden.json`: `practice.onnx` 576.336 B (`ff75dc50d252d31c8dba50cf58d1e05bc6980c5e8f73f9b002e3e1dc7f4236b7`), `labels.json` 72 B (`aad1c1ce8979c431259dd353f7f8bcae9163bdb9017362d742b353917692670a`), `golden_fixtures.json` 369.110 B (`2bda6758320d46dc0804ff6abdfbc49d2bb1ad1fc9e5ad876b997cb7a283db7d`).
- **Số đo kiểm chứng thực tế tại Gate 3:**
  - `pnpm install --frozen-lockfile` & `pnpm check`: PASS (21/21 Turbo tasks; `@signbridge/shared-domain` 11/11, `@signbridge/ml-contract` 4/4, `@signbridge/web` 12 files / 47 tests & 10 routes Next build, `@signbridge/mobile` 6 files / 20 tests & Android bundle export).
  - `ml-studio/verify_pilot_fixture.py`: `Synthetic fixture matches Python reference`.
  - `infra/scripts/database_gate.py gate`:
    - PostgreSQL 16 tạm + 3 Prisma migrations + `db:seed` + `@signbridge/api` `typecheck` & `test`: **16/16 PASS** (0 fail, 0 skipped, 28.080 ms).
    - `pytest ml-studio/tests`: **8 passed** (9,58s).
    - `pytest apps/ai-service/tests`: **4 passed**, 1 warning (2,06s).
    - `evaluate_parity.py`: 4 cases, `top_1_agreement: 1.0`, `max_absolute_probability_delta: 5.21540641784668e-08`.
    - `verify_web_fixture.mjs`: `asl-practice-popsign-1` 4 golden tensors khớp cả hai manifest, ONNX Web top-1 100%, `max Δ 5.960464477539063e-8`.
    - Backup/restore & offline replay drill: 5 bảng dữ liệu khớp hoàn toàn trước và sau replay HTTP 200.
  - Smoke test E2E thật (`PostgreSQL 16` + `apps/api` + `apps/ai-service` `uvicorn` ONNX thật + `@signbridge/api-sdk`): chưa cấp consent trả HTTP `403 CONSENT_REQUIRED` -> cấp `reverse_landmarks` 200 -> `POST /reverse-search` (543 điểm từ `golden_fixtures.json` `cases[0]`) trả `matched` 5 ứng viên với top-1 `apple` khớp `expected_top1` -> `POST /feedback` idempotent + `409` khi đổi chọn -> `POST /studio/compose` (`["FS:Mai", "NOT", "WATER"]`, `vi`) bảo toàn token với `status: "fallback"` khi không cấu hình `LLM_API_KEY`.
  - Benchmark AI ghi nhận (nguồn tĩnh): PopSign Public test `311/332 = 93,67%` (2 signers, 7 `insufficient_signal`, `webcam_measured: false`); ASL Citizen 30 clip / 10 signers (MediaPipe Holistic 0.10.21 CPU): ST-GCN `25/30 = 83,33%` (2.731 lớp) và baseline PopSign `26/30 = 86,67%` (10 họ gloss, `fish: 0/3`).
  - Gradle Android (`:signbridge-vision:testDebugUnitTest :signbridge-vision:assembleDebug :app:compileDebugKotlin`): Agent B đã kiểm chứng `BUILD SUCCESSFUL` (246 tasks, 3m 53s) trên `5b889ab` **trước** chỉnh sửa 3 dòng phát đủ 543 landmark trong `SignBridgeVisionModule.kt` tại bước đồng bộ hợp đồng Gate 3.
- **Phần hoãn có điều kiện đã chốt & quyết định mở:**
  - **(a) Độ phủ tra ngược qua webcam Pilot:** `pilot_webcam_measured: false` — chưa đo thực tế trên người ký Pilot qua webcam (mục tiêu `recall@5 >= 75%` vẫn đang chờ thu thập dữ liệu Pilot).
  - **(b) Độ chính xác model thực tế:** `asl-practice-popsign-1` vẫn giữ `deployment_scope: "runtime_parity_only"` (`macro-F1 = 0,8189 < 0,85`, `false accept = 2,60%`) chờ dữ liệu người ký Pilot.
  - **(c) Thiết bị Galaxy S23 vật lý:** **chưa đo** (không có S23 cắm `adb` tại thời điểm Gate 3; cần chạy lại Gradle + kiểm thử thực địa sau chỉnh sửa 543-landmark ở Kotlin khi có thiết bị).

## 2026-12-09 — Wave 4 (`feat/wave-4` → `main`) — PASS (hoãn đo thực địa)

- **Chế độ triển khai:** Single Orchestrator trên nhánh `feat/wave-4` từ `main` (`0e52f55d651b08f499589ae2d5f4e7c3db884499`), fast-forward gộp vào `main` và đẩy `origin/main`; đã gỡ đăng ký/xóa nhánh worktree Wave 3 cũ (`gate/wave-3`, `agent-a/wave-3`, `agent-b/wave-3`).
- **Nội dung hoàn thành:**
  - **Fingerspelling 27 lớp CTC (`asl-fs-en-v1`):** `ml-studio/fingerspelling.py`, `ml-studio/export_fingerspelling.py`, bundle `ml-studio/artifacts/asl-fs-en-v1/` (`spelling.onnx` 7.309 B SHA-256 `16b91a67e06f76ffd296f9acf80f91dca4bb53ed39d464d248a1bfb4b2d0c6a1`, `manifest-onnx.json` 1.267 B SHA-256 `b762a3c0237c513ce554abebd5a656fbe6ec26eca92c0a7b77f1a0b2a98c1021`), endpoint `/internal/fingerspelling` (`apps/ai-service`) và `POST /api/v1/fingerspelling` (`apps/api`).
  - **Live Room, Signaling, TURN & Observability:** Prisma migration `20261209000000_live_rooms` (`rooms`, `room_members`), `RoomsController`/`RoomsService`, `SignalingGateway` (`ws` trên `/api/v1/rooms/ws`, vé 1 lần, lọc `event_id` & `negotiation_id`), TURN HMAC ephemeral TTL 300s (`Cache-Control: no-store`), `GET /api/v1/healthz`, `GET /api/v1/readyz`, `infra/coturn/turnserver.conf.example`, `infra/ROLLBACK_RUNBOOK.md`, đồng thời cập nhật `infra/ai-service.Dockerfile` (kèm smoke test container `GET /healthz` + `POST /internal/fingerspelling`) và `infra/docker-compose.staging.yml`.
  - **Web (`apps/web`) & Mobile (`apps/mobile`):** route `/room` (`LiveRoomWorkspace`), `LiveRoomScreen`, nút `Đánh vần (FS:)` trong Studio Web & Mobile, bộ đệm phụ đề `sequence_id` đơn điệu phân biệt `STT` / `Ký hiệu` / `Bản sửa`, giữ nút tắt micro và kết thúc phòng khi mất kênh DataChannel.
  - **Kiểm chứng Android Gradle & Tài liệu vận hành:** chạy `expo prebuild --platform android` và `.\gradlew.bat :signbridge-vision:testDebugUnitTest :signbridge-vision:assembleDebug :app:compileDebugKotlin --no-daemon` đạt **`BUILD SUCCESSFUL in 2m 22s` (246 tasks)** sau patch 543-landmark; hoàn thiện [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) và [BETA-READINESS-REPORT.md](BETA-READINESS-REPORT.md).
- **Hoãn có điều kiện:** cuộc gọi Web ↔ S23 vật lý và đo latency/FPS S23 `"chưa đo"`; Fingerspelling `real_signer_measured: false` (`runtime_parity_only`); webcam Pilot `pilot_webcam_measured: false`.

## 2026-12-09 — Nâng cấp hậu Wave 4 (`feat/post-wave4` → `main`) — PASS

- **Phạm vi hoàn thành theo 5 chặng tuần tự:**
  1. **Danh mục 66 ký hiệu & 51 video thật (`WLASL_v0.3`):** [MEDIA-PROVENANCE.md](MEDIA-PROVENANCE.md), `apps/api/prisma/catalog-data.ts`, `seed-catalog.ts` (`catalog:seed`), `MediaController` (`GET /api/v1/media/:id` Range 206 + thu hồi tức thì), và giải quyết URL media tương đối trên Web/Mobile.
  2. **Text → 1 video dài mượt FFmpeg:** `gloss-planner.ts` & `video-stitcher.service.ts` (`POST /studio/render-video`, `GET /studio/rendered/:hash.mp4` Range 206, cache SHA-256, `ffmpeg-static` + `infra/staging.Dockerfile`), giao diện Web (`TextToSignPanel`) và Mobile (`StudioScreen`).
  3. **Lưu bài học, Flashcard, Bảng xếp hạng thật, Thống kê, Camera HUD & `/help`, `/privacy`:** migration `20261209010000_engagement_and_learning`, `GET/PUT/DELETE /me/saved-lessons`, `GET /me/analytics`, `GET /leaderboard`, `packages/landmark-core/src/camera-quality.ts`, `ReviewQueue` chế độ Flashcard, `LearnDashboard` / `AccountDashboard` / Mobile `LearnScreen` & `AccountScreen`, trang `/help` & `/privacy`.
  4. **Lộ trình học thích ứng & Trợ lý ASL RAG bảo mật backend:** `RecommendationsService` (`GET/PUT /me/learning-profile`, `GET /me/recommendations`), `apps/ai-service/assistant.py` (`POST /internal/assistant/chat`), `AssistantController`/`AssistantService` (`POST /assistant/chat` RAG PostgreSQL), bài kiểm tra đầu vào 5 câu và hộp thoại `AssistantDrawer` (Web) / inline `Trợ lý ASL` (Mobile).
  5. **Mô hình 28 lớp thật (`asl-practice-signdetect28-1`) & CTC Trainer:** `ml-studio/train_signdetect28.py` (805 train / 175 val / 175 test, `top1_accuracy_raw = 0.9600`, `macro_f1 = 0.9667`, `false_accept = 96/100` → giữ `runtime_parity_only`, parity Keras ↔ ONNX ↔ LiteRT `top_1_agreement = 1.0`, `max_abs_diff = 7.22e-09`) và `ml-studio/train_fingerspelling.py` (`--smoke` & `--dataset`).
- **Phần hoãn phần cứng/thực địa còn giữ:** thiết bị Galaxy S23 vật lý `"chưa đo"`; mô hình `asl-practice-signdetect28-1` giữ `runtime_parity_only` cho đến khi bổ sung lớp âm tính/OOD và đo thực tế người ký.
