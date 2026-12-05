# Đặc tả tính năng

## Academy và ôn tập

Mở bài → xem ký hiệu → chọn nghĩa giữa các lựa chọn có thể nhầm → ẩn mẫu và tự nhớ → mở camera → nhận phản hồi → ôn lại. Có tua 0,5×, lặp đoạn và nút xem lại mẫu. Lưu vị trí sau từng bước. Khoá phiên bản bài lúc bắt đầu để biên tập nội dung giữa chừng không thay đổi câu đang làm. SM-2 duy trì hai lịch riêng cho hiểu và tự ký. Một lần xem gợi ý được ghi là có trợ giúp.

## Practice

Máy trạng thái: chưa cấp quyền → xem trước → sẵn sàng → ghi một lượt → đang xử lý → nhận đúng / dự đoán khác / thiếu tín hiệu. Từ mọi trạng thái đang dùng camera, rời màn hình phải dừng capture. Khi có cuộc gọi hoặc app xuống nền, hủy lượt dở và quay về xem trước khi trở lại. Khi dự đoán khác, đưa video mục tiêu và nút thử lại. Confidence phục vụ ngưỡng chấp nhận. Chỉ đưa hướng dẫn cụ thể như “Đưa hai tay vào khung” khi có phép đo tương ứng.

## Từ điển

Tra có/không dấu, tiếng Anh, từ đồng nghĩa và chủ đề. Mục chi tiết gồm video, nghĩa theo ngữ cảnh và biến thể. Tìm không thấy có thể bỏ bộ lọc hoặc tra từ khác. Tra ngược yêu cầu mạng và giải thích dữ liệu được gửi trước khi bật. Sau mỗi lượt trả tối đa 5 mục đã xuất bản, có “Không có từ phù hợp”. Ghi lựa chọn để đánh giá khi người học đồng ý.

## Studio và Live Room

Studio hiển thị token tạm → token đã chốt sau khoảng nghỉ → danh sách sửa được. Cho lặp lại một từ sau khi buông tay. Văn bản → video chỉ phát những ký hiệu có trong catalog, đánh dấu từ chưa có. Hiện riêng câu gợi ý của LLM và cho xác nhận trước khi đọc thành tiếng. Thử riêng phủ định, nghi vấn và tên riêng.
Live Room giai đoạn sau gồm tạo phòng 1–1, mời, xin quyền mic/camera, phụ đề, ngắt kết nối, vào lại và kết thúc. Trạng thái STT, dự đoán ký hiệu và bản sửa có nguồn rõ ràng. Khi mất kênh phụ đề vẫn cho tắt mic hoặc rời phòng.

## CMS nội bộ

Biên tập viên tạo mục nháp, gắn nguồn video, quyền sử dụng, phiên bản, bản dịch Việt. Người duyệt xem video ở tốc độ thật và chậm, đối chiếu nhãn model rồi xuất bản. Khi thu hồi quyền video, dừng phân phối và cập nhật manifest bài tải về ở lần đồng bộ tiếp theo.

## Liên kết nghiệp vụ Pilot

Trang Học lấy GET /lessons và GET /me/progress?status=in_progress. PUT /me/progress/{lesson_id} lưu bước và locked_revision sau mỗi bước. Khi học offline, lưu tiến độ cùng hàng đợi tại máy. Attempt trong bài mang cả lesson_id và lesson_revision; từ điển dùng null cho cả hai. Nút Lưu/Bỏ lưu gọi PUT/DELETE /me/saved-signs/{sign_id}; danh sách cá nhân gọi GET /me/saved-signs. Tra ngược chỉ ghi feedback khi học viên chủ động gửi lựa chọn.

Role learner học và quản lý dữ liệu cá nhân. editor tạo nháp; reviewer duyệt, xuất bản hoặc thu hồi; admin quản lý vai trò và có cả quyền biên tập, duyệt. Người sửa nháp cuối không tự xuất bản. Consent camera theo thiết bị, reverse_landmarks và training_contribution theo tài khoản, có nút thu hồi riêng. Chi tiết ở [API](02-API-CONTRACT.md) và [database](03-DATABASE.md).
