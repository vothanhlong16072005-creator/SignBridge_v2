"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { PracticeCameraPanel } from "@/components/practice/PracticeCameraPanel";
import { getSignInstruction } from "@/lib/api/rich-browser-catalog";
import { createUuidV4 } from "@/lib/utils/uuid";

type LessonDetail = z.infer<typeof contracts.lessonDetail>;
type SignSummary = z.infer<typeof contracts.signSummary>;
type SignDetail = z.infer<typeof contracts.signDetail>;
type ProgressRecord = z.infer<typeof contracts.progress>;

export type LessonSubStep = "watch" | "quiz" | "recall" | "practice";

const SUBSTEP_LABELS: Record<LessonSubStep, string> = {
  watch: "1. Xem video mẫu",
  quiz: "2. Chọn nghĩa dễ nhầm",
  recall: "3. Ẩn mẫu và tự nhớ",
  practice: "4. Luyện qua camera",
};

const SUBSTEP_ORDER: readonly LessonSubStep[] = [
  "watch",
  "quiz",
  "recall",
  "practice",
];

function subStepStorageKey(
  lessonId: string,
  revision: number,
  position: number,
): string {
  return `signbridge_substep_${lessonId}_v${revision}_p${position}`;
}

function readStoredSubStep(
  lessonId: string,
  revision: number,
  position: number,
): LessonSubStep {
  if (typeof window === "undefined") return "watch";
  try {
    const val = window.localStorage.getItem(
      subStepStorageKey(lessonId, revision, position),
    );
    if (
      val === "watch" ||
      val === "quiz" ||
      val === "recall" ||
      val === "practice"
    ) {
      return val;
    }
  } catch {
    // Ignore storage access failures
  }
  return "watch";
}

function writeStoredSubStep(
  lessonId: string,
  revision: number,
  position: number,
  subStep: LessonSubStep,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      subStepStorageKey(lessonId, revision, position),
      subStep,
    );
  } catch {
    // Ignore storage access failures
  }
}

type RunnerState =
  | { status: "loading" }
  | {
      status: "ready";
      lesson: LessonDetail;
      lockedRevision: number;
      currentPosition: number;
      subStep: LessonSubStep;
      completed: boolean;
      signsById: Record<string, SignSummary>;
      currentSignDetail: SignDetail | null;
      revisionNotice: string | null;
    }
  | { status: "error"; message: string };

export function LessonRunner({ lessonId }: { lessonId: string }) {
  const { client } = useApi();
  const { locale } = usePreferences();
  const isEn = locale === "en";
  const [state, setState] = useState<RunnerState>({ status: "loading" });
  const [assisted, setAssisted] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [recallRevealed, setRecallRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const resolveConflictState = useCallback(
    async (err: ApiError): Promise<ProgressRecord | null> => {
      if (err.state) {
        return err.state;
      }
      const refreshed = await client.progress().catch(() => null);
      return refreshed?.items.find((p) => p.lesson_id === lessonId) ?? null;
    },
    [client, lessonId],
  );

  const loadLesson = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [progressRes, signsRes] = await Promise.all([
        client.progress(),
        client.signs({ limit: 50 }),
      ]);

      const signsById: Record<string, SignSummary> = {};
      for (const s of signsRes.items) {
        signsById[s.id] = s;
      }

      const existing = progressRes.items.find((p) => p.lesson_id === lessonId);
      const lockedRevision = existing?.locked_revision;
      let lesson = await client.lesson(lessonId, lockedRevision);
      let effectiveRevision = lockedRevision ?? lesson.revision;

      let currentPosition = 0;
      let completed = false;
      let revisionNotice: string | null = null;

      if (existing) {
        if (existing.status === "completed") {
          completed = true;
          currentPosition = Math.max(0, lesson.steps.length - 1);
        } else {
          currentPosition = Math.min(
            existing.current_position,
            Math.max(0, lesson.steps.length - 1),
          );
        }
      } else {
        try {
          await client.saveProgress(lessonId, {
            locked_revision: effectiveRevision,
            current_position: 0,
            status: "in_progress",
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            const serverProg = await resolveConflictState(err);
            if (serverProg) {
              effectiveRevision = serverProg.locked_revision;
              if (serverProg.locked_revision !== lesson.revision) {
                lesson = await client.lesson(
                  lessonId,
                  serverProg.locked_revision,
                );
              }
              revisionNotice = `Đã đồng bộ phiên bản bài học v${serverProg.locked_revision} từ máy chủ.`;
              currentPosition = Math.min(
                serverProg.current_position,
                Math.max(0, lesson.steps.length - 1),
              );
              completed = serverProg.status === "completed";
            }
          }
        }
      }

      const targetStep = lesson.steps[currentPosition];
      const currentSignDetail = targetStep
        ? await client.sign(targetStep.sign_id).catch(() => null)
        : null;

      const subStep = readStoredSubStep(
        lessonId,
        effectiveRevision,
        currentPosition,
      );

      setState({
        status: "ready",
        lesson,
        lockedRevision: effectiveRevision,
        currentPosition,
        subStep,
        completed,
        signsById,
        currentSignDetail,
        revisionNotice,
      });
    } catch {
      setState({
        status: "error",
        message: "Không thể tải nội dung bài học. Vui lòng thử lại.",
      });
    }
  }, [client, lessonId, resolveConflictState]);

  useEffect(() => {
    void loadLesson();
  }, [loadLesson]);

  const activeStep =
    state.status === "ready"
      ? (state.lesson.steps[state.currentPosition] ?? null)
      : null;

  const activeSign =
    state.status === "ready" && activeStep
      ? (state.signsById[activeStep.sign_id] ?? null)
      : null;

  const quizOptions = useMemo(() => {
    if (state.status !== "ready" || !activeSign) return [];
    const allSigns = Object.values(state.signsById);
    const distractors = allSigns
      .filter((s) => s.id !== activeSign.id)
      .sort((a, b) => {
        const aSame = a.topic === activeSign.topic ? 0 : 1;
        const bSame = b.topic === activeSign.topic ? 0 : 1;
        return aSame - bSame || a.gloss.localeCompare(b.gloss);
      })
      .slice(0, 3);
    const pool = [activeSign, ...distractors].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    return pool;
  }, [state, activeSign]);

  const resetPhaseUi = () => {
    setShowHint(false);
    setSelectedChoice(null);
    setQuizFeedback(null);
    setRecallRevealed(false);
  };

  const applyServerConflict = useCallback(
    async (
      serverProg: ProgressRecord,
      currentLesson: LessonDetail,
      currentRevision: number,
    ) => {
      let nextLesson = currentLesson;
      if (serverProg.locked_revision !== currentRevision) {
        nextLesson = await client
          .lesson(currentLesson.lesson_id, serverProg.locked_revision)
          .catch(() => currentLesson);
      }
      const nextPos = Math.min(
        serverProg.current_position,
        Math.max(0, nextLesson.steps.length - 1),
      );
      const nextStep = nextLesson.steps[nextPos];
      const nextDetail = nextStep
        ? await client.sign(nextStep.sign_id).catch(() => null)
        : null;

      resetPhaseUi();
      setState((prev) =>
        prev.status === "ready"
          ? {
              ...prev,
              lesson: nextLesson,
              lockedRevision: serverProg.locked_revision,
              currentPosition: nextPos,
              subStep: readStoredSubStep(
                nextLesson.lesson_id,
                serverProg.locked_revision,
                nextPos,
              ),
              completed: serverProg.status === "completed",
              currentSignDetail: nextDetail,
              revisionNotice: `Đã đồng bộ phiên bản bài học v${serverProg.locked_revision} từ máy chủ.`,
            }
          : prev,
      );
    },
    [client],
  );

  const transitionSubStep = async (nextSubStep: LessonSubStep) => {
    if (state.status !== "ready") return;
    writeStoredSubStep(
      state.lesson.lesson_id,
      state.lockedRevision,
      state.currentPosition,
      nextSubStep,
    );
    // Persist step position via PUT /me/progress/{lessonId} after each learning step
    try {
      await client.saveProgress(state.lesson.lesson_id, {
        locked_revision: state.lockedRevision,
        current_position: state.currentPosition,
        status: "in_progress",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const serverProg = await resolveConflictState(err);
        if (serverProg) {
          await applyServerConflict(
            serverProg,
            state.lesson,
            state.lockedRevision,
          );
          return;
        }
      }
    }
    setState((prev) =>
      prev.status === "ready" ? { ...prev, subStep: nextSubStep } : prev,
    );
  };

  const handleOpenHint = () => {
    setAssisted(true);
    setShowHint(true);
  };

  const handleSelectQuizOption = async (option: SignSummary) => {
    if (state.status !== "ready" || !activeSign || submitting) return;
    setSelectedChoice(option.id);
    const isCorrect = option.id === activeSign.id;
    setSubmitting(true);
    try {
      await client.attempt({
        attempt_id: createUuidV4(),
        sign_id: activeSign.id,
        lesson_id: state.lesson.lesson_id,
        lesson_revision: state.lockedRevision,
        skill: "receptive",
        outcome: isCorrect ? "matched" : "incorrect",
        occurred_at: new Date().toISOString(),
        assisted,
        model_version: state.lesson.minimum_model_version,
      });
      setQuizFeedback({
        ok: isCorrect,
        text: isCorrect
          ? `Chính xác! ${activeSign.gloss.toUpperCase()} có nghĩa là "${activeSign.meaning_vi}".`
          : `Chưa đúng — "${option.meaning_vi}" là ký hiệu ${option.gloss.toUpperCase()}. Thử lại hoặc mở gợi ý.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const advanceToNextWord = async (
    expressiveOutcome: "matched" | "skipped",
  ) => {
    if (state.status !== "ready" || !activeSign || submitting) return;
    setSubmitting(true);
    try {
      await client.attempt({
        attempt_id: createUuidV4(),
        sign_id: activeSign.id,
        lesson_id: state.lesson.lesson_id,
        lesson_revision: state.lockedRevision,
        skill: "expressive",
        outcome: expressiveOutcome,
        occurred_at: new Date().toISOString(),
        assisted,
        model_version: state.lesson.minimum_model_version,
      });

      const nextPos = state.currentPosition + 1;
      const isDone = nextPos >= state.lesson.steps.length;

      try {
        await client.saveProgress(state.lesson.lesson_id, {
          locked_revision: state.lockedRevision,
          current_position: nextPos,
          status: isDone ? "completed" : "in_progress",
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const serverProg = await resolveConflictState(err);
          if (serverProg) {
            await applyServerConflict(
              serverProg,
              state.lesson,
              state.lockedRevision,
            );
            return;
          }
        }
        throw err;
      }

      if (isDone) {
        setState((prev) =>
          prev.status === "ready" ? { ...prev, completed: true } : prev,
        );
        return;
      }

      const nextStep = state.lesson.steps[nextPos];
      const nextDetail = nextStep
        ? await client.sign(nextStep.sign_id).catch(() => null)
        : null;

      writeStoredSubStep(
        state.lesson.lesson_id,
        state.lockedRevision,
        nextPos,
        "watch",
      );
      setAssisted(false);
      resetPhaseUi();
      setState((prev) =>
        prev.status === "ready"
          ? {
              ...prev,
              currentPosition: nextPos,
              subStep: "watch",
              currentSignDetail: nextDetail,
            }
          : prev,
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải bài học">
        <div className="h-16 animate-pulse rounded-panel bg-surface" />
        <div className="aspect-video w-full animate-pulse rounded-video bg-surface" />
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
          href="/learn"
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại trang Học</span>
        </Link>
      </div>
    );
  }

  if (state.completed) {
    return (
      <div className="mx-auto max-w-2xl rounded-panel border border-border bg-surface p-8 text-center shadow-sm">
        <CheckCircle2
          className="mx-auto h-12 w-12 text-success"
          aria-hidden="true"
        />
        <h1 className="mt-4 text-[32px] font-semibold leading-[40px] text-ink">
          {isEn ? "Lesson Complete!" : "Hoàn thành bài học!"}
        </h1>
        <p className="mt-2 text-base text-ink-muted">
          {isEn ? (
            <>
              You completed {state.lesson.steps.length} signs in{" "}
              <strong>{state.lesson.title}</strong> (v{state.lockedRevision}). Items
              have been scheduled for review.
            </>
          ) : (
            <>
              Bạn đã hoàn tất {state.lesson.steps.length} ký hiệu trong{" "}
              <strong>{state.lesson.title}</strong> (phiên bản v
              {state.lockedRevision}). Các mục đã được lên lịch ôn tập.
            </>
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/learn"
            className="inline-flex min-h-[48px] items-center justify-center rounded-input bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
          >
            {isEn ? "Back to Learn" : "Về trang Học"}
          </Link>
          <Link
            href="/review"
            className="inline-flex min-h-[48px] items-center justify-center rounded-input border border-border-strong bg-surface px-6 py-3 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
          >
            {isEn ? "Open Review Queue" : "Xem hàng đợi ôn tập"}
          </Link>
        </div>
      </div>
    );
  }

  const primaryVideo = state.currentSignDetail?.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/learn"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input px-2 py-1 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isEn ? "Back to Learn" : "Quay lại Học"}</span>
        </Link>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-input border border-border bg-surface px-3 py-1.5 font-medium text-ink-muted">
            <Lock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {isEn ? `Locked v${state.lockedRevision}` : `Khóa phiên bản v${state.lockedRevision}`}
            </span>
          </span>
          <span className="rounded-input bg-primary px-3 py-1.5 font-semibold text-primary-foreground">
            {isEn
              ? `Sign ${state.currentPosition + 1} / ${state.lesson.steps.length}`
              : `Từ ${state.currentPosition + 1} / ${state.lesson.steps.length}`}
          </span>
        </div>
      </div>

      {state.revisionNotice ? (
        <div
          role="status"
          className="rounded-input border border-warning/30 bg-warning-bg px-4 py-3 text-sm font-medium text-warning"
        >
          {state.revisionNotice}
        </div>
      ) : null}

      <header className="space-y-3">
        <h1 className="text-[24px] font-semibold leading-[32px] text-ink">
          {state.lesson.title}
        </h1>
        {/* 4-step sequence indicator */}
        <ol
          aria-label="Tiến trình 4 bước học mỗi từ"
          className="grid gap-2 sm:grid-cols-4"
        >
          {SUBSTEP_ORDER.map((stepKey) => {
            const currentIdx = SUBSTEP_ORDER.indexOf(state.subStep);
            const itemIdx = SUBSTEP_ORDER.indexOf(stepKey);
            const isCurrent = stepKey === state.subStep;
            const isDone = itemIdx < currentIdx;
            const enLabels: Record<LessonSubStep, string> = {
              watch: "1. Watch Demo",
              quiz: "2. Meaning Check",
              recall: "3. Active Recall",
              practice: "4. Camera Practice",
            };
            return (
              <li
                key={stepKey}
                aria-current={isCurrent ? "step" : undefined}
                className={`rounded-input border px-3 py-2 text-xs font-semibold ${
                  isCurrent
                    ? "border-primary bg-primary text-primary-foreground"
                    : isDone
                      ? "border-success/30 bg-success-bg text-success"
                      : "border-border bg-surface text-ink-muted"
                }`}
              >
                {isEn ? enLabels[stepKey] : SUBSTEP_LABELS[stepKey]}
              </li>
            );
          })}
        </ol>
      </header>

      {/* Main side-by-side desktop layout: video left, action right */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {state.subStep === "recall" && !recallRevealed ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-video border border-border bg-camera-surround p-6 text-center text-surface">
              <EyeOff
                className="h-10 w-10 text-surface/80"
                aria-hidden="true"
              />
              <p className="mt-3 text-xl font-semibold">Đã ẩn video mẫu</p>
              <p className="mt-2 max-w-md text-sm text-surface/80">
                Hãy hình dung và tự thực hiện ký hiệu cho nghĩa{" "}
                <strong>&ldquo;{activeSign?.meaning_vi}&rdquo;</strong> trước
                khi kiểm tra lại.
              </p>
              <button
                type="button"
                onClick={() => {
                  setAssisted(true);
                  setRecallRevealed(true);
                }}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-input border border-surface/40 bg-surface/10 px-4 py-2 text-sm font-semibold text-surface hover:bg-surface/20"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>Xem lại mẫu (gợi ý)</span>
              </button>
            </div>
          ) : (
            <SignVideoPlayer
              title={activeSign?.meaning_vi ?? "Ký hiệu"}
              gloss={
                state.subStep === "quiz" && !showHint
                  ? "?"
                  : (activeSign?.gloss ?? "SIGN")
              }
              meaningVi={
                state.subStep === "quiz" && !showHint
                  ? "Chọn nghĩa đúng ở bên cạnh"
                  : activeSign?.meaning_vi
              }
              videoUrl={primaryVideo?.object_key ?? null}
              posterUrl={activeSign?.poster_url ?? null}
            />
          )}
        </div>

        <section className="rounded-panel border border-border bg-surface p-6 shadow-sm lg:col-span-5">
          {state.subStep === "watch" && activeSign ? (
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {isEn ? "Step 1 · Watch ASL Demo" : "Bước 1 · Quan sát mẫu"}
              </p>
              <h2 className="text-[24px] font-semibold leading-[32px] text-ink">
                {isEn
                  ? activeSign.gloss.toUpperCase()
                  : `${activeSign.gloss.toUpperCase()} — ${activeSign.meaning_vi}`}
              </h2>
              <p className="text-sm leading-6 text-ink-muted">
                {getSignInstruction(
                  activeSign.gloss,
                  locale,
                  state.currentSignDetail?.instructions_vi ??
                    "Quan sát hình bàn tay, hướng chuyển động và tốc độ chậm 0.5× nếu cần.",
                )}
              </p>
              <button
                type="button"
                onClick={() => void transitionSubStep("quiz")}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-input bg-primary px-5 py-3 text-base font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
              >
                <span>{isEn ? "Next: Quick Check" : "Tiếp theo: Chọn nghĩa"}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {state.subStep === "quiz" && activeSign ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  {isEn ? "Step 2 · Quick Recognition Check" : "Bước 2 · Chọn nghĩa đúng"}
                </p>
                <button
                  type="button"
                  onClick={handleOpenHint}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-input border border-border-strong px-3 py-1 text-xs font-semibold text-ink hover:bg-canvas"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isEn ? "Show Hint" : "Xem lại gợi ý"}</span>
                </button>
              </div>

              <h2 className="text-xl font-semibold text-ink">
                {isEn ? "Which ASL sign matches this video?" : "Ký hiệu vừa xem có nghĩa là gì?"}
              </h2>

              {showHint ? (
                <div className="rounded-input border border-warning/30 bg-warning-bg p-3 text-sm text-warning">
                  {isEn
                    ? `Hint: ${activeSign.gloss.toUpperCase()} belongs to topic "${activeSign.topic}".`
                    : `Gợi ý: ${activeSign.gloss.toUpperCase()} thuộc chủ đề ${activeSign.topic}. (Lượt này được đánh dấu có trợ giúp)`}
                </div>
              ) : null}

              <div className="grid gap-2.5">
                {quizOptions.map((opt) => {
                  const isSelected = selectedChoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSelectQuizOption(opt)}
                      className={`flex min-h-[48px] items-center justify-between rounded-input border px-4 py-3 text-left text-base font-semibold transition-colors duration-state ${
                        isSelected
                          ? "border-primary bg-canvas text-ink"
                          : "border-border-strong bg-surface text-ink hover:bg-canvas"
                      }`}
                    >
                      <span>{isEn ? opt.gloss.toUpperCase() : opt.meaning_vi}</span>
                      <span className="text-xs font-medium uppercase text-ink-muted">
                        {isEn ? opt.meaning_vi : opt.gloss}
                      </span>
                    </button>
                  );
                })}
              </div>

              {quizFeedback ? (
                <div
                  role="status"
                  className={`rounded-input border p-3 text-sm font-medium ${
                    quizFeedback.ok
                      ? "border-success/30 bg-success-bg text-success"
                      : "border-error/30 bg-error-bg text-error"
                  }`}
                >
                  {quizFeedback.text}
                </div>
              ) : null}

              {quizFeedback?.ok ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowHint(false);
                    void transitionSubStep("recall");
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-input bg-primary px-5 py-3 text-base font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
                >
                  <span>{isEn ? "Next: Recall & Practice" : "Tiếp theo: Ẩn mẫu và tự nhớ"}</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          {state.subStep === "recall" && activeSign ? (
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {isEn ? "Step 3 · Active Recall" : "Bước 3 · Tự nhớ lại ký hiệu"}
              </p>
              <h2 className="text-[24px] font-semibold leading-[32px] text-ink">
                {isEn
                  ? `Recall: ${activeSign.gloss.toUpperCase()}`
                  : `Tự nhớ: "${activeSign.meaning_vi}"`}
              </h2>
              <p className="text-sm leading-6 text-ink-muted">
                {isEn
                  ? "Visualize hand position and movement before practicing with your camera."
                  : "Thử nhớ lại vị trí bàn tay và hướng chuyển động trước khi mở camera luyện tập."}
              </p>

              <button
                type="button"
                onClick={() => void transitionSubStep("practice")}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-input bg-primary px-5 py-3 text-base font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
              >
                <Camera className="h-5 w-5" aria-hidden="true" />
                <span>{isEn ? "Next: Open Practice Camera" : "Tiếp theo: Mở camera luyện"}</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void advanceToNextWord("skipped")}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isEn
                    ? "Skip camera & continue"
                    : "Không dùng camera — Hoàn tất phần Hiểu"}
                </span>
              </button>
            </div>
          ) : null}

          {state.subStep === "practice" && activeSign ? (
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Bước 4 · Luyện ký hiệu
              </p>
              <PracticeCameraPanel
                signId={activeSign.id}
                targetGloss={activeSign.gloss}
                targetMeaningVi={activeSign.meaning_vi}
                lessonId={state.lesson.lesson_id}
                lessonRevision={state.lockedRevision}
                assisted={assisted}
                onContinueAfterMatch={() => void advanceToNextWord("matched")}
                onContinueWithoutCamera={() =>
                  void advanceToNextWord("skipped")
                }
              />
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
