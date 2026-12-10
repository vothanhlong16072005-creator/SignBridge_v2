import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
type RecommendationsResult = z.infer<typeof contracts.recommendationsResult>;
type AssistantChatResult = z.infer<typeof contracts.assistantChatResult>;

const MOBILE_PLACEMENT_QUESTIONS = [
  {
    id: "q1",
    prompt: "Từ chỉ thời gian trong ASL thường đặt ở vị trí nào?",
    options: ["Đầu câu", "Cuối câu"],
    correctIndex: 0,
  },
  {
    id: "q2",
    prompt: "Ký hiệu WATER dùng hình dạng bàn tay nào?",
    options: ["Chữ W chạm cằm", "Nắm tay chạm ngực"],
    correctIndex: 0,
  },
  {
    id: "q3",
    prompt: "Khi mới quan sát video mẫu chi tiết tay, nên dùng tốc độ nào?",
    options: ["2.0x", "0.5x – 0.75x"],
    correctIndex: 1,
  },
  {
    id: "q4",
    prompt: "Đánh vần tên riêng từng chữ cái gọi là gì?",
    options: ["Fingerspelling", "Lặp danh từ"],
    correctIndex: 0,
  },
  {
    id: "q5",
    prompt: "Câu phủ định ASL đi kèm biểu cảm nào?",
    options: ["Lắc đầu nhẹ", "Nhắm mắt"],
    correctIndex: 0,
  },
] as const;

export function LearnScreen({
  onOpenLesson,
  onOpenSign,
}: {
  onOpenLesson: (lessonId: string) => void;
  onOpenSign?: (signId: string) => void;
}) {
  const { activeUid, client, repo, isOnline, syncOutboxNow, theme, locale, colors } =
    useMobile();
  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroSlideY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroOpacity, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.timing(heroSlideY, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start();
  }, [heroOpacity, heroSlideY]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progressList, setProgressList] = useState<StoredLessonProgress[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [savedLessonIds, setSavedLessonIds] = useState<string[]>([]);
  const [lessonFilter, setLessonFilter] = useState<"all" | "saved">("all");
  const [recommendations, setRecommendations] = useState<RecommendationsResult | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizNotice, setQuizNotice] = useState<string | null>(null);
  const [chatPrompt, setChatPrompt] = useState("");
  const [chatReply, setChatReply] = useState<AssistantChatResult | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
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
          const [lessonsRes, reviewsRes, signsRes, savedRes, recRes] = await Promise.all([
            client.lessons({ limit: 50 }),
            client.reviews({ limit: 50 }),
            client.signs({ limit: 50 }),
            client.savedLessons({ limit: 50 }).catch(() => ({ items: [], next_cursor: null })),
            client.recommendations().catch(() => null),
          ]);
          if (lessonsRes.items.length > 0) {
            nextLessons = lessonsRes.items;
          }
          nextReviews = reviewsRes.items;
          setSavedLessonIds(savedRes.items.map((item) => item.lesson_id));
          setRecommendations(recRes);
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

  const handleSubmitQuiz = async () => {
    if (!isOnline) return;
    let score = 0;
    for (const q of MOBILE_PLACEMENT_QUESTIONS) {
      if (quizAnswers[q.id] === q.correctIndex) score += 1;
    }
    const level: "beginner" | "intermediate" | "advanced" =
      score >= 4 ? "advanced" : score >= 2 ? "intermediate" : "beginner";
    await client.saveLearningProfile({
      daily_goal_xp: 50,
      level,
      preferred_topics: ["food"],
      placement_score: score,
    });
    const nextRec = await client.recommendations().catch(() => null);
    if (nextRec) setRecommendations(nextRec);
    setQuizNotice(`Đã lưu kết quả ${score}/5 câu (${level}).`);
    setQuizOpen(false);
  };

  const handleAskAssistant = async () => {
    const trimmed = chatPrompt.trim();
    if (!trimmed || !isOnline || chatBusy) return;
    setChatBusy(true);
    try {
      const res = await client.assistantChat({ message: trimmed, locale: "vi" });
      setChatReply(res);
      setChatPrompt("");
    } finally {
      setChatBusy(false);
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
      style={[styles.scroll, { backgroundColor: colors.canvas }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void loadDashboard()} />
      }
    >
      <Animated.View
        style={[
          styles.heroBanner,
          {
            backgroundColor: colors.heroStart,
            borderColor: colors.border,
            opacity: heroOpacity,
            transform: [{ translateY: heroSlideY }],
          },
        ]}
      >
        <View style={styles.heroTextCol}>
          <Text style={[styles.heroKicker, { color: colors.heroInk }]}>
            {locale === "en" ? "OCEAN SKY · BILINGUAL ASL" : "OCEAN SKY · HỌC ASL SONG NGỮ"}
          </Text>
          <Text style={[styles.heroTitle, { color: colors.heroInk }]}>
            {locale === "en"
              ? "Master ASL naturally with instant AI feedback."
              : "Học ký hiệu ASL tự nhiên với phản hồi AI tức thì."}
          </Text>
          <View style={styles.heroStatsRow}>
            <View style={[styles.heroStatPill, { backgroundColor: colors.surface }]}>
              <Text style={[styles.heroStatText, { color: colors.ink }]}>66+ Signs</Text>
            </View>
            <View style={[styles.heroStatPill, { backgroundColor: colors.surface }]}>
              <Text style={[styles.heroStatText, { color: colors.ink }]}>51 Videos</Text>
            </View>
            <View style={[styles.heroStatPill, { backgroundColor: colors.surface }]}>
              <Text style={[styles.heroStatText, { color: colors.ink }]}>28 AI Classes</Text>
            </View>
          </View>
        </View>
        <Image
          source={require("../../assets/ui/hero-signer.jpg")}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel={
            locale === "en"
              ? "Instructor demonstrating Hello sign in ASL"
              : "Người hướng dẫn thực hiện ký hiệu Xin chào ASL"
          }
        />
      </Animated.View>

      <Text style={[styles.kicker, { color: colors.primary }]}>
        {locale === "en" ? "Learning Path" : "Lộ trình học"}
      </Text>
      <Text style={[styles.pageTitle, { color: colors.ink }]}>
        {locale === "en" ? "Learn Today" : "Học hôm nay"}
      </Text>
      {!isOnline ? (
        <View style={styles.offlineBanner} accessibilityLiveRegion="polite">
          <Text style={styles.offlineBannerText}>
            Đang ngoại tuyến — Bài học đã tải vẫn hoạt động đầy đủ và lưu vào
            hàng đợi đồng bộ.
          </Text>
        </View>
      ) : null}

      {featuredLesson ? (
        <View
          style={[
            styles.featuredCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.featuredTag, { color: colors.primary }]}>
            {inProgress ? "Bài đang học dở" : "Bài học đề xuất"}
          </Text>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>
            {featuredLesson.title}
          </Text>
          <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
            {inProgress
              ? `Đang ở bước ${inProgress.current_position + 1} · Khóa phiên bản v${inProgress.locked_revision}`
              : `Phiên bản v${featuredLesson.revision} · Học được khi ngoại tuyến`}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenLesson(featuredLesson.lesson_id)}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor:
                  pressed && theme === "light" ? colors.primaryPressed : colors.primary,
              },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
              Tiếp tục bài
            </Text>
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

      {/* Adaptive Path + Placement Mini-Check */}
      {isOnline ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Lộ trình gợi ý cho bạn</Text>
          {recommendations ? (
            <View style={{ gap: SPACING.xs }}>
              <Text style={styles.mutedText}>
                Trình độ: {recommendations.level} · Mục tiêu: {recommendations.recommended_daily_xp} XP/ngày · Cần ôn: {recommendations.due_reviews_count}
              </Text>
              {recommendations.recommendations.slice(0, 2).map((rec) => (
                <View key={rec.lesson_id} style={styles.rowItem}>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.itemTitle}>{rec.title}</Text>
                    <Text style={styles.mutedText}>{rec.reason_vi}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onOpenLesson(rec.lesson_id)}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>Học ngay</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          {quizNotice ? (
            <View style={styles.successBanner}>
              <Text style={styles.successBannerText}>{quizNotice}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => setQuizOpen((prev) => !prev)}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>
              {quizOpen ? "Đóng kiểm tra trình độ" : "Kiểm tra đầu vào (5 câu)"}
            </Text>
          </Pressable>

          {quizOpen ? (
            <View style={{ gap: SPACING.sm }}>
              {MOBILE_PLACEMENT_QUESTIONS.map((q, idx) => (
                <View key={q.id} style={{ gap: SPACING.xs }}>
                  <Text style={styles.itemTitle}>
                    Câu {idx + 1}: {q.prompt}
                  </Text>
                  <View style={styles.reviewActions}>
                    {q.options.map((opt, optIdx) => {
                      const selected = quizAnswers[q.id] === optIdx;
                      return (
                        <Pressable
                          key={opt}
                          accessibilityRole="button"
                          onPress={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          style={selected ? styles.primaryBtnCompact : styles.outlineBtn}
                        >
                          <Text style={selected ? styles.primaryBtnText : styles.outlineBtnText}>
                            {opt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSubmitQuiz()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Lưu &amp; tối ưu lộ trình</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Inline RAG ASL Assistant */}
      {isOnline ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Trợ lý ASL</Text>
          <TextInput
            accessibilityLabel="Hỏi Trợ lý ASL"
            value={chatPrompt}
            onChangeText={setChatPrompt}
            placeholder="Ví dụ: Ký hiệu water là gì?"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            disabled={chatBusy}
            onPress={() => void handleAskAssistant()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>
              {chatBusy ? "Đang trả lời…" : "Hỏi Trợ lý ASL"}
            </Text>
          </Pressable>
          {chatReply ? (
            <View style={{ gap: SPACING.xs }}>
              <Text style={styles.bodyText}>{chatReply.reply}</Text>
              <View style={styles.reviewActions}>
                {chatReply.referenced_signs.map((sign) => (
                  <Pressable
                    key={sign.id}
                    accessibilityRole="button"
                    onPress={() => onOpenSign?.(sign.id)}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>
                      {sign.gloss.toUpperCase()} ({sign.meaning_vi})
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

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
  heroBanner: {
    borderRadius: RADII.panel,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
    overflow: "hidden",
  },
  heroTextCol: {
    gap: SPACING.sm,
  },
  heroKicker: {
    ...TYPOGRAPHY.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  heroTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
  },
  heroStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  heroStatPill: {
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  heroStatText: {
    ...TYPOGRAPHY.caption,
    fontWeight: "700",
  },
  heroImage: {
    width: "100%",
    height: 180,
    borderRadius: RADII.panel,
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
  input: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
  },
});
