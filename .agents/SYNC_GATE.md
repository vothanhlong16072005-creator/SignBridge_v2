# Runbook tích hợp — một người ghi

A tích hợp, B xác nhận luồng client. Đọc [bảng wave](WAVE_BOARD.md) để chọn checklist. Hai agent dừng commit vào các nhánh đã bàn giao trong khi gate kiểm tra.

## G0 và worktree

Gate 0 đã qua tại `61adc42`. Hai worktree W1 đã được tạo. Chạy `git worktree list --porcelain` tại checkout chính và `git status --short --branch` tại mỗi worktree trước khi bắt đầu. Ba checkout ngang cấp. Khi đăng ký worktree cho wave mới, dùng mẫu dưới đây với tên và BASE của wave đó:

```powershell
$baseSha = git rev-parse main
git worktree add -b agent-a/wave-1 ../signbridge-agent-a-w1 $baseSha
git worktree add -b agent-b/wave-1 ../signbridge-agent-b-w1 $baseSha
git worktree list
```

A và B xác nhận HEAD bằng BASE trước khi sửa. Dùng `git worktree move` khi cần đổi chỗ. Nếu đã di chuyển bằng Explorer và Git báo `prunable`, xác minh vị trí thật rồi dùng `git worktree repair <path>` trước khi tiếp tục. Mỗi wave mới dùng tên nhánh/worktree mới với số wave tương ứng. Không xóa worktree còn thay đổi chưa bàn giao.

## Kiểm tra nhánh và tích hợp

1. Ghi BASE và hai HEAD bất biến. Với từng HEAD chạy git merge-base --is-ancestor <BASE> <HEAD> và git diff --name-status <BASE>...<HEAD>. Xem cả rename, file mới, xóa, lockfile và shared packages. Nếu vượt ownership, trả nhánh về cho chủ file xử lý. Đọc contract requests, ghi quyết định cho từng yêu cầu.
2. Từ main sạch đúng BASE tạo nhánh gate/wave-N. Merge SHA A, rồi SHA B bằng git merge --no-ff trên nhánh gate. Khi conflict, xem nguyên nhân và nhờ chủ file sửa hoặc xác nhận phương án. Nếu chưa giải được, hủy merge đang dở bằng git merge --abort, lưu trạng thái FAIL và giữ main tại BASE.
3. Trong gate, A cập nhật các package chung, fixture và schema đã thống nhất. Nếu thay đổi tương thích ảnh hưởng client, B sửa trong vùng của B và bàn giao SHA mới; chạy lại kiểm tra phạm vi và tích hợp. Lockfile tạm của từng worktree chỉ phục vụ kiểm thử cục bộ. Cập nhật lockfile chung từ các manifest đã merge bằng pnpm install --lockfile-only, sau đó chạy pnpm install --frozen-lockfile. CI chung dùng frozen lockfile. Nếu nhánh agent đã sửa manifest, chạy kiểm thử cục bộ với lockfile tạm và kiểm chứng CI chính thức sau khi gate sinh lockfile chung.
4. Chạy typecheck/test/build theo package, migration trên DB tạm, kiểm authz và idempotency. Chạy checklist G0–G4 ở [WAVE_BOARD.md](WAVE_BOARD.md) và smoke thực tế của wave. Với G1, ghi max absolute probability delta trên cùng tensor, top-1 agreement và kết quả cùng clip qua extractor; mục tiêu đề xuất delta <0,01, worker inference ≤80 ms trên máy web đã ghi cấu hình. Với G2, kiểm retry sau mất mạng, pack hỏng và S23 chạy offline. G3 kiểm Top-5 và lỗi ngoài tập. G4 kiểm reconnect, phụ đề đến sai thứ tự, rollback và quyền phát hành.
5. Nếu lỗi: ghi lệnh tái hiện, số đo, chủ sửa và điều kiện kiểm lại vào phiếu gate. Không mở wave kế tiếp đến khi gate đạt hoặc phạm vi được điều chỉnh rõ và nghiệm thu lại. Thiếu S23 ghi “chưa đo”, không dùng số giả lập làm bằng chứng thiết bị thật.
6. Khi đạt, ghi trong [progress log](../docs/99-PROGRESS-LOG.md) kết quả, phiên bản SDK/model, checksum, thiết bị, quyền học liệu, phần hoãn và quyết định mở. Cập nhật context và decision log khi cần. Commit hồ sơ gate. Kiểm main vẫn tại BASE rồi fast-forward main đến HEAD gate bằng git merge --ff-only gate/wave-N từ checkout main. Nếu main đã tiến, tích hợp lại trên main mới và lặp các kiểm tra. Lấy SHA main sau fast-forward làm BASE wave tiếp theo. Ghi SHA cuối trong phiếu bàn giao ngoài commit đó hoặc trong log của gate kế tiếp để tránh tự tham chiếu.

**Bàn giao tối thiểu từ mỗi agent:** wave, BASE/HEAD, phạm vi diff, thay đổi dependency/env, lệnh đã chạy và kết quả, fixture hay artifact thật, blocker, contract requests và cách chạy luồng chính. Không đưa token, raw frame hay landmark của học viên vào báo cáo.
