# SignBridge v2 — Nguồn gốc Học liệu Video (Media Provenance)

## 1. Bộ 51 video nhập từ SignBridge v1 (`2SignBridgeApp`)
- **Đường dẫn nguồn gốc:** `../2SignBridgeApp/assets/extracted_videos/` (trích từ `WLASL_v0.3.json`).
- **Quyền sử dụng (`rights_scope`):** `academic_research_local` (phục vụ học thuật / chạy local & đồ án; **không** tự động gắn quyền phân phối thương mại công khai, và thư mục `apps/api/storage/` được `.gitignore` để không đẩy nhị phân `.mp4` lên GitHub).
- **Trạng thái duyệt nội bộ (`catalog:seed`):** tự động tính `sha256` & `bytes`, gán `source: "WLASL_v0.3"`, `reviewer: Pilot Reviewer` (`ab100000-0000-4000-8000-000000000004`) và gắn vào revision đang `published` của từng ký hiệu tương ứng.

### Danh sách 30 video từ vựng có sẵn (`extracted_videos/*.mp4`)
- **Chào hỏi:** `hello`, `goodbye`, `please`, `thankyou`, `sorry`, `yes`, `no`
- **Cơ bản:** `help`, `want`, `need`, `understand`, `like`
- **Đời sống:** `eat`, `drink`, `sleep`, `work`, `school`, `home`
- **Gia đình:** `mother`, `father`, `baby`, `friend`
- **Số đếm & Màu sắc:** `one`, `two`, `three`, `five`, `ten`, `blue`, `red`, `green`

### Danh sách 21 video chữ cái có sẵn (`extracted_videos/asl_*.mp4`)
- Đã có: `a`, `b`, `d`, `e`, `f`, `g`, `h`, `i`, `j`, `k`, `m`, `n`, `o`, `p`, `q`, `r`, `s`, `t`, `u`, `v`, `w`

### Danh sách mục từ chưa có clip `.mp4` (cần quay / bổ sung qua CMS `/staff`)
- **Chữ cái (5 chữ):** `c`, `l`, `x`, `y`, `z`
- **Từ vựng Pilot / bổ sung (10 từ):** `apple`, `bird`, `book`, `cat`, `dog`, `fish`, `milk`, `water`, `morning`, `tomorrow`

