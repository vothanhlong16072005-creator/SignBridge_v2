# Báo cáo kiểm thử thực địa Galaxy S23 — Wave 2 & Wave 3 (Agent B)

## 1. Trạng thái thiết bị thực
- **Thiết bị kết nối qua `adb devices -l`:** Không có Galaxy S23 kết nối vật lý tại thời điểm thực thi (`List of devices attached` rỗng).
- **Trạng thái đo phần cứng thực địa:** `"chưa đo"` (tuyệt đối không dùng số liệu giả lập theo quy tắc Task B2.6 & Task B3.5).

| Hạng mục đo trên Galaxy S23 | Mục tiêu | Kết quả thực đo |
|---|---|---|
| Gate 2: Tải pack thật qua API -> bật chế độ máy bay -> hoàn thành 1 bài + camera offline | Hoàn tất offline | chưa đo |
| Gate 2: Latency toàn luồng (`capture -> preprocessing -> inference -> hiển thị`) | Ghi timestamp thật | chưa đo |
| Gate 2: Latency sau khi kết thúc cử chỉ -> hiện kết quả (p95) | ≤ 500 ms | chưa đo |
| Gate 2: Preview FPS trong 10 phút | ≥ 15 FPS | chưa đo |
| Gate 2: Nhiệt độ thiết bị | Ghi nhận thực tế | chưa đo |
| Gate 2: Chế độ pin khi đo | Ghi nhận thực tế | chưa đo |
| Gate 2: Runtime LiteRT & số mẫu đo | LiteRT on-device | chưa đo |
| Gate 2: Tắt máy bay -> Sync Worker -> kiểm tra `apps/web` (tắt MSW mock) khớp đúng 1 lượt | 1 lượt, không nhân đôi XP | Đã kiểm chứng tự động qua `test/offline-to-web-sync.test.ts` (API mock); trên thiết bị + API thật: chưa đo |
| Wave 3: Tra ngược ký hiệu (consent + CameraX `stopAndExtractLandmarks` + top-5 + feedback chủ động) khi có mạng | Hoàn tất với API thật | chưa đo |
| Wave 3: Studio trên S23 (Camera trên, dải token dưới, `POST /studio/compose` + fallback + Văn bản → Video) | Hoàn tất với API thật | chưa đo |
| Wave 4: Phòng 1-1 (`LiveRoomScreen`) & Đánh vần (`FS:` qua `asl-fs-en-v1`) khi gọi Web ↔ S23 thật | Hoàn tất với API/coturn thật | chưa đo |

## 2. Cấu hình & SHA Artifact đã kiểm chứng trên build/test cục bộ
- **Android toolchain (`apps/mobile/android-toolchain.properties`):** `compileSdk=36`, `targetSdk=36`, `buildToolsVersion=36.0.0`, `javaVersion=17` (compiled with JDK 20, target JVM 17).
- **Model LiteRT parity baseline (`ml-studio/artifacts/asl-practice-baseline-1/manifest-litert.json`):**
  - `version`: `asl-practice-baseline-1`
  - `practice.tflite` SHA-256: `be7a964cf4ccae60029e87d0cef0e7463f2ecbc86acec13f94bcc6b503318044` (5.804 bytes)
  - `labels.json` SHA-256: `98b686577cb9c4ab716baf446e5645803e272b28749880cc8d6b4053ab03996a` (103 bytes)
  - `golden_fixtures.json` SHA-256: `b8a32cf6f69d31d90cb627ec4817f4293508b8c6feaff47d75023a8b1f641561` (22.631 bytes)
- **Model LiteRT Gate 2 (`ml-studio/artifacts/asl-practice-popsign-1/manifest-litert.json`, `runtime_parity_only`):**
  - `version`: `asl-practice-popsign-1`
  - `practice.tflite` SHA-256: `aed61aa158e2f3738da285e82fd2529c1b2180ffb1b1c12838049037e954053b` (574.768 bytes)
  - `labels.json` SHA-256: `aad1c1ce8979c4ab716baf446e5645803e272b28749880cc8d6b4053ab03996a` (72 bytes)
  - `golden_fixtures.json` SHA-256: `2bda6758320d46dc0804ff6abdfbc49d2bb1ad1fc9e5ad876b997cb7a283db7d` (369.110 bytes)
- **Kiểm chứng Kotlin/Gradle Wave 4 (sau bản vá 543-landmark ở Gate 3 & cập nhật `feat/wave-4`):**
  - Lệnh: `pnpm --filter ./apps/mobile exec expo prebuild --platform android --no-install` và `.\gradlew.bat :signbridge-vision:testDebugUnitTest :signbridge-vision:assembleDebug :app:compileDebugKotlin --no-daemon` (với `JAVA_HOME=C:\Program Files\Java\jdk-20`, `ANDROID_HOME=D:\download\androi\sdk`).
  - Kết quả: `BUILD SUCCESSFUL in 2m 22s` (`246 actionable tasks: 246 executed`; bao gồm `LandmarkPreprocessorTest` và biên dịch Kotlin cho `:signbridge-vision` và `:app`).

## 3. Lệnh tái hiện khi cắm Galaxy S23 thật qua USB
```powershell
adb devices -l
cd apps/mobile
pnpm exec expo run:android --variant debug
# Trên thiết bị:
# 1. Đăng nhập tài khoản thật (EXPO_PUBLIC_USE_MOCK_API=false), vào tab Cá nhân -> Tải gói offline.
# 2. Bật Chế độ máy bay -> hoàn thành 1 bài học + lượt luyện camera (ghi lại OfflineLatencyTracker summary + FPS + nhiệt độ/pin).
# 3. Tắt Chế độ máy bay -> nhấn Đồng bộ ngay (hoặc chờ auto-sync) -> kiểm tra apps/web (NEXT_PUBLIC_USE_MOCK_API=false).
# 4. Thử tab Từ điển -> Tra ngược bằng camera (consent + top-5 + feedback chủ động) và tab Studio (Ký hiệu -> Câu + Văn bản -> Video).
```
