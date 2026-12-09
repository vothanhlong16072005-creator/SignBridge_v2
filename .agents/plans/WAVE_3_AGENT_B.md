# WAVE 3 — Agent B (Tra ngược Ký hiệu & Studio trên Web + Android)

> **Nhánh làm việc bắt buộc:** `agent-b/wave-3` (trên worktree `../signbridge-agent-b-w3`)
> **Phạm vi được phép sửa:** `apps/web/**`, `apps/mobile/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_3_AGENT_B.md` này.
> **Vùng CẤM sửa:** `apps/api/**`, `apps/ai-service/**`, `ml-studio/**`, `infra/**`, `packages/**`, `docs/**`, `.github/**`, `pnpm-lock.yaml` ở root.
> **Lưu ý từ Gate 2:** `packages/api-sdk` đã có sẵn `reverseSearch`, `feedback`, `studioCompose` cùng MSW handlers đầy đủ. Mỗi lượt ghi hình phải dừng ngay camera khi rời màn hình, chuyển tab hoặc app xuống nền.

---

### [x] Task B3.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-b/wave-3` tại worktree `../signbridge-agent-b-w3`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_B.md`, `.agents/WAVE_BOARD.md`, `docs/01-FEATURES.md`, `docs/02-API-CONTRACT.md`, `docs/04-DESIGN-LINKS.md`, `docs/06-STYLE-GUIDE.md` và `docs/99-PROGRESS-LOG.md` (mục Gate 2).
  3. Xác nhận `pnpm install --frozen-lockfile` sạch và `apps/web` + `apps/mobile` hiện pass `typecheck` & `test`.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task B3.1 (không cần commit riêng).

---

### [x] Task B3.1: `apps/web` — Tra ngược Ký hiệu trong `/dictionary` (Consent, Top-5 & Feedback)
- **Phạm vi file:** `apps/web/src/app/(shell)/dictionary/**`, `apps/web/src/components/dictionary/**`, `apps/web/src/test/**`
- **Yêu cầu thực hiện:**
  1. Bổ sung luồng **Tra ngược bằng camera** vào `/dictionary`:
     - Giải thích rõ trước khi bật: chỉ gửi chuỗi tọa độ bàn tay/cơ thể (`landmarks`) lên máy chủ khi bạn chủ động tra, không lưu hay gửi video thô.
     - Kiểm tra `reverse_landmarks` consent (`GET /me/consents`); nếu chưa cấp, hiển thị hộp thoại xác nhận bật consent (`PUT /me/consents/reverse_landmarks`) hoặc từ chối mà vẫn dùng từ điển chữ bình thường.
  2. Ghi 1 lượt từ webcam (tắt `MediaStream` ngay khi rời màn hình, `visibilitychange` hidden, hoặc hủy lượt) → gọi `POST /reverse-search`:
     - Hiển thị tối đa 5 ứng viên (`candidates`) ghép từ `GET /signs/{id}` kèm `SignVideoPlayer` đối chiếu, nút "Lưu từ" (`PUT /me/saved-signs/{id}`) và nút "Không có từ phù hợp".
     - Xử lý trạng thái `insufficient_signal`, mất mạng, và lỗi `403 CONSENT_REQUIRED` / `429` / `503`.
     - Chỉ gửi `POST /reverse-search/{request_id}/feedback` khi người học chủ động bấm chọn một ứng viên hoặc bấm "Không có từ phù hợp".
  3. Viết test trong `apps/web/src/test/reverse-search.test.tsx` kiểm tra: cổng consent, cleanup camera, tối đa 5 ứng viên, nút "Không có từ phù hợp", gửi feedback đúng 1 lần khi chủ động chọn.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- reverse-search`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): implement consent-gated reverse dictionary search and feedback`.

---

### [x] Task B3.2: `apps/web` — Trang Studio (`/studio`) cho Ký hiệu → Câu & Văn bản → Video
- **Phạm vi file:** `apps/web/src/app/(shell)/studio/**`, `apps/web/src/components/studio/**`, `apps/web/src/components/layout/AppShell.tsx`, `apps/web/src/test/**`
- **Yêu cầu thực hiện:**
  1. Thêm mục điều hướng `Studio` (`/studio`) vào `AppShell` theo `docs/04-DESIGN-LINKS.md`.
  2. Xây dựng giao diện **Ký hiệu → Token → Câu** (camera bên trái, danh sách token bên phải trên desktop; xếp dọc trên mobile):
     - Máy trạng thái token: hiển thị **token tạm** → chuyển thành **token đã chốt** sau khoảng nghỉ (pause threshold); hỗ trợ lặp lại cùng một từ sau khi buông tay (release window).
     - Danh sách token cho phép chỉnh sửa thủ công (chèn, sửa, xóa từng token, xóa tất cả).
     - Nút gợi ý câu gọi `POST /studio/compose`: hiển thị riêng câu gợi ý LLM, tách biệt rõ với danh sách token gốc, yêu cầu người dùng **xác nhận trước khi đọc thành tiếng** (`speechSynthesis` hoặc hiển thị trạng thái không hỗ trợ TTS).
     - Khi `status: "fallback"` hoặc lỗi mạng/timeout, giữ nguyên dải token để người dùng sửa thủ công.
  3. Xây dựng tab/chế độ **Văn bản → Video** trong `/studio`: nhập câu tiếng Việt/gloss, tra các ký hiệu có trong catalog công khai để phát nối tiếp qua `SignVideoPlayer`, và đánh dấu rõ những từ chưa có trong catalog.
  4. Dừng hoàn toàn `MediaStream` khi rời `/studio` hoặc ẩn tab; viết test trong `apps/web/src/test/studio.test.tsx`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- studio`
  - `pnpm --filter ./apps/web build`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): build /studio workspace with token buffer, LLM compose fallback, and text-to-sign`.

---

### [x] Task B3.3: `apps/mobile` — Tra ngược Ký hiệu trên Android (Tab Từ điển)
- **Phạm vi file:** `apps/mobile/src/screens/DictionaryScreen.tsx`, `apps/mobile/src/screens/ReverseSearchModal.tsx` (hoặc screen mới), `apps/mobile/src/app/**`, `apps/mobile/test/**`
- **Yêu cầu thực hiện:**
  1. Tích hợp luồng **Tra ngược bằng camera** vào tab Từ điển trên Android:
     - Kiểm tra mạng (tra ngược yêu cầu online; thông báo rõ nếu đang ở chế độ máy bay/offline).
     - Giải thích quyền gửi tọa độ trước khi bật `reverse_landmarks` consent.
     - Trích xuất chuỗi landmark bằng native module `signbridge-vision`, gọi `POST /reverse-search`, hiển thị tối đa 5 ứng viên kèm video xem thử, nút Lưu từ và "Không có từ phù hợp".
     - Chỉ gửi `POST /reverse-search/{request_id}/feedback` khi người học chủ động chọn; dừng CameraX ngay khi đóng màn hình hoặc `AppState` xuống nền.
  2. Viết test trong `apps/mobile/test/reverse-studio.test.ts` (hoặc file riêng) kiểm tra luồng consent, offline block, top-5 và feedback.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/mobile typecheck`
  - `pnpm --filter ./apps/mobile test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(mobile): add consent-gated reverse sign search to dictionary`.

---

### [x] Task B3.4: `apps/mobile` — Màn Studio trên Android (Camera trên, Dải Token dưới)
- **Phạm vi file:** `apps/mobile/src/screens/StudioScreen.tsx`, `apps/mobile/src/app/**`, `apps/mobile/src/inference/**`, `apps/mobile/test/**`
- **Yêu cầu thực hiện:**
  1. Thêm tab/màn **Studio** vào `AppRoot` theo `docs/04-DESIGN-LINKS.md` (camera trên, dải token dưới trên điện thoại):
     - Quản lý bộ đệm token tạm → token chốt sau khoảng nghỉ, cho phép lặp từ sau khi buông tay, sửa/xóa thủ công.
     - Gọi `POST /studio/compose` hiển thị câu gợi ý LLM, yêu cầu xác nhận trước khi đọc thành tiếng (hoặc hiển thị phụ đề rõ ràng cho người dùng điếc/khiếm thính), fallback mượt khi `status: "fallback"` hoặc offline.
     - Hỗ trợ chế độ Văn bản → Video dùng catalog cục bộ/API, đánh dấu từ chưa có video.
     - Tự động dừng CameraX khi chuyển tab hoặc `AppState` chuyển sang `background`/`inactive`.
  2. Viết test cho token stabilizer (tạm → chốt → lặp từ → sửa/xóa) và fallback compose trên `apps/mobile`.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/mobile typecheck`
  - `pnpm --filter ./apps/mobile test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(mobile): implement Android Studio screen with token stabilizer and LLM fallback`.

---

### [x] Task B3.5: Kiểm thử thực địa Galaxy S23 & Báo cáo Số đo
- **Phạm vi file:** `apps/mobile/S23_FIELD_VERIFICATION.md`, `.agents/plans/WAVE_3_AGENT_B.md`
- **Yêu cầu thực hiện:**
  1. Nếu có Galaxy S23 thật kết nối `adb`: chạy đầy đủ bài test offline Gate 2 (chế độ máy bay, latency p95 ≤ 500 ms, FPS ≥ 15 trong 10 phút, nhiệt, pin, sync đúng 1 lượt lên Web) và thử Tra ngược + Studio khi có mạng; ghi toàn bộ số đo thật vào `apps/mobile/S23_FIELD_VERIFICATION.md`.
  2. Nếu **không** có thiết bị S23 thật kết nối, giữ nguyên trạng thái `"chưa đo"` (tuyệt đối không dùng số giả lập) và đảm bảo Gradle debug build (`:app:compileDebugKotlin`, unit test Kotlin) tiếp tục pass.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật.

---

### [x] Task B3.6: Kiểm thử Trợ năng, Responsive & Edge Cases trên Web + Mobile
- **Phạm vi file:** `apps/web/src/test/**`, `apps/mobile/test/**`
- **Yêu cầu thực hiện:**
  1. Kiểm tra responsive trên 3 kích thước `360px`, `768px`, `1280px` cho `/dictionary` (tra ngược) và `/studio`.
  2. Kiểm tra điều hướng bàn phím (Tab/Enter/Space/Escape và trả focus về nút mở hộp thoại), tương phản WCAG AA, và trạng thái từ chối consent / mất mạng / LLM fallback.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web test`
  - `pnpm --filter ./apps/mobile test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `test(web,mobile): verify accessibility, responsive layouts, and studio/reverse edge cases`.

---

### [x] Task B3.7: Kiểm thử tổng thể cuối Wave 3 (Agent B)
- **Yêu cầu thực hiện:**
  1. Chạy `pnpm --filter ./apps/web typecheck`, `pnpm --filter ./apps/web test`, `pnpm --filter ./apps/web build`, `pnpm --filter ./apps/mobile typecheck`, `pnpm --filter ./apps/mobile test`, `pnpm --filter ./apps/mobile build`.
  2. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **100% file thay đổi** nằm trong `apps/web/**`, `apps/mobile/**` và `.agents/plans/WAVE_3_AGENT_B.md`.
  3. Ghi rõ đề xuất hợp đồng Live Room (WebRTC signaling, `sequence_id` phụ đề, TURN) và Fingerspelling cho Wave 4 vào `apps/web/.contract-requests.md` và `apps/mobile/.contract-requests.md`.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 3 Agent B.
