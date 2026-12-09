# Hợp đồng API v1 dự kiến

Base path /api/v1. JSON UTF-8, UUID cho ID, UTC ISO 8601 cho thời gian. Nội dung public chỉ trả bản đã published. API cá nhân lấy user_id từ Firebase ID token do NestJS xác minh. Prefix /staff dùng ma trận quyền bên dưới. Danh sách dùng cursor mờ và limit 1–50, mặc định 20.

| Phương thức và đường dẫn | Dữ liệu vào | Kết quả |
|---|---|---|
| GET /signs | q, topic, cursor, limit | items gồm id, gloss, meaning_vi, poster_url, practice_available, tùy chọn synonyms/confusable_sign_ids và next_cursor |
| GET /signs/{id} | id đã xuất bản | nghĩa, variants, media, content_revision, hướng dẫn, tùy chọn synonyms và confusable_sign_ids |
| GET /lessons/{id} | revision tùy chọn | danh sách bước theo thứ tự, sign_id, media và model tối thiểu |
| GET /me/reviews | cursor | từ đến hạn theo skill receptive hoặc expressive |
| POST /me/attempts | attempt_id, sign_id, lesson_id và lesson_revision nullable, skill, outcome, occurred_at, assisted, model_version nếu có | 201 khi tạo, 200 khi gửi lại cùng payload, 409 khi cùng ID nhưng nội dung khác |
| POST /reverse-search | model_version (`asl-practice-popsign-1`), schema_version (`holistic-543`), landmarks (≤300 frame × 543 bộ ba xyz) | candidates tối đa 5 mục (sign_id, score), request_id, hoặc trạng thái insufficient_signal |
| GET /packs/{id}/manifest | revision tùy chọn | danh sách asset, kích thước, SHA-256, header `Content-Digest` và model manifest (kèm `manifests_by_runtime` tùy chọn theo `onnx`/`litert`; URI gốc phân giải theo origin API, tên tệp bundle phân giải theo manifest runtime) |
| GET /me | Bearer ID token | id, display_name, role, permissions suy từ role, settings (locale) |
| GET /lessons | cursor | lesson_id, title, revision, pack_id và next_cursor |
| GET /packs | cursor | pack_id, revision, bytes và next_cursor |
| GET /me/progress | status tùy chọn, cursor | tiến độ theo updated_at giảm dần, kèm locked_revision, current_position, status |
| PUT /me/progress/{lesson_id} | locked_revision, current_position, status | 201 lần đầu, 200 trạng thái hợp nhất, 409 nếu lệch revision đã khóa |
| GET /me/saved-signs | cursor | mục từ đã lưu còn công khai và next_cursor |
| PUT /me/saved-signs/{sign_id} | ID mục đang published | 204 kể cả khi đã lưu |
| DELETE /me/saved-signs/{sign_id} | sign_id | 204 kể cả khi đã bỏ lưu |
| GET /me/consents | scope_key nếu cần | trạng thái theo purpose, scope_key, terms_version và thời hạn |
| PUT /me/consents/{purpose} | scope_key, granted (boolean), terms_version | 200 trạng thái đã lưu, 409 khi cấp theo điều khoản cũ |
| GET /staff/signs | status tùy chọn (`draft`/`published`/`retired`), cursor, limit | danh sách mục từ cho biên tập/duyệt kèm `revision`, `status`, `last_edited_by`, `media` |
| GET /staff/signs/{id} | id mục từ (editor/reviewer/admin) | chi tiết revision hiện hành của mục từ kèm `instructions_vi`, `last_edited_by` và danh sách `media` |
| POST /staff/signs | gloss, meaning_vi, topic, instructions_vi tùy chọn | 201 mục draft |
| PATCH /staff/signs/{id} | thay đổi nháp (kèm instructions_vi tùy chọn), expected_revision | 200 revision mới |
| POST /staff/signs/{id}/media | kind, variant_label, is_primary, object_key, source, rights_scope, sha256, bytes, expected_revision tùy chọn | 201 asset nháp kèm `revision`, `sha256`, `bytes` |
| PATCH /staff/media/{id} | metadata (sha256 & bytes cùng nhau nếu đổi nội dung) và expected_revision của mục từ | 200 asset/revision mới (tạo bản sao nháp nếu asset đã duyệt) |
| POST /staff/media/{id}/revoke | lý do | 200 revoked_at, revoke_reason, loại asset khỏi phân phối tiếp theo |
| POST /reverse-search/{request_id}/feedback | selected_sign_id hoặc null cho “không phù hợp” | 201 lần đầu, 200 nếu gửi lại cùng lựa chọn |
| POST /studio/compose | tokens (1–64 gloss), locale (`vi`/`en`), preserve_negation tùy chọn | request_id, status (`ok`/`fallback`), sentence nullable, tokens, fallback_reason |
| POST /rooms | Bearer ID token | 201 `{ room_id, invite_code, host_id, status, created_at, expires_at }` (Wave 4, TTL 30 phút) |
| POST /rooms/{id}/join | invite_code tùy chọn | 200 `{ room_id, role, participants, signaling_url, signaling_ticket, expires_at }` (tối đa 2 người) |
| POST /rooms/{id}/ice-servers | thành viên đang hoạt động | 200 `{ ice_servers, ttl_seconds, expires_at }`, `Cache-Control: no-store` (TURN credential ngắn hạn 5 phút) |
| POST /rooms/{id}/end | thành viên phòng | 200 `{ room_id, status: "ended", ended_at }` (độc lập trạng thái DataChannel) |
| POST /staff/signs/{id}/publish | expected_revision | revision mới, 409 nếu có sửa đồng thời |

Ví dụ request ghi nhận luyện tập:
```json
{"attempt_id":"c134a010-72b9-4134-88fd-67c81b713801","sign_id":"94c97545-abba-4b36-bf1a-f46811e9c1c1","lesson_id":"e49fce12-bc78-440f-ae45-410dd37e3666","lesson_revision":1,"skill":"expressive","outcome":"matched","occurred_at":"2026-12-05T08:31:00Z","assisted":false,"model_version":"pilot-01"}
```

outcome gồm matched, incorrect, insufficient_signal và skipped. Lượt thiếu tín hiệu/skip lưu hoạt động nếu cần nhưng không thưởng XP hay đổi lịch thành thạo. Giao dịch ghi attempt, lịch ôn và XP cùng lúc. Khi đồng bộ trễ, áp dụng lịch theo thời điểm sự kiện và tie-break theo attempt_id để cùng lịch sử cho cùng trạng thái. Máy chủ chuẩn hóa thời gian bất hợp lý. Với lỗi 429 và 503, client giữ hàng đợi rồi retry theo Retry-After hoặc exponential backoff. Lỗi 401 yêu cầu đăng nhập lại đúng tài khoản trước khi gửi.

Lỗi chung: `{"error":{"code":"INVALID_LANDMARK_SHAPE","message":"Dữ liệu lượt ký không hợp lệ","request_id":"..."}}` (khi `REVISION_CONFLICT` có thể kèm `state`, khi `TERMS_CHANGED` có thể kèm `terms_version`). 400 sai định dạng, 403 thiếu quyền, 404 mục không khả dụng, 413 quá cỡ, 422 sai hợp đồng model. Không đưa tọa độ, token hoặc video vào log lỗi. Chốt giới hạn số frame và bytes theo manifest trước khi mở endpoint AI.

## Quy tắc cho client và server

- Attempt trong bài yêu cầu cặp (lesson_id, lesson_revision) tồn tại và sign_id thuộc revision. Luyện từ từ điển gửi cả hai bằng null. Cặp thiếu một giá trị trả 422. Kiểm ràng buộc trước khi tính XP.
- Progress dùng vị trí bước tiếp theo, đánh số từ 0. Khi hoàn tất gửi current_position bằng số bước và status completed. Lần mở đầu khóa revision đang học, kể cả revision của pack đã tải. Cho đọc revision đã khóa qua GET /lessons/{id}?revision=… khi quyền nội dung còn hiệu lực. Trong cùng revision, upsert nguyên tử lấy vị trí xa nhất và giữ completed khi replay. Hai thiết bị bắt đầu khác revision nhận 409 kèm trạng thái server để client tải đúng bài. Sắp xếp danh sách theo updated_at và lesson_id để phân trang ổn định.
- Consent có ba purpose camera, reverse_landmarks, training_contribution. Camera dùng scope_key là installation_id, hai mục còn lại dùng account. Quyền camera của hệ điều hành/trình duyệt vẫn được kiểm ở mỗi lần capture. GET trả mặc định chưa cấp khi thiếu bản ghi. Retry cùng lựa chọn đang hiệu lực giữ nguyên timestamp. Thu hồi luôn được phép, hết hạn hoặc đổi điều khoản thì cần cấp lại trước khi xử lý.
- Tra ngược kiểm reverse_landmarks đang hiệu lực. Ngân sách mặc định 16 MiB, 12 lượt/phút/tài khoản, sai `model_version` hoặc `schema_version` trả 422 `UNSUPPORTED_MODEL`. Feedback là hành động gửi đánh giá tự nguyện riêng trên UI, kiểm chủ request và chỉ chấp nhận nhãn đã trả hoặc null. Request hết hạn trả 410 nếu còn dấu hết hạn, hoặc 404 sau khi xóa. Gửi lại lựa chọn khác cho cùng request trả 409. Feedback không cấp quyền huấn luyện.
- Studio (`POST /studio/compose`) giữ credential LLM ở backend, đặt timeout cứng khi gọi mô hình ngôn ngữ và trả HTTP 200 kèm `status: "fallback"` và `tokens` gốc khi quá thời gian hoặc thiếu cấu hình để client luôn cho sửa token thủ công mà không mất chuỗi ký hiệu của người dùng.
- Live Room Wave 4: WebSocket đổi `signaling_ticket` một lần theo phòng/tài khoản; message `{room_id, event_id, kind, negotiation_id?, payload?}` (`offer | answer | ice_candidate | leave | stream_reset`) chống trùng bằng `event_id` và bỏ SDP/ICE cũ bằng `negotiation_id`. Phụ đề qua WebRTC DataChannel dùng `{type: "subtitle", room_id, stream_id, sender_id, sequence_id, source, text, is_final, created_at}` với `sequence_id` tăng dần từ 1 theo từng `stream_id`, không đưa vé, mã mời, SDP, ICE, TURN credential hoặc nội dung phụ đề vào log/DB.
- Vai trò learner dùng chức năng cá nhân. editor tạo/sửa nháp và media; reviewer duyệt/xuất bản/thu hồi; admin có cả hai nhóm quyền. Mọi lần publish phải do người khác người sửa nháp cuối thực hiện, kể cả admin. Thay đổi asset đã công khai tạo nháp để duyệt lại. Chỉ trả poster_url từ poster chính đã duyệt còn quyền, có thể null. variants nhóm asset theo variant_label.
