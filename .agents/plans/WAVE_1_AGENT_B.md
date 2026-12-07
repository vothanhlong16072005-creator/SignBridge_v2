# WAVE 1 — Agent B (Web Vertical Slice & Edge AI Worker)

> **Nhánh làm việc bắt buộc:** `agent-b/wave-1` (trên worktree `../signbridge-agent-b-w1`)
> **Phạm vi được phép sửa:** `apps/web/**`, và đánh dấu `[x]` vào chính file `.agents/plans/WAVE_1_AGENT_B.md` này.
> **Vùng CẤM sửa:** `apps/api/**`, `apps/ai-service/**`, `ml-studio/**`, `infra/**`, `packages/**`, `docs/**`, `pnpm-lock.yaml` ở root.
> **Lưu ý:** Dùng MSW mock từ `@signbridge/api-sdk` và fixture từ `@signbridge/ml-contract` để phát triển độc lập không cần chờ Backend.

---

### [x] Task B1.0: Kiểm tra an toàn trước khi bắt đầu (Pre-flight Check)
- **Yêu cầu thực hiện:**
  1. Chạy `git branch --show-current` xác nhận đang ở đúng nhánh `agent-b/wave-1`.
  2. Đọc `AGENTS.md`, `.agents/AGENT_B.md`, `docs/00-PRD.md`, `docs/01-FEATURES.md`, `docs/04-DESIGN-LINKS.md`, `docs/06-STYLE-GUIDE.md`.
  3. Xác nhận các package trong `packages/` đã có sẵn từ Wave 0.
- **Hoàn thành:** Đánh dấu `[x]` và chuyển ngay sang Task B1.1 (không cần commit riêng).

---

### [x] Task B1.1: Khởi tạo `apps/web` (Next.js) + Design Tokens + Nối MSW Mock
- **Phạm vi file:** `apps/web/**`
- **Yêu cầu thực hiện:**
  1. Khởi tạo Next.js (App Router, TypeScript strict, TailwindCSS) trong `apps/web`.
  2. Khai báo đầy đủ Design Tokens từ `docs/06-STYLE-GUIDE.md`: màu nền `#FAF8F3`, surface `#FFFFFF`, ink `#172B29`, primary `#07594F`, focus `#214EAF` (vòng focus 3px cách 2px), camera surround `#14201F`, bộ font `Be Vietnam Pro` (fallback system sans), scale spacing bội số 4, bo góc 8/12.
  3. Nối `@signbridge/api-sdk` với cờ môi trường `NEXT_PUBLIC_USE_MOCK_API=true` (khai báo trong `apps/web/.env.example`) để kích hoạt MSW mock khi chưa có API thật.
  4. Cấu hình Vitest + React Testing Library cho unit/component test.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web build`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): scaffold nextjs app with design tokens and MSW integration`.

---

### [x] Task B1.2: Layout điều hướng, Trang Học (`/learn`) & Trang Hồ sơ (`/account`)
- **Phạm vi file:** `apps/web/src/app/(shell)/**`, `apps/web/src/components/layout/**`
- **Yêu cầu thực hiện:**
  1. Dựng App Shell theo `docs/04-DESIGN-LINKS.md`: thanh điều hướng bên trái trên desktop (Học, Từ điển, Ôn tập, Hồ sơ), tự động chuyển gọn gàng trên màn hình hẹp (360px, 768px, 1280px).
  2. Trang `/learn`: hiển thị bài đang học dở nổi bật ở đầu trang với nút hành động chính "Tiếp tục bài", danh sách từ đến hạn ôn và danh sách bài học Pilot.
  3. Trang `/account`: hiển thị thông tin học viên, tiến độ tổng quan và 3 công tắc quản lý quyền độc lập (Camera, Tra ngược, Đóng góp dữ liệu — mặc định tắt đóng góp).
  4. Hỗ trợ điều hướng bàn phím đầy đủ, tuân thủ `prefers-reduced-motion` và tương phản WCAG AA.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): build responsive app shell, learn dashboard, and account page`.

---

### [x] Task B1.3: Xây dựng Từ điển (`/dictionary` & `/dictionary/[id]`)
- **Phạm vi file:** `apps/web/src/app/(shell)/dictionary/**`, `apps/web/src/components/video/**`
- **Yêu cầu thực hiện:**
  1. Component `SignVideoPlayer`: placeholder giữ tỷ lệ khung hình tránh giật bố cục, hỗ trợ phát/dừng, tua chậm `0.5x`, lặp đoạn (loop), điều khiển được bằng phím Tab/Enter/Space.
  2. Trang `/dictionary?q=...`: URL chia sẻ được, tìm kiếm tiếng Việt có dấu/không dấu, tiếng Anh, lọc theo chủ đề; khi không có kết quả hiển thị nút xóa bộ lọc. Hiển thị rõ nhãn từ nào đã hỗ trợ luyện camera.
  3. Trang `/dictionary/[id]`: phát video lớn, hiển thị nghĩa theo ngữ cảnh, biến thể, ghi chú cặp từ dễ nhầm, nút "Lưu từ" và nút "Luyện từ này".
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- dictionary`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): implement searchable dictionary and sign video player`.

---

### [x] Task B1.4: Xây dựng luồng Bài học (`/learn/[lessonId]`) & Ôn tập (`/review`)
- **Phạm vi file:** `apps/web/src/app/(shell)/learn/[lessonId]/**`, `apps/web/src/app/(shell)/review/**`
- **Yêu cầu thực hiện:**
  1. Cài đặt tuần tự 4 bước học cho mỗi từ theo `docs/01-FEATURES.md`: Xem video mẫu $\rightarrow$ Chọn nghĩa giữa các đáp án dễ nhầm $\rightarrow$ Ẩn mẫu và tự nhớ $\rightarrow$ Mở camera luyện ký hiệu.
  2. Khóa `lesson_revision` lúc bắt đầu bài, lưu vị trí sau từng bước qua API `PUT /me/progress/{lessonId}` và ghi nhận lượt làm qua `POST /me/attempts` (tạo `attempt_id` dạng UUID v4, đánh dấu `assisted: true` nếu người học mở xem lại gợi ý).
  3. Cho phép hoàn tất phần hiểu ký hiệu (Receptive) ngay cả khi người học từ chối quyền camera.
  4. Xây dựng trang `/review`: hiển thị hàng đợi từ đến hạn ôn tách riêng hai kỹ năng *Hiểu* và *Tự ký*.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- lesson`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): implement lesson flow with revision locking and review queue`.

---

### [x] Task B1.5: Xây dựng Edge AI Web Worker (MediaPipe + ONNX Runtime Web)
- **Phạm vi file:** `apps/web/src/workers/**`, `apps/web/src/lib/inference/**`
- **Yêu cầu thực hiện:**
  1. Tạo Web Worker tách khỏi main thread để tải model `.onnx` (qua `onnxruntime-web` WASM) và chạy tiền xử lý bằng `@signbridge/landmark-core`.
  2. Cài đặt cơ chế hàng đợi frame hữu hạn (drop frame cũ nếu worker đang bận) để giữ UI không bị đứng hình.
  3. Hỗ trợ chế độ `mock-inference` khi chưa có file `.onnx` thật từ Agent A, đồng thời viết sẵn hàm chạy kiểm thử đối chiếu trên golden fixture của `@signbridge/ml-contract`.
  4. Không lưu hay gửi raw frame camera ra ngoài trình duyệt.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- inference`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): build edge AI web worker with bounded frame queue`.

---

### [x] Task B1.6: Xây dựng Máy trạng thái Practice Camera
- **Phạm vi file:** `apps/web/src/components/practice/**`
- **Yêu cầu thực hiện:**
  1. Cài đặt đầy đủ máy trạng thái từ `docs/01-FEATURES.md`: `permission_prompt` $\rightarrow$ `preview` $\rightarrow$ `ready` $\rightarrow$ `recording` $\rightarrow$ `processing` $\rightarrow$ `matched` / `mismatch` / `insufficient_signal`.
  2. Giải thích rõ lý do trước khi xin quyền webcam; nếu bị từ chối, hiển thị hướng dẫn thân thiện và nút quay lại học không cần camera.
  3. Bắt buộc dừng hoàn toàn `MediaStream` (tắt đèn camera) ngay khi rời màn hình, chuyển tab (`visibilitychange`) hoặc hủy lượt đang ghi.
  4. Giao diện theo `docs/06-STYLE-GUIDE.md`: viền `#14201F`, nhãn "Đang ghi" kèm bộ đếm thời gian, lớp phủ khung xương có nút bật/tắt, cảnh báo đặt dưới preview tuyệt đối không che mặt và hai bàn tay, phản hồi rõ ràng ("Đã nhận ra...", "Chưa thấy đủ hai tay...") và không trừ tiến độ khi thiếu tín hiệu.
- **Lệnh tự kiểm chứng:**
  - `pnpm --filter ./apps/web typecheck`
  - `pnpm --filter ./apps/web test -- practice`
- **Hoàn thành:** Đánh dấu `[x]`, commit `feat(web): implement camera practice state machine and safe cleanup`.

---

### [ ] Task B1.7: Kiểm thử tổng thể cuối Wave 1 (Agent B)
- **Yêu cầu thực hiện:**
  1. Chạy `pnpm --filter ./apps/web typecheck`, `pnpm --filter ./apps/web test`, `pnpm --filter ./apps/web build`.
  2. Kiểm tra điều hướng bàn phím, trạng thái không có camera và responsive trên 3 kích thước 360 / 768 / 1280px.
  3. Chạy `git status` và `git diff --name-status main...HEAD` xác nhận **không có bất kỳ file nào** nằm ngoài `apps/web/**` và `.agents/plans/WAVE_1_AGENT_B.md`.
  4. Nếu phát hiện thiếu field API hoặc schema cần đổi ở Sync Gate, ghi rõ vào `apps/web/.contract-requests.md`.
- **Hoàn thành:** Đánh dấu `[x]`, commit nếu có cập nhật, dừng lại báo hoàn thành Wave 1 Agent B.