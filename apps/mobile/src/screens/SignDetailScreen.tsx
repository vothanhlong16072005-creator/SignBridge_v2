import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import { resolveMobilePlaybackUrl } from "@/lib/media-url";
import { VideoPlayerBox } from "@/screens/VideoPlayerBox";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

type SignDetail = z.infer<typeof contracts.signDetail>;

export function SignDetailScreen({
  signId,
  onBackToResults,
  onPracticeSign,
}: {
  signId: string;
  onBackToResults: () => void;
  onPracticeSign: (sign: SignDetail) => void;
}) {
  const { activeUid, apiBaseUrl, client, repo, isOnline } = useMobile();
  const [sign, setSign] = useState<SignDetail | null>(null);
  const [localVideoUri, setLocalVideoUri] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      if (activeUid) {
        const cached = await repo.getSign(activeUid, signId);
        if (cached) {
          setSign(cached.sign);
          setLocalVideoUri(cached.localVideoUri);
        }
      }

      if (isOnline) {
        const [detail, savedPage] = await Promise.all([
          client.sign(signId),
          client.savedSigns({ limit: 50 }).catch(() => ({
            items: [],
            next_cursor: null,
          })),
        ]);
        setSign(detail);
        setSaved(savedPage.items.some((s) => s.id === signId));
      }
    } finally {
      setLoading(false);
    }
  }, [activeUid, client, isOnline, repo, signId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleToggleSaved = async () => {
    if (!isOnline) return;
    if (saved) {
      await client.unsaveSign(signId);
      setSaved(false);
    } else {
      await client.saveSign(signId);
      setSaved(true);
    }
  };

  if (loading && !sign) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.mutedText}>Đang tải chi tiết ký hiệu…</Text>
      </View>
    );
  }

  if (!sign) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.bodyText}>Không tìm thấy ký hiệu này.</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onBackToResults}
          style={styles.outlineBtn}
        >
          <Text style={styles.outlineBtnText}>Quay lại kết quả</Text>
        </Pressable>
      </View>
    );
  }

  const primaryVideo = sign.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        onPress={onBackToResults}
        style={styles.backBtn}
      >
        <Text style={styles.backBtnText}>‹ Quay lại kết quả</Text>
      </Pressable>

      <VideoPlayerBox
        gloss={sign.gloss}
        meaningVi={sign.meaning_vi}
        videoUri={localVideoUri ?? resolveMobilePlaybackUrl(primaryVideo, apiBaseUrl)}
      />

      <View style={styles.card}>
        <Text style={styles.pageTitle}>{sign.gloss.toUpperCase()}</Text>
        <Text style={styles.meaning}>{sign.meaning_vi}</Text>
        <Text style={styles.mutedText}>
          Chủ đề: {sign.topic} · Phiên bản v{sign.content_revision}
        </Text>
        <Text style={styles.bodyText}>{sign.instructions_vi}</Text>

        {sign.synonyms && sign.synonyms.length > 0 ? (
          <Text style={styles.mutedText}>
            Từ đồng nghĩa: {sign.synonyms.join(", ")}
          </Text>
        ) : null}

        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onPracticeSign(sign)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Luyện từ này</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => void handleToggleSaved()}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>
              {saved ? "Đã lưu (Bỏ lưu)" : "Lưu từ"}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  centerBox: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.lg,
    gap: SPACING.base,
  },
  backBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  backBtnText: { ...TYPOGRAPHY.label, color: COLORS.primary },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  meaning: { ...TYPOGRAPHY.sectionTitle, color: COLORS.primary },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, fontWeight: "400", color: COLORS.inkMuted },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
});

