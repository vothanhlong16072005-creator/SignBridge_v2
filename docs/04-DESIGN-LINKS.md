# Bản đồ màn hình và tài liệu thiết kế

Mốc này dùng đặc tả màn hình và token trong [style guide](06-STYLE-GUIDE.md). Chưa có Figma hoặc prototype v2 được duyệt. Khi bổ sung thiết kế, ghi URL, chủ sở hữu, ngày và trạng thái duyệt ngay tại mục màn hình tương ứng.

| Màn hình | Web | Android | Hành động chính |
|---|---|---|---|
| Học | /learn, thanh điều hướng trái trên desktop | tab Học, bài đang dở đầu trang | Tiếp tục bài |
| Bài học | /learn/[lessonId], video và nội dung cạnh nhau | video trên, thao tác dưới | Xem → nhớ → luyện |
| Từ điển | /dictionary?q=..., URL chia sẻ được | tab Từ điển, giữ truy vấn khi quay lại | Tra/nghe nhìn mẫu, lưu từ |
| Chi tiết ký hiệu | /dictionary/[id], nghĩa và biến thể dưới video | trang có nút quay lại kết quả | Luyện từ này |
| Ôn | /review, số từ đến hạn | trong tab Học | Tự nhớ, tự đánh giá |
| Studio | /studio, camera bên danh sách token | camera trên, dải token dưới | Ký, sửa, xác nhận |
| Hồ sơ | /account | tab Cá nhân | Tiến độ, gói tải, quyền |
| Live Room / CMS | /rooms/[id], /staff | Live Room ở đợt sau | Tham gia phòng / duyệt bài |

**Khung Practice trên S23.** Thanh trên có quay lại và mục tiêu. Đặt video mẫu có thể thu nhỏ cạnh vùng camera nếu còn đủ diện tích. Khi ghi, giữ tay và thân trên trong khung, điều khiển dưới preview. Kết quả gắn với từ cụ thể và có hai hành động “Thử lại” / “Tiếp tục”. Mất mạng khi đang luyện bằng gói tải về vẫn giữ màn hình.

**Web desktop.** Tab đến được nút phát, tốc độ, lặp, ghi, dừng. Khi đóng hộp thoại, trả focus về nút mở. Resize xuống màn hình hẹp thì xếp video trước thông tin và giữ nguyên bước bài. Kiểm tra bằng kích thước 360, 768, 1280 CSS px, chữ phóng to và cả hai chiều xoay của S23.

**Bằng chứng khi duyệt.** Chụp trạng thái có dữ liệu, đang tải, camera bị từ chối, ghi xong nhưng thiếu tín hiệu và hoàn tất. Lưu ảnh theo milestone sau khi có UI thật. Cần đồng ý của người xuất hiện trong ảnh.
