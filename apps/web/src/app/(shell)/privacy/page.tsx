import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Minh bạch dữ liệu</p>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-7 w-7 text-primary" aria-hidden="true" />
          <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
            Chính sách quyền riêng tư SignBridge
          </h1>
        </div>
        <p className="text-base leading-6 text-ink-muted">
          Thiết kế ưu tiên xử lý trên thiết bị (on-device) và tách biệt hoàn
          toàn giữa quyền sử dụng camera với dữ liệu đóng góp mô hình.
        </p>
      </header>

      <div className="space-y-4 rounded-panel border border-border bg-surface p-6 shadow-sm">
        <section className="space-y-1.5">
          <h2 className="text-lg font-semibold text-ink">
            1. Không lưu hoặc tải lên video camera thô
          </h2>
          <p className="text-sm leading-6 text-ink-muted">
            Khi bạn luyện tập ký hiệu trong bài học, khung hình camera được xử lý
            cục bộ trong trình duyệt hoặc trên điện thoại. Không có video hoặc
            ảnh khuôn mặt thô nào được gửi về máy chủ hay ghi vào nhật ký hệ thống.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-lg font-semibold text-ink">
            2. Chỉ gửi tọa độ khớp tay khi bạn chủ động đồng ý
          </h2>
          <p className="text-sm leading-6 text-ink-muted">
            Tính năng Tra ngược ký hiệu và Nhận diện đánh vần chữ cái chỉ hoạt
            động khi bạn bật đồng ý <code className="rounded bg-canvas px-1">reverse_landmarks</code>{" "}
            và chỉ truyền mảng tọa độ điểm khớp (landmarks) tạm thời để suy luận.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-lg font-semibold text-ink">
            3. Kiểm soát và thu hồi quyền bất kỳ lúc nào
          </h2>
          <p className="text-sm leading-6 text-ink-muted">
            Bạn có thể tắt từng công tắc quyền riêng tư trong trang{" "}
            <Link href="/account" className="font-semibold text-primary underline">
              Hồ sơ học viên
            </Link>{" "}
            mà vẫn tiếp tục học từ điển, bài học và ôn tập bình thường.
          </p>
        </section>
      </div>
    </div>
  );
}

