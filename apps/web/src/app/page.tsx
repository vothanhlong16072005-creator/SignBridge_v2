import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-6 px-4 py-12">
      <div className="rounded-panel border border-border bg-surface p-8 shadow-sm">
        <p className="text-sm font-medium text-primary">SignBridge Pilot</p>
        <h1 className="mt-2 text-[32px] font-semibold leading-[40px] text-ink">
          Học ngôn ngữ ký hiệu qua quan sát
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-6 text-ink-muted">
          Tự học từng nhóm ký hiệu ngắn, tra cứu từ điển rõ nét và luyện tập
          trực tiếp qua camera trên thiết bị của bạn.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/learn"
            className="inline-flex min-h-[44px] items-center justify-center rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
          >
            Bắt đầu học
          </Link>
          <Link
            href="/dictionary"
            className="inline-flex min-h-[44px] items-center justify-center rounded-input border border-border-strong bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
          >
            Mở từ điển
          </Link>
        </div>
      </div>
    </main>
  );
}

