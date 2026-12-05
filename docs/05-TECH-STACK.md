# Kiến trúc đích

Monorepo TypeScript dùng pnpm workspaces và Turborepo. Python dành cho đánh giá và inference server. Các thư mục dưới đây là kiến trúc dự kiến khi bắt đầu viết mã.

- apps/web dùng Next.js. Trang nghĩa từ đã duyệt có thể render server cho URL công khai. Camera, WASM và inference chạy ở client worker. Gửi frame qua hàng đợi hữu hạn, bỏ frame cũ khi quá tải.
- apps/mobile dùng React Native/Expo development build. Camera và LiteRT chạy qua native module Kotlin khi cần. Đo chi phí copy buffer. Tạm dừng pipeline khi app xuống nền. S23 là chuẩn nghiệm thu.
- apps/api dùng NestJS, Prisma và PostgreSQL. Xử lý auth, nội dung, attempt và quyền truy cập. Chỉ đưa Redis vào khi triển khai cache hoặc signaling nhiều instance.
- apps/ai-service dùng FastAPI/PyTorch cho tra ngược. Backend giữ credential LLM, đặt timeout và chuyển kết quả thất bại thành trạng thái cho phép sửa token thủ công.
- packages/shared-domain giữ kiểu, validation, SM-2 và quy tắc tiến độ. packages/api-sdk ánh xạ contract. packages/ml-contract giữ manifest và golden fixture. packages/landmark-core định nghĩa thứ tự, chuẩn hóa và quy tắc lật gương. Native/Python có thể cần triển khai tương ứng và chạy cùng fixture.
- ml-studio giữ script chuyển đổi, đánh giá và xuất artifact. infra dành cho cấu hình môi trường, object storage, CDN và quan sát vận hành.

**Luồng học offline.** API trả pack → xác thực kích thước và checksum → cache bền vững → camera local → inference → ghi attempt vào local DB → đồng bộ API → mở web thấy tiến độ.
**Luồng tra ngược.** Client giải thích quyền truyền dữ liệu → capture một lượt → gửi landmark có schema phù hợp qua TLS → API kiểm kích thước/quyền → AI service xếp hạng → ứng dụng ghép mục từ được phép xuất bản. Dọn buffer khi hết request.
**Luồng gọi.** Signaling xác thực tư cách thành viên, dùng STUN/TURN để xử lý NAT. WebRTC mang media, data channel mang phụ đề với sequence ID. Có TTL cho phòng, token TURN ngắn hạn, xử lý reconnect và kênh phụ đề đến sai thứ tự. Đo băng thông/chi phí relay trước khi mở rộng.

## Xác thực và offline Android đã chốt

Web và mobile đăng nhập qua Firebase Authentication, lấy Firebase ID token từ SDK và gửi Authorization: Bearer qua TLS. NestJS dùng Firebase Admin SDK verifyIdToken, xác minh project/issuer/audience và thời hạn, ánh xạ uid sang users.auth_subject. Lần đầu tạo learner bằng upsert. Role và permissions đọc từ PostgreSQL, bỏ qua role do client gửi. Khi token hết hạn client refresh bằng Firebase SDK rồi thử lại một lần. Backend giữ service credential trong secret manager. [Firebase ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

Dùng expo-sqlite lưu pack metadata, progress, phiên bản bài khóa và outbox tách theo Firebase uid. Ghi thay đổi cục bộ và enqueue trong cùng transaction, chỉ acknowledge sau khi API xác nhận, giữ nguyên ID khi retry. Worker đồng bộ chỉ gửi cho uid đang đăng nhập. Dùng expo-file-system trong vùng documents riêng của app để tải video/model vào staging, kiểm size và SHA-256, chuyển sang thư mục revision bất biến rồi commit con trỏ active trong SQLite. Crash trước commit vẫn dùng gói trước; lần mở sau dọn staging và revision mồ côi. [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) · [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/)
