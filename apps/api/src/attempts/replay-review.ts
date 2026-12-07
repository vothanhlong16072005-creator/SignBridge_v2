import { replayAttempts } from "@signbridge/shared-domain";
import type { Attempt } from "@signbridge/shared-domain";

const maxIntervalDays = 36_500;
const dayMs = 86_400_000;
type Review = ReturnType<typeof replayAttempts>["reviews"][number];

export function replayReview(history: readonly [Attempt, ...Attempt[]]): Review {
  try {
    const [review] = replayAttempts(history).reviews;
    if (review && review.interval_days <= maxIntervalDays) return review;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }

  // The shared replay grows intervals without a storage limit. Preserve its
  // ease and repetition rules while keeping long schedules representable.
  let ease = 2.5;
  let repetitions = 0;
  let interval_days = 1;
  let latest = history[0];
  const ordered = [...history].sort((left, right) =>
    Date.parse(left.occurred_at) - Date.parse(right.occurred_at) || left.attempt_id.localeCompare(right.attempt_id));
  for (const attempt of ordered) {
    if (attempt.outcome === "skipped" || attempt.outcome === "insufficient_signal") continue;
    const quality = attempt.outcome === "incorrect" ? 2 : attempt.assisted ? 3 : 5;
    repetitions = quality < 3 ? 0 : repetitions + 1;
    interval_days = repetitions <= 1 ? 1 : repetitions === 2 ? 6
      : Math.min(maxIntervalDays, Math.round(interval_days * ease));
    ease = Math.max(1.3, ease + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    latest = attempt;
  }
  return { sign_id: latest.sign_id, skill: latest.skill, ease, repetitions, interval_days,
    due_at: new Date(Date.parse(latest.occurred_at) + interval_days * dayMs).toISOString() };
}
