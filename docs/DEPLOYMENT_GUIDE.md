# Hướng dẫn triển khai theo mốc

Workspace hiện có tài liệu và skills. Các bước sau là runbook đích, cần điền lệnh thực tế sau khi scaffold package scripts và validate trên clean checkout.

1. **Local.** Khóa phiên bản Node/pnpm, Python và Android SDK. Commit lockfile, ví dụ env không chứa secret, dữ liệu seed có quyền dùng. Dựng PostgreSQL, chạy migration và seed pilot; sau đó khởi động API, AI service và web. Trên S23 dùng dev build, bật HTTPS hoặc endpoint dev trong LAN theo cấu hình.
2. **Staging.** Tách DB, object bucket, khóa ký token và credential LLM khỏi production. HTTPS cho web, TLS cho API, private networking giữa API và AI service. CI chạy typecheck, unit/integration, test authz, idempotency, kiểm manifest, migration trên DB tạm và build artifact.
3. **Release.** Xuất model cùng checksum và nhãn, chạy smoke test trên S23 và trình duyệt. Upload asset bất biến trước, publish manifest sau. Chạy migration tương thích ngược, deploy API rồi clients. Chứng minh tài khoản A không lấy được attempt của B, restore DB từ backup staging và thử lỗi mạng sau một lượt offline.
4. **Rollback.** Giữ pack, artifact và manifest trước. Khi model lỗi, ngừng phân phối revision mới và dùng bản cũ đã xác thực. DB ưu tiên migration bổ sung và sửa tiến thay vì xóa dữ liệu. Chốt tương thích với mobile cũ trước khi bỏ cột hay endpoint.
5. **Quan sát.** Log request ID, phiên bản model, mã lỗi, latency và số lượng. Theo dõi pack tải lỗi, API retry, inference timeout, sync backlog và chi phí relay WebRTC. Khi có sự cố, ghi phạm vi, phiên bản, cách tái hiện, cách khôi phục và bằng chứng sau sửa trong progress log.
