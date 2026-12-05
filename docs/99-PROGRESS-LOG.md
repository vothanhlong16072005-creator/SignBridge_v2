# Tiến độ và bàn giao

## 05/12/2026 — Khởi tạo workspace

Đã chuẩn bị hướng dẫn agent, skill cục bộ và đặc tả sản phẩm, dữ liệu, API, AI, UI và vận hành. Giai đoạn hiện tại là chuẩn bị triển khai. Chưa có mã ứng dụng v2 hay checkpoint được chứng nhận trên S23.

**Ước lượng 18 tuần.** Tuần 1–2 dựng vertical slice cho một bài trên web + S23 và chốt model bằng số đo. Tuần 3–6 làm Academy, từ điển, đồng bộ và kiểm tra nhớ sau bảy ngày. Tuần 7–10 thử tra ngược. Tuần 11–14 mở nhãn có học liệu đạt tiêu chuẩn và thử Studio/đánh vần. Tuần 15–18 pilot, hardening và thử Live Room theo kết quả nhận diện. iOS là hướng mở rộng.

**Hạng mục tiếp theo.** Lập catalog 10–15 nhãn kèm nguồn video, quyền dùng, người duyệt. Chọn checkpoint có thể tái hiện. Scaffold một luồng lấy landmark, ghi lượt và hiển thị kết quả trên thiết bị thật.

**Các quyết định còn mở.** Nguồn video có quyền xuất bản, checkpoint, hosting, ngân sách inference/TURN và thời điểm iOS. Mỗi mục cần chủ sở hữu và bằng chứng trước khi phát hành.

**Mẫu ghi mốc.** Ngày, thay đổi, file/commit, bài test hoặc thiết bị đã chạy, kết quả, việc còn mở và người tiếp nhận.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.

## Gate 0

pnpm/Turbo và bốn package v0.1.0 đã có schema, client, mock MSW 10 từ, manifest, checksum và fixture tổng hợp. Commit `61adc42` đã qua frozen install, 12 tác vụ Turbo, 15 test Node và đối chiếu Python trên GitHub. Chưa đo model thật trên S23. [CI](https://github.com/vothanhlong16072005-creator/SignBridge_v2/actions/runs/47541636061)

## Bàn giao cấu trúc Wave 1

Hai worktree nằm ngang cấp với SignBridge-v2. Đã sửa metadata Git sau khi phát hiện đường dẫn cũ bị lệch và xác minh nhánh A/B từ từng thư mục. Hai checklist Wave 1 được dùng trong chính worktree của agent. Quyền sửa checklist giới hạn theo chủ sở hữu.
