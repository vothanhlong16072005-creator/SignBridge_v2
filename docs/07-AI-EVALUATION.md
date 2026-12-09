# Hợp đồng AI và nghiệm thu

## Ba nhiệm vụ riêng

1. Practice phân loại một lượt ký ASL cô lập. Thử hoyso48 ISLR và một baseline có thể tái hiện, dùng checkpoint đã có nếu xác minh nguồn/quyền và chất lượng. Lưu baseline để phát hiện hồi quy.
2. Reverse dictionary thử ST-GCN ASL Citizen. Kết quả là danh sách gợi ý do học viên so sánh với video. Dataset có điều khoản nghiên cứu và hạn chế phân phối. Xác minh riêng quyền dùng code, checkpoint, video và dịch vụ công khai trước khi chọn kho media. [Dataset license](https://www.microsoft.com/en-us/research/project/asl-citizen/dataset-license/) · [Checkpoint](https://github.com/microsoft/ASL-citizen-code/releases/tag/checkpoints_v1)
3. Fingerspelling dùng model chuỗi ký tự riêng, đo character error rate với tên mới. Phiên bản Wave 4 (`asl-fs-en-v1`, `task: "spelling"`) dùng logits 27 lớp `<blank>, A..Z` (`blank_token_index: 0`, `decoder: "ctc_greedy"`), gộp lớp kề trùng rồi bỏ blank, chuẩn hóa chữ hoa A–Z, tính CER = tổng khoảng cách chỉnh sửa / tổng số ký tự trên tên mới và người ký giữ riêng (tính lượt thiếu tín hiệu là chuỗi rỗng, kiểm riêng J/Z có chuyển động và chữ lặp). Studio gloss-to-sentence cần kiểm thử giữ nghĩa của phủ định, chủ thể, thời gian. Dịch hội thoại tự nhiên cần tập câu và người biết ASL đánh giá.
- Tra ngược chuẩn `holistic-543`: tối đa 300 frame × 543 bộ ba xyz hữu hạn (pose 0–32, face 33–500, tay trái 501–521, tay phải 522–542), tọa độ chưa mirror và điền 0 cho điểm thiếu.

## Manifest và kiểm thử tương đương

Lưu version, task, artifact_uri, sha256, bytes, runtime, chữ ký tensor (`tensor_signature`), `training_data.kind` (`synthetic` | `real`), `deployment_scope` (`runtime_parity_only` | `learner_practice`), label_map_hash, landmark_indices theo thứ tự, trục/toạ độ, mirror, frame sampling, padding, NaN, normalization, ngưỡng từ chối, license và danh sách thiết bị đã đo. Lấy kích thước đầu vào từ artifact. Số keypoint nội bộ có thể khác chữ ký đầu vào raw. Đối chiếu clip chuẩn với output Python theo hai tầng: cùng tensor → so runtime, cùng video → so cả extractor và tiền xử lý. Ghi top-1 agreement và độ lệch xác suất tuyệt đối lớn nhất.

## Thiết kế benchmark

Pilot 10–15 nhãn, người ký tách theo identity giữa tuning và test. Ghi mỗi nhãn ở nhiều góc, ánh sáng và tay thuận. Có mẫu đứng yên, đang chuyển động và ký ngoài danh mục. Ngưỡng dự kiến macro-F1 ≥0,85 cho nhãn đã mở, false accept ≤5% trên lượt âm. Báo từng nhãn và mẫu số. Thiếu tín hiệu ở lượt đúng tính là bỏ sót. Với tra ngược, đo recall@5 trên clip webcam thật, mục tiêu beta ≥75%, theo dõi cả lựa chọn “không phù hợp”.

S23 bật chế độ máy bay sau khi tải bài. Đo capture → preprocessing → inference → hiển thị theo timestamp và đo riêng từ khi kết thúc cử chỉ đến kết quả. Mục tiêu beta p95 ≤500 ms, preview ≥15 FPS trong 10 phút. Ghi chế độ pin, nhiệt, runtime, số mẫu. Web ghi trình duyệt, CPU, luồng worker và thời gian tải lần đầu. Mọi số trên là mục tiêu đề xuất.

## Dữ liệu đóng góp

Quyền dùng camera, quyền gửi landmark để tra từ và đồng ý đóng góp huấn luyện là ba lựa chọn độc lập. Khi chưa có cơ chế thu hồi, hạn lưu và rà quyền, tắt đóng góp. Không log raw frame, vị trí landmark hay bản ghi cuộc gọi. Benchmark nội bộ dùng clip có đồng ý và tài liệu quyền rõ ràng.

Trạng thái cấp/thu hồi theo purpose, scope, version điều khoản và thời hạn được định nghĩa trong [schema consent](03-DATABASE.md). Kiểm grant hiện hành trước mỗi request tra ngược và trước khi dùng mẫu đóng góp. Quyền camera OS/browser là điều kiện riêng trên thiết bị.
