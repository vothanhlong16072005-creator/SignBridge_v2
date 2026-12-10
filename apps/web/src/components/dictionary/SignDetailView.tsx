"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Camera,
  Info,
} from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PracticeCameraPanel } from "@/components/practice/PracticeCameraPanel";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { getSignInstruction } from "@/lib/api/rich-browser-catalog";
import { resolvePlaybackUrl } from "@/lib/media-url";

type SignDetail = z.infer<typeof contracts.signDetail>;

type DetailState =
  | { status: "loading" }
  | { status: "ready"; sign: SignDetail; isSaved: boolean }
  | { status: "error"; message: string };

const CONFUSABLE_NOTES: Record<string, string> = {
  water: "Dễ nhầm với DRINK: WATER chạm nhẹ 3 ngón (chữ W) lên cằm.",
  drink: "Dễ nhầm với WATER: DRINK mô phỏng động tác nghiêng ly uống.",
  cat: "Dễ nhầm với DOG: CAT vuốt nhẹ ria mép từ má ra ngoài.",
  dog: "Dễ nhầm với CAT: DOG vỗ đùi rồi búng nhẹ ngón tay.",
  eat: "Dễ nhầm với DRINK: EAT khum các đầu ngón tay đưa hướng về miệng.",
};

export function SignDetailView({ signId }: { signId: string }) {
  const { client, apiBaseUrl } = useApi();
  const { locale } = usePreferences();
  const isEn = locale === "en";
  const [state, setState] = useState<DetailState>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [sign, savedRes] = await Promise.all([
        client.sign(signId),
        client.savedSigns({ limit: 50 }),
      ]);
      const isSaved = savedRes.items.some((item) => item.id === sign.id);
      setState({ status: "ready", sign, isSaved });
    } catch {
      setState({
        status: "error",
        message: "Không tìm thấy ký hiệu này hoặc mục chưa được xuất bản.",
      });
    }
  }, [client, signId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleToggleSave = async () => {
    if (state.status !== "ready" || saving) return;
    setSaving(true);
    try {
      if (state.isSaved) {
        await client.unsaveSign(state.sign.id);
      } else {
        await client.saveSign(state.sign.id);
      }
      setState((prev) =>
        prev.status === "ready" ? { ...prev, isSaved: !prev.isSaved } : prev,
      );
    } finally {
      setSaving(false);
    }
  };

  if (state.status === "loading") {
    return (
      <div
        className="space-y-6"
        aria-busy="true"
        aria-label="Đang tải chi tiết ký hiệu"
      >
        <div className="aspect-video w-full animate-pulse rounded-video bg-surface" />
        <div className="h-40 animate-pulse rounded-panel bg-surface" />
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
        <Link
          href="/dictionary"
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại từ điển</span>
        </Link>
      </div>
    );
  }

  const { sign, isSaved } = state;
  const primaryVideo = sign.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );
  const confusableNote = isEn
    ? "Pay attention to handshape, palm orientation, and facial expression together."
    : CONFUSABLE_NOTES[sign.gloss.toLowerCase()] ??
      "Chú ý quan sát hình bàn tay, hướng chuyển động và nét mặt cùng lúc.";

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dictionary"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input px-2 py-1 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isEn ? "Back to Dictionary" : "Quay lại kết quả từ điển"}</span>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SignVideoPlayer
            title={isEn ? sign.gloss.toUpperCase() : sign.meaning_vi}
            gloss={sign.gloss}
            meaningVi={isEn ? undefined : sign.meaning_vi}
            videoUrl={resolvePlaybackUrl(primaryVideo, apiBaseUrl)}
            posterUrl={sign.poster_url}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-panel border border-border bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-input bg-canvas px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {sign.topic}
              </span>
              {sign.practice_available ? (
                <span className="inline-flex items-center gap-1.5 rounded-input bg-success-bg px-2.5 py-1 text-xs font-semibold text-success">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isEn ? "AI Camera Practice" : "Hỗ trợ luyện camera"}</span>
                </span>
              ) : null}
            </div>

            <h1 className="mt-3 text-[32px] font-semibold leading-[40px] text-ink">
              {sign.gloss.toUpperCase()}
            </h1>
            {!isEn ? (
              <p className="mt-1 text-xl font-medium text-ink-muted">
                Nghĩa: {sign.meaning_vi}
              </p>
            ) : (
              <p className="mt-1 text-sm font-medium text-ink-muted">
                Vietnamese: {sign.meaning_vi}
              </p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={saving}
                aria-pressed={isSaved}
                onClick={() => void handleToggleSave()}
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-input border px-4 py-2.5 text-sm font-semibold transition-colors duration-state ${
                  isSaved
                    ? "border-primary bg-success-bg text-success"
                    : "border-border-strong bg-surface text-ink hover:bg-canvas"
                }`}
              >
                {isSaved ? (
                  <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isSaved
                    ? isEn
                      ? "Saved"
                      : "Đã lưu từ"
                    : isEn
                      ? "Save Sign"
                      : "Lưu từ"}
                </span>
              </button>

              {sign.practice_available ? (
                <button
                  type="button"
                  onClick={() => setPracticeOpen((prev) => !prev)}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{isEn ? "Practice This Sign" : "Luyện từ này"}</span>
                </button>
              ) : null}
            </div>
          </section>

          {/* Context, Variants, Confusable Pairs */}
          <section className="space-y-4 rounded-panel border border-border bg-surface p-6 shadow-sm">
            <div>
              <h2 className="text-base font-semibold text-ink">
                {isEn
                  ? "How to Sign & Handshape Guide"
                  : "Nghĩa theo ngữ cảnh & hướng dẫn"}
              </h2>
              <p className="mt-1 text-sm leading-6 text-ink-muted">
                {getSignInstruction(sign.gloss, locale, sign.instructions_vi)}
              </p>
            </div>

            <div className="rounded-input border border-border bg-canvas p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-warning">
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isEn ? "Practice Tip" : "Lưu ý cặp từ dễ nhầm"}</span>
              </div>
              <p className="mt-1 text-sm leading-5 text-ink">{confusableNote}</p>
            </div>

            <div>
              <h2 className="text-base font-semibold text-ink">
                {isEn ? "Regional Variants" : "Biến thể"}
              </h2>
              {sign.variants.length === 0 ? (
                <p className="mt-1 text-sm text-ink-muted">
                  {isEn
                    ? `No regional variants recorded yet (Revision v${sign.content_revision}).`
                    : `Hiện chưa có biến thể vùng miền khác cho mục này (Phiên bản v${sign.content_revision}).`}
                </p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm text-ink-muted">
                  {sign.variants.map((variant) => (
                    <li key={variant.variant_label}>
                      • {variant.variant_label} ({variant.media_ids.length}{" "}
                      {isEn ? "clips" : "tư liệu"})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {practiceOpen ? (
        <section
          aria-label="Khu vực luyện từ từ điển"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <PracticeCameraPanel
            signId={sign.id}
            targetGloss={sign.gloss}
            targetMeaningVi={sign.meaning_vi}
            lessonId={null}
            lessonRevision={null}
            onContinueWithoutCamera={() => setPracticeOpen(false)}
          />
        </section>
      ) : null}
    </div>
  );
}
