# Hướng dẫn chạy & triển khai SignBridge v2

Tài liệu mô tả quy trình chạy thử cục bộ, staging và kiểm thử thực địa cho toàn bộ hệ thống Wave 0–4.

---

## 1. Yêu cầu môi trường chuẩn
- **Node.js & pnpm:** `Node 22.23.2` (`.node-version`), `pnpm 10.17.1` (`packageManager`)
- **Python (AI/ML):** `Python 3.11.11` (`.python-version`), môi trường cục bộ tại `ml-studio\.venv`
- **Container:** Docker Engine / Docker Desktop (chạy PostgreSQL 16 & `apps/ai-service`)
- **Android (tùy chọn cho Galaxy S23):** JDK 17/20, Android SDK (`compileSdk 36`), `adb`

Cài đặt phụ thuộc workspace từ thư mục gốc:
```powershell
pnpm install --frozen-lockfile
```

---

## 2. Chế độ 1 — Chạy nhanh giao diện Web với MSW Mock (không cần PostgreSQL/Firebase)
Phù hợp để kiểm tra nhanh toàn bộ giao diện `/learn`, `/dictionary` (tra ngược), `/review`, `/studio` (ghép câu & `Đánh vần FS:`), `/room` (Phòng 1-1) và `/staff` (CMS):

```powershell
Copy-Item apps\web\.env.example apps\web\.env.local
pnpm --filter @signbridge/web dev
```
Mở trình duyệt tại `http://localhost:3000`. (`NEXT_PUBLIC_USE_MOCK_API=true` đã bật sẵn trong [apps/web/.env.example](../apps/web/.env.example)).

---

## 3. Chế độ 2 — Chạy Full Stack thật trên máy (PostgreSQL + `ai-service` + `api` + `web`)
1. **Cấu hình môi trường API & Web:**
   - Sao chép [apps/api/.env.example](../apps/api/.env.example) thành `apps/api/.env`. Điền `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS`, và đặt `MODEL_ARTIFACT_ROOT=D:/PROJECT/SignBridge/SignBridge-v2/ml-studio/artifacts`. Đặt `MEDIA_OBJECT_ROOT=apps/api/storage/media` và `RENDER_CACHE_ROOT=apps/api/storage/rendered` (tùy chọn `FFMPEG_BIN`) để phục vụ 51 video học liệu WLASL và tính năng ghép 1 video dài mượt `/studio/render-video`. Nếu test TURN cục bộ, điền thêm `TURN_URLS` và `TURN_SHARED_SECRET`.
   - Sao chép [apps/web/.env.example](../apps/web/.env.example) thành `apps/web/.env.local`, đổi `NEXT_PUBLIC_USE_MOCK_API=false`, `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3001/api/v1` và điền thông số Firebase Web SDK.
   - *(Tùy chọn)* Đặt biến môi trường `LLM_API_KEY` cho `ai-service` nếu muốn `/studio/compose` và Trợ lý ASL (`/assistant/chat`) gọi LLM thật thay vì chế độ fallback song ngữ an toàn.
2. **Khởi động PostgreSQL + `ai-service` và nạp dữ liệu:**
   ```powershell
   docker compose -f infra/docker-compose.yml up -d --build
   pnpm --filter @signbridge/api db:migrate
   pnpm --filter @signbridge/api db:seed
   pnpm --filter @signbridge/api catalog:seed
   pnpm --filter @signbridge/api build
   node apps/api/dist/src/reverse-search/register-cli.js
   ```
   *(Để huấn luyện lại mô hình 28 lớp từ `SignDetect_50` hoặc CTC fingerspelling: chạy `ml-studio\.venv\Scripts\python.exe ml-studio\train_signdetect28.py` hoặc `ml-studio\train_fingerspelling.py --smoke` / `--dataset <dir>`).*
3. **Chạy API và Web:**
   ```powershell
   # Terminal 1
   pnpm --filter @signbridge/api start
   # Terminal 2
   pnpm --filter @signbridge/web dev
   ```
   Kiểm tra sống/sẵn sàng qua `GET http://127.0.0.1:3001/api/v1/healthz` và `GET http://127.0.0.1:3001/api/v1/readyz`.

---

## 4. Chế độ 3 — Build & kiểm thử Android (Galaxy S23 Dev Build)
1. Sinh thư mục native Android (chưa có sẵn trong Git theo mô hình Expo CNG):
   ```powershell
   pnpm --filter ./apps/mobile exec expo prebuild --platform android --no-install
   ```
2. Cấu hình `apps/mobile/.env` từ [apps/mobile/.env.example](../apps/mobile/.env.example) (`EXPO_PUBLIC_USE_MOCK_API=false` khi test với API thật qua LAN/HTTPS).
3. Cắm Galaxy S23 bật USB Debugging (`adb devices -l`) và cài Dev Build:
   ```powershell
   cd apps/mobile
   pnpm exec expo run:android --variant debug
   ```
4. Thực hiện đầy đủ checklist offline, độ trễ `p95`, `FPS`, nhiệt/pin và cuộc gọi Live Room 1-1 theo [S23_FIELD_VERIFICATION.md](../apps/mobile/S23_FIELD_VERIFICATION.md).

---

## 5. Staging, Coturn, Quan sát & Rollback
- **Staging Compose:** sử dụng [docker-compose.staging.yml](../infra/docker-compose.staging.yml) và mẫu biến môi trường [infra/.env.staging.example](../infra/.env.staging.example) (không chứa secret thật).
- **TURN Server (WebRTC 1-1 qua NAT/4G):** cấu hình `coturn` theo [turnserver.conf.example](../infra/coturn/turnserver.conf.example) với `static-auth-secret` khớp `TURN_SHARED_SECRET` ở API. Endpoint `POST /api/v1/rooms/:id/ice-servers` trả `Cache-Control: no-store` và HMAC credential sống 300 giây.
- **Tự kiểm thử toàn bộ cổng CI cục bộ:**
  ```powershell
  pnpm check
  ml-studio\.venv\Scripts\python.exe infra\scripts\database_gate.py gate
  ```
- **Rollback khi có sự cố:** thực hiện đúng quy trình khôi phục DB, model artifact và tắt khẩn cấp TURN/signaling tại [ROLLBACK_RUNBOOK.md](../infra/ROLLBACK_RUNBOOK.md).
