"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle } from "lucide-react";

const FAQ_ITEMS = [
  {
    id: "camera-not-working",
    question: "Camera không bật được hoặc báo từ chối quyền?",
    answer:
      "Hãy kiểm tra biểu tượng ổ khóa trên thanh địa chỉ trình duyệt và cho phép quyền Camera. Bạn vẫn có thể học nghĩa, xem video mẫu và bấm “Tiếp tục học không cần camera” bất kỳ lúc nào.",
  },
  {
    id: "reverse-search-consent",
    question: "Tra ngược ký hiệu bằng camera có gửi video của tôi lên máy chủ không?",
    answer:
      "Không. Hệ thống chỉ trích xuất tọa độ xương tay/cơ thể (landmarks) ngay trên thiết bị nếu bạn đã bật quyền Tra ngược trong trang Hồ sơ. Video thô không bao giờ được lưu hoặc tải lên.",
  },
  {
    id: "sm2-flashcard",
    question: "Lịch ôn tập SM-2 và thẻ Flashcard hoạt động thế nào?",
    answer:
      "Trang Ôn tập (/review) tách riêng kỹ năng Hiểu ký hiệu và Tự ký. Bạn có thể chuyển sang chế độ Thẻ Flashcard và dùng phím Space để lật thẻ, mũi tên trái/phải để đánh dấu Cần ôn lại hoặc Đã thuộc.",
  },
  {
    id: "offline-mobile",
    question: "Ứng dụng di động có học khi mất mạng được không?",
    answer:
      "Có. Trên ứng dụng Android/Expo, hãy vào tab Cá nhân để tải gói học offline. Toàn bộ video và dữ liệu bài học được kiểm tra SHA-256 trước khi kích hoạt, và điểm XP sẽ tự đồng bộ khi có mạng lại.",
  },
] as const;

export default function HelpPage() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Trợ giúp học viên</p>
        <div className="flex items-center gap-2">
          <HelpCircle className="h-7 w-7 text-primary" aria-hidden="true" />
          <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
            Hướng dẫn sử dụng &amp; FAQ
          </h1>
        </div>
        <p className="text-base leading-6 text-ink-muted">
          Giải đáp nhanh các thắc mắc về camera, nhận diện ký hiệu AI, thẻ ôn
          tập và chế độ ngoại tuyến.
        </p>
      </header>

      <section
        aria-label="Câu hỏi thường gặp"
        className="divide-y divide-border rounded-panel border border-border bg-surface shadow-sm"
      >
        {FAQ_ITEMS.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div key={item.id} className="p-5">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                onClick={() => setOpenId(isOpen ? "" : item.id)}
                className="flex min-h-[44px] w-full items-center justify-between gap-4 text-left text-base font-semibold text-ink"
              >
                <span>{item.question}</span>
                {isOpen ? (
                  <ChevronUp className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                )}
              </button>
              {isOpen ? (
                <p
                  id={`faq-panel-${item.id}`}
                  className="mt-2 text-sm leading-6 text-ink-muted"
                >
                  {item.answer}
                </p>
              ) : null}
            </div>
          );
        })}
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/account"
          className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
        >
          Quay lại Hồ sơ &amp; Quyền riêng tư
        </Link>
        <Link
          href="/privacy"
          className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          Xem Chính sách quyền riêng tư
        </Link>
      </div>
    </div>
  );
}

