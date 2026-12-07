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
