# Ngôn ngữ giao diện — học qua quan sát

Người học cần nhìn thấy hình bàn tay, hướng chuyển động và nét mặt cùng lúc. Vì vậy video là yếu tố có trọng lượng thị giác lớn nhất trong bài. Dành màu đậm cho hành động học tiếp và dùng nền yên tĩnh xung quanh vùng ký.

## Token đề xuất

| Vai trò | Giá trị | Ứng dụng |
|---|---|---|
| Canvas / surface | #FAF8F3 / #FFFFFF | nền ấm, vùng đọc, danh sách |
| Ink / muted ink | #172B29 / #435954 | tiêu đề, nghĩa, chú thích |
| Primary | #07594F với chữ trắng | tiếp tục bài, bắt đầu lượt |
| Focus | #214EAF | vòng focus 3 px có khoảng tách 2 px |
| Success / warning / error | #176045 / #784900 / #A12D32 | icon + nhãn + mô tả việc cần làm |
| Camera surround | #14201F | viền preview và nền thanh phụ đề đục |

Typography dùng Be Vietnam Pro nếu có bản font phù hợp để đóng gói, fallback system sans hỗ trợ dấu Việt. Body 16/24, label 14/20, tiêu đề mục 24/32, tiêu đề trang 32/40. Tôn trọng cỡ chữ hệ thống. Khoảng cách theo đơn vị 4, thường dùng 8/12/16/24/32. Bo 8 cho input, 12 cho video và panel. Dùng đường phân cách cho danh sách dài.

## Quy tắc tương tác

- Một hành động chính mỗi bước. Nút thao tác thường xuyên trên Android tối thiểu 48 × 48 dp. Video có phát/dừng, lặp và tốc độ hiện hành. Nhãn “Đang ghi” đi kèm biểu tượng và thời gian để người dùng biết camera đang làm gì.
- Cảnh báo đặt dưới preview hoặc bên viền, tránh phủ vùng mặt và hai bàn tay. Skeleton là lớp có thể tắt. Chỉ phản chiếu ảnh xem trước khi thích hợp, dùng quy tắc riêng của manifest cho inference.
- Phản hồi đúng: “Đã nhận ra WATER” kèm nghĩa và nút tiếp. Khi thiếu tín hiệu: “Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.” Nếu chưa phân biệt được nguyên nhân, dùng “Chưa nhận ra ký hiệu”. Có phản hồi thị giác cho mọi âm báo.
- Chuyển trạng thái 120–200 ms, tôn trọng reduced motion. Focus rõ, labels cho screen reader, thứ tự đọc khớp bước học. Kiểm độ tương phản ở cặp màu sử dụng thực tế, mục tiêu WCAG AA. Phụ đề đặt trên nền đặc khi khung cảnh thay đổi.
- Trang Học mở ở hành động tiếp theo của người học. Màn từ điển mở ở ô tìm kiếm. Màn camera giải thích trước khi xin quyền. Dùng placeholder đúng tỷ lệ video để bố cục ổn định khi tải.
- Review trên web bằng bàn phím và zoom 200%, trên S23 với font lớn, một tay và xoay ngang. Kiểm tra chữ Việt có dấu ở nút hẹp và đường cơ sở giữa icon/chữ.
