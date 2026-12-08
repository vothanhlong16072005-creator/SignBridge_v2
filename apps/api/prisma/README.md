# Pilot dữ liệu ASL

Seed lấy nhãn và manifest từ fixture Wave 0 trong `packages/ml-contract/fixtures`. Tên tiếng Việt, chủ đề, ID mục từ và ba bước của bài học lấy từ fixture SDK Wave 0. Gói Pilot ban đầu chứa học liệu minh họa dạng văn bản, không có video hoặc poster từ bên thứ ba.

Ba Firebase UID mẫu dùng để liên kết với tài khoản sandbox khi kiểm thử. Seed chỉ tạo người dùng PostgreSQL. Một trình xác minh ID token vẫn phải chấp nhận token Firebase hợp lệ để truy cập API cá nhân.

- Học viên A dùng UID `signbridge-pilot-learner-a`.
- Học viên B dùng UID `signbridge-pilot-learner-b`.
- Biên tập viên dùng UID `signbridge-pilot-editor`.

Chạy từ root với cấu hình cục bộ trong `apps/api/.env` dựa trên `apps/api/.env.example`. API cá nhân xác minh ID token trong project `FIREBASE_PROJECT_ID` bằng Application Default Credentials, rồi lấy quyền từ người dùng đã liên kết trong PostgreSQL.

```powershell
pnpm --filter '@signbridge/api...' install --no-frozen-lockfile --config.lockfile=false
pnpm --filter '@signbridge/api^...' build
docker compose -p signbridge-wave1 -f infra/docker-compose.yml up -d --wait
pnpm --filter ./apps/api db:migrate
pnpm --filter ./apps/api build
pnpm --filter ./apps/api db:seed
pnpm --filter ./apps/api start
```

API mặc định phục vụ tại `http://127.0.0.1:3001/api/v1`. PostgreSQL 16 được bind cục bộ ở cổng `55432`. Sync Gate sẽ đồng bộ root lockfile từ manifest đã hợp nhất.

Tạo `signbridge_test` một lần bằng `docker compose -p signbridge-wave1 -f infra/docker-compose.yml exec -T postgres createdb -U signbridge signbridge_test`. Chạy migration và seed với `DATABASE_URL` trỏ về DB này. Sau đó đặt `TEST_DATABASE_URL` về cùng DB khi chạy `pnpm --filter ./apps/api test`. Các bài tích hợp chạy HTTP và PostgreSQL thật với trình xác minh token được thay bằng fixture.

Migration bổ sung các ràng buộc PostgreSQL dùng SQL trực tiếp, gồm `MATCH FULL`, check constraints và partial unique indexes. Giữ các ràng buộc khi tạo migration tiếp theo.

## Tạo revision pack

Sau khi migrate, đặt `MODEL_ARTIFACT_ROOT` thành đường dẫn tuyệt đối tới thư mục chứa các bundle theo phiên bản. Mỗi bundle có `manifest-onnx.json`, `manifest-litert.json` và các file được khai báo trong hai manifest. Lệnh đăng ký kiểm tra SHA-256, kích thước, nhãn và cấu hình tiền xử lý của hai runtime. Một phiên bản đã đăng ký giữ nguyên artifact.

```powershell
pnpm --filter ./apps/api pack:register-model <model-version>
pnpm --filter ./apps/api pack:build <pack-uuid> <model-version> <lesson-uuid>:<revision>
```

Truyền thêm cặp `<lesson-uuid>:<revision>` để gom nhiều bài đã công khai. Với object storage, cấu hình `MEDIA_BASE_URL` và dùng object key có phiên bản. Để API phục vụ file cục bộ, để trống `MEDIA_BASE_URL` và đặt `MEDIA_OBJECT_ROOT` tới thư mục chứa object. Lệnh build kiểm kích thước và SHA-256 của file cục bộ trước khi mở pack.

API trả `Content-Digest` cho JSON manifest và file do API phục vụ. Trường `bytes` trong pack là tổng dung lượng media, còn manifest model có dung lượng và SHA-256 riêng cho từng file. Khi thu hồi quyền, API lọc media khỏi các revision đã phục vụ và chặn tải lại qua endpoint cục bộ. Nội dung snapshot và SHA-256 gốc được giữ lại trong PostgreSQL.
