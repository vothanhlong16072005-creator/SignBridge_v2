# Quyết định dự án

- 05/12/2026 — Dùng thư mục v2 độc lập cạnh checkout v1 để phát triển lại và giữ nguồn tham khảo.
- 05/12/2026 — Phạm vi đầu là học viên, ASL, web và Android S23. CMS phục vụ biên tập nội bộ.
- 05/12/2026 — Dùng kế hoạch nền tảng Gemini làm kiến trúc đề xuất, ưu tiên bài học S23 sớm. Model, runtime và ngưỡng release cần bằng chứng từ pilot.

Đã thống nhất đặc tả Pilot trước scaffold: Firebase Auth cấp ID token, NestJS kiểm token và role trong PostgreSQL; Android dùng expo-sqlite và expo-file-system. API và schema đã bổ sung ngữ cảnh attempt, resume bài, từ đã lưu, consent, media/CMS và feedback. Mốc này cập nhật tài liệu.

- 07/12/2026 (Gate 1) — Hợp nhất các đề xuất hợp đồng Wave 1 theo hướng tương thích ngược (trường tùy chọn): `errorEnvelope`/`ApiError` giữ `state` và `terms_version`; `signSummary`/`signDetail` thêm `synonyms` và `confusable_sign_ids`; `packManifest` thêm `manifests_by_runtime`; `modelManifestSchema` thêm `tensor_signature`, `training_data`, `deployment_scope`, `reference_weights`; `replayAttempts` trong `@signbridge/shared-domain` giới hạn `interval_days` tối đa 36.500 ngày.
- 08/12/2026 (Gate 2) — Đồng bộ hợp đồng CMS (`GET /staff/signs`, `GET /staff/signs/{id}` cho `editor`/`reviewer`/`admin`, `sha256`/`bytes` trên media, `instructions_vi`), phân giải URI tương đối trên `apps/mobile` theo API origin/manifest runtime, đặt `turbo.json` `typecheck` phụ thuộc `build` để tránh race `.next/types`, và chấp nhận hoãn có điều kiện cho `asl-practice-popsign-1` (`runtime_parity_only`, macro-F1 0,8189) và số đo phần cứng S23 ("chưa đo").
