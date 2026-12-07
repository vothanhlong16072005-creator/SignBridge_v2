# Pilot dữ liệu ASL

Seed lấy nhãn và manifest từ fixture Wave 0 trong `packages/ml-contract/fixtures`. Tên tiếng Việt, chủ đề, ID mục từ và ba bước của bài học lấy từ fixture SDK Wave 0. Gói Pilot ban đầu chứa học liệu minh họa dạng văn bản, không có video hoặc poster từ bên thứ ba.

Ba Firebase UID mẫu dùng để liên kết với tài khoản sandbox khi kiểm thử. Seed chỉ tạo người dùng PostgreSQL. Một trình xác minh ID token vẫn phải chấp nhận token Firebase hợp lệ để truy cập API cá nhân.

- Học viên A dùng UID `signbridge-pilot-learner-a`.
- Học viên B dùng UID `signbridge-pilot-learner-b`.
- Biên tập viên dùng UID `signbridge-pilot-editor`.

Chạy từ root với cấu hình cục bộ trong `apps/api/.env`.

```sh
docker compose -f infra/docker-compose.yml up -d --wait
pnpm --filter '@signbridge/api^...' build
pnpm --filter ./apps/api db:generate
pnpm --filter ./apps/api db:migrate
pnpm --filter ./apps/api db:seed
```

Migration bổ sung các ràng buộc PostgreSQL dùng SQL trực tiếp, gồm `MATCH FULL`, check constraints và partial unique indexes. Giữ các ràng buộc khi tạo migration tiếp theo.
