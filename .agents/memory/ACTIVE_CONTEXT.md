# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0 đạt tại `61adc42`; Gate 1 đạt tại `cb90298`; Gate 2 đạt có điều kiện trên nhánh `gate/wave-2` (08/12/2026) với CMS `/staff/*`, pack snapshot + `Content-Digest`, staging + backup/restore (`database_gate.py gate`), Web Auth/CMS và Mobile Expo (`expo-sqlite`/`expo-file-system`/Kotlin CameraX+MediaPipe+LiteRT). Phần hoãn có điều kiện: `asl-practice-popsign-1` giữ `runtime_parity_only` (macro-F1 0,8189, FA 2,60%) và S23 vật lý "chưa đo".

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Wave 3 có hai worktree ngang cấp `signbridge-agent-a-w3` và `signbridge-agent-b-w3` (nhánh `agent-a/wave-3` và `agent-b/wave-3`). Mỗi agent mở đúng thư mục và kiểm tra tên nhánh trước khi sửa. [Bảng wave](../WAVE_BOARD.md)
