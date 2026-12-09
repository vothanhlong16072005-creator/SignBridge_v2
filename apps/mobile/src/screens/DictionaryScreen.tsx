import React, { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

type SignSummary = z.infer<typeof contracts.signSummary>;

export function DictionaryScreen({
  query,
  topic,
  onChangeQuery,
  onChangeTopic,
  onSelectSign,
  onOpenReverseSearch,
}: {
  query: string;
  topic: string;
  onChangeQuery: (value: string) => void;
  onChangeTopic: (value: string) => void;
  onSelectSign: (signId: string) => void;
  onOpenReverseSearch: () => void;
}) {
  const { activeUid, client, repo, isOnline } = useMobile();
  const [signs, setSigns] = useState<SignSummary[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSigns = useCallback(async () => {
    setLoading(true);
    try {
      if (activeUid) {
        const localSigns = await repo.listSigns(activeUid, {
          query: query || undefined,
          topic: topic || undefined,
        });
        if (localSigns.length > 0 || !isOnline) {
          const allLocal = await repo.listSigns(activeUid);
          setTopics(
            Array.from(new Set(allLocal.map((s) => s.sign.topic))).sort(),
          );
          setSigns(localSigns.map((s) => s.sign));
          if (!isOnline) {
            setLoading(false);
            return;
          }
        }
      }

      if (isOnline) {
        const res = await client.signs({
          q: query.trim() || undefined,
          topic: topic || undefined,
          limit: 50,
        });
        setSigns(res.items);
        if (!query && !topic) {
          setTopics(Array.from(new Set(res.items.map((s) => s.topic))).sort());
        }
      }
    } catch {
      // Retain local cached results when offline
    } finally {
      setLoading(false);
    }
  }, [activeUid, client, isOnline, query, repo, topic]);

  useEffect(() => {
    void loadSigns();
  }, [loadSigns]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.kicker}>Từ điển ASL · Việt</Text>
      <Text style={styles.pageTitle}>Tra cứu ký hiệu</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tra ngược ký hiệu bằng camera"
        onPress={onOpenReverseSearch}
        style={styles.reverseBtn}
      >
        <Text style={styles.reverseBtnText}>
          {isOnline
            ? "Tra ngược bằng camera"
            : "Tra ngược bằng camera (cần mạng)"}
        </Text>
      </Pressable>

      <TextInput
        accessibilityLabel="Tìm ký hiệu theo tiếng Việt có hoặc không dấu, tiếng Anh"
        autoFocus
        value={query}
        onChangeText={onChangeQuery}
        placeholder="Tìm ký hiệu (vd: nuoc, water, cam on)..."
        placeholderTextColor={COLORS.inkMuted}
        style={styles.searchInput}
      />

      {/* Topic filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.topicRow}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: topic === "" }}
          onPress={() => onChangeTopic("")}
          style={[styles.chip, topic === "" && styles.chipActive]}
        >
          <Text style={[styles.chipText, topic === "" && styles.chipTextActive]}>
            Tất cả chủ đề
          </Text>
        </Pressable>
        {topics.map((item) => {
          const selected = topic === item;
          return (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChangeTopic(selected ? "" : item)}
              style={[styles.chip, selected && styles.chipActive]}
            >
              <Text
                style={[styles.chipText, selected && styles.chipTextActive]}
              >
                {item}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading && signs.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.mutedText}>Đang tải danh sách từ điển…</Text>
        </View>
      ) : signs.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.bodyText}>
            Không tìm thấy ký hiệu phù hợp với bộ lọc hiện tại.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onChangeQuery("");
              onChangeTopic("");
            }}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>Xóa bộ lọc</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.listCard}>
          {signs.map((sign) => (
            <Pressable
              key={sign.id}
              accessibilityRole="button"
              onPress={() => onSelectSign(sign.id)}
              style={({ pressed }) => [
                styles.signRow,
                pressed && styles.signRowPressed,
              ]}
            >
              <View style={styles.signRowText}>
                <Text style={styles.signGloss}>{sign.gloss.toUpperCase()}</Text>
                <Text style={styles.signMeaning}>{sign.meaning_vi}</Text>
                <Text style={styles.mutedText}>Chủ đề: {sign.topic}</Text>
              </View>
              <Text style={styles.chevron}>Xem ›</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  kicker: { ...TYPOGRAPHY.label, color: COLORS.primary },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  searchInput: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
    color: COLORS.ink,
  },
  topicRow: { gap: SPACING.sm },
  chip: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  chipTextActive: { color: COLORS.primaryForeground },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  listCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
  },
  signRow: {
    minHeight: 64,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  signRowPressed: { backgroundColor: COLORS.canvas },
  signRowText: { flex: 1, paddingRight: SPACING.sm },
  signGloss: { ...TYPOGRAPHY.body, fontWeight: "700", color: COLORS.ink },
  signMeaning: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.caption, color: COLORS.inkMuted },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  chevron: { ...TYPOGRAPHY.label, color: COLORS.primary },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  reverseBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  reverseBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
});

