"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  BookOpenCheck,
  Clock,
  Compass,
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
type RecommendationsResult = z.infer<typeof contracts.recommendationsResult>;

const PLACEMENT_QUESTIONS = [
  {
    id: "q1",
    prompt: "Trong câu ASL 'Hôm qua tôi uống nước', từ chỉ thời gian thường đứng ở đâu?",
    options: ["Đầu câu (TOMORROW / YESTERDAY đứng trước)", "Cuối câu", "Giữa động từ và danh từ"],
    correctIndex: 0,
  },
  {
    id: "q2",
    prompt: "Dấu hiệu không bằng tay (non-manual) nào đi kèm câu phủ định ASL?",
    options: ["Gật đầu nhanh", "Lắc đầu nhẹ kết hợp nét mặt phủ định", "Nhắm hai mắt"],
    correctIndex: 1,
  },
  {
    id: "q3",
    prompt: "Khi muốn hỏi tên riêng bằng chữ cái A–Z trong ASL, ta dùng kỹ thuật gì?",
    options: ["Fingerspelling (đánh vần tay)", "Đếm số ngón", "Lặp lại danh từ 3 lần"],
    correctIndex: 0,
  },
  {
    id: "q4",
    prompt: "Vị trí bàn tay chữ W chạm cằm hai lần biểu thị từ nào?",
    options: ["WATER (nước)", "COFFEE (cà phê)", "APPLE (táo)"],
    correctIndex: 0,
  },
  {
    id: "q5",
    prompt: "Tốc độ phát video mẫu phù hợp nhất khi mới bắt đầu quan sát chi tiết ngón tay là:",
    options: ["2.0x", "0.5x – 0.75x", "Tắt video"],
    correctIndex: 1,
  },
] as const;

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      lessons: Lesson[];
      inProgress: Progress[];
      allProgress: Progress[];
      reviews: Review[];
      savedLessonIds: string[];
      recommendations: RecommendationsResult | null;
      signsById: Record<string, SignSummary>;
    }
  | { status: "error"; message: string };

export function LearnDashboard() {
  const { client } = useApi();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [lessonFilter, setLessonFilter] = useState<"all" | "saved">("all");
  const [savingLessonId, setSavingLessonId] = useState<string | null>(null);
  const [placementOpen, setPlacementOpen] = useState(false);
  const [placementAnswers, setPlacementAnswers] = useState<Record<string, number>>({});
  const [dailyGoalXp, setDailyGoalXp] = useState(30);
  const [preferredTopic, setPreferredTopic] = useState("food");
  const [placementBusy, setPlacementBusy] = useState(false);
  const [placementNotice, setPlacementNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [lessonsRes, inProgressRes, allProgressRes, reviewsRes, savedLessonsRes, recRes, signsRes] =
        await Promise.all([
          client.lessons({ limit: 50 }),
          client.progress({ status: "in_progress" }),
          client.progress(),
          client.reviews(),
          client.savedLessons({ limit: 50 }).catch(() => ({ items: [], next_cursor: null })),
          client.recommendations().catch(() => null),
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
        savedLessonIds: savedLessonsRes.items.map((l) => l.lesson_id),
        recommendations: recRes,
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
  const savedSet = new Set(state.savedLessonIds);
  const displayedLessons =
    lessonFilter === "saved"
      ? state.lessons.filter((l) => savedSet.has(l.lesson_id))
      : state.lessons;

  const handleToggleSaveLesson = async (lessonId: string) => {
    if (savingLessonId) return;
    setSavingLessonId(lessonId);
    const isSaved = savedSet.has(lessonId);
    try {
      if (isSaved) {
        await client.unsaveLesson(lessonId);
        setState((prev) =>
          prev.status === "ready"
            ? {
                ...prev,
                savedLessonIds: prev.savedLessonIds.filter((id) => id !== lessonId),
              }
            : prev,
        );
      } else {
        await client.saveLesson(lessonId);
        setState((prev) =>
          prev.status === "ready"
            ? {
                ...prev,
                savedLessonIds: prev.savedLessonIds.includes(lessonId)
                  ? prev.savedLessonIds
                  : [...prev.savedLessonIds, lessonId],
              }
            : prev,
        );
      }
    } finally {
      setSavingLessonId(null);
    }
  };

  const handleSavePlacement = async () => {
    if (placementBusy) return;
    setPlacementBusy(true);
    setPlacementNotice(null);
    let score = 0;
    for (const q of PLACEMENT_QUESTIONS) {
      if (placementAnswers[q.id] === q.correctIndex) score += 1;
    }
    const level: "beginner" | "intermediate" | "advanced" =
      score >= 4 ? "advanced" : score >= 2 ? "intermediate" : "beginner";
    try {
      await client.saveLearningProfile({
        daily_goal_xp: dailyGoalXp,
        level,
        preferred_topics: preferredTopic ? [preferredTopic] : [],
        placement_score: score,
      });
      const updatedRec = await client.recommendations().catch(() => null);
      setState((prev) =>
        prev.status === "ready" ? { ...prev, recommendations: updatedRec ?? prev.recommendations } : prev,
      );
      setPlacementNotice(`Đã lưu hồ sơ (${score}/5 câu đúng · trình độ ${level}) và cập nhật lộ trình.`);
      setPlacementOpen(false);
    } finally {
      setPlacementBusy(false);
    }
  };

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

      {/* Adaptive Learning Path & Placement Check */}
      <section
        aria-labelledby="adaptive-path-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2
              id="adaptive-path-heading"
              className="text-[22px] font-semibold leading-[30px] text-ink"
            >
              Lộ trình gợi ý cho bạn
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setPlacementOpen((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong bg-canvas px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface"
          >
            {placementOpen ? "Đóng bài kiểm tra đầu vào" : "Kiểm tra đầu vào (5 câu)"}
          </button>
        </div>

        {state.recommendations ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-ink-muted">
              Trình độ: <strong className="text-ink">{state.recommendations.level}</strong> · Mục tiêu:{" "}
              <strong className="text-ink">{state.recommendations.recommended_daily_xp} XP/ngày</strong> · Từ đến hạn ôn:{" "}
              <strong className="text-ink">{state.recommendations.due_reviews_count}</strong>
            </p>
            {state.recommendations.recommendations.length > 0 ? (
              <ul className="grid gap-3 md:grid-cols-2">
                {state.recommendations.recommendations.slice(0, 4).map((rec) => (
                  <li
                    key={rec.lesson_id}
                    className="flex flex-col justify-between gap-3 rounded-input border border-border bg-canvas p-4"
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase text-primary">
                        Ưu tiên: {rec.priority}
                      </p>
                      <h3 className="mt-0.5 text-base font-semibold text-ink">{rec.title}</h3>
                      <p className="mt-1 text-sm text-ink-muted">{rec.reason_vi}</p>
                    </div>
                    <Link
                      href={`/learn/${rec.lesson_id}`}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-input border border-border-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      Học bài này
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">
            Làm nhanh 5 câu kiểm tra trình độ để hệ thống cá nhân hóa thứ tự bài học cho bạn.
          </p>
        )}

        {placementNotice ? (
          <p role="status" className="mt-3 text-sm font-medium text-success">
            {placementNotice}
          </p>
        ) : null}

        {placementOpen ? (
          <div className="mt-4 space-y-4 rounded-input border border-border-strong bg-canvas p-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="text-sm font-medium text-ink">
                Mục tiêu XP/ngày:{" "}
                <select
                  value={dailyGoalXp}
                  onChange={(e) => setDailyGoalXp(Number(e.target.value))}
                  className="ml-1 rounded-input border border-border bg-surface px-2 py-1 text-sm"
                >
                  <option value={30}>30 XP (Nhẹ nhàng)</option>
                  <option value={50}>50 XP (Đều đặn)</option>
                  <option value={100}>100 XP (Tăng tốc)</option>
                </select>
              </label>
              <label className="text-sm font-medium text-ink">
                Chủ đề ưu tiên:{" "}
                <select
                  value={preferredTopic}
                  onChange={(e) => setPreferredTopic(e.target.value)}
                  className="ml-1 rounded-input border border-border bg-surface px-2 py-1 text-sm"
                >
                  <option value="food">Đồ ăn &amp; uống (food)</option>
                  <option value="greetings">Chào hỏi (greetings)</option>
                  <option value="family">Gia đình (family)</option>
                  <option value="study">Học tập (study)</option>
                </select>
              </label>
            </div>

            {PLACEMENT_QUESTIONS.map((q, idx) => (
              <fieldset key={q.id} className="space-y-1.5">
                <legend className="text-sm font-semibold text-ink">
                  Câu {idx + 1}: {q.prompt}
                </legend>
                <div className="flex flex-col gap-1.5">
                  {q.options.map((opt, optIdx) => (
                    <label key={opt} className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="radio"
                        name={q.id}
                        checked={placementAnswers[q.id] === optIdx}
                        onChange={() =>
                          setPlacementAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}

            <button
              type="button"
              disabled={placementBusy}
              onClick={() => void handleSavePlacement()}
              className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              {placementBusy ? "Đang lưu…" : "Lưu kết quả & cập nhật lộ trình"}
            </button>
          </div>
        ) : null}
      </section>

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
          <div className="flex flex-wrap items-center justify-between gap-3">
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
            <div className="inline-flex rounded-input border border-border bg-canvas p-1">
              <button
                type="button"
                aria-pressed={lessonFilter === "all"}
                onClick={() => setLessonFilter("all")}
                className={`min-h-[36px] rounded-input px-3 py-1 text-xs font-semibold ${
                  lessonFilter === "all"
                    ? "bg-primary text-primary-foreground"
                    : "text-ink hover:bg-surface"
                }`}
              >
                Tất cả ({state.lessons.length})
              </button>
              <button
                type="button"
                aria-pressed={lessonFilter === "saved"}
                onClick={() => setLessonFilter("saved")}
                className={`min-h-[36px] rounded-input px-3 py-1 text-xs font-semibold ${
                  lessonFilter === "saved"
                    ? "bg-primary text-primary-foreground"
                    : "text-ink hover:bg-surface"
                }`}
              >
                Đã lưu ({state.savedLessonIds.length})
              </button>
            </div>
          </div>

          {displayedLessons.length === 0 ? (
            <div className="mt-4 rounded-input border border-border bg-canvas p-4 text-sm text-ink-muted">
              Bạn chưa lưu bài học nào. Bấm “Lưu bài” ở bài học bất kỳ để đánh dấu.
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {displayedLessons.map((lesson) => {
                const progress = progressByLessonId.get(lesson.lesson_id);
                const isSaved = savedSet.has(lesson.lesson_id);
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
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={isSaved}
                        disabled={savingLessonId === lesson.lesson_id}
                        onClick={() => void handleToggleSaveLesson(lesson.lesson_id)}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-input border px-3 py-2 text-sm font-semibold transition-colors ${
                          isSaved
                            ? "border-primary bg-canvas text-primary"
                            : "border-border-strong bg-surface text-ink hover:bg-canvas"
                        }`}
                      >
                        <Bookmark className="h-4 w-4" aria-hidden="true" />
                        <span>{isSaved ? "Đã lưu" : "Lưu bài"}</span>
                      </button>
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
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

