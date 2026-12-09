import { Injectable } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import type { z } from "zod";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { lessonSummary, publicLessonsAt } from "../lessons/published-lesson.js";
import { publicSign } from "../signs/published-content.js";

type LearningProfileInput = z.infer<typeof contracts.learningProfileInput>;

@Injectable()
export class RecommendationsService {
  constructor(private readonly database: Database) {}

  async getLearningProfile(userId: UserId) {
    const row = await this.database.userLearningProfile.findUnique({ where: { user_id: userId } });
    if (!row) {
      return {
        daily_goal_xp: 30,
        level: "beginner" as const,
        preferred_topics: [] as string[],
        placement_score: null,
        updated_at: null,
      };
    }
    return contracts.learningProfileResult.parse({
      daily_goal_xp: row.daily_goal_xp,
      level: row.level,
      preferred_topics: row.preferred_topics,
      placement_score: row.placement_score,
      updated_at: row.updated_at.toISOString(),
    });
  }

  async saveLearningProfile(userId: UserId, input: LearningProfileInput) {
    return this.database.withUserLock(userId, async tx => {
      const topics = [...new Set(input.preferred_topics.map(t => t.trim().toLowerCase()).filter(Boolean))];
      const row = await tx.userLearningProfile.upsert({
        where: { user_id: userId },
        create: {
          user_id: userId,
          daily_goal_xp: input.daily_goal_xp,
          level: input.level,
          preferred_topics: topics,
          placement_score: input.placement_score ?? null,
        },
        update: {
          daily_goal_xp: input.daily_goal_xp,
          level: input.level,
          preferred_topics: topics,
          placement_score: input.placement_score ?? null,
        },
      });
      return contracts.learningProfileResult.parse({
        daily_goal_xp: row.daily_goal_xp,
        level: row.level,
        preferred_topics: row.preferred_topics,
        placement_score: row.placement_score,
        updated_at: row.updated_at.toISOString(),
      });
    });
  }

  async getRecommendations(userId: UserId) {
    const available = publicLessonsAt();
    const [profile, dueReviewsCount, progressRows, lessonRows] = await Promise.all([
      this.getLearningProfile(userId),
      this.database.reviewState.count({
        where: { user_id: userId, sign: publicSign, due_at: { lte: new Date() } },
      }),
      this.database.userLessonProgress.findMany({ where: { user_id: userId } }),
      this.database.lesson.findMany({
        where: { revisions: { some: available } },
        orderBy: { id: "asc" },
        include: {
          revisions: {
            where: available,
            orderBy: { revision: "desc" },
            take: 1,
            include: {
              pack: true,
              steps: {
                include: { sign: { select: { published: { select: { topic: true } } } } },
              },
            },
          },
        },
      }),
    ]);

    const progressMap = new Map(progressRows.map(p => [p.lesson_id, p]));
    const preferred = new Set(profile.preferred_topics.map(t => t.toLowerCase()));

    const scored = lessonRows
      .filter(l => l.revisions[0] && l.revisions[0].pack)
      .map(l => {
        const rev = l.revisions[0]!;
        const prog = progressMap.get(l.id);
        const topics = new Set(rev.steps.map(s => (s.sign.published?.topic ?? "").toLowerCase()).filter(Boolean));
        const matchesTopic = [...topics].some(t => preferred.has(t));

        let score = 20;
        let priority: "high" | "medium" | "low" = "medium";
        let reason_vi = `Bài học phù hợp mục tiêu ${profile.daily_goal_xp} XP/ngày (${profile.level}).`;

        if (prog?.status === "in_progress") {
          score = 100;
          priority = "high";
          reason_vi = `Bạn đang học dở ở bước ${prog.current_position + 1} — hãy tiếp tục hoàn thành bài này.`;
        } else if (matchesTopic && prog?.status !== "completed") {
          score = 70;
          priority = "high";
          reason_vi = "Khớp chủ đề bạn đã chọn ưu tiên trong hồ sơ học tập.";
        } else if (prog?.status === "completed") {
          score = 5;
          priority = "low";
          reason_vi = "Đã hoàn thành — có thể mở lại để củng cố trí nhớ.";
        } else if (dueReviewsCount > 0) {
          score = 35;
          priority = "medium";
          reason_vi = `Hiện có ${dueReviewsCount} từ đến hạn ôn trước hoặc sau bài mới này.`;
        }

        return {
          score,
          item: {
            ...lessonSummary(rev),
            reason_vi,
            priority,
            completed_steps: prog?.current_position ?? 0,
          },
        };
      })
      .sort((a, b) => b.score - a.score || a.item.lesson_id.localeCompare(b.item.lesson_id));

    return {
      level: profile.level,
      recommended_daily_xp: profile.daily_goal_xp,
      due_reviews_count: dueReviewsCount,
      recommendations: scored.map(s => s.item),
    };
  }
}

