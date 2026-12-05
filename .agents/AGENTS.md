# Hướng dẫn làm việc trong SignBridge v2

Đọc [context](memory/ACTIVE_CONTEXT.md) và mục tài liệu liên quan trong [README](../README.md). Các tài liệu mô tả hệ thống đích. Kiểm tra cây mã và bằng chứng trong progress log để biết phần đã chạy được.

## Chọn skill trong .agents/skills

- Phân tích caller, schema và ranh giới tin cậy trước khi sửa chức năng có sẵn bằng ecc-research-first. Dùng clean-architecture-modular khi tách giao diện, nghiệp vụ và hạ tầng.
- Với TypeScript dùng ts-strict-engineering. Với chẩn đoán lỗi dùng agent-harness-best-practices.
- Khi thiết kế màn hình dùng ui-ux-pro-max và impeccable-design, với Android dùng thêm mobile-ui-animation. Khi đã có màn hình hoặc ảnh chụp, dùng unslop-anything để rà thao tác quay lại, trạng thái lỗi, tính dễ tiếp cận và bố cục thực tế. Style guide v2 quyết định màu và các quy ước sản phẩm.
- Dùng persistent-memory khi bàn giao, token-optimizer-caveman để báo cáo ngắn gọn. Các skill là bộ công cụ cho công việc phù hợp.

## Hoàn thành một thay đổi

Ghi luồng người dùng, trạng thái lỗi và tiêu chí chấp nhận trước khi viết. Với hành vi mới, thêm test thể hiện hành vi mong muốn rồi xác minh qua entry point thật. Camera cần kết quả trên thiết bị, mock chỉ dùng trong test. Ghi trong progress log lệnh đã chạy, kết quả, thiết bị và phần còn mở. Quyết định dài hạn ghi vào [.agents/memory/DECISION_LOG.md](memory/DECISION_LOG.md).

## Vận hành hai agent song song

Đọc [bảng wave](WAVE_BOARD.md) để biết mốc đang mở, sau đó đọc [nhiệm vụ A](AGENT_A.md) hoặc [nhiệm vụ B](AGENT_B.md). A kiêm người tích hợp tại [Sync Gate](SYNC_GATE.md). Khi cả hai đang phát triển, mỗi agent dùng một worktree và một nhánh riêng từ cùng commit đã qua gate. Chỉ Wave 0 và Sync Gate chạy tuần tự.

| Đường dẫn | Người ghi trong wave |
|---|---|
| apps/api/**, apps/ai-service/**, ml-studio/**, infra/** | A |
| apps/web/**, apps/mobile/** | B |
| packages/{shared-domain,api-sdk,ml-contract,landmark-core}/** | Đóng băng. A cập nhật ở gate sau khi xem tác động phía B |
| .agents/plans/WAVE_1_AGENT_A.md | A, chỉ cập nhật checklist và bằng chứng của mình |
| .agents/plans/WAVE_1_AGENT_B.md | B, chỉ cập nhật checklist và bằng chứng của mình |
| File gốc, docs/**, phần còn lại của .agents/**, .github/** và mọi đường dẫn còn lại | A trong Wave 0 hoặc tại gate |

Hai bên được đọc toàn repo. Test, migration, fixture ứng dụng và .env.example đặt dưới vùng của người sở hữu. Chỉ commit manifest dependency của app mình. Trong wave dùng lockfile đã khóa; khi cần dependency mới, ghi tên, phiên bản và lý do vào bàn giao. Sau khi thêm dependency, có thể chạy pnpm install --no-frozen-lockfile trong worktree riêng để kiểm thử. Lockfile phát sinh chỉ dùng cục bộ. Stage theo đường dẫn sở hữu, để A sinh lockfile chính tại gate từ các manifest đã hợp nhất. Tránh git add -A và format toàn repo.

**Thay đổi hợp đồng.** Ghi yêu cầu vào apps/api/.contract-requests.md (A) hoặc apps/web/.contract-requests.md (B), gồm tình huống tái hiện, payload hiện tại, thay đổi đề nghị, tương thích và test cần thêm. Ghi rõ phần bị chặn; tiếp tục các việc độc lập. Chỉ triển khai dựa trên hợp đồng mới sau khi gate công bố SHA chung. Tách fixture mô phỏng khỏi chế độ chạy thật.

**Trước mỗi commit.** Kiểm tra git status --short, git diff --name-status và git diff --cached --name-status. Trước bàn giao so git diff --name-status <BASE>...HEAD với bảng sở hữu, kể cả hai đầu của file đổi tên. Ghi lệnh test, exit code, lỗi còn mở và SHA trong bàn giao của từng agent. A mới cập nhật tài liệu tiến độ chung khi gate kết thúc.
