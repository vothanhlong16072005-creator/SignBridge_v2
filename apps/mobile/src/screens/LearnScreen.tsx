import React, { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import { createUuidV4 } from "@/lib/utils/uuid";
import type { StoredLessonProgress } from "@/storage/offline-repository";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

type Lesson = z.infer<typeof contracts.lesson>;
type Review = z.infer<typeof contracts.review>;
type SignSummary = z.infer<typeof contracts.signSummary>;

export function LearnScreen({
  onOpenLesson,
}: {
  onOpenLesson: (lessonId: string) => void;
}) {
  const { activeUid, client, repo, isOnline, syncOutboxNow } = useMobile();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progressList, setProgressList] = useState<StoredLessonProgress[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [savedLessonIds, setSavedLessonIds] = useState<string[]>([]);
  const [lessonFilter, setLessonFilter] = useState<"all" | "saved">("all");
  const [signsById, setSignsById] = useState<Record<string, SignSummary>>({});
  const [loading, setLoading] = useState(true);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!activeUid) {
      setLessons([]);
      setProgressList([]);
      setReviews([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [localLessons, localProgress, localSigns] = await Promise.all([
        repo.listLessons(activeUid),
        repo.listProgress(activeUid),
        repo.listSigns(activeUid),
      ]);

      const signMap: Record<string, SignSummary> = {};
      for (const item of localSigns) {
        signMap[item.sign.id] = item.sign;
      }

      let nextLessons: Lesson[] = localLessons.map((l) => ({
        lesson_id: l.lesson_id,
        title: l.title,
        revision: l.revision,
        pack_id: l.pack_id,
      }));
      let nextReviews: Review[] = [];

      if (isOnline) {
        try {
          const [lessonsRes, reviewsRes, signsRes, savedRes] = await Promise.all([
            client.lessons({ limit: 50 }),
            client.reviews({ limit: 50 }),
            client.signs({ limit: 50 }),
            client.savedLessons({ limit: 50 }).catch(() => ({ items: [], next_cursor: null })),
          ]);
          if (lessonsRes.items.length > 0) {
            nextLessons = lessonsRes.items;
          }
          nextReviews = reviewsRes.items;
          setSavedLessonIds(savedRes.items.map((item) => item.lesson_id));
          for (const s of signsRes.items) {
            signMap[s.id] = s;
          }
        } catch {
          // Offline or unreachable: seamlessly render local SQLite pack data
        }
      }

      setLessons(nextLessons);
      setProgressList(localProgress);
      setReviews(nextReviews);
      setSignsById(signMap);
    } finally {
      setLoading(false);
    }
  }, [activeUid, client, isOnline, repo]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleReviewOutcome = async (
    item: Review,
    outcome: "matched" | "incorrect",
  ) => {
    if (!activeUid) return;
    await repo.recordAttemptAndProgress({
      uid: activeUid,
      attempt: {
        attempt_id: createUuidV4(),
        sign_id: item.sign_id,
        lesson_id: null,
        lesson_revision: null,
        skill: item.skill,
        outcome,
        occurred_at: new Date().toISOString(),
        assisted: false,
      },
    });
    setReviewNotice(
      outcome === "matched"
        ? "Đã ghi nhận lượt ôn thành công."
        : "Đã lên lịch ôn lại sớm hơn.",
    );
    if (isOnline) {
      void syncOutboxNow();
    }
    await loadDashboard();
  };

  const handleToggleSaveLesson = async (lessonId: string) => {
    if (!isOnline) return;
    const isSaved = savedLessonIds.includes(lessonId);
    if (isSaved) {
      await client.unsaveLesson(lessonId);
      setSavedLessonIds((prev) => prev.filter((id) => id !== lessonId));
    } else {
      await client.saveLesson(lessonId);
      setSavedLessonIds((prev) => (prev.includes(lessonId) ? prev : [...prev, lessonId]));
    }
  };

  const inProgress = progressList.find((p) => p.status === "in_progress") ?? null;
  const displayedLessons =
    lessonFilter === "saved"
      ? lessons.filter((l) => savedLessonIds.includes(l.lesson_id))
      : lessons;
  const featuredLesson =
    (inProgress
      ? lessons.find((l) => l.lesson_id === inProgress.lessonId)
      : null) ??
    lessons[0] ??
    null;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void loadDashboard()} />
      }
    >
      <Text style={styles.kicker}>Lộ trình học</Text>
      <Text style={styles.pageTitle}>Học hôm nay</Text>
      {!isOnline ? (
        <View style={styles.offlineBanner} accessibilityLiveRegion="polite">
          <Text style={styles.offlineBannerText}>
            Đang ngoại tuyến — Bài học đã tải vẫn hoạt động đầy đủ và lưu vào
            hàng đợi đồng bộ.
          </Text>
        </View>
      ) : null}

      {featuredLesson ? (
        <View style={styles.featuredCard}>
          <Text style={styles.featuredTag}>
            {inProgress ? "Bài đang học dở" : "Bài học đề xuất"}
          </Text>
          <Text style={styles.sectionTitle}>{featuredLesson.title}</Text>
          <Text style={styles.mutedText}>
            {inProgress
              ? `Đang ở bước ${inProgress.current_position + 1} · Khóa phiên bản v${inProgress.locked_revision}`
              : `Phiên bản v${featuredLesson.revision} · Học được khi ngoại tuyến`}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenLesson(featuredLesson.lesson_id)}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.primaryBtnPressed,
            ]}
          >
            <Text style={styles.primaryBtnText}>Tiếp tục bài</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.bodyText}>
            Chưa có bài học nào trong máy. Vào tab Cá nhân để tải gói học
            offline hoặc bật mạng.
          </Text>
        </View>
      )}

      {/* Pilot Lesson List */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Danh sách bài học</Text>
        <View style={styles.reviewActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setLessonFilter("all")}
            style={lessonFilter === "all" ? styles.primaryBtnCompact : styles.outlineBtn}
          >
            <Text style={lessonFilter === "all" ? styles.primaryBtnText : styles.outlineBtnText}>
              Tất cả ({lessons.length})
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setLessonFilter("saved")}
            style={lessonFilter === "saved" ? styles.primaryBtnCompact : styles.outlineBtn}
          >
            <Text style={lessonFilter === "saved" ? styles.primaryBtnText : styles.outlineBtnText}>
              Đã lưu ({savedLessonIds.length})
            </Text>
          </Pressable>
        </View>
        {displayedLessons.length === 0 ? (
          <Text style={styles.mutedText}>
            Chưa có bài học nào trong danh sách đã lưu.
          </Text>
        ) : (
          displayedLessons.map((lesson) => {
            const prog = progressList.find((p) => p.lessonId === lesson.lesson_id);
            const isSaved = savedLessonIds.includes(lesson.lesson_id);
            const statusLabel =
              prog?.status === "completed"
                ? "Đã hoàn thành"
                : prog?.status === "in_progress"
                  ? `Đang học (bước ${prog.current_position + 1})`
                  : "Chưa bắt đầu";
            return (
              <View key={lesson.lesson_id} style={styles.rowItem}>
                <View style={styles.rowTextWrap}>
                  <Text style={styles.itemTitle}>{lesson.title}</Text>
                  <Text style={styles.mutedText}>
                    v{lesson.revision} · {statusLabel}
                  </Text>
                </View>
                <View style={styles.reviewActions}>
                  {isOnline ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleToggleSaveLesson(lesson.lesson_id)}
                      style={styles.outlineBtn}
                    >
                      <Text style={styles.outlineBtnText}>
                        {isSaved ? "Đã lưu" : "Lưu bài"}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onOpenLesson(lesson.lesson_id)}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>
                      {prog?.status === "in_progress" ? "Tiếp tục" : "Mở bài"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Due Reviews (Receptive & Expressive separated) */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Hàng đợi ôn đến hạn</Text>
        {reviewNotice ? (
          <View style={styles.successBanner}>
            <Text style={styles.successBannerText}>{reviewNotice}</Text>
          </View>
        ) : null}
        {reviews.length === 0 ? (
          <Text style={styles.mutedText}>
            Chưa có từ nào đến hạn ôn ngay lúc này.
          </Text>
        ) : (
          reviews.map((item) => {
            const sign = signsById[item.sign_id];
            return (
              <View
                key={`${item.sign_id}-${item.skill}`}
                style={styles.rowItem}
              >
                <View style={styles.rowTextWrap}>
                  <Text style={styles.itemTitle}>
                    {sign ? sign.gloss.toUpperCase() : item.sign_id}
                  </Text>
                  <Text style={styles.mutedText}>
                    {sign?.meaning_vi ?? "—"} · Kỹ năng:{" "}
                    {item.skill === "receptive" ? "Hiểu" : "Tự ký"}
                  </Text>
                </View>
                <View style={styles.reviewActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleReviewOutcome(item, "incorrect")}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>Ôn lại</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleReviewOutcome(item, "matched")}
                    style={styles.primaryBtnCompact}
                  >
                    <Text style={styles.primaryBtnText}>Đã nhớ</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  kicker: { ...TYPOGRAPHY.label, color: COLORS.primary },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    color: COLORS.ink,
    marginBottom: SPACING.sm,
  },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, fontWeight: "400", color: COLORS.inkMuted },
  itemTitle: { ...TYPOGRAPHY.body, fontWeight: "600", color: COLORS.ink },
  offlineBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(120, 73, 0, 0.35)",
    backgroundColor: COLORS.warningBg,
    padding: SPACING.md,
  },
  offlineBannerText: { ...TYPOGRAPHY.label, color: COLORS.warning },
  successBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(23, 96, 69, 0.35)",
    backgroundColor: COLORS.successBg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  successBannerText: { ...TYPOGRAPHY.label, color: COLORS.success },
  featuredCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  featuredTag: { ...TYPOGRAPHY.caption, color: COLORS.primary, fontWeight: "700" },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  rowItem: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  rowTextWrap: { flex: 1, minWidth: 160 },
  reviewActions: { flexDirection: "row", gap: SPACING.sm },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
    marginTop: SPACING.sm,
  },
  primaryBtnCompact: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnPressed: { backgroundColor: COLORS.primaryPressed },
  primaryBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
});
