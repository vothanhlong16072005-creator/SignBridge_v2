# SignBridge v2

Workspace cho nền tảng học ASL trên web và Android. Đọc [PRD](docs/00-PRD.md), [API](docs/02-API-CONTRACT.md) và [hướng dẫn cho agent](AGENTS.md).

## Kiểm tra Wave 0

Dùng Node theo .node-version. Chạy từ gốc workspace:

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm check
```

packages/shared-domain chứa schema và quy tắc học. packages/api-sdk chứa client, mock MSW và catalog pilot. packages/ml-contract và packages/landmark-core định nghĩa đầu vào và fixture kiểm thử chéo. apps/web, apps/mobile, apps/api là vùng triển khai Wave 1–2. Không cần khóa Firebase, Android SDK hoặc checkpoint để chạy bộ test hợp đồng Wave 0.

**Toolchain đích:** Node 22.23.2, pnpm 10.17.1, Python 3.11.11, JDK 17 và Android SDK 36 / Build Tools 36.0.0. Kết quả thiết bị thật được ghi riêng trong [progress log](docs/99-PROGRESS-LOG.md).
