# Dữ liệu nghiệp vụ

PostgreSQL là nguồn chính cho học tập và nội dung. Media ở object storage, DB giữ khóa asset và phiên bản. Bản đề xuất để agent triển khai migration đầu tiên:

| Bảng | Khóa và thuộc tính trọng tâm |
|---|---|
| users | id PK, auth_subject UNIQUE, display_name, locale, role learner/editor/reviewer/admin, created_at |
| signs | id PK, gloss, meaning_vi, normalized_search, topic, status draft/published/retired, revision, last_edited_by FK users |
| sign_aliases | sign_id FK, locale, normalized_alias, UNIQUE(sign_id, locale, normalized_alias) |
| media_assets | id PK, sign_id FK, kind video/poster, variant_label, is_primary, object_key, bytes, sha256, source, rights_scope, reviewer, reviewed_at, revoked_at, revoke_reason |
| lessons / lesson_revisions | lesson_id, revision, title, published_at, PK(lesson_id,revision) |
| lesson_steps | lesson_id, revision, position, sign_id, kind, FK revision, UNIQUE(lesson_id,revision,position) |
| model_versions / model_labels | version PK, manifest hash, runtime_bundle JSONB (onnx/litert), role practice/reverse/spelling, label_index, sign_id FK, UNIQUE(version,label_index) |
| attempts | user_id FK, attempt_id UUID, payload_hash, sign_id, skill, outcome, assisted, occurred_at, received_at, lesson_id nullable, lesson_revision nullable, model_version nullable, PK(user_id,attempt_id) |
| user_lesson_progress | PK(user_id,lesson_id), locked_revision, current_position, status in_progress/completed, updated_at, FK(lesson_id,locked_revision) → lesson_revisions(lesson_id,revision) |
| user_saved_signs | PK(user_id,sign_id), FK users/signs, saved_at, index(user_id,saved_at) |
| user_consents | id PK, user_id FK, purpose, scope_key, terms_version, granted_at, revoked_at nullable, expires_at, purge_at |
| packs / pack_revisions | pack_id, revision, bytes, manifest_key, sha256, manifest_snapshot JSONB, PK(pack_id,revision) |
| pack_lessons | pack_id, pack_revision, lesson_id, lesson_revision, FK tới hai revision tương ứng; một pack chính cho mỗi revision bài |
| reverse_requests | id PK, user_id FK, model_version, candidate_sign_ids, expires_at |
| reverse_feedback | request_id PK/FK, selected_sign_id nullable FK signs, submitted_at; xóa theo request |
| rooms / room_members *(dự kiến Wave 4)* | room_id PK, host_id FK users, invite_code_hash, status (`waiting`/`active`/`ended`), expires_at (TTL 30 phút); room_members PK(room_id,user_id), role (`host`/`guest`), joined_at (tối đa 2 thành viên, không lưu SDP/ICE/phụ đề) |
| review_state | user_id, sign_id, skill, ease, interval_days, repetitions, due_at, PK(user_id,sign_id,skill) |
| xp_events | user_id, attempt_id, delta, reason, UNIQUE(user_id,attempt_id,reason) |

Tra cứu tạo index trên alias chuẩn hóa và topic/status. Danh sách ôn dùng index (user_id,due_at). Từ vựng có biến thể dùng nhiều media cho một nghĩa. Nếu trùng gloss nhưng khác nghĩa, cấp sign_id khác. Nhãn model có thể chưa có mục đã duyệt. Lọc các nhãn đó trước khi trả kết quả công khai.

Ở thiết bị lưu pack theo revision, hàng đợi attempt theo tài khoản và trạng thái pending/sent/rejected. Đổi tài khoản phải tách cache tiến độ. Gói mới tải vào vùng staging, kiểm hash rồi thay manifest đang hoạt động trong một thao tác. Gián đoạn mạng vẫn dùng gói cũ.

Khi ingest attempt, khóa trạng thái ôn tương ứng, so payload_hash nếu trùng khóa, rồi ghi các bảng trong một transaction. Kiểm thử hai request đồng thời, retry sau timeout, hai thiết bị offline và lỗi ngay trước commit. Backup PostgreSQL và object manifest theo phiên bản. Diễn tập restore trước public beta.

## Ràng buộc triển khai

- attempts dùng FOREIGN KEY (lesson_id, lesson_revision) REFERENCES lesson_revisions(lesson_id, revision) MATCH FULL. Hai giá trị null biểu thị lượt luyện từ điển. Lượt trong bài kiểm thêm sign_id thuộc lesson_steps của revision trong giao dịch.
- user_lesson_progress tham chiếu users và revision bất biến, current_position ≥ 0. Service kiểm giới hạn số bước, quy ước completed và hợp nhất tiến độ trong cùng transaction theo API. Index (user_id,status,updated_at,lesson_id) phục vụ mục “Tiếp tục học”.
- Mỗi nghĩa có tối đa một poster chính đang xuất bản; mỗi biến thể có tối đa một video chính đang xuất bản. Dùng partial unique index theo sign_id hoặc (sign_id,variant_label) cho kind tương ứng. Tách metadata của nháp và bản published bằng sign_revisions(sign_id, revision, last_edited_by, status, PK(sign_id,revision)) và sign_revision_media(sign_id,revision,asset_id,variant_label,is_primary,kind). Áp unique trong phạm vi revision. Asset đã duyệt là bất biến ngoại trừ thu hồi. revoked_at áp dụng cả cho revision cũ. Server chỉ chuyển con trỏ published_revision của signs sau khi reviewer duyệt.
- user_consents ghi từng lần cấp với purpose camera / reverse_landmarks / training_contribution. scope_key theo thiết bị cho camera, account cho hai purpose còn lại. Giữ tối đa một lần cấp đang mở cho (user_id,purpose,scope_key); đóng dòng cũ khi gia hạn hoặc cấp lại. Thu hồi cập nhật revoked_at và dừng xử lý mới ngay. Quyền OS quyết định khả năng mở camera thực tế.
- Chính sách Pilot đề xuất: consent hết hiệu lực sau 12 tháng hoặc khi điều khoản đổi; lưu bằng chứng tối đa 90 ngày sau thu hồi/hết hạn rồi purge. Landmark tra ngược chỉ ở bộ nhớ trong lượt xử lý. Metadata request và feedback tối đa 30 ngày. Khi mở đóng góp, từng mẫu phải liên kết consent_id và expires_at (tối đa 30 ngày), chặn sử dụng ngay khi thu hồi và xóa trong 24 giờ. Job purge chạy định kỳ, bao gồm dữ liệu hết hạn. Đóng góp tắt đến khi kiểm thử hết hạn, xóa và xử lý bản sao lưu.
- Với media, kiểm reviewer thuộc reviewer/admin, quyền tạo/sửa nháp thuộc editor/admin. Kiểm last_edited_by cả khi sửa metadata media. Đổi role tại DB có hiệu lực ở lần xác thực quyền kế tiếp.
- Dự kiến Wave sau cho `confusable_sign_ids`: bổ sung bảng `sign_revision_confusions(sign_id, revision, related_sign_id)` khóa ngoại tới `(sign_id, revision)` và `signs(id)` kèm ràng buộc `sign_id <> related_sign_id` để chỉ trả các ký hiệu liên quan đã `published`.
- `pack_revisions.manifest_snapshot` lưu bản chụp bất biến lúc đóng gói (`sha256` trên DB phủ snapshot gốc, còn `Content-Digest` HTTP phủ manifest sau khi lọc asset bị `revoked_at`).
