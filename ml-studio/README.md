# ML studio

`asl-practice-baseline-1` là baseline nearest-centroid có thể tái tạo. Keras chạy mô hình tham chiếu, còn ONNX và LiteRT dùng cùng trọng số đã fit. Dữ liệu huấn luyện gồm 32 chuỗi landmark tổng hợp cho mỗi nhãn trong label map Wave 0. Phạm vi sử dụng là kiểm tra tích hợp runtime. Đánh giá nhận diện ASL, camera thật và độ trễ thiết bị thuộc Sync Gate.

## Tạo lại và kiểm chứng

Chạy các lệnh sau từ root với Python 3.11. Các artifact đang bàn giao đã được kiểm trên Windows x64.

```powershell
python -m venv ml-studio/.venv
& ml-studio/.venv/Scripts/Activate.ps1
python -m pip install -r ml-studio/requirements.txt
python ml-studio/export_model.py
python ml-studio/evaluate_parity.py
pytest ml-studio/tests
pnpm --filter '@signbridge/landmark-core...' build
node ml-studio/verify_web_fixture.mjs
```

Bốn mẫu golden bao gồm lấy mẫu theo hai đầu, unmirror trục x, zero-padding và điền trục thiếu. Keras, ONNX Runtime và LiteRT đồng thuận top-1 ở cả bốn mẫu. Sai lệch xác suất tuyệt đối lớn nhất là `6.56e-7` trên cùng tensor và trên tensor dựng lại từ landmark tổng hợp. `landmark-core` trả đúng các tensor golden cho cả hai manifest.

## Bàn giao cho Agent B

File [golden_fixtures.json](artifacts/golden_fixtures.json) có landmark tổng hợp dạng thưa, tensor float32 đã làm phẳng và top-5 tham chiếu. Mỗi frame dạng thưa có các cặp `[index, [x, y, z]]`. Worker dựng frame 543 điểm, điền `null` ở điểm thiếu và chuyển trục `null` thành `NaN` trước khi gọi `preprocessLandmarks`. ONNX nhận tensor `landmarks` dạng `[1, 6, 6, 3]`, rồi trả `probabilities` dạng `[1, 10]` theo đúng thứ tự label map.

Chạy `python ml-studio/serve_artifacts.py` để phục vụ bundle trên loopback cho client web. Trình duyệt phân giải URI tương đối dựa trên URL manifest.

- ONNX manifest tại [manifest-onnx.json](http://127.0.0.1:8765/asl-practice-baseline-1/manifest-onnx.json). SHA-256 model `ef297d08176f9e67d54e373be50c1cd5c9571256a8a37b9632bacc6f1948005d`.
- LiteRT manifest tại [manifest-litert.json](http://127.0.0.1:8765/asl-practice-baseline-1/manifest-litert.json). SHA-256 model `be7a964cf4ccae60029e87d0cef0e7463f2ecbc86acec13f94bcc6b503318044`.

Để xác minh bundle trong worktree, chạy `python ml-studio/bundle.py ml-studio/artifacts/asl-practice-baseline-1`. Để tải và xác minh bundle qua HTTP cục bộ, chạy lệnh sau. Hai checksum truyền vào theo thứ tự manifest ONNX rồi LiteRT.

```powershell
python ml-studio/bundle.py "$env:TEMP/signbridge-baseline-1" `
  --uri http://127.0.0.1:8765/asl-practice-baseline-1/ `
  --manifest-sha256 218894c591c33b61ebf41cc69381066b3a4c19cf381b72fb7412ed49fc64ca8c a57b0b889c99f91fd93babd10ec17e963541b1e63716243b15f56415a474adf8
```

## Baseline Pilot trên dữ liệu người ký thật

`asl-practice-popsign-1` học từ [ISLR Rerun Set phiên bản 5](https://www.kaggle.com/datasets/sohier/461054610546105), bản landmark công khai CC0 của cuộc thi Google/Kaggle. Ghi công nhóm tác giả và người đóng góp của [PopSign ASL v1.0, CC BY 4.0](https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/). Lệnh tải xác minh SHA-256 của chỉ mục và chỉ lấy các mục Parquet cần cho Pilot từ archive.

Bốn người ký nhóm Public tách thành hai người chỉnh ngưỡng và hai người test bằng một thứ tự băm cố định. Tập test giữ riêng thêm một người từ nhóm Private có tín hiệu chủ yếu ở tay trái, chọn theo thứ tự băm giữa những người đủ điều kiện. Năm người còn lại của nhóm Private dùng để huấn luyện. Các nhãn âm gồm dấu ASL ngoài 10 nhãn Pilot, trong đó có một nhóm dấu chưa dùng khi huấn luyện. Nguồn dùng gloss `food` cho họ dấu `food/eat`. Báo cáo ánh xạ này sang `eat` trong Pilot và dùng kết quả ở mức họ dấu. Phân biệt động từ một nhịp và danh từ lặp nhịp cần dữ liệu có nhãn riêng. [Quy ước EAT/FOOD của Boston University](https://open.bu.edu/server/api/core/bitstreams/44bad723-5f86-41a3-8229-b759c6856781/content#page=88)

```powershell
python -m pip install -r ml-studio/requirements-popsign.txt
python ml-studio/popsign_data.py
python ml-studio/train_pilot.py --cached-only --directory ml-studio/.popsign-cache/rebuild
python ml-studio/evaluate_parity.py --directory ml-studio/.popsign-cache/rebuild
node ml-studio/verify_web_fixture.mjs ml-studio/.popsign-cache/rebuild
```

File `benchmark.json` ghi mẫu số, F1 theo nhãn, false accept, số lượt thiếu tín hiệu và nhóm chuyển động/tay có tín hiệu. Phân loại tay dựa vào độ phủ landmarks trong lượt ký. PopSign Rerun phân phối landmarks, nên báo cáo dùng chuyển động quan sát được và không gán nhãn ánh sáng hoặc hướng camera cho từng clip. Các fixture parity dùng điểm tổng hợp để kiểm preprocessing và runtime mà không cần phân phối lại landmark của người ký.

Bundle hiện tại có phạm vi `runtime_parity_only`. Tập test gồm 717 lượt từ ba người ký, với macro-F1 0,8189 trên 525 lượt dương và 5 false accept trên 192 lượt âm (2,60%). Báo cáo giữ ngưỡng đã chọn bằng tập chỉnh ngưỡng và số liệu riêng cho từng nhãn.
Bundle `asl-practice-popsign-1` ở phạm vi `runtime_parity_only`. Macro-F1 đạt 0,8189 (mục tiêu 0,85), false accept 2,60% (5/192), parity top-1 đạt 100% trên 4 golden fixture ở Keras, ONNX Runtime, LiteRT và ONNX Web. Hoãn tinh chỉnh đến khi có dữ liệu Pilot thực tế từ người ký mới.
