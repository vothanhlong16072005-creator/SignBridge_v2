# Bảng thực hiện 18 tuần

**Trạng thái hiện tại:** Wave 0 PASS tại `61adc42` với 15 test Node và đối chiếu Python đạt. Wave 1 READY. Hai nhánh Wave 1 bắt đầu từ commit bàn giao cấu trúc sau Gate 0. A ghi SHA chung của chúng vào phiếu khi mở wave. [CI Gate 0](https://github.com/vothanhlong16072005-creator/SignBridge_v2/actions/runs/47541636061)

| Wave | Trạng thái | A | B | Bằng chứng để đóng |
|---|---|---|---|---|
| 0 · tuần 1 | PASS | Scaffold pnpm/Turbo, CI, version pin, schema, 4 package, mock và fixture | Review hợp đồng tuần tự | G0: repo có main, commit khởi đầu, install sạch và test mẫu SDK/manifest; ghi BASE |
| 1 · tuần 2–4 | READY | API pilot, Prisma, auth, model 250 nhãn ứng viên | Web vertical slice 10–15 từ, worker, test S23 sớm | G1: web dùng API thật và ONNX thật, so tensor Python, kiểm retry/cách ly |
| 2 · tuần 5–7 | WAITING G1 | CMS, pack builder, staging, restore | Android offline, SQLite/Kotlin, web CMS | G2: S23 chế độ máy bay, web nhận đúng một lượt sau sync; ghi latency, FPS, nhiệt |
| 3 · tuần 8–12 | WAITING G2 | ST-GCN, reverse search, feedback, LLM | Tra ngược và Studio trên hai client | G3: webcam recall@5 mục tiêu ≥75%, consent và token sửa được; đóng băng signaling/đánh vần |
| 4 · tuần 13–18 | WAITING G3 | Fingerspelling, signaling, TURN, observability, rollback | Live Room, đánh vần, trợ năng và E2E | G4: gọi web–S23 thật, CER tên mới, kiểm mất kênh, restore, báo cáo beta |

**Worktree Wave 1.** Mở thư mục ngang cấp với SignBridge-v2. A dùng `../signbridge-agent-a-w1` và nhánh `agent-a/wave-1`. B dùng `../signbridge-agent-b-w1` và nhánh `agent-b/wave-1`. Checkout `SignBridge-v2` giữ `main` cho Sync Gate.

**Thứ tự phụ thuộc.** W1 dùng SDK/fixture G0. G1 công bố artifact, quyền CMS và pack schema cho W2. G2 công bố reverse/feedback/Studio và payload lỗi cho W3. G3 công bố hợp đồng room, thứ tự phụ đề và bảng ký tự cho W4. Bất kỳ endpoint mới nào cần contract có phiên bản trước khi client triển khai.

**Tiêu chuẩn xuyên suốt.** Đo macro-F1 ≥0,85 trên nhãn được mở, báo nhầm trên lượt âm ≤5%; S23 mục tiêu p95 ≤500 ms từ kết thúc động tác, ≥15 FPS trong 10 phút. Đây là mục tiêu beta. Báo cả số người, số lượt, nhãn chưa đạt và điều kiện đo. Pilot đo nhận nghĩa và tự ký sau bảy ngày. Chỉ public học liệu có quyền phù hợp.

**Cách cập nhật.** READY → ACTIVE sau khi ghi BASE; ACTIVE → IN GATE khi có HEAD A và B; PASS khi kiểm chứng commit tích hợp. Nếu FAIL ghi chủ xử lý, lỗi tái hiện và điều kiện thử lại. Ở Wave 0 chỉ cần HEAD của người scaffold và phản hồi review của B.

**Phiếu gate:** Wave __ · BASE __ · A HEAD __ · B HEAD __ · integration SHA __ · phiên bản SDK/model __ · PASS/FAIL __ · bằng chứng __ · blocker/chủ xử lý __ · BASE wave tiếp __.
