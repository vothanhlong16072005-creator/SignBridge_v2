"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Compass,
  PlayCircle,
  RefreshCw,
} from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import {
  AnimatedCounter,
  HoverLiftCard,
  RevealSection,
  StaggerGrid,
  StaggerItem,
} from "@/components/motion/MotionPrimitives";
import {
  AiVisionIcon,
  LiveCallIcon,
  StreakFlameIcon,
  StudioFilmIcon,
  getTopicIcon,
} from "@/components/ui/SignBridgeIcons";

type Lesson = z.infer<typeof contracts.lesson>;
type Progress = z.infer<typeof contracts.progress>;
type Review = z.infer<typeof contracts.review>;
type SignSummary = z.infer<typeof contracts.signSummary>;
type RecommendationsResult = z.infer<typeof contracts.recommendationsResult>;

const LESSON_COVER_IMAGES = [
  "/images/ui/topic-greetings.jpg",
  "/images/ui/topic-food.jpg",
  "/images/ui/topic-study.jpg",
  "/images/ui/topic-family.jpg",
] as const;

const PLACEMENT_QUESTIONS = [
  {
    id: "q1",
    promptVi: "Trong câu ASL 'Hôm qua tôi uống nước', từ chỉ thời gian thường đứng ở đâu?",
    promptEn: "In ASL sentence 'Yesterday I drank water', where do time signs typically go?",
    optionsVi: ["Đầu câu (TOMORROW / YESTERDAY đứng trước)", "Cuối câu", "Giữa động từ và danh từ"],
    optionsEn: ["Beginning of the sentence (Time-Topic-Comment)", "At the very end", "Between verb and noun"],
    correctIndex: 0,
  },
  {
    id: "q2",
    promptVi: "Dấu hiệu không bằng tay (non-manual) nào đi kèm câu phủ định ASL?",
    promptEn: "Which non-manual marker accompanies negation in ASL?",
    optionsVi: ["Gật đầu nhanh", "Lắc đầu nhẹ kết hợp nét mặt phủ định", "Nhắm hai mắt"],
    optionsEn: ["Quick head nod", "Gentle headshake with negative expression", "Closing both eyes"],
    correctIndex: 1,
  },
  {
    id: "q3",
    promptVi: "Khi muốn hỏi tên riêng bằng chữ cái A–Z trong ASL, ta dùng kỹ thuật gì?",
    promptEn: "Which technique spells proper names letter-by-letter in ASL?",
    optionsVi: ["Fingerspelling (đánh vần tay)", "Đếm số ngón", "Lặp lại danh từ 3 lần"],
    optionsEn: ["Fingerspelling A–Z", "Counting fingers", "Repeating nouns 3 times"],
    correctIndex: 0,
  },
  {
    id: "q4",
    promptVi: "Vị trí bàn tay chữ W chạm cằm hai lần biểu thị từ nào?",
    promptEn: "A 'W' handshape tapping the chin twice represents which ASL sign?",
    optionsVi: ["WATER (nước)", "COFFEE (cà phê)", "APPLE (táo)"],
    optionsEn: ["WATER", "COFFEE", "APPLE"],
    correctIndex: 0,
  },
  {
    id: "q5",
    promptVi: "Tốc độ phát video mẫu phù hợp nhất khi mới bắt đầu quan sát chi tiết ngón tay là:",
    promptEn: "What playback speed helps best when first studying subtle handshape motion?",
    optionsVi: ["2.0x", "0.5x – 0.75x", "Tắt video"],
    optionsEn: ["2.0x speed", "0.5x – 0.75x slow motion", "Hide video"],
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
  const { locale, t } = usePreferences();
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
        message:
          locale === "en"
            ? "Could not load learning data. Please try again."
            : "Không thể tải dữ liệu học tập. Vui lòng thử lại.",
      });
    }
  }, [client, locale]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải trang học">
        <div className="h-72 animate-pulse rounded-[24px] bg-sky-200/50 dark:bg-sky-950/60" />
        <div className="h-24 animate-pulse rounded-panel border border-border bg-surface" />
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
          {locale === "en" ? "Unable to load Learn page" : "Không tải được trang Học"}
        </h1>
        <p className="mt-2 text-base text-ink">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{locale === "en" ? "Retry" : "Thử lại"}</span>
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
      setPlacementNotice(
        locale === "en"
          ? `Saved learning profile (${score}/5 correct · level ${level}) and updated your path.`
          : `Đã lưu hồ sơ (${score}/5 câu đúng · trình độ ${level}) và cập nhật lộ trình.`,
      );
      setPlacementOpen(false);
    } finally {
      setPlacementBusy(false);
    }
  };

  return (
    <div className="space-y-12">
      {/* 1. Full-Bleed Preply Ocean Sky Hero Banner + Floating 5-Column Stats */}
      <RevealSection>
        <section aria-label={t.learn.heading} className="relative">
          <div className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] -mt-6 w-screen overflow-hidden sb-hero-gradient px-4 pb-20 pt-10 shadow-ocean md:px-6 md:pb-24 md:pt-12 lg:px-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-16 -top-16 h-72 w-72 rounded-full bg-white/15 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 right-1/4 h-80 w-80 rounded-full bg-sky-200/25 blur-3xl"
            />

            <div className="relative mx-auto grid max-w-[1280px] items-center gap-8 md:px-6 lg:grid-cols-12 lg:px-8">
              <div className="space-y-5 lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/80 px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#0B1220] backdrop-blur-sm dark:border-white/25 dark:bg-white/15 dark:text-white">
                  <AiVisionIcon className="h-5 w-5" />
                  <span>{t.hero.eyebrow}</span>
                </div>

                <h1 className="text-[clamp(2.15rem,4vw,3.4rem)] font-bold leading-[1.1] tracking-tight">
                  {t.hero.title}
                </h1>

                <p className="max-w-xl text-base leading-7 opacity-90 md:text-lg">
                  {t.hero.subtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {featuredLesson ? (
                    <Link
                      href={`/learn/${featuredLesson.lesson_id}`}
                      className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#0F172A] px-6 py-3 text-base font-bold text-white shadow-md transition-transform duration-state hover:-translate-y-0.5 hover:bg-black dark:bg-white dark:text-[#07131F]"
                    >
                      <span>{activeProgress ? t.hero.resumeCta : t.hero.primaryCta}</span>
                      <ArrowRight className="h-5 w-5" aria-hidden="true" />
                    </Link>
                  ) : null}

                  <Link
                    href="/studio"
                    className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border-2 border-black/20 bg-white/50 px-5 py-3 text-sm font-bold text-[#0B1220] backdrop-blur-sm transition-colors hover:bg-white/75 dark:border-white/30 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                  >
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{locale === "en" ? "Try AI Studio" : "Mở Studio AI"}</span>
                  </Link>

                  <Link
                    href="/dictionary"
                    className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border border-black/15 bg-white/35 px-5 py-3 text-sm font-semibold text-[#0B1220] transition-colors hover:bg-white/60 dark:border-white/25 dark:bg-white/5 dark:text-white dark:hover:bg-white/15"
                  >
                    <span>{t.hero.secondaryCta}</span>
                  </Link>
                </div>
              </div>

              {/* Hero Human Signer Photo + Floating AI Feedback Card */}
              <div className="relative lg:col-span-5">
                <div className="relative overflow-hidden rounded-[22px] border-4 border-white/80 bg-white/20 shadow-2xl">
                  <img
                    src="/images/ui/hero-signer.jpg"
                    alt={
                      locale === "en"
                        ? "Friendly instructor signing ASL Hello gesture"
                        : "Người hướng dẫn thực hiện ký hiệu Xin chào ASL"
                    }
                    className="aspect-[4/3] w-full object-cover"
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-[24%] top-[24%] h-14 w-14 rounded-full border-2 border-sky-300/80 bg-sky-400/15"
                  />
                </div>

                {/* Floating AI Feedback Pill */}
                <div className="sb-float mt-3 flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 text-ink shadow-xl sm:absolute sm:-bottom-5 sm:left-4 sm:right-4 sm:mt-0">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-success-bg text-success">
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-ink">{t.hero.aiBadgeTitle}</p>
                      <p className="text-xs text-ink-muted">{t.hero.aiBadgeSub}</p>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-full bg-warning-bg px-3 py-1 text-xs font-bold text-warning">
                    <StreakFlameIcon className="h-4 w-4" />
                    <span>{t.hero.streakPill}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Elevated Floating 5-Stat Strip (Matching Mẫu 1) */}
          <div className="relative z-10 mx-auto -mt-10 max-w-[1180px] px-2 md:px-4">
            <div className="grid grid-cols-2 gap-4 rounded-[20px] border border-border bg-surface p-5 shadow-card md:grid-cols-5 md:divide-x md:divide-border">
              {t.stats.map((item) => (
                <div key={item.label} className="md:px-4 first:md:pl-2">
                  <p className="text-[24px] font-bold leading-8 tracking-tight text-ink">
                    <AnimatedCounter value={item.value} suffix={item.suffix} />
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-ink">{item.label}</p>
                  <p className="text-xs text-ink-muted">{item.sub}</p>
                </div>
              ))}
              <div className="col-span-2 md:col-span-1 md:px-4">
                <p className="text-[24px] font-bold leading-8 tracking-tight text-primary">
                  100%
                </p>
                <p className="mt-0.5 text-sm font-semibold text-ink">
                  {locale === "en" ? "On-Device Privacy" : "Bảo mật cục bộ"}
                </p>
                <p className="text-xs text-ink-muted">
                  {locale === "en" ? "Local AI Camera" : "Xử lý tại trình duyệt"}
                </p>
              </div>
            </div>
          </div>
        </section>
      </RevealSection>

      {/* 3. Asymmetric 60/40 Split: Featured In-Progress Lesson + Adaptive Path */}
      <RevealSection delay={0.05}>
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Featured Lesson Card (7 cols) */}
          {featuredLesson ? (
            <section
              aria-labelledby="featured-lesson-heading"
              className="flex flex-col justify-between overflow-hidden rounded-panel border border-border bg-surface shadow-card lg:col-span-7"
            >
              <div className="grid h-full sm:grid-cols-12">
                <div className="relative sm:col-span-5">
                  <img
                    src="/images/ui/topic-greetings.jpg"
                    alt={featuredLesson.title}
                    className="h-48 w-full object-cover sm:h-full"
                  />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1 text-xs font-bold text-primary shadow-sm">
                    <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {activeProgress ? t.learn.inProgressTag : t.learn.suggestedTag}
                    </span>
                  </span>
                </div>

                <div className="flex flex-col justify-between p-6 sm:col-span-7">
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      {t.learn.kicker}
                    </p>
                    <h2
                      id="featured-lesson-heading"
                      className="text-[24px] font-bold leading-[32px] text-ink"
                    >
                      {featuredLesson.title}
                    </h2>
                    <p className="text-sm leading-6 text-ink-muted">
                      {activeProgress
                        ? `${t.learn.stepLabel} ${activeProgress.current_position + 1} · ${t.learn.revisionLabel} v${activeProgress.locked_revision}`
                        : `${t.learn.revisionLabel} v${featuredLesson.revision} · ${t.learn.offlineReadyNote}`}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      href={`/learn/${featuredLesson.lesson_id}`}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition-colors duration-state hover:bg-primary-hover"
                    >
                      <span>{locale === "en" ? "Resume Lesson" : "Tiếp tục bài"}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* Adaptive Learning Path & Placement Card (5 cols) */}
          <section
            aria-labelledby="adaptive-path-heading"
            className="rounded-panel border border-border bg-surface p-6 shadow-card lg:col-span-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2
                  id="adaptive-path-heading"
                  className="text-[20px] font-bold leading-[28px] text-ink"
                >
                  {t.learn.adaptiveHeading}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPlacementOpen((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center rounded-full border border-border-strong bg-canvas px-3 py-1 text-xs font-bold text-ink transition-colors hover:bg-surface"
              >
                {placementOpen ? t.learn.placementToggleClose : t.learn.placementToggleOpen}
              </button>
            </div>

            {state.recommendations ? (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-ink-muted">
                  {t.learn.placementLevel}:{" "}
                  <strong className="text-ink">{state.recommendations.level}</strong> ·{" "}
                  {t.learn.placementGoal}:{" "}
                  <strong className="text-ink">
                    {state.recommendations.recommended_daily_xp} XP
                  </strong>{" "}
                  · {t.learn.placementDue}:{" "}
                  <strong className="text-ink">
                    {state.recommendations.due_reviews_count}
                  </strong>
                </p>

                {state.recommendations.recommendations.slice(0, 2).map((rec) => (
                  <div
                    key={rec.lesson_id}
                    className="flex items-center justify-between gap-3 rounded-input border border-border bg-canvas p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase text-primary">
                        {rec.priority} priority
                      </p>
                      <h3 className="truncate text-sm font-bold text-ink">{rec.title}</h3>
                      <p className="line-clamp-2 text-xs text-ink-muted">{rec.reason_vi}</p>
                    </div>
                    <Link
                      href={`/learn/${rec.lesson_id}`}
                      className="inline-flex min-h-[38px] shrink-0 items-center rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-ink border border-border-strong hover:bg-primary hover:text-primary-foreground transition-colors"
                    >
                      {t.learn.placementCta}
                    </Link>
                  </div>
                ))}
              </div>
            ) : null}

            {placementNotice ? (
              <p role="status" className="mt-3 text-sm font-semibold text-success">
                {placementNotice}
              </p>
            ) : null}

            {placementOpen ? (
              <div className="mt-4 max-h-72 space-y-4 overflow-y-auto rounded-input border border-border-strong bg-canvas p-4">
                <div className="flex flex-wrap gap-3">
                  <label className="text-xs font-semibold text-ink">
                    XP / day:
                    <select
                      value={dailyGoalXp}
                      onChange={(e) => setDailyGoalXp(Number(e.target.value))}
                      className="ml-1.5 rounded-input border border-border bg-surface px-2 py-1 text-xs"
                    >
                      <option value={30}>30 XP</option>
                      <option value={50}>50 XP</option>
                      <option value={100}>100 XP</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-ink">
                    Topic:
                    <select
                      value={preferredTopic}
                      onChange={(e) => setPreferredTopic(e.target.value)}
                      className="ml-1.5 rounded-input border border-border bg-surface px-2 py-1 text-xs"
                    >
                      <option value="food">Food</option>
                      <option value="greetings">Greetings</option>
                      <option value="family">Family</option>
                      <option value="study">Study</option>
                    </select>
                  </label>
                </div>

                {PLACEMENT_QUESTIONS.map((q, idx) => (
                  <fieldset key={q.id} className="space-y-1">
                    <legend className="text-xs font-bold text-ink">
                      {idx + 1}. {locale === "en" ? q.promptEn : q.promptVi}
                    </legend>
                    <div className="flex flex-col gap-1">
                      {(locale === "en" ? q.optionsEn : q.optionsVi).map((opt, optIdx) => (
                        <label key={opt} className="flex items-center gap-2 text-xs text-ink">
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
                  className="inline-flex min-h-[42px] w-full items-center justify-center rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                >
                  {placementBusy
                    ? "..."
                    : locale === "en"
                      ? "Save & Update Path"
                      : "Lưu kết quả & cập nhật lộ trình"}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      </RevealSection>

      {/* 4. Preply-Style Topic Explorer with Custom SVG Duotone Icons */}
      <RevealSection delay={0.08}>
        <section aria-labelledby="topics-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="topics-heading" className="text-[24px] font-bold leading-[32px] text-ink">
                {t.learn.topicsHeading}
              </h2>
              <p className="text-sm text-ink-muted">{t.learn.topicsSub}</p>
            </div>
            <Link
              href="/dictionary"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
            >
              <span>{t.hero.secondaryCta}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <StaggerGrid className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {t.topics.map((topicItem) => {
              const TopicIcon = getTopicIcon(topicItem.key);
              return (
                <StaggerItem key={topicItem.key}>
                  <HoverLiftCard>
                    <Link
                      href={`/dictionary?topic=${encodeURIComponent(topicItem.key)}`}
                      className="group flex items-center justify-between gap-3 rounded-panel border border-border bg-surface p-4 shadow-sm transition-colors hover:border-primary/50"
                    >
                      <div className="flex items-center gap-3.5">
                        <TopicIcon className="h-11 w-11 shrink-0" />
                        <div>
                          <h3 className="text-base font-bold text-ink group-hover:text-primary">
                            {topicItem.label}
                          </h3>
                          <p className="text-xs leading-5 text-ink-muted">{topicItem.desc}</p>
                        </div>
                      </div>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-1 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </Link>
                  </HoverLiftCard>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        </section>
      </RevealSection>

      {/* 5. Photo-Backed Lesson Library Grid */}
      <RevealSection delay={0.1}>
        <section
          aria-labelledby="pilot-lessons-heading"
          className="space-y-5 rounded-panel border border-border bg-surface p-6 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpenCheck className="h-6 w-6 text-primary" aria-hidden="true" />
              <h2
                id="pilot-lessons-heading"
                className="text-[24px] font-bold leading-[32px] text-ink"
              >
                {t.learn.lessonsHeading}
              </h2>
            </div>

            <div className="inline-flex rounded-full border border-border bg-canvas p-1">
              <button
                type="button"
                aria-pressed={lessonFilter === "all"}
                onClick={() => setLessonFilter("all")}
                className={`min-h-[36px] rounded-full px-4 py-1 text-xs font-bold transition-colors ${
                  lessonFilter === "all"
                    ? "bg-primary text-primary-foreground"
                    : "text-ink hover:bg-surface"
                }`}
              >
                {t.learn.filterAll} ({state.lessons.length})
              </button>
              <button
                type="button"
                aria-pressed={lessonFilter === "saved"}
                onClick={() => setLessonFilter("saved")}
                className={`min-h-[36px] rounded-full px-4 py-1 text-xs font-bold transition-colors ${
                  lessonFilter === "saved"
                    ? "bg-primary text-primary-foreground"
                    : "text-ink hover:bg-surface"
                }`}
              >
                {t.learn.filterSaved} ({state.savedLessonIds.length})
              </button>
            </div>
          </div>

          {displayedLessons.length === 0 ? (
            <div className="rounded-input border border-border bg-canvas p-6 text-sm text-ink-muted">
              {t.learn.emptySaved}
            </div>
          ) : (
            <StaggerGrid className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {displayedLessons.map((lesson, idx) => {
                const progress = progressByLessonId.get(lesson.lesson_id);
                const isSaved = savedSet.has(lesson.lesson_id);
                const coverImg = LESSON_COVER_IMAGES[idx % LESSON_COVER_IMAGES.length];
                const statusLabel =
                  progress?.status === "completed"
                    ? locale === "en"
                      ? "Completed"
                      : "Đã hoàn thành"
                    : progress?.status === "in_progress"
                      ? locale === "en"
                        ? `In progress (step ${progress.current_position + 1})`
                        : `Đang học (bước ${progress.current_position + 1})`
                      : locale === "en"
                        ? "Not started"
                        : "Chưa bắt đầu";

                return (
                  <StaggerItem key={lesson.lesson_id}>
                    <HoverLiftCard className="flex h-full flex-col overflow-hidden rounded-panel border border-border bg-canvas shadow-sm">
                      <div className="relative h-40 overflow-hidden">
                        <img
                          src={coverImg}
                          alt={lesson.title}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-3 top-3 rounded-full bg-surface/95 px-2.5 py-0.5 text-xs font-bold text-ink shadow-sm">
                          v{lesson.revision}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <h3 className="text-base font-bold text-ink">{lesson.title}</h3>
                          <p className="mt-1 text-xs font-medium text-ink-muted">
                            {statusLabel}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            aria-pressed={isSaved}
                            disabled={savingLessonId === lesson.lesson_id}
                            onClick={() => void handleToggleSaveLesson(lesson.lesson_id)}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                              isSaved
                                ? "border-primary bg-surface text-primary"
                                : "border-border-strong bg-surface text-ink hover:bg-canvas"
                            }`}
                          >
                            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isSaved ? t.learn.savedBtn : t.learn.saveBtn}</span>
                          </button>

                          <Link
                            href={`/learn/${lesson.lesson_id}`}
                            className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
                          >
                            {progress?.status === "in_progress"
                              ? t.learn.resumeBtn
                              : progress?.status === "completed"
                                ? t.learn.replayBtn
                                : t.learn.openBtn}
                          </Link>
                        </div>
                      </div>
                    </HoverLiftCard>
                  </StaggerItem>
                );
              })}
            </StaggerGrid>
          )}
        </section>
      </RevealSection>

      {/* 6. Visual Spotlight Bento & Due Reviews */}
      <RevealSection delay={0.12}>
        <section aria-labelledby="spotlight-heading" className="space-y-4">
          <h2 id="spotlight-heading" className="text-[24px] font-bold leading-[32px] text-ink">
            {t.learn.spotlightHeading}
          </h2>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Live 1-1 Spotlight Card */}
            <div className="overflow-hidden rounded-panel border border-border bg-surface shadow-card lg:col-span-6">
              <div className="relative h-52 overflow-hidden">
                <img
                  src="/images/ui/live-room-call.jpg"
                  alt={t.learn.liveSpotlightTitle}
                  className="h-full w-full object-cover"
                />
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between rounded-xl bg-camera-surround/90 px-4 py-2 text-xs font-semibold text-white">
                  <span>&ldquo;Nice to meet you!&rdquo;</span>
                  <span className="rounded-full bg-sky-500/30 px-2 py-0.5 text-[11px] text-sky-200">
                    Live AI Captions
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="flex items-start gap-3">
                  <LiveCallIcon className="h-10 w-10 shrink-0" />
                  <div>
                    <h3 className="text-base font-bold text-ink">{t.learn.liveSpotlightTitle}</h3>
                    <p className="text-sm text-ink-muted">{t.learn.liveSpotlightBody}</p>
                  </div>
                </div>
                <Link
                  href="/room"
                  className="inline-flex min-h-[42px] items-center rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
                >
                  {t.learn.liveSpotlightBtn}
                </Link>
              </div>
            </div>

            {/* Studio + Due Reviews Stacked Column */}
            <div className="flex flex-col justify-between gap-6 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border bg-surface p-5 shadow-card">
                <div className="flex items-start gap-3.5 max-w-md">
                  <StudioFilmIcon className="h-11 w-11 shrink-0" />
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      {t.learn.studioSpotlightTitle}
                    </h3>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {t.learn.studioSpotlightBody}
                    </p>
                  </div>
                </div>
                <Link
                  href="/studio"
                  className="inline-flex min-h-[42px] items-center rounded-full border border-border-strong bg-canvas px-4 py-2 text-xs font-bold text-ink hover:bg-surface"
                >
                  {t.learn.studioSpotlightBtn}
                </Link>
              </div>

              <section
                aria-labelledby="due-reviews-heading"
                className="rounded-panel border border-border bg-surface p-5 shadow-card"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                    <h3 id="due-reviews-heading" className="text-lg font-bold text-ink">
                      {t.learn.reviewsHeading}
                    </h3>
                  </div>
                  <span className="rounded-full bg-canvas px-3 py-1 text-xs font-bold text-ink">
                    {state.reviews.length}
                  </span>
                </div>

                {state.reviews.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-muted">{t.learn.reviewsEmpty}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border">
                    {state.reviews.slice(0, 3).map((review) => {
                      const sign = state.signsById[review.sign_id];
                      return (
                        <li
                          key={`${review.sign_id}-${review.skill}`}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <p className="text-sm font-semibold text-ink">
                            {sign ? sign.gloss.toUpperCase() : review.sign_id}
                            {sign ? ` — ${sign.meaning_vi}` : ""}
                          </p>
                          <Link
                            href="/review"
                            className="rounded-full border border-border-strong px-3 py-1 text-xs font-bold text-ink hover:bg-canvas"
                          >
                            {locale === "en" ? "Review" : "Ôn"}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-3">
                  <Link
                    href="/review"
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
                  >
                    <span>{t.learn.reviewsOpenQueue}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </section>
      </RevealSection>

      {/* 7. How SignBridge Works + About Section */}
      <RevealSection delay={0.1}>
        <section
          aria-label={locale === "en" ? "How SignBridge Works" : "SignBridge hoạt động như thế nào"}
          className="grid gap-6 rounded-[24px] border border-border bg-surface p-6 shadow-card md:p-8 lg:grid-cols-12"
        >
          <div className="space-y-4 lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              {locale === "en" ? "ABOUT SIGNBRIDGE" : "GIỚI THIỆU SIGNBRIDGE"}
            </p>
            <h2 className="text-[26px] font-bold leading-[34px] text-ink">
              {locale === "en"
                ? "Visual-first ASL learning powered by real demos & local AI."
                : "Học ngôn ngữ ký hiệu trực quan bằng video thật và AI ngay trên thiết bị."}
            </h2>
            <p className="text-sm leading-6 text-ink-muted">
              {locale === "en"
                ? "Designed specifically for Deaf, hard-of-hearing learners and hearing allies. Watch native WLASL clips in slow motion, verify your handshape offline with our 28-class ONNX model, and retain long-term with 3D SM-2 flashcards."
                : "Thiết kế tối ưu cho người Điếc/khiếm thính và người mới học. Quan sát 51 video ký hiệu chuẩn ở tốc độ chậm 0.5×, chấm động tác tay bằng mô hình AI 28 lớp ngay trong trình duyệt và ôn tập bền vững với Flashcard 3D."}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/studio"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
              >
                <span>{locale === "en" ? "Open Live AI Studio" : "Mở Studio dịch ký hiệu"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/help"
                className="inline-flex min-h-[44px] items-center rounded-full border border-border-strong bg-canvas px-5 py-2 text-xs font-bold text-ink hover:bg-surface"
              >
                {locale === "en" ? "Read Guide & FAQ" : "Hướng dẫn sử dụng"}
              </Link>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
            {[
              {
                step: "01",
                title: locale === "en" ? "Watch 0.5× Video" : "Xem video chậm 0.5×",
                body:
                  locale === "en"
                    ? "51 native sign videos across greetings, food, family, numbers & A–Z."
                    : "51 video ký hiệu thật thuộc chủ đề chào hỏi, đời sống, gia đình, số đếm và A–Z.",
              },
              {
                step: "02",
                title: locale === "en" ? "Real-Time AI Match" : "Nhận diện AI trực tiếp",
                body:
                  locale === "en"
                    ? "MediaPipe 21-point hand tracking + 28-class ONNX inference directly in browser."
                    : "MediaPipe bắt 21 khớp tay + mô hình ONNX 28 lớp chạy trực tiếp qua camera.",
              },
              {
                step: "03",
                title: locale === "en" ? "3D SM-2 Review" : "Ôn tập Flashcard 3D",
                body:
                  locale === "en"
                    ? "Separate Receptive & Expressive scheduling with instant video flip cards."
                    : "Tách riêng kỹ năng Hiểu và Tự ký cùng thẻ lật 3D có sẵn video đối chiếu.",
              },
            ].map((card) => (
              <div
                key={card.step}
                className="flex flex-col justify-between rounded-panel border border-border bg-canvas p-4"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {card.step}
                </span>
                <div className="mt-4 space-y-1.5">
                  <h3 className="text-sm font-bold text-ink">{card.title}</h3>
                  <p className="text-xs leading-5 text-ink-muted">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </RevealSection>
    </div>
  );
}
