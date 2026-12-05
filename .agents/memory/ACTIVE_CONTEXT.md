# Context v2

Mục tiêu là học viên học ASL bằng tiếng Việt, tra từ, luyện trên Galaxy S23 và web. Dùng [PRD](../../docs/00-PRD.md) cho phạm vi và [progress log](../../docs/99-PROGRESS-LOG.md) cho phần đã làm. Gate 0 đã qua tại `61adc42` trên GitHub. Chưa có benchmark v2. Mốc kế tiếp là một bài thật với 10–15 từ trên camera thật.

Sau mỗi milestone, cập nhật context bằng bằng chứng mới nhất, nhất là kết quả offline, tỷ lệ bỏ sót và quyền học liệu.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


Wave 1 có hai worktree ngang cấp `signbridge-agent-a-w1` và `signbridge-agent-b-w1`. Mỗi agent mở đúng thư mục và kiểm tra tên nhánh trước khi sửa. [Bảng wave](../WAVE_BOARD.md)
