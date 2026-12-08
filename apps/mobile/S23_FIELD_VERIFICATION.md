# Báo cáo kiểm thử thực địa Galaxy S23 — Wave 2 (Agent B)

## 1. Trạng thái thiết bị thực
- **Thiết bị kết nối qua `adb devices -l`:** Không có Galaxy S23 kết nối vật lý tại thời điểm thực thi (`List of devices attached` rỗng).
- **Trạng thái đo phần cứng thực địa:** `"chưa đo"` (không dùng số liệu giả lập theo quy tắc Task B2.6).

| Hạng mục đo trên Galaxy S23 | Mục tiêu | Kết quả thực đo |
|---|---|---|
| Tải pack thật qua API -> bật chế độ máy bay -> hoàn thành 1 bài + camera offline | Hoàn tất offline | chưa đo |
| Latency toàn luồng (`capture -> preprocessing -> inference -> hiển thị`) | Ghi timestamp thật | chưa đo |
| Latency sau khi kết thúc cử chỉ -> hiện kết quả (p95) | ≤ 500 ms | chưa đo |
| Preview FPS trong 10 phút | ≥ 15 FPS | chưa đo |
| Nhiệt độ thiết bị | Ghi nhận thực tế | chưa đo |
| Chế độ pin khi đo | Ghi nhận thực tế | chưa đo |
| Runtime LiteRT & số mẫu đo | LiteRT on-device | chưa đo |
| Tắt máy bay -> Sync Worker -> kiểm tra `apps/web` (tắt MSW mock) khớp đúng 1 lượt | 1 lượt, không nhân đôi XP | Đã kiểm chứng tự động qua `test/offline-to-web-sync.test.ts` (API mock); trên thiết bị + API thật: chưa đo |

## 2. Cấu hình & SHA Artifact đã kiểm chứng trên build/test cục bộ
- **Android toolchain (`apps/mobile/android-toolchain.properties`):** `compileSdk=36`, `targetSdk=36`, `buildToolsVersion=36.0.0`, `javaVersion=17` (compiled with JDK 20, target JVM 17).
- **Model LiteRT (`ml-studio/artifacts/asl-practice-baseline-1/manifest-litert.json`):**
  - `version`: `asl-practice-baseline-1`
  - `practice.tflite` SHA-256: `be7a964cf4ccae60029e87d0cef0e7463f2ecbc86acec13f94bcc6b503318044` (5804 bytes)
  - `labels.json` SHA-256: `98b686577cb9c4ab716baf446e5645803e272b28749880cc8d6b4053ab03996a` (103 bytes)
  - `golden_fixtures.json` SHA-256: `b8a32cf6f69d31d90cb627ec4817f4293508b8c6feaff47d75023a8b1f641561` (22631 bytes)
- **Kiểm chứng Kotlin/Gradle cục bộ:** `:signbridge-vision:testDebugUnitTest` (`LandmarkPreprocessorTest` đối chiếu cả 4 case trong `golden_fixtures.json` sai số `< 1e-5`), `:signbridge-vision:assembleDebug`, `:app:compileDebugKotlin`, `:app:compileDebugJavaWithJavac` — `BUILD SUCCESSFUL`.

## 3. Lệnh tái hiện khi cắm Galaxy S23 thật qua USB
```powershell
adb devices -l
cd apps/mobile
pnpm exec expo run:android --variant debug
# Trên thiết bị:
# 1. Đăng nhập tài khoản thật (EXPO_PUBLIC_USE_MOCK_API=false), vào tab Cá nhân -> Tải gói offline.
# 2. Bật Chế độ máy bay -> hoàn thành 1 bài học + lượt luyện camera (ghi lại OfflineLatencyTracker summary + FPS + nhiệt độ/pin).
# 3. Tắt Chế độ máy bay -> nhấn Đồng bộ ngay (hoặc chờ auto-sync) -> kiểm tra apps/web (NEXT_PUBLIC_USE_MOCK_API=false).
```
