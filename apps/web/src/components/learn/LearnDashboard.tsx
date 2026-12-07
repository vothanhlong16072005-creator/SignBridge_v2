"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Clock,
  PlayCircle,
  RefreshCw,
} from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";

type Lesson = z.infer<typeof contracts.lesson>;
type Progress = z.infer<typeof contracts.progress>;
type Review = z.infer<typeof contracts.review>;
type SignSummary = z.infer<typeof contracts.signSummary>;

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      lessons: Lesson[];
      inProgress: Progress[];
      allProgress: Progress[];
      reviews: Review[];
      signsById: Record<string, SignSummary>;
    }
  | { status: "error"; message: string };

export function LearnDashboard() {
  const { client } = useApi();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  const loadData = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [lessonsRes, inProgressRes, allProgressRes, reviewsRes, signsRes] =
        await Promise.all([
          client.lessons(),
          client.progress({ status: "in_progress" }),
          client.progress(),
          client.reviews(),
          client.signs({ limit: 50 }),
        ]);

      const signsById: Record<string, SignSummary> = {};
      for (const sign of signsRes.items) {
        signsById[sign.id] = sign;
      }

      setState({
        status: "ready",
        lessons: lessonsRes.items,
        inProgress: inProgressRes.items,
        allProgress: allProgressRes.items,
        reviews: reviewsRes.items,
        signsById,
      });
    } catch {
      setState({
        status: "error",
        message: "Không thể tải dữ liệu học tập. Vui lòng thử lại.",
      });
    }
  }, [client]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải trang học">
        <div className="h-44 animate-pulse rounded-panel border border-border bg-surface" />
        <div className="grid gap-6 md:grid-cols-2">
          <div className="h-48 animate-pulse rounded-panel border border-border bg-surface" />
          <div className="h-48 animate-pulse rounded-panel border border-border bg-surface" />
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-error/30 bg-error-bg p-6 text-ink"
      >
        <h1 className="text-[24px] font-semibold leading-[32px] text-error">
          Không tải được trang Học
        </h1>
        <p className="mt-2 text-base text-ink">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const activeProgress = state.inProgress[0] ?? null;
  const featuredLesson =
    (activeProgress
      ? state.lessons.find((l) => l.lesson_id === activeProgress.lesson_id)
      : null) ??
    state.lessons[0] ??
    null;

  const progressByLessonId = new Map(
    state.allProgress.map((p) => [p.lesson_id, p]),
  );

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium text-primary">Lộ trình Pilot</p>
        <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
          Học hôm nay
        </h1>
        <p className="text-base leading-6 text-ink-muted">
          Quan sát video rõ nét, tự kiểm tra trí nhớ và luyện ký hiệu theo tốc
          độ của bạn.
        </p>
      </header>

      {/* Featured In-Progress / Primary Lesson */}
      {featuredLesson ? (
        <section
          aria-labelledby="featured-lesson-heading"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-input bg-canvas px-3 py-1 text-sm font-medium text-primary">
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                <span>
                  {activeProgress ? "Bài đang học dở" : "Bài học đề xuất"}
                </span>
              </div>
              <h2
                id="featured-lesson-heading"
                className="text-[24px] font-semibold leading-[32px] text-ink"
              >
                {featuredLesson.title}
              </h2>
              <p className="text-sm leading-5 text-ink-muted">
                {activeProgress
                  ? `Đang ở bước ${activeProgress.current_position + 1} · Khóa phiên bản v${activeProgress.locked_revision}`
                  : `Phiên bản bài học v${featuredLesson.revision} · Có thể học ngay cả khi không bật camera`}
              </p>
            </div>

            <Link
              href={`/learn/${featuredLesson.lesson_id}`}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-input bg-primary px-6 py-3 text-base font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
            >
              <span>Tiếp tục bài</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Due Reviews */}
        <section
          aria-labelledby="due-reviews-heading"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2
                id="due-reviews-heading"
                className="text-[24px] font-semibold leading-[32px] text-ink"
              >
                Từ đến hạn ôn
              </h2>
            </div>
            <span className="rounded-input bg-canvas px-3 py-1 text-sm font-semibold text-ink">
              {state.reviews.length} mục
            </span>
          </div>

          {state.reviews.length === 0 ? (
            <div className="mt-4 rounded-input border border-border bg-canvas p-4">
              <p className="text-sm leading-5 text-ink-muted">
                Chưa có từ nào đến hạn ôn ngay lúc này. Hoàn thành các bước học
                để lên lịch ôn tập tự động.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {state.reviews.slice(0, 5).map((review) => {
                const sign = state.signsById[review.sign_id];
                return (
                  <li
                    key={`${review.sign_id}-${review.skill}`}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-base font-semibold text-ink">
                        {sign ? sign.gloss.toUpperCase() : review.sign_id}
                        {sign ? ` — ${sign.meaning_vi}` : ""}
                      </p>
                      <p className="text-sm text-ink-muted">
                        Kỹ năng:{" "}
                        {review.skill === "receptive"
                          ? "Hiểu ký hiệu"
                          : "Tự ký"}
                      </p>
                    </div>
                    <Link
                      href={`/review?skill=${review.skill}`}
                      className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong px-3 py-1.5 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
                    >
                      Ôn
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4">
            <Link
              href="/review"
              className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-primary hover:underline"
            >
              <span>Mở hàng đợi ôn tập</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Pilot Lessons List */}
        <section
          aria-labelledby="pilot-lessons-heading"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <BookOpenCheck
              className="h-5 w-5 text-primary"
              aria-hidden="true"
            />
            <h2
              id="pilot-lessons-heading"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              Danh sách bài học Pilot
            </h2>
          </div>

          <ul className="mt-4 divide-y divide-border">
            {state.lessons.map((lesson) => {
              const progress = progressByLessonId.get(lesson.lesson_id);
              const statusLabel =
                progress?.status === "completed"
                  ? "Đã hoàn thành"
                  : progress?.status === "in_progress"
                    ? `Đang học (bước ${progress.current_position + 1})`
                    : "Chưa bắt đầu";

              return (
                <li
                  key={lesson.lesson_id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-2 last:pb-0"
                >
                  <div>
                    <h3 className="text-base font-semibold text-ink">
                      {lesson.title}
                    </h3>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      Phiên bản v{lesson.revision} · {statusLabel}
                    </p>
                  </div>
                  <Link
                    href={`/learn/${lesson.lesson_id}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
                  >
                    {progress?.status === "in_progress"
                      ? "Tiếp tục"
                      : progress?.status === "completed"
                        ? "Học lại"
                        : "Mở bài"}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

