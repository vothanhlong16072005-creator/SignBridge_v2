# SignBridge v2 — Báo cáo Sẵn sàng Beta (Waves 0–4)

**Nhánh kiểm chứng:** `main` (tích hợp từ `feat/wave-4`, dựa trên `0e52f55`)  
**Ngày cập nhật:** 2026-12-09

## 1. Tổng quan kiến trúc & tính năng đã hoàn tất (Wave 0 → Wave 4)

- **Backend (`apps/api` + PostgreSQL + `apps/ai-service`):**
  - Auth Firebase ID Token, RBAC (`learner`, `editor`, `reviewer`, `admin` tách người sửa cuối & người duyệt), CMS `/staff/*`, `pack_snapshots` kèm `Content-Digest`, đồng bộ `attempt` idempotent & tie-break `attempt_id`, quản lý `user_consents` 3 mục đích độc lập, retention `purgeExpired`.
  - Reverse Search (`POST /reverse-search`, `POST /reverse-search/:id/feedback`) & Studio Compose (`POST /studio/compose`) nối `apps/ai-service` với timeout cứng và chế độ fallback an toàn bảo toàn token.
  - **Wave 4 Live Room (`apps/api/src/rooms/`):** `POST /rooms` (TTL 30 phút), `POST /rooms/:id/join` (khóa hàng, kiểm mã mời băm SHA-256, tối đa 2 thành viên, phát vé WS dùng 1 lần TTL 60 giây), `POST /rooms/:id/ice-servers` (`Cache-Control: no-store`, cấp HMAC-SHA1 coturn tạm 300 giây), `POST /rooms/:id/end`, WebSocket `/api/v1/rooms/ws` lọc trùng `event_id` và bỏ SDP/ICE lệch `negotiation_id`, cộng endpoint observability `GET /healthz`, `GET /readyz` và header `X-Request-Id`.
  - **Wave 4 Fingerspelling (`asl-fs-en-v1`):** pipeline 27 lớp CTC (`<blank>, A..Z`), `POST /internal/fingerspelling` (`apps/ai-service`) và `POST /api/v1/fingerspelling` (`apps/api`).
- **Web (`apps/web`) & Mobile (`apps/mobile`):**
  - Đủ các luồng Học, Ôn tập SM-2, Từ điển (Việt không dấu / Anh / Tra ngược có cổng consent), Studio (`Ký hiệu → Câu`, `Văn bản → Video`, đánh vần `FS:`), CMS `/staff` (Web), lưu trữ offline SQLite + atomic swap pack (Mobile), và **Live Room 1-1** (`/room` trên Web, `LiveRoomScreen` trên Mobile) sắp xếp phụ đề đơn điệu theo `sequence_id`, gắn nhãn nguồn (`STT`, `Ký hiệu`, `Bản sửa`), giữ nút tắt micro và kết thúc phòng hoạt động kể cả khi mất kênh DataChannel.

## 2. Checksum Artifact AI Wave 4 (`ml-studio/artifacts/asl-fs-en-v1`)

| Tệp | Kích thước (bytes) | SHA-256 |
|---|---:|---|
| `manifest-onnx.json` | 1.267 | `b762a3c0237c513ce554abebd5a656fbe6ec26eca92c0a7b77f1a0b2a98c1021` |
| `spelling.onnx` | 7.309 | `16b91a67e06f76ffd296f9acf80f91dca4bb53ed39d464d248a1bfb4b2d0c6a1` |
| `labels.json` | 116 | `b819fbdbf363849edc5951b761b02eaad1dfbc68a759c75601f2cc9184891e2b` |
| `golden.json` | 2.506 | `f2988016ef1006a0fd7573608db9b384edcbedaca38c0160be8928eee2f2abaa` |
| `benchmark.json` | 301 | `92e9bbe9177e1c8a11a3af51e07a95e6ccfc7a101a7f0e4f8d64a61a33ed3ca8` |

## 3. Kết quả kiểm chứng tự động & E2E thực tế

- `apps/api`: **18/18 PASS** trên PostgreSQL 16 (4 migration gồm `20261209000000_live_rooms`), kèm restore drill 5 bảng khớp 100% trước và sau HTTP 200 retry (`infra/scripts/database_gate.py gate`).
- `ml-studio/tests`: **10/10 passed** (parity LiteRT/ONNX max Δ `5.22e-08`, reverse golden, CTC 27 lớp chữ lặp & J/Z).
- `apps/ai-service/tests`: **5/5 passed** (`/internal/reverse-search`, `/internal/fingerspelling`, `/internal/studio/compose`, kiểm rò rỉ tọa độ).
- `apps/web`: `typecheck` PASS, `vitest run` **14 files / 51 tests PASS**, `next build` **11 routes** PASS.
- `apps/mobile`: `typecheck` PASS, `vitest run` **7 files / 23 tests PASS**, `expo export --platform android` bundle `3.93 MB` PASS.
- **Wave 4 E2E thật (`PostgreSQL 16` + `uvicorn ai-service` + `NestJS api` + `@signbridge/api-sdk` + `ws` thật):** `healthz` ok, `readyz` ok, Host tạo phòng -> Guest vào bằng mã mời -> `ice-servers` trả `Cache-Control: no-store` kèm TURN HMAC -> WS relay `offer` & `leave` bằng vé dùng 1 lần -> `POST /fingerspelling` giải mã đúng `"ANNA"` và `"JAZZ"`.
- **Docker Container `infra/ai-service.Dockerfile` (đã đóng gói `asl-fs-en-v1` + `asl-practice-popsign-1`):** `docker build` + smoke test container thật qua `GET /healthz` (`200 {"status":"ok"}`) và `POST /internal/fingerspelling` (`200 matched "ANNA"`): **PASS**.
- **Android Gradle / Kotlin (`expo prebuild` + `JAVA_HOME=jdk-20` + `ANDROID_HOME`):** `.\gradlew.bat :signbridge-vision:testDebugUnitTest :signbridge-vision:assembleDebug :app:compileDebugKotlin --no-daemon` đạt **`BUILD SUCCESSFUL in 2m 22s` (246 tasks)** sau bản vá 543-landmark ở Gate 3.

## 4. Hạng mục hoãn có điều kiện & việc cần đo thực địa trước Public Beta

1. **Thiết bị Galaxy S23 vật lý & gọi Web ↔ S23 thật:** **chưa đo** (chưa cắm S23 vật lý qua `adb`; cần cài Dev Build lên máy và đo latency/FPS/nhiệt/pin/cuộc gọi WebRTC qua mạng thật + coturn theo [S23_FIELD_VERIFICATION.md](../apps/mobile/S23_FIELD_VERIFICATION.md)).
2. **Độ chính xác AI trên người ký thật:**
   - Practice (`asl-practice-popsign-1`): giữ `deployment_scope: "runtime_parity_only"` (`macro-F1 = 0,8189 < 0,85`, `false accept = 2,60%`).
   - Reverse Search: `pilot_webcam_measured: false` (chưa đo recall@5 webcam người ký Pilot).
   - Fingerspelling (`asl-fs-en-v1`): `real_signer_measured: false`, `deployment_scope: "runtime_parity_only"` (CER tổng hợp trên bộ golden `0,0` nhưng cần đo trên tên mới từ người ký thật tách danh tính).
3. **Vận hành & Rollback:** xem hướng dẫn chạy toàn bộ chế độ tại [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md), quy trình khôi phục tại [ROLLBACK_RUNBOOK.md](../infra/ROLLBACK_RUNBOOK.md) và cấu hình TURN tại [turnserver.conf.example](../infra/coturn/turnserver.conf.example).

