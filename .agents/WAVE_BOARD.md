# Bảng thực hiện 18 tuần

**Trạng thái hiện tại:** Toàn bộ Wave 0–4 đã PASS (hoãn đo thực địa) và gộp vào `main`. Sẵn sàng cho thử nghiệm thực địa & Beta. [CI Gate 0](https://github.com/vothanhlong16072005-creator/SignBridge_v2/actions/runs/47541636061)

| Wave | Trạng thái | A | B | Bằng chứng để đóng |
|---|---|---|---|---|
| 0 · tuần 1 | PASS | Scaffold pnpm/Turbo, CI, version pin, schema, 4 package, mock và fixture | Review hợp đồng tuần tự | G0: repo có main, commit khởi đầu, install sạch và test mẫu SDK/manifest; ghi BASE |
| 1 · tuần 2–4 | PASS | API pilot, Prisma, auth, model 250 nhãn ứng viên | Web vertical slice 10–15 từ, worker, test S23 sớm | G1: web dùng API thật và ONNX thật, so tensor Python, kiểm retry/cách ly (S23 & học liệu thật hoãn sang W2) |
| 2 · tuần 5–7 | PASS | CMS, pack builder, staging, restore | Android offline, SQLite/Kotlin, web CMS | G2: CMS/pack/restore/Web/Mobile offline-sync PASS; hoãn có điều kiện S23 thật ("chưa đo") & `asl-practice-popsign-1` giữ `runtime_parity_only` (macro-F1 0,8189) |
| 3 · tuần 8–12 | PASS | ST-GCN, reverse search, feedback, LLM | Tra ngược và Studio trên hai client | G3: Reverse Search + Studio E2E, API/AI/ML/Web/Mobile & restore drill PASS; hoãn có điều kiện webcam Pilot (`pilot_webcam_measured: false`), S23 ("chưa đo") & `runtime_parity_only`; đóng băng hợp đồng Live Room & CTC 27 lớp |
| 4 · tuần 13–18 | PASS | Fingerspelling 27 lớp CTC, Live Room WS/TURN, health/ready, Docker `ai-service`, rollback runbook | Web `/room`, Mobile `LiveRoomScreen`, Studio `FS:`, Gradle Kotlin build, E2E & a11y | API 18/18, ML 10/10, AI 5/5, Web 51/51 (14 files), Mobile 23/23 (7 files) & bundle, Gradle 246 tasks BUILD SUCCESSFUL, Docker AI smoke & E2E WS+CTC PASS; S23 thật & `real_signer_measured: false` chưa đo (`docs/BETA-READINESS-REPORT.md`) |

**Worktree Wave 1.** Mở thư mục ngang cấp với SignBridge-v2. A dùng `../signbridge-agent-a-w1` và nhánh `agent-a/wave-1`. B dùng `../signbridge-agent-b-w1` và nhánh `agent-b/wave-1`. Checkout `SignBridge-v2` giữ `main` cho Sync Gate.

**Thứ tự phụ thuộc.** W1 dùng SDK/fixture G0. G1 công bố artifact, quyền CMS và pack schema cho W2. G2 công bố reverse/feedback/Studio và payload lỗi cho W3. G3 công bố hợp đồng room, thứ tự phụ đề và bảng ký tự cho W4. Bất kỳ endpoint mới nào cần contract có phiên bản trước khi client triển khai.

**Tiêu chuẩn xuyên suốt.** Đo macro-F1 ≥0,85 trên nhãn được mở, báo nhầm trên lượt âm ≤5%; S23 mục tiêu p95 ≤500 ms từ kết thúc động tác, ≥15 FPS trong 10 phút. Đây là mục tiêu beta. Báo cả số người, số lượt, nhãn chưa đạt và điều kiện đo. Pilot đo nhận nghĩa và tự ký sau bảy ngày. Chỉ public học liệu có quyền phù hợp.

**Cách cập nhật.** READY → ACTIVE sau khi ghi BASE; ACTIVE → IN GATE khi có HEAD A và B; PASS khi kiểm chứng commit tích hợp. Nếu FAIL ghi chủ xử lý, lỗi tái hiện và điều kiện thử lại. Ở Wave 0 chỉ cần HEAD của người scaffold và phản hồi review của B.

**Phiếu gate:** Wave 4 (`feat/wave-4` → `main`) · W4 BASE `0e52f55` · Single Orchestrator · phiên bản SDK `0.1.0` / model `asl-fs-en-v1` (`runtime_parity_only`) · PASS (hoãn đo thực địa) · bằng chứng `docs/BETA-READINESS-REPORT.md` & `docs/99-PROGRESS-LOG.md` · blocker/chủ xử lý: chưa đo S23 vật lý / Web–S23 thật, chưa đo CER người ký thật (`real_signer_measured: false`) & webcam Pilot (`pilot_webcam_measured: false`).
