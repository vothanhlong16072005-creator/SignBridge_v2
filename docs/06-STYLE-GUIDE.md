# Ngôn ngữ giao diện — học qua quan sát

Người học cần nhìn thấy hình bàn tay, hướng chuyển động và nét mặt cùng lúc. Vì vậy video là yếu tố có trọng lượng thị giác lớn nhất trong bài. Dành màu đậm cho hành động học tiếp và dùng nền yên tĩnh xung quanh vùng ký.

## Token đề xuất (Ocean Sky Edition — đồng bộ [DESIGN.md](../DESIGN.md))

| Vai trò | Light Mode | Dark Mode | Ứng dụng |
|---|---|---|---|
| Canvas / surface | `#F4F9FD` / `#FFFFFF` | `#07131F` / `#0E1F31` | nền xanh băng dịu, thẻ nội dung |
| Ink / muted ink | `#0F172A` / `#475569` | `#F1F7FC` / `#9BB4CC` | tiêu đề, nghĩa, chú thích |
| Primary | `#0369A1` (chữ `#FFFFFF`) | `#38BDF8` (chữ `#07131F`) | tiếp tục bài, nút chính (`>= 4.5:1`) |
| Hero Gradient | `#38BDF8` → `#0EA5E9` | `#082F49` → `#0369A1` | Hero banner Preply-style có ảnh người ký |
| Focus | `#0284C7` | `#38BDF8` | vòng focus 3 px có khoảng tách 2 px |
| Success / warning / error | `#156A4A` / `#854D0E` / `#B4232C` | `#34D399` / `#FBBF24` / `#F87171` | icon SVG đa sắc + nhãn phản hồi |
| Camera surround | `#0B1520` | `#050C14` | viền preview và nền phụ đề đặc |

Typography dùng Be Vietnam Pro (Vietnamese + Latin), fallback system sans. Body 16/24, label 14/20, tiêu đề mục 24/32, tiêu đề trang 32/40, Hero `clamp(2rem, 3.6vw, 3.25rem)`. Bo 10 px cho input, 16 px cho video và panel, 9999 px cho nút pill. Không dùng emoji hệ thống; dùng custom SVG vector đa sắc và ảnh người thật cục bộ.

## Quy tắc tương tác

- Một hành động chính mỗi bước. Nút thao tác thường xuyên trên Android tối thiểu 48 × 48 dp. Video có phát/dừng, lặp và tốc độ hiện hành. Nhãn “Đang ghi” đi kèm biểu tượng và thời gian để người dùng biết camera đang làm gì.
- Cảnh báo đặt dưới preview hoặc bên viền, tránh phủ vùng mặt và hai bàn tay. Skeleton là lớp có thể tắt. Chỉ phản chiếu ảnh xem trước khi thích hợp, dùng quy tắc riêng của manifest cho inference.
- Phản hồi đúng: “Đã nhận ra WATER” kèm nghĩa và nút tiếp. Khi thiếu tín hiệu: “Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.” Nếu chưa phân biệt được nguyên nhân, dùng “Chưa nhận ra ký hiệu”. Có phản hồi thị giác cho mọi âm báo.
- Chuyển trạng thái 120–200 ms, tôn trọng reduced motion. Focus rõ, labels cho screen reader, thứ tự đọc khớp bước học. Kiểm độ tương phản ở cặp màu sử dụng thực tế, mục tiêu WCAG AA. Phụ đề đặt trên nền đặc khi khung cảnh thay đổi.
- Trang Học mở ở hành động tiếp theo của người học. Màn từ điển mở ở ô tìm kiếm. Màn camera giải thích trước khi xin quyền. Dùng placeholder đúng tỷ lệ video để bố cục ổn định khi tải.
- Review trên web bằng bàn phím và zoom 200%, trên S23 với font lớn, một tay và xoay ngang. Kiểm tra chữ Việt có dấu ở nút hẹp và đường cơ sở giữa icon/chữ.
