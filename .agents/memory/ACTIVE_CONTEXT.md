# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0 đã qua tại `61adc42`; Gate 1 đã qua trên nhánh `gate/wave-1` (07/12/2026) với NestJS API + Prisma/Postgres, Next.js Web slice + `onnxruntime-web` WASM và `ml-studio` (`asl-practice-baseline-1` parity delta `1.86e-9` trên web WASM, `6.56e-7` Python/ONNX/LiteRT). S23 và video học liệu thật chưa đo, chuyển sang Wave 2.

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Wave 1 có hai worktree ngang cấp `signbridge-agent-a-w1` và `signbridge-agent-b-w1`. Mỗi agent mở đúng thư mục và kiểm tra tên nhánh trước khi sửa. [Bảng wave](../WAVE_BOARD.md)
