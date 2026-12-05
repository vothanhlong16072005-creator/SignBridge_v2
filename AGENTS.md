# SignBridge v2 — Multi-Agent Operating Rules

## 1. Phạm vi sở hữu thư mục (Strict Directory Ownership)
Mỗi agent chỉ được phép tạo, sửa hoặc xóa file trong vùng sở hữu của mình:

- **Agent A (Backend, AI & Infra):**
  - `apps/api/**`
  - `apps/ai-service/**`
  - `ml-studio/**`
  - `infra/**`
  - `.agents/plans/WAVE_*_AGENT_A.md` (chỉ để đánh dấu `[x]` tiến độ)
- **Agent B (Web & Mobile Client):**
  - `apps/web/**`
  - `apps/mobile/**`
  - `.agents/plans/WAVE_*_AGENT_B.md` (chỉ để đánh dấu `[x]` tiến độ)
- **Vùng ĐÓNG BĂNG trong suốt Wave (Cấm cả A & B sửa):**
  - `packages/**`
  - `docs/**`
  - File cấu hình gốc: `package.json`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.base.json`, `AGENTS.md`, `.agents/AGENT_*.md`, `.agents/SYNC_GATE.md`.

## 2. Xử lý khi thiếu hoặc lệch hợp đồng
- Nếu phát hiện thiếu trường API, sai schema, thiếu type hoặc thiếu nhãn model: **KHÔNG** tự sửa `packages/*` hay `docs/*`.
- Ghi đề xuất vào `<app-của-bạn>/.contract-requests.md` (ghi rõ file cần đổi, lý do, payload/schema đề xuất) rồi tiếp tục dùng mock hoặc adapter cục bộ để hoàn thành Wave.

## 3. Quản lý thư viện & biến môi trường
- Chỉ thêm dependency vào `package.json` bên trong app mình sở hữu (ví dụ `apps/api/package.json` hoặc `apps/web/package.json`).
- Không commit các thay đổi phát sinh trong `pnpm-lock.yaml` ở root trong suốt Wave; lockfile sẽ được đồng bộ một lần duy nhất tại Sync Gate.
- Mọi biến môi trường mới phải khai báo mẫu trong `.env.example` của đúng app sở hữu, không dùng chung `.env` ở root.

## 4. Quy trình kiểm chứng & Commit sau mỗi Task
Trước khi chuyển sang Task tiếp theo trong file plan, bắt buộc thực hiện đủ 4 bước:
1. Chạy `git status` và xác nhận 100% file thay đổi nằm trong phạm vi sở hữu.
2. Chạy đủ `typecheck` và `test` của app mình phụ trách (Agent A: `api` + `pytest`; Agent B: `web` / `mobile`).
3. Đánh dấu `[x]` vào đúng Task vừa hoàn thành trong file plan của mình.
4. Tạo commit theo chuẩn Conventional Commits (`feat(...)`, `fix(...)`, `test(...)`, `chore(...)`).

## 5. Quy tắc dừng & Bảo mật
- **Chỉ dừng lại hỏi người dùng** khi: thiếu thông tin/credential bắt buộc, lỗi test không tự sửa được sau 3 lần thử, hoặc đã hoàn thành Task cuối cùng của Wave.
- **Bảo mật dữ liệu:** Tuyệt đối không ghi raw frame camera, tọa độ landmark, access token hoặc dữ liệu cá nhân người dùng vào log hay phản hồi lỗi.