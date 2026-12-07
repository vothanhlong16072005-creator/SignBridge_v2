# WAVE 2 — Agent B (Web Auth/CMS & Android Offline Galaxy S23)

> **Nhánh làm việc bắt buộc:** `agent-b/wave-2` (trên worktree `../signbridge-agent-b-w2`, tách từ `main` tại `cb90298e7b427495a5d0a6016cbf8b150de771b9`)
> **Phạm vi được phép sửa:** `apps/web/**`, `apps/mobile/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_2_AGENT_B.md` này.
> **Vùng CẤM sửa:** `apps/api/**`, `apps/ai-service/**`, `ml-studio/**`, `infra/**`, `packages/**`, `docs/**`, `.github/**`, `pnpm-lock.yaml` ở root.
> **Lưu ý từ Gate 1:** `packages/api-sdk` đã có `ApiError.state` (409 `REVISION_CONFLICT`), `ApiError.termsVersion` (409 `TERMS_CHANGED`), tùy chọn `synonyms` / `confusable_sign_ids` và `manifests_by_runtime`. Phần Firebase Web Auth bị hoãn ở Gate 1 được gộp vào Task B2.1 của Wave này.

---

### [ ] Task B2.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-b/wave-2` tại worktree `../signbridge-agent-b-w2`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_B.md`, `.agents/WAVE_BOARD.md`, `docs/01-FEATURES.md`, `docs/02-API-CONTRACT.md`, `docs/04-DESIGN-LINKS.md`, `docs/05-TECH-STACK.md`, `docs/06-STYLE-GUIDE.md` và `apps/mobile/android-toolchain.properties`.
  3. Xác nhận `pnpm install --frozen-lockfile` sạch và `apps/web` hiện tại pass `typecheck` & `test`.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task B2.1 (không cần commit riêng).

---

### [ ] Task B2.1: `apps/web` — Firebase Web Auth & Xử lý Conflict/Token Refresh (Hoãn từ W1)
- **Phạm vi file:** `apps/web/src/lib/auth/**`, `apps/web/src/lib/api/**`, `apps/web/src/components/providers/**`, `apps/web/src/app/(shell)/account/**`, `apps/web/.env.example`, `apps/web/package.json`
- **Yêu cầu thực hiện:**
  1. Tích hợp Firebase Authentication Web SDK (`firebase/auth`) vào `apps/web`:
     - Hỗ trợ đăng nhập / đăng xuất người dùng khi `NEXT_PUBLIC_USE_MOCK_API=false`, khai báo các biến `NEXT_PUBLIC_FIREBASE_*` vào `apps/web/.env.example`.
     - Lấy Firebase ID token truyền qua `createWebApiClient`, tự động force-refresh token và retry đúng 1 lần khi nhận `401 UNAUTHENTICATED`, sau đó yêu cầu đăng nhập lại nếu vẫn 401.
     - Bảo đảm không ghi access/ID token vào `console.log` hay state lỗi hiển thị.
  2. Nâng cấp xử lý lỗi đồng bộ & hợp đồng từ Gate 1 trong `LessonRunner` và `AccountDashboard`:
     - Khi gặp `ApiError` `409 REVISION_CONFLICT`, sử dụng trực tiếp `err.state` từ SDK (fallback `client.progress()` khi cần) để đồng bộ lại revision đang khóa.
     - Khi gặp `ApiError` `409 TERMS_CHANGED`, hiển thị thông báo cập nhật điều khoản kèm `err.termsVersion` mới để người học xác nhận lại.
     - Bổ sung cơ chế retry/backoff khi API trả `429` hoặc `503`.
  3. Bổ sung unit/component test cho token refresh 1 lần khi 401, hiển thị trạng thái chưa đăng nhập khi tắt MSW mock, và xử lý `ApiError.state` / `ApiError.termsVersion`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): integrate Firebase Web Auth, token refresh, and conflict state handling`.

---

### [ ] Task B2.2: `apps/web` — Trang CMS `/staff` cho Biên tập viên & Người duyệt
- **Phạm vi file:** `apps/web/src/app/(shell)/staff/**`, `apps/web/src/components/staff/**`, `apps/web/src/components/layout/AppShell.tsx`, `apps/web/src/test/**`
- **Yêu cầu thực hiện:**
  1. Cập nhật điều hướng trong `AppShell`: hiển thị mục CMS (`/staff`) khi tài khoản có quyền `edit`, `publish` hoặc `revoke` (dựa trên `profile.permissions` từ `GET /me`).
  2. Dựng trang `/staff` và `/staff/signs/[id]` tuân thủ `docs/06-STYLE-GUIDE.md`:
     - Danh sách ký hiệu theo trạng thái (`draft`, `published`, `retired`), tạo nháp mới (`POST /staff/signs`).
     - Form chỉnh sửa metadata (`gloss`, `meaning_vi`, `topic`) gửi `expected_revision` qua `PATCH /staff/signs/{id}`; thêm media (`POST /staff/signs/{id}/media`) và sửa metadata media (`PATCH /staff/media/{id}`).
     - Giao diện duyệt cho `reviewer` / `admin`: phát video ở tốc độ 1.0× và 0.5× bằng `SignVideoPlayer`, kiểm tra thông tin nguồn/quyền (`source`, `rights_scope`), nút Xuất bản (`POST /staff/signs/{id}/publish`) và nút Thu hồi media kèm lý do (`POST /staff/media/{id}/revoke`).
     - Chặn hiển thị/nhấn xuất bản kèm giải thích rõ nếu người dùng hiện tại là người sửa nháp cuối (và xử lý `403`/`409` sửa đồng thời từ server bằng nút tải lại bản mới nhất).
  3. Kiểm tra responsive (360 / 768 / 1280px), điều hướng bàn phím (trả focus đúng khi đóng hộp thoại xác nhận revoke/publish) và viết component test bằng Vitest + Testing Library + MSW handlers cục bộ cho `/staff/*`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- staff`
  - `pnpm --filter ./apps/web build`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): build /staff CMS workspace for editors and reviewers`.

---

### [ ] Task B2.3: `apps/mobile` — Khởi tạo Expo Development Build & Nền tảng Monorepo
- **Phạm vi file:** `apps/mobile/**`
- **Yêu cầu thực hiện:**
  1. Khởi tạo dự án Expo (TypeScript strict, Development Build workflow) trong `apps/mobile`, tuân thủ baseline `apps/mobile/android-toolchain.properties` (`compileSdk=36`, `targetSdk=36`, `buildToolsVersion=36.0.0`, `javaVersion=17`).
  2. Nối 4 workspace package (`@signbridge/shared-domain`, `@signbridge/api-sdk`, `@signbridge/ml-contract`, `@signbridge/landmark-core`), cấu hình Metro monorepo resolution và scripts `typecheck`, `test`, `build` trong `apps/mobile/package.json` tương thích với `turbo.json`.
  3. Tạo `apps/mobile/.env.example` (`EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_FIREBASE_*`, `EXPO_PUBLIC_USE_MOCK_API`), cấu hình Firebase Auth client (có token provider & refresh 1 lần khi 401) và bộ theme token theo `docs/06-STYLE-GUIDE.md`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/mobile typecheck`
  - `pnpm --filter ./apps/mobile test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(mobile): scaffold Expo dev build app with monorepo Metro and theme tokens`.

---

### [ ] Task B2.4: `apps/mobile` — Offline Pack Staging, Atomic Swap (`expo-file-system`) & SQLite Outbox (`expo-sqlite`)
- **Phạm vi file:** `apps/mobile/src/storage/**`, `apps/mobile/src/sync/**`, `apps/mobile/test/**`
- **Yêu cầu thực hiện:**
  1. Thiết kế schema `expo-sqlite` và repository tách hoàn toàn theo `firebase_uid`:
     - Lưu pack revision đang active (`active_pack_revision`), metadata bài học/ký hiệu đã tải, tiến độ học (`locked_revision`, `current_position`, `status`), và bảng `attempt_outbox` (trạng thái `pending` | `sent` | `rejected`).
     - Mọi thay đổi tiến độ/attempt offline được ghi và enqueue trong cùng 1 SQLite transaction; giữ nguyên `attempt_id` UUID v4 khi retry; đổi tài khoản (`uid` khác) tự tách hoàn toàn cache và worker sync chỉ gửi item thuộc `uid` đang đăng nhập.
  2. Triển khai Pack Downloader dùng `expo-file-system` theo `docs/05-TECH-STACK.md`:
     - Đọc `GET /packs/{id}/manifest` (chọn manifest `litert` từ `manifests_by_runtime` nếu có).
     - Tải video/poster/model/labels vào thư mục `staging/<packId>/<revision>/`, kiểm chứng `bytes` và SHA-256 cho từng file.
     - Di chuyển nguyên tử sang thư mục revision bất biến `packs/<packId>/<revision>/` rồi mới commit con trỏ active trong SQLite.
     - Dọn `staging` và revision mồ côi khi khởi động lại sau crash; nếu gián đoạn giữa chừng vẫn giữ nguyên gói active cũ.
  3. Triển khai Sync Worker với exponential backoff (xử lý 429/503, 401 refresh token, 409 conflict) và viết unit/integration test tự động giả lập: crash giữa chừng khi tải pack, mất mạng rồi có mạng, đổi tài khoản A ↔ B, và retry sau timeout.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/mobile typecheck`
  - `pnpm --filter ./apps/mobile test -- offline`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(mobile): implement uid-scoped expo-sqlite outbox and staging atomic pack swap`.

---

### [ ] Task B2.5: `apps/mobile` — Native Kotlin Module (CameraX + MediaPipe + LiteRT) & Luồng Học Offline
- **Phạm vi file:** `apps/mobile/modules/signbridge-vision/**`, `apps/mobile/src/inference/**`, `apps/mobile/src/screens/**`, `apps/mobile/src/app/**`
- **Yêu cầu thực hiện:**
  1. Xây dựng Expo native module Kotlin (`modules/signbridge-vision/android/...`) chạy trực tiếp trên Android:
     - CameraX preview + MediaPipe Holistic / Hand+Pose Landmarker trích xuất tọa độ trên background thread (đo và giảm thiểu chi phí copy buffer).
     - Tiền xử lý theo đúng hợp đồng `@signbridge/ml-contract` (thứ tự `landmark_indices`, `unmirror_x`, `uniform_endpoints`, `zero_end` padding, điền `0` cho `NaN`/thiếu) và chạy LiteRT interpreter trên file `.tflite` từ pack đang active.
     - Đối chiếu đầu ra Kotlin/LiteRT trên `golden_fixtures.json` của model để xác nhận độ lệch xác suất < 0,01.
     - Tự động dừng CameraX session khi rời màn hình hoặc `AppState` chuyển sang `background`/`inactive` (không để lọt camera chạy nền, không log raw frame/landmark).
  2. Xây dựng các màn hình chính theo `docs/04-DESIGN-LINKS.md`:
     - Tab `Học` (tiếp tục bài đang dở, danh sách bài Pilot, hàng đợi ôn đến hạn), `Bài học` 4 bước (Xem → Chọn nghĩa → Tự nhớ → Luyện camera chạy 100% offline từ gói đã tải), `Từ điển` + chi tiết ký hiệu, `Cá nhân` (tiến độ, tải/cập nhật pack offline, 3 công tắc consent độc lập).
     - Kiểm tra giao diện cả hai chiều xoay màn hình, chữ phóng to và giữ màn hình khi mất mạng giữa lượt luyện.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/mobile typecheck`
  - `pnpm --filter ./apps/mobile test`
  - Build Android Gradle (`android/gradlew assembleDebug` hoặc `expo run:android` khi SDK/NDK sẵn sàng).
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(mobile): add Kotlin CameraX-MediaPipe-LiteRT native module and offline learning screens`.

---

### [ ] Task B2.6: Kiểm thử thực địa trên Galaxy S23 (Chế độ máy bay) & Đồng bộ lên Web
- **Phạm vi file:** `apps/mobile/**`, `.agents/plans/WAVE_2_AGENT_B.md`
- **Yêu cầu thực hiện:**
  1. Trên **Galaxy S23 thật** (hoặc ghi nhận rõ `"chưa đo"` nếu không có thiết bị kết nối, **tuyệt đối không dùng số giả lập**):
     - Tải pack thật qua API, bật **chế độ máy bay**, hoàn thành 1 bài học + lượt luyện camera offline.
     - Đo timestamp thật: toàn luồng `capture -> preprocessing -> inference -> hiển thị` và riêng từ khi kết thúc cử chỉ đến khi hiện kết quả (mục tiêu p95 ≤ 500 ms), preview FPS trong 10 phút (mục tiêu ≥ 15 FPS), nhiệt độ thiết bị, chế độ pin, runtime LiteRT và số mẫu đo.
     - Tắt chế độ máy bay để Sync Worker đẩy outbox lên API; mở `apps/web` (tắt MSW mock) kiểm tra tiến độ và lịch ôn khớp đúng **1 lượt** (không nhân đôi XP/attempt).
  2. Ghi toàn bộ số đo thật, cấu hình thiết bị, commit/SHA model đã dùng và kết quả kiểm tra vào báo cáo bàn giao cuối Wave 2.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có điều chỉnh code/test.

---

### [ ] Task B2.7: Kiểm thử tổng thể cuối Wave 2 (Agent B)
- **Yêu cầu thực hiện:**
  1. Chạy `pnpm --filter ./apps/web typecheck`, `pnpm --filter ./apps/web test`, `pnpm --filter ./apps/web build`, `pnpm --filter ./apps/mobile typecheck`, `pnpm --filter ./apps/mobile test`.
  2. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **100% file thay đổi** nằm trong `apps/web/**`, `apps/mobile/**` và `.agents/plans/WAVE_2_AGENT_B.md`.
  3. Nếu cần bổ sung contract cho Sync Gate 2 (ví dụ field CMS hoặc endpoint tải pack/model), ghi rõ vào `apps/web/.contract-requests.md` hoặc `apps/mobile/.contract-requests.md`.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 2 Agent B.
