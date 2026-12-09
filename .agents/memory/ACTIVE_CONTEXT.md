# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0 đạt tại `61adc42`; Gate 1 đạt tại `cb90298`; Gate 2 đạt có điều kiện tại `5c4f32e`; Gate 3 đạt có điều kiện trên nhánh `gate/wave-3` (09/12/2026) với `apps/ai-service`, Reverse Search + feedback, Studio compose + TTS/Văn bản-sang-ký hiệu trên Web & Mobile, đóng băng hợp đồng Live Room + Fingerspelling 27 lớp CTC và đồng bộ client 543 landmark. Phần hoãn có điều kiện: `pilot_webcam_measured: false`, `asl-practice-popsign-1` giữ `runtime_parity_only` (macro-F1 0,8189) và S23 vật lý "chưa đo".

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Wave 3 đã hoàn tất qua Sync Gate 3; chuẩn bị chuyển sang Wave 4 từ BASE `main` mới (tạo `signbridge-agent-a-w4` và `signbridge-agent-b-w4` trên nhánh `agent-a/wave-4` và `agent-b/wave-4` sau khi chốt plan Wave 4). [Bảng wave](../WAVE_BOARD.md)
