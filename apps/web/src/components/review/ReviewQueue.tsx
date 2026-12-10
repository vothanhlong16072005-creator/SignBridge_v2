"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Eye, Hand, Layers, List, RefreshCw, RotateCw } from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PageBanner } from "@/components/ui/PageBanner";
import { AlphabetCardsIcon } from "@/components/ui/SignBridgeIcons";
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
  const { locale, t } = usePreferences();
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
        message:
          locale === "en"
            ? "Could not load your review queue."
            : "Không thể tải danh sách ôn tập. Vui lòng thử lại.",
      });
    }
  }, [client, locale]);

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
          ? locale === "en"
            ? "Recorded review success and updated SM-2 schedule."
            : "Đã ghi nhận lượt ôn thành công và cập nhật lịch SM-2."
          : locale === "en"
            ? "Scheduled earlier review for this sign."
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
        <div className="h-36 animate-pulse rounded-panel bg-sky-200/40 dark:bg-sky-950/60" />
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
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{locale === "en" ? "Retry" : "Thử lại"}</span>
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
        className="rounded-panel border border-border bg-surface p-6 shadow-card"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2
              id={`review-${kind}-heading`}
              className="text-[22px] font-bold leading-[30px] text-ink"
            >
              {title}
            </h2>
          </div>
          <span className="rounded-full bg-canvas px-3 py-1 text-xs font-bold text-ink">
            {items.length} {t.review.dueBadge}
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>

        {items.length === 0 ? (
          <div className="mt-4 rounded-input border border-border bg-canvas p-4 text-sm text-ink-muted">
            {locale === "en"
              ? `No signs due right now for ${kind} practice.`
              : `Không có từ nào đến hạn cho kỹ năng ${kind === "receptive" ? "Hiểu" : "Tự ký"}.`}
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
                    <p className="text-lg font-bold text-ink">
                      {sign ? sign.gloss.toUpperCase() : item.sign_id}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {locale === "en" ? "Meaning" : "Nghĩa"}: {sign?.meaning_vi ?? "—"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/dictionary/${item.sign_id}`}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-border-strong px-4 py-2 text-xs font-bold text-ink hover:bg-canvas"
                    >
                      {locale === "en" ? "Watch Sign" : "Xem mẫu"}
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(item, "incorrect")}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-border-strong bg-surface px-4 py-2 text-xs font-bold text-ink hover:bg-canvas"
                    >
                      {t.review.hardBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(item, "matched")}
                      className="inline-flex min-h-[44px] items-center rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
                    >
                      {locale === "en" ? "Đã nhớ" : "Đã nhớ"}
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
      <PageBanner
        kicker={t.review.kicker}
        title={t.review.title}
        subtitle={t.review.subtitle}
        icon={<AlphabetCardsIcon className="h-5 w-5" />}
        action={
          <div
            role="group"
            aria-label="Chế độ hiển thị ôn tập"
            className="inline-flex rounded-full border border-black/15 bg-surface/90 p-1 shadow-sm"
          >
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === "list"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#0F172A] hover:bg-canvas"
              }`}
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>{t.review.listMode}</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "flashcard"}
              onClick={() => setViewMode("flashcard")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === "flashcard"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#0F172A] hover:bg-canvas"
              }`}
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span>{t.review.flashcardMode}</span>
            </button>
          </div>
        }
      />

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
          className="rounded-panel border border-border bg-surface p-6 shadow-card"
        >
          {!activeCard ? (
            <div className="rounded-input border border-border bg-canvas p-6 text-center text-sm text-ink-muted">
              {locale === "en"
                ? "No flashcards due right now."
                : "Không có thẻ Flashcard nào đến hạn lúc này."}
            </div>
          ) : (() => {
            const sign = state.signsById[activeCard.sign_id];
            const cardKey = `${activeCard.sign_id}-${activeCard.skill}`;
            const busy = submittingKey === cardKey;
            return (
              <div className="mx-auto max-w-xl space-y-5">
                <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                  <span>
                    {(cardIndex % dueItems.length) + 1} / {dueItems.length} ·{" "}
                    {activeCard.skill === "receptive" ? "Receptive" : "Expressive"}
                  </span>
                  <span>Space: Flip · ← Review Again · → Got It</span>
                </div>

                {/* 3D Animated Flashcard */}
                <div className="sb-flip-perspective">
                  {!isFlipped ? (
                    <motion.div
                      key="front"
                      initial={{ rotateY: -75, opacity: 0 }}
                      animate={{ rotateY: 0, opacity: 1 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="rounded-panel border-2 border-border-strong bg-canvas p-8 text-center shadow-sm"
                    >
                      <p className="text-xs font-bold uppercase tracking-wider text-primary">
                        Mặt trước — Nghĩa tiếng Việt
                      </p>
                      <p className="mt-3 text-[30px] font-bold leading-[38px] text-ink">
                        {sign?.meaning_vi ?? activeCard.sign_id}
                      </p>
                      <p className="mt-2 text-sm text-ink-muted">
                        Hãy hình dung hoặc tự thực hiện ký hiệu, sau đó bấm lật thẻ.
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="back"
                      initial={{ rotateY: 75, opacity: 0 }}
                      animate={{ rotateY: 0, opacity: 1 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="rounded-panel border-2 border-primary/50 bg-canvas p-8 text-center shadow-sm"
                    >
                      <p className="text-xs font-bold uppercase tracking-wider text-primary">
                        Mặt sau — ASL Gloss
                      </p>
                      <p className="mt-2 text-[34px] font-bold leading-[42px] text-ink">
                        {sign ? sign.gloss.toUpperCase() : activeCard.sign_id}
                      </p>
                      <p className="mt-1 text-base text-ink-muted">
                        {sign?.meaning_vi ?? "—"} · {sign?.topic ?? "—"}
                      </p>
                      <div className="pt-4">
                        <Link
                          href={`/dictionary/${activeCard.sign_id}`}
                          className="inline-flex min-h-[40px] items-center rounded-full border border-border-strong bg-surface px-4 py-1.5 text-xs font-bold text-ink hover:bg-canvas"
                        >
                          {locale === "en" ? "Watch Video Demo" : "Xem video & hướng dẫn"}
                        </Link>
                      </div>
                    </motion.div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setIsFlipped((prev) => !prev)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border-strong bg-surface px-5 py-2 text-sm font-bold text-ink hover:bg-canvas"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                    <span>{isFlipped ? t.review.unflipBtn : t.review.flipBtn}</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(activeCard, "incorrect")}
                      className="inline-flex min-h-[48px] items-center rounded-full border border-border-strong bg-surface px-5 py-2 text-sm font-bold text-ink hover:bg-canvas"
                    >
                      {t.review.hardBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewOutcome(activeCard, "matched")}
                      className="inline-flex min-h-[48px] items-center rounded-full bg-primary px-6 py-2 text-sm font-bold text-primary-foreground hover:bg-primary-hover"
                    >
                      {t.review.easyBtn}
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
            locale === "en" ? "Receptive Recognition" : "Hiểu (Receptive)",
            locale === "en"
              ? "Watch the ASL sign video and recall its meaning."
              : "Xem ký hiệu và nhận diện đúng nghĩa tiếng Việt.",
            state.receptive,
            "receptive",
          )}
          {renderSection(
            locale === "en" ? "Expressive Production" : "Tự ký (Expressive)",
            locale === "en"
              ? "See the word and perform the ASL gesture accurately."
              : "Nhớ nghĩa tiếng Việt và tự thực hiện lại ký hiệu.",
            state.expressive,
            "expressive",
          )}
        </div>
      )}
    </div>
  );
}
