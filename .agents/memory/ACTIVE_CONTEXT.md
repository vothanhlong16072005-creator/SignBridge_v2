# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0..3 đạt qua `0e52f55`; Wave 4 hoàn tất và gộp vào `main` (09/12/2026) gồm Fingerspelling 27 lớp CTC `asl-fs-en-v1`, Live Room `/rooms/*` + WebSocket `/rooms/ws` + TURN HMAC, `/healthz`/`/readyz`, Web `/room` & Mobile `LiveRoomScreen`, Docker `ai-service` đã smoke-test, Gradle Android `246 tasks` PASS, `infra/ROLLBACK_RUNBOOK.md`, [DEPLOYMENT_GUIDE.md](../../docs/DEPLOYMENT_GUIDE.md) và [BETA-READINESS-REPORT.md](../../docs/BETA-READINESS-REPORT.md). Phần hoãn đo thực địa: S23 vật lý & gọi Web–S23 thật `"chưa đo"`, `real_signer_measured: false`, `pilot_webcam_measured: false`, giữ `runtime_parity_only`.

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Nhánh `main` đã tích hợp xong toàn bộ Wave 0–4 và sẵn sàng cho người dùng chạy thử theo [DEPLOYMENT_GUIDE.md](../../docs/DEPLOYMENT_GUIDE.md) và kiểm thử thực địa Galaxy S23 theo [S23_FIELD_VERIFICATION.md](../../apps/mobile/S23_FIELD_VERIFICATION.md). [Bảng wave](../WAVE_BOARD.md) · [Báo cáo Beta](../../docs/BETA-READINESS-REPORT.md)
