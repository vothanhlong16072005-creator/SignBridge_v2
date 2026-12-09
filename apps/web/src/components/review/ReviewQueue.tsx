"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, Hand, Layers, List, RefreshCw, RotateCw } from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { createUuidV4 } from "@/lib/utils/uuid";

type ReviewItem = z.infer<typeof contracts.review>;
type SignSummary = z.infer<typeof contracts.signSummary>;

type ReviewState =
  | { status: "loading" }
  | {
      status: "ready";
      receptive: ReviewItem[];
      expressive: ReviewItem[];
      signsById: Record<string, SignSummary>;
    }
  | { status: "error"; message: string };

export function ReviewQueue() {
  const { client } = useApi();
  const [state, setState] = useState<ReviewState>({ status: "loading" });
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "flashcard">("list");
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  const loadReviews = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [reviewsRes, signsRes] = await Promise.all([
        client.reviews({ limit: 50 }),
        client.signs({ limit: 50 }),
      ]);
      const signsById: Record<string, SignSummary> = {};
      for (const s of signsRes.items) {
        signsById[s.id] = s;
      }
      setState({
        status: "ready",
        receptive: reviewsRes.items.filter((r) => r.skill === "receptive"),
        expressive: reviewsRes.items.filter((r) => r.skill === "expressive"),
        signsById,
      });
      setCardIndex(0);
      setIsFlipped(false);
    } catch {
      setState({
        status: "error",
        message: "Không thể tải danh sách ôn tập. Vui lòng thử lại.",
      });
    }
  }, [client]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleReviewOutcome = async (
    item: ReviewItem,
    outcome: "matched" | "incorrect",
  ) => {
    if (submittingKey) return;
    const key = `${item.sign_id}-${item.skill}`;
    setSubmittingKey(key);
    setFeedback(null);
    try {
      await client.attempt({
        attempt_id: createUuidV4(),
        sign_id: item.sign_id,
        lesson_id: null,
        lesson_revision: null,
        skill: item.skill,
        outcome,
        occurred_at: new Date().toISOString(),
        assisted: false,
      });
      setFeedback(
        outcome === "matched"
          ? "Đã ghi nhận lượt ôn thành công và cập nhật lịch SM-2."
          : "Đã ghi nhận cần ôn lại sớm hơn.",
      );
      await loadReviews();
    } finally {
      setSubmittingKey(null);
    }
  };

  const dueItems =
    state.status === "ready" ? [...state.receptive, ...state.expressive] : [];
  const activeCard =
    dueItems.length > 0 ? dueItems[cardIndex % dueItems.length] : undefined;

  useEffect(() => {
    if (viewMode !== "flashcard" || !activeCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A")
      ) {
        return;
      }
      if (event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        void handleReviewOutcome(activeCard, "incorrect");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        void handleReviewOutcome(activeCard, "matched");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải ôn tập">
        <div className="h-44 animate-pulse rounded-panel bg-surface" />
        <div className="h-44 animate-pulse rounded-panel bg-surface" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-error/30 bg-error-bg p-6"
      >
        <p className="text-base font-semibold text-error">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadReviews()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const renderSection = (
    title: string,
    description: string,
    items: ReviewItem[],
    kind: "receptive" | "expressive",
  ) => {
    const Icon = kind === "receptive" ? Eye : Hand;
    return (
      <section
        aria-labelledby={`review-${kind}-heading`}
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2
              id={`review-${kind}-heading`}
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              {title}
            </h2>
          </div>
          <span className="rounded-input bg-canvas px-3 py-1 text-sm font-semibold text-ink">
            {items.length} từ đến hạn
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>

        {items.length === 0 ? (
          <div className="mt-4 rounded-input border border-border bg-canvas p-4 text-sm text-ink-muted">
            Không có từ nào đến hạn cho kỹ năng{" "}
            {kind === "receptive" ? "Hiểu" : "Tự ký"}.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {items.map((item) => {
              const sign = state.signsById[item.sign_id];
              const key = `${item.sign_id}-${item.skill}`;
              const busy = submittingKey === key;

              return (
                <li
                  key={key}
                  className="flex flex-col justify-between gap-4 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-lg font-semibold text-ink">
                      {sign ? sign.gloss.toUpperCase() : item.sign_id}
                    </p>
                    <p className="text-sm text-ink-muted">
                      Nghĩa: {sign?.meaning_vi ?? "—"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/dictionary/${item.sign_id}`}
                      className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      Xem mẫu
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(item, "incorrect")}
                      className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      Cần ôn lại
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(item, "matched")}
                      className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      Đã nhớ
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <p className="text-sm font-medium text-primary">Ôn tập ngắt quãng</p>
          <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
            Hàng đợi ôn tập
          </h1>
          <p className="text-base leading-6 text-ink-muted">
            Tách riêng hai kỹ năng Hiểu ký hiệu và Tự ký theo lịch SM-2 để ghi nhớ
            bền vững.
          </p>
        </div>

        <div
          role="group"
          aria-label="Chế độ hiển thị ôn tập"
          className="inline-flex rounded-input border border-border bg-surface p-1"
        >
          <button
            type="button"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-input px-3 py-1.5 text-sm font-semibold transition-colors ${
              viewMode === "list"
                ? "bg-primary text-primary-foreground"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <List className="h-4 w-4" aria-hidden="true" />
            <span>Danh sách ôn tập</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "flashcard"}
            onClick={() => setViewMode("flashcard")}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-input px-3 py-1.5 text-sm font-semibold transition-colors ${
              viewMode === "flashcard"
                ? "bg-primary text-primary-foreground"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>Thẻ Flashcard</span>
          </button>
        </div>
      </header>

      {feedback ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-input border border-success/30 bg-success-bg px-4 py-3 text-sm font-medium text-success"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      ) : null}

      {viewMode === "flashcard" ? (
        <section
          aria-label="Ôn tập bằng thẻ Flashcard"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          {!activeCard ? (
            <div className="rounded-input border border-border bg-canvas p-6 text-center text-sm text-ink-muted">
              Không có thẻ Flashcard nào đến hạn lúc này.
            </div>
          ) : (() => {
            const sign = state.signsById[activeCard.sign_id];
            const cardKey = `${activeCard.sign_id}-${activeCard.skill}`;
            const busy = submittingKey === cardKey;
            return (
              <div className="mx-auto max-w-xl space-y-5">
                <div className="flex items-center justify-between text-sm text-ink-muted">
                  <span>
                    Thẻ {(cardIndex % dueItems.length) + 1} / {dueItems.length} ·{" "}
                    {activeCard.skill === "receptive" ? "Hiểu ký hiệu" : "Tự ký"}
                  </span>
                  <span>Phím tắt: Space lật thẻ · ← Ôn lại · → Đã thuộc</span>
                </div>

                <div className="rounded-panel border-2 border-border-strong bg-canvas p-8 text-center">
                  {!isFlipped ? (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                        Mặt trước — Nghĩa tiếng Việt
                      </p>
                      <p className="text-[28px] font-semibold leading-[36px] text-ink">
                        {sign?.meaning_vi ?? activeCard.sign_id}
                      </p>
                      <p className="text-sm text-ink-muted">
                        Hãy hình dung hoặc tự thực hiện ký hiệu, sau đó bấm lật thẻ.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                        Mặt sau — Ký hiệu ASL
                      </p>
                      <p className="text-[32px] font-bold leading-[40px] text-ink">
                        {sign ? sign.gloss.toUpperCase() : activeCard.sign_id}
                      </p>
                      <p className="text-base text-ink-muted">
                        Nghĩa: {sign?.meaning_vi ?? "—"} · Chủ đề: {sign?.topic ?? "—"}
                      </p>
                      <div className="pt-2">
                        <Link
                          href={`/dictionary/${activeCard.sign_id}`}
                          className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-canvas"
                        >
                          Xem video &amp; hướng dẫn
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setIsFlipped((prev) => !prev)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                    <span>{isFlipped ? "Úp thẻ lại" : "Lật thẻ"}</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(activeCard, "incorrect")}
                      className="inline-flex min-h-[48px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      Cần ôn lại
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(activeCard, "matched")}
                      className="inline-flex min-h-[48px] items-center rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      Đã thuộc
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {renderSection(
            "Hiểu (Receptive)",
            "Xem ký hiệu và nhận diện đúng nghĩa tiếng Việt.",
            state.receptive,
            "receptive",
          )}
          {renderSection(
            "Tự ký (Expressive)",
            "Nhớ nghĩa tiếng Việt và tự thực hiện lại ký hiệu.",
            state.expressive,
            "expressive",
          )}
        </div>
      )}
    </div>
  );
}

