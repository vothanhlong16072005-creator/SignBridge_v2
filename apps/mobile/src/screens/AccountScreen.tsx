import React, { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { ConsentPurpose } from "@signbridge/shared-domain";
import { useMobile } from "@/app/MobileContext";
import type { ActivePackRecord } from "@/storage/offline-repository";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

type PackSummary = z.infer<typeof contracts.pack>;
type LearnerAnalytics = z.infer<typeof contracts.learnerAnalytics>;
type LeaderboardResult = z.infer<typeof contracts.leaderboardResult>;

const CONSENT_ITEMS: ReadonlyArray<{
  purpose: ConsentPurpose;
  title: string;
  description: string;
}> = [
  {
    purpose: "camera",
    title: "Camera trên thiết bị này",
    description:
      "Cho phép dùng camera khi luyện ký hiệu offline. Không ghi hay tải video thô.",
  },
  {
    purpose: "reverse_landmarks",
    title: "Tra ngược bằng tọa độ tay",
    description: "Chỉ gửi tọa độ khi bạn chủ động tra ngược ở Wave sau.",
  },
  {
    purpose: "training_contribution",
    title: "Đóng góp dữ liệu cải thiện mô hình",
    description: "Mặc định tắt. Chỉ bật khi bạn tự nguyện đồng ý.",
  },
];

export function AccountScreen() {
  const {
    activeUid,
    user,
    useMockApi,
    isOnline,
    setIsOnline,
    installationId,
    client,
    repo,
    downloadPack,
    syncOutboxNow,
    lastSyncResult,
    signInWithEmail,
    signOut,
    authError,
    theme,
    locale,
    colors,
    toggleTheme,
    toggleLocale,
  } = useMobile();

  const [activePacks, setActivePacks] = useState<ActivePackRecord[]>([]);
  const [remotePacks, setRemotePacks] = useState<PackSummary[]>([]);
  const [outboxStats, setOutboxStats] = useState({
    pending: 0,
    sent: 0,
    rejected: 0,
  });
  const [consents, setConsents] = useState<Record<ConsentPurpose, boolean>>({
    camera: false,
    reverse_landmarks: false,
    training_contribution: false,
  });
  const [termsVersion, setTermsVersion] = useState("v1");
  const [notice, setNotice] = useState<string | null>(null);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<LearnerAnalytics | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResult | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const refreshAccount = useCallback(async () => {
    if (!activeUid) return;
    const [packs, stats, cachedConsents] = await Promise.all([
      repo.listActivePacks(activeUid),
      repo.getOutboxStats(activeUid),
      repo.listConsentsCache(activeUid),
    ]);
    setActivePacks(packs);
    setOutboxStats(stats);

    const consentMap: Record<ConsentPurpose, boolean> = {
      camera: false,
      reverse_landmarks: false,
      training_contribution: false,
    };
    for (const c of cachedConsents) {
      if (c.purpose in consentMap) {
        consentMap[c.purpose as ConsentPurpose] = c.granted;
        setTermsVersion(c.termsVersion);
      }
    }

    if (isOnline) {
      try {
        const [packsRes, remoteConsents, nextAnalytics, nextLeaderboard] = await Promise.all([
          client.packs({ limit: 20 }),
          client.consents(installationId),
          client.analytics().catch(() => null),
          client.leaderboard().catch(() => null),
        ]);
        setRemotePacks(packsRes.items);
        setAnalytics(nextAnalytics);
        setLeaderboard(nextLeaderboard);
        for (const item of remoteConsents) {
          consentMap[item.purpose] = item.granted;
          setTermsVersion(item.terms_version);
          await repo.saveConsentCache(
            activeUid,
            item.purpose,
            item.scope_key,
            item.granted,
            item.terms_version,
            false,
          );
        }
      } catch {
        // Offline safe fallback
      }
    }

    setConsents(consentMap);
  }, [activeUid, client, installationId, isOnline, repo]);

  useEffect(() => {
    void refreshAccount();
  }, [refreshAccount]);

  const handleDownloadPack = async (packId: string) => {
    setBusyPackId(packId);
    setNotice(null);
    try {
      await downloadPack(packId);
      setNotice("Đã tải, kiểm tra SHA-256 và kích hoạt gói offline mới nhất.");
      await refreshAccount();
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Không thể tải gói học. Gói active cũ vẫn được giữ nguyên.",
      );
    } finally {
      setBusyPackId(null);
    }
  };

  const handleToggleConsent = async (
    purpose: ConsentPurpose,
    nextVal: boolean,
  ) => {
    if (!activeUid) return;
    const scopeKey = purpose === "camera" ? installationId : "account";
    setConsents((prev) => ({ ...prev, [purpose]: nextVal }));
    await repo.saveConsentCache(
      activeUid,
      purpose,
      scopeKey,
      nextVal,
      termsVersion,
      !isOnline,
    );
    if (isOnline) {
      try {
        await client.setConsent(purpose, {
          scope_key: scopeKey,
          granted: nextVal,
          terms_version: termsVersion,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const nextVer = err.termsVersion ?? "v2";
          setTermsVersion(nextVer);
          setNotice(
            `Điều khoản cập nhật lên ${nextVer}. Chạm lại công tắc để xác nhận.`,
          );
        }
      }
    }
  };

  if (!activeUid && !useMockApi) {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.pageTitle}>Đăng nhập tài khoản</Text>
        {authError ? <Text style={styles.errorText}>{authError}</Text> : null}
        <View style={styles.card}>
          <TextInput
            accessibilityLabel="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            autoCapitalize="none"
            style={styles.input}
          />
          <TextInput
            accessibilityLabel="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            placeholder="Mật khẩu"
            secureTextEntry
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void signInWithEmail(email.trim(), password)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Đăng nhập</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.canvas }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.kicker, { color: colors.primary }]}>
        {locale === "en" ? "Profile & Offline" : "Cá nhân & Ngoại tuyến"}
      </Text>
      <Text style={[styles.pageTitle, { color: colors.ink }]}>
        {locale === "en" ? "Device Profile" : "Hồ sơ thiết bị"}
      </Text>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>
          {user?.displayName ?? "Học viên SignBridge"}
        </Text>
        <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
          UID: {activeUid} · {locale === "en" ? "Mode" : "Chế độ"}:{" "}
          {isOnline
            ? locale === "en"
              ? "Online"
              : "Trực tuyến"
            : locale === "en"
              ? "Offline (Airplane)"
              : "Ngoại tuyến (Máy bay)"}
        </Text>

        <View style={styles.rowBetween}>
          <Text style={[styles.bodyText, { color: colors.ink }]}>
            {locale === "en" ? "Dark Mode" : "Giao diện tối"}
          </Text>
          <Switch
            accessibilityLabel="Chuyển chế độ sáng tối"
            value={theme === "dark"}
            onValueChange={toggleTheme}
          />
        </View>

        <View style={styles.rowBetween}>
          <Text style={[styles.bodyText, { color: colors.ink }]}>
            {locale === "en" ? "Display Language" : "Ngôn ngữ hiển thị"}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={toggleLocale}
            style={[
              styles.outlineBtn,
              {
                borderColor: colors.borderStrong,
                backgroundColor: colors.surface,
                minHeight: 40,
              },
            ]}
          >
            <Text style={[styles.outlineBtnText, { color: colors.ink }]}>
              {locale === "en" ? "English (EN)" : "Tiếng Việt (VI)"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.rowBetween}>
          <Text style={[styles.bodyText, { color: colors.ink }]}>
            Giả lập trạng thái mạng
          </Text>
          <Switch
            accessibilityLabel="Chuyển trạng thái trực tuyến hoặc ngoại tuyến"
            value={isOnline}
            onValueChange={setIsOnline}
          />
        </View>

        {!useMockApi ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>Đăng xuất</Text>
          </Pressable>
        ) : null}
      </View>

      {notice ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoBannerText}>{notice}</Text>
        </View>
      ) : null}

      {/* Analytics & Leaderboard */}
      {analytics ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Thống kê học tập</Text>
          <Text style={styles.bodyText}>
            Chuỗi: {analytics.current_streak_days} ngày · Tổng XP: {analytics.total_xp} XP · Độ chính xác: {analytics.accuracy_percent}%
          </Text>
        </View>
      ) : null}

      {leaderboard ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Bảng xếp hạng</Text>
          {leaderboard.entries.slice(0, 5).map((entry) => (
            <View key={entry.user_id} style={styles.packRow}>
              <Text style={styles.bodyText}>
                #{entry.rank} {entry.display_name}
                {entry.is_me ? " (Bạn)" : ""} — {entry.total_xp} XP
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Outbox Sync Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Hàng đợi đồng bộ (Outbox)</Text>
        <Text style={styles.bodyText}>
          Chờ gửi: {outboxStats.pending} · Đã đồng bộ: {outboxStats.sent} · Bị
          từ chối: {outboxStats.rejected}
        </Text>
        {lastSyncResult ? (
          <Text style={styles.mutedText}>
            Lần đồng bộ gần nhất: {lastSyncResult.status} (đã gửi{" "}
            {lastSyncResult.attemptsSent})
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => void syncOutboxNow().then(() => refreshAccount())}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>Đồng bộ ngay</Text>
        </Pressable>
      </View>

      {/* Offline Packs */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Gói học offline</Text>
        {activePacks.length === 0 ? (
          <Text style={styles.mutedText}>Chưa có gói nào được kích hoạt.</Text>
        ) : (
          activePacks.map((pack) => (
            <View key={pack.packId} style={styles.packRow}>
              <Text style={styles.bodyText}>
                Pack {pack.packId.slice(0, 8)}… · v{pack.activeRevision} ·{" "}
                {pack.modelVersion}
              </Text>
            </View>
          ))
        )}

        {remotePacks.map((pack) => (
          <Pressable
            key={pack.pack_id}
            accessibilityRole="button"
            disabled={!isOnline || busyPackId === pack.pack_id}
            onPress={() => void handleDownloadPack(pack.pack_id)}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>
              {busyPackId === pack.pack_id
                ? "Đang tải & kiểm tra SHA-256…"
                : `Tải / Cập nhật gói v${pack.revision}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* 3 Independent Consents */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3 Công tắc quyền riêng tư</Text>
        {CONSENT_ITEMS.map((item) => (
          <View key={item.purpose} style={styles.consentRow}>
            <View style={styles.consentText}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.mutedText}>
                {item.description} (Điều khoản {termsVersion})
              </Text>
            </View>
            <Switch
              accessibilityLabel={item.title}
              value={consents[item.purpose]}
              onValueChange={(val) =>
                void handleToggleConsent(item.purpose, val)
              }
            />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  kicker: { ...TYPOGRAPHY.label, color: COLORS.primary },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  itemTitle: { ...TYPOGRAPHY.body, fontWeight: "600", color: COLORS.ink },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, fontWeight: "400", color: COLORS.inkMuted },
  errorText: { ...TYPOGRAPHY.label, color: COLORS.error },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: TOUCH_TARGET.minHeight,
  },
  packRow: {
    paddingVertical: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  consentRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  consentText: { flex: 1 },
  infoBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(23,96,69,0.35)",
    backgroundColor: COLORS.successBg,
    padding: SPACING.md,
  },
  infoBannerText: { ...TYPOGRAPHY.label, color: COLORS.success },
  input: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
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

