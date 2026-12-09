# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0..3 đạt qua `0e52f55`; Wave 4 hoàn tất triển khai và kiểm chứng tự động/E2E trên nhánh `feat/wave-4` (09/12/2026) gồm Fingerspelling 27 lớp CTC `asl-fs-en-v1`, Live Room `/rooms/*` + WebSocket `/rooms/ws` + TURN HMAC, `/healthz`/`/readyz`, Web `/room` & Mobile `LiveRoomScreen`, `infra/ROLLBACK_RUNBOOK.md` và `docs/BETA-READINESS-REPORT.md`. Phần hoãn đo thực địa: S23 vật lý & gọi Web–S23 thật `"chưa đo"`, `real_signer_measured: false`, `pilot_webcam_measured: false`, giữ `runtime_parity_only`.

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Nhánh làm việc hiện tại là `feat/wave-4` (triển khai tập trung 1 luồng tại `SignBridge-v2` từ `main` `0e52f55`, đã gỡ worktree Wave 3 cũ), chờ người dùng kiểm tra và xác nhận merge vào `main`. [Bảng wave](../WAVE_BOARD.md) · [Báo cáo Beta](../../docs/BETA-READINESS-REPORT.md)
