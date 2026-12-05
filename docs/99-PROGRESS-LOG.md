# Tiến độ và bàn giao

## 05/12/2026 — Khởi tạo workspace

Đã chuẩn bị hướng dẫn agent, skill cục bộ và đặc tả sản phẩm, dữ liệu, API, AI, UI và vận hành. Giai đoạn hiện tại là chuẩn bị triển khai. Chưa có mã ứng dụng v2 hay checkpoint được chứng nhận trên S23.

**Ước lượng 18 tuần.** Tuần 1–2 dựng vertical slice cho một bài trên web + S23 và chốt model bằng số đo. Tuần 3–6 làm Academy, từ điển, đồng bộ và kiểm tra nhớ sau bảy ngày. Tuần 7–10 thử tra ngược. Tuần 11–14 mở nhãn có học liệu đạt tiêu chuẩn và thử Studio/đánh vần. Tuần 15–18 pilot, hardening và thử Live Room theo kết quả nhận diện. iOS là hướng mở rộng.

**Hạng mục tiếp theo.** Lập catalog 10–15 nhãn kèm nguồn video, quyền dùng, người duyệt. Chọn checkpoint có thể tái hiện. Scaffold một luồng lấy landmark, ghi lượt và hiển thị kết quả trên thiết bị thật.

**Các quyết định còn mở.** Nguồn video có quyền xuất bản, checkpoint, hosting, ngân sách inference/TURN và thời điểm iOS. Mỗi mục cần chủ sở hữu và bằng chứng trước khi phát hành.

**Mẫu ghi mốc.** Ngày, thay đổi, file/commit, bài test hoặc thiết bị đã chạy, kết quả, việc còn mở và người tiếp nhận.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.


## Gate 0

Khung pnpm/Turbo v? b?n package v0.1.0 d?ng chung ?? d?ng. Firebase Auth, PostgreSQL v? l?u offline Android v?n l? h?p ??ng cho wave sau. MSW ph?c v? lu?ng pilot v?i m??i t? v? ph?n h?i l?i. Fixture landmark v? x?c su?t t?ng h?p d?ng ?? ki?m tra pipeline, ch?a ?o camera ho?c model th?t tr?n S23. XP pilot c?p 10 ?i?m khi nh? ??ng kh?ng tr? gi?p v? 5 ?i?m khi c? tr? gi?p.

C?i frozen lockfile ??t. Build, typecheck, 15 test Node qua 12 t?c v? Turbo ??t. CI c? th?m b? ??i chi?u Python cho fixture. ??c hai ph?n c?ng trong .agents tr??c khi tri?n khai Wave 1.
